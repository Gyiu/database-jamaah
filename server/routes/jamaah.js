const express = require('express');
const {
  optionalFileUpload,
  extractSpreadsheetFromRequest,
  sendSpreadsheetResponse,
  pickField,
  parseBooleanInput,
  ensureKelompok,
  ensureDapuan,
} = require('../utils/importExportHelpers');
const { generateUniqueJamaahId } = require('../utils/jamaahId');

function parseJamaahId(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!/^\d{1,16}$/.test(s) || /^0+$/.test(s)) return null;
  return s;
}

const VALID_GENDER = ['Laki-laki', 'Perempuan'];
const VALID_MARITAL_STATUS = ['Belum', 'Menikah', 'Duda', 'Janda'];

function normalizeGenderInput(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (['l', 'lk', 'laki', 'laki-laki', 'laki laki', 'pria'].includes(s)) return 'Laki-laki';
  if (['p', 'pr', 'perempuan', 'wanita'].includes(s)) return 'Perempuan';
  return null;
}

function normalizeMaritalInput(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'belum' || s === 'belum menikah' || s === 'lajang') return 'Belum';
  if (s === 'menikah' || s === 'sudah menikah' || s === 'kawin') return 'Menikah';
  if (s === 'duda') return 'Duda';
  if (s === 'janda') return 'Janda';
  return null;
}

function parseIsKrtCell(raw, hasKrtRef) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return !hasKrtRef;
  if (['ya', 'y', '1', 'true', 'krt', 'kepala rumah tangga'].includes(s)) return true;
  if (['tidak', 't', 'no', 'n', '0', 'false', 'anggota', 'bukan'].includes(s)) return false;
  return null;
}

const FEMALE_ONLY_STATUS = new Set(['istri', 'ibu', 'nenek']);
const MALE_ONLY_STATUS = new Set(['suami', 'ayah', 'kakek']);
const MARRIED_REQUIRED_STATUS = new Set(['istri', 'suami']);

function validateFamilyConsistency(status_keluarga, jenis_kelamin, status_menikah) {
  const normalized = status_keluarga.trim().toLowerCase();
  if (FEMALE_ONLY_STATUS.has(normalized) && jenis_kelamin !== 'Perempuan') {
    return `Status keluarga "${status_keluarga}" harus berjenis kelamin Perempuan.`;
  }
  if (MALE_ONLY_STATUS.has(normalized) && jenis_kelamin !== 'Laki-laki') {
    return `Status keluarga "${status_keluarga}" harus berjenis kelamin Laki-laki.`;
  }
  if (MARRIED_REQUIRED_STATUS.has(normalized) && status_menikah === 'Belum') {
    return `Status keluarga "${status_keluarga}" tidak boleh berstatus menikah "Belum".`;
  }
  return null;
}

function mapJamaahRow(r) {
  const rawKrtId =
    r.id_kepala_rumah_tangga !== null &&
    r.id_kepala_rumah_tangga !== undefined &&
    String(r.id_kepala_rumah_tangga).trim() !== ''
      ? String(r.id_kepala_rumah_tangga).trim()
      : null;

  return {
    id_jamaah: String(r.id_jamaah),
    nama: r.nama,
    tempat_tanggal_lahir: r.tempat_tanggal_lahir || '',
    jenis_kelamin: r.jenis_kelamin,
    id_dapuan:
      r.id_dapuan !== null && r.id_dapuan !== undefined ? Number(r.id_dapuan) : null,
    dapuan: r.nama_dapuan || r.dapuan || '',
    id_kelompok: Number(r.id_kelompok),
    status_menikah: r.status_menikah || 'Belum',
    is_kepala_rumah_tangga: Boolean(r.is_kepala_rumah_tangga),
    id_kepala_rumah_tangga: rawKrtId,
    status_keluarga: r.status_keluarga || null,
    nama_kepala_rumah_tangga: r.nama_kepala_rumah_tangga || null,
    jumlah_anggota: r.jumlah_anggota !== undefined ? Number(r.jumlah_anggota) : 0,
    nama_kelompok: r.nama_kelompok,
    id_desa: Number(r.id_desa),
    nama_desa: r.nama_desa,
    id_daerah: Number(r.id_daerah),
    nama_daerah: r.nama_daerah,
  };
}

function createJamaahRouter(db) {
  const router = express.Router();

  const BASE_SELECT = `
    SELECT j.id_jamaah, j.nama, j.tempat_tanggal_lahir, j.jenis_kelamin,
           j.id_dapuan, COALESCE(dp.nama, j.dapuan, '') AS nama_dapuan, j.dapuan,
           j.id_kelompok,
           j.status_menikah, j.is_kepala_rumah_tangga, j.id_kepala_rumah_tangga, j.status_keluarga,
           krt.nama AS nama_kepala_rumah_tangga,
           (SELECT COUNT(*) FROM jamaah ag WHERE ag.id_kepala_rumah_tangga = j.id_jamaah) AS jumlah_anggota,
           k.nama AS nama_kelompok, k.id_desa,
           ds.nama AS nama_desa, ds.id_daerah,
           dr.nama AS nama_daerah
    FROM jamaah j
    INNER JOIN kelompok k ON k.id_kelompok = j.id_kelompok
    INNER JOIN desa ds ON ds.id_desa = k.id_desa
    INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
    LEFT JOIN dapuan dp ON dp.id_dapuan = j.id_dapuan
    LEFT JOIN jamaah krt ON krt.id_jamaah = j.id_kepala_rumah_tangga
  `;

  async function findKelompokDetail(runner, id_kelompok) {
    return runner.get(
      `SELECT k.id_kelompok, k.nama AS nama_kelompok, k.id_desa,
              ds.nama AS nama_desa, ds.id_daerah,
              dr.nama AS nama_daerah
       FROM kelompok k
       INNER JOIN desa ds ON ds.id_desa = k.id_desa
       INNER JOIN daerah dr ON dr.id_daerah = ds.id_daerah
       WHERE k.id_kelompok = ?`,
      [id_kelompok]
    );
  }

  async function getJamaahById(runner, id) {
    const row = await runner.get(`${BASE_SELECT} WHERE j.id_jamaah = ?`, [id]);
    return row ? mapJamaahRow(row) : null;
  }

  async function getAnggotaByKrtId(runner, idKrt) {
    const rows = await runner.query(
      `${BASE_SELECT} WHERE j.id_kepala_rumah_tangga = ? ORDER BY j.id_jamaah ASC`,
      [idKrt]
    );
    return rows.map(mapJamaahRow);
  }

  async function validateBasicFields(runner, body, fallbackKelompokId = null) {
    const nama = typeof body?.nama === 'string' ? body.nama.trim() : '';
    const tempat_tanggal_lahir =
      typeof body?.tempat_tanggal_lahir === 'string' ? body.tempat_tanggal_lahir.trim() : '';
    const jenis_kelamin =
      typeof body?.jenis_kelamin === 'string' ? body.jenis_kelamin.trim() : '';
    const rawIdDapuan =
      body?.id_dapuan !== undefined && body?.id_dapuan !== '' && body?.id_dapuan !== null
        ? Number(body.id_dapuan)
        : null;
    const rawDapuanText = typeof body?.dapuan === 'string' ? body.dapuan.trim() : '';
    const rawKelompok =
      body?.id_kelompok !== undefined && body?.id_kelompok !== '' && body?.id_kelompok !== null
        ? Number(body.id_kelompok)
        : fallbackKelompokId;
    const status_menikah =
      body?.status_menikah === undefined
        ? 'Belum'
        : typeof body.status_menikah === 'string'
          ? body.status_menikah.trim()
          : '';

    if (!nama) {
      return { error: 'Nama jamaah wajib diisi.' };
    }
    if (!VALID_GENDER.includes(jenis_kelamin)) {
      return { error: 'Jenis kelamin wajib dipilih (Laki-laki / Perempuan).' };
    }
    if (!VALID_MARITAL_STATUS.includes(status_menikah)) {
      return {
        error: 'Status menikah wajib dipilih (Belum, Menikah, Duda, atau Janda).',
      };
    }
    if (!Number.isInteger(rawKelompok) || rawKelompok <= 0) {
      return { error: 'Kelompok wajib dipilih.' };
    }

    const kelompok = await findKelompokDetail(runner, rawKelompok);
    if (!kelompok) {
      return { error: 'Kelompok yang dipilih tidak ditemukan.' };
    }

    let id_dapuan = null;
    let dapuan = '';
    if (rawIdDapuan !== null) {
      if (!Number.isInteger(rawIdDapuan) || rawIdDapuan <= 0) {
        return { error: 'Dapuan yang dipilih tidak valid.' };
      }
      const dpRow = await runner.get('SELECT id_dapuan, nama FROM dapuan WHERE id_dapuan = ?', [
        rawIdDapuan,
      ]);
      if (!dpRow) {
        return { error: 'Dapuan yang dipilih tidak ditemukan.' };
      }
      id_dapuan = Number(dpRow.id_dapuan);
      dapuan = dpRow.nama;
    } else if (rawDapuanText) {
      const ensured = await ensureDapuan(runner, rawDapuanText, true, null, 'Dapuan');
      id_dapuan = ensured.id_dapuan;
      dapuan = ensured.dapuan;
    }

    return {
      data: {
        nama,
        tempat_tanggal_lahir,
        jenis_kelamin,
        id_dapuan,
        dapuan,
        id_kelompok: rawKelompok,
        id_desa: Number(kelompok.id_desa),
        id_daerah: Number(kelompok.id_daerah),
        status_menikah,
      },
    };
  }

  async function validateAnggotaList(runner, anggotaList, defaultKelompokId) {
    if (anggotaList === undefined) return { items: [] };
    if (!Array.isArray(anggotaList)) {
      return { error: 'Format anggota keluarga tidak valid.' };
    }

    const validated = [];
    for (let i = 0; i < anggotaList.length; i += 1) {
      const item = anggotaList[i];
      const label = `Anggota keluarga #${i + 1}`;
      const status_keluarga =
        typeof item?.status_keluarga === 'string' ? item.status_keluarga.trim() : '';
      if (!status_keluarga) {
        return { error: `${label}: status keluarga wajib dipilih.` };
      }

      const basic = await validateBasicFields(runner, item, defaultKelompokId);
      if (basic.error) {
        return { error: `${label}: ${basic.error}` };
      }

      const consistencyErr = validateFamilyConsistency(
        status_keluarga,
        basic.data.jenis_kelamin,
        basic.data.status_menikah
      );
      if (consistencyErr) {
        return { error: `${label}: ${consistencyErr}` };
      }

      validated.push({
        id_jamaah: parseJamaahId(item?.id_jamaah),
        ...basic.data,
        status_keluarga,
      });
    }

    return { items: validated };
  }

  async function queryJamaahRows(queryParams = {}) {
    const search = typeof queryParams.search === 'string' ? queryParams.search.trim() : '';
    const idKelompok = queryParams.id_kelompok ? Number(queryParams.id_kelompok) : null;
    const idDesa = queryParams.id_desa ? Number(queryParams.id_desa) : null;
    const idDaerah = queryParams.id_daerah ? Number(queryParams.id_daerah) : null;
    const idDapuan = queryParams.id_dapuan ? Number(queryParams.id_dapuan) : null;
    const jenisKelamin =
      typeof queryParams.jenis_kelamin === 'string' ? queryParams.jenis_kelamin.trim() : '';
    const statusMenikah =
      typeof queryParams.status_menikah === 'string' ? queryParams.status_menikah.trim() : '';
    const isKrtParam = queryParams.is_kepala_rumah_tangga;

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push(
        '(LOWER(j.nama) LIKE LOWER(?) OR LOWER(j.tempat_tanggal_lahir) LIKE LOWER(?) OR LOWER(COALESCE(dp.nama, j.dapuan, "")) LIKE LOWER(?) OR LOWER(COALESCE(j.status_keluarga, "")) LIKE LOWER(?))'
      );
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (idKelompok && Number.isInteger(idKelompok)) {
      conditions.push('j.id_kelompok = ?');
      params.push(idKelompok);
    }
    if (idDesa && Number.isInteger(idDesa)) {
      conditions.push('k.id_desa = ?');
      params.push(idDesa);
    }
    if (idDaerah && Number.isInteger(idDaerah)) {
      conditions.push('ds.id_daerah = ?');
      params.push(idDaerah);
    }
    if (idDapuan && Number.isInteger(idDapuan)) {
      conditions.push('j.id_dapuan = ?');
      params.push(idDapuan);
    }
    if (jenisKelamin && VALID_GENDER.includes(jenisKelamin)) {
      conditions.push('j.jenis_kelamin = ?');
      params.push(jenisKelamin);
    }
    if (statusMenikah && VALID_MARITAL_STATUS.includes(statusMenikah)) {
      conditions.push('j.status_menikah = ?');
      params.push(statusMenikah);
    }
    if (isKrtParam === '1' || isKrtParam === 'true') {
      conditions.push('j.is_kepala_rumah_tangga = 1');
    } else if (isKrtParam === '0' || isKrtParam === 'false') {
      conditions.push('j.is_kepala_rumah_tangga = 0');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await db.query(
      `${BASE_SELECT} ${where} ORDER BY COALESCE(j.id_kepala_rumah_tangga, j.id_jamaah) DESC, j.is_kepala_rumah_tangga DESC, j.id_jamaah ASC`,
      params
    );

    return rows.map(mapJamaahRow);
  }

  router.get('/export', async (req, res, next) => {
    try {
      const rows = await queryJamaahRows(req.query);
      const formatted = rows.map((r) => ({
        id_jamaah: String(r.id_jamaah),
        nama: r.nama,
        tempat_tanggal_lahir: r.tempat_tanggal_lahir,
        jenis_kelamin: r.jenis_kelamin,
        status_menikah: r.status_menikah,
        dapuan: r.dapuan,
        nama_daerah: r.nama_daerah,
        nama_desa: r.nama_desa,
        nama_kelompok: r.nama_kelompok,
        kepala_rumah_tangga: r.is_kepala_rumah_tangga ? 'Ya' : 'Tidak',
        nama_kepala_rumah_tangga: r.nama_kepala_rumah_tangga || '',
        status_keluarga: r.status_keluarga || '',
      }));

      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'data-jamaah',
        sheets: [
          {
            name: 'Data Jamaah',
            columns: [
              { header: 'ID Jamaah', key: 'id_jamaah', width: 20 },
              { header: 'Nama', key: 'nama', width: 26 },
              { header: 'Tempat, Tanggal Lahir', key: 'tempat_tanggal_lahir', width: 26 },
              { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 15 },
              { header: 'Status Menikah', key: 'status_menikah', width: 16 },
              { header: 'Dapuan', key: 'dapuan', width: 18 },
              { header: 'Daerah', key: 'nama_daerah', width: 20 },
              { header: 'Desa', key: 'nama_desa', width: 20 },
              { header: 'Kelompok', key: 'nama_kelompok', width: 22 },
              { header: 'Kepala Rumah Tangga', key: 'kepala_rumah_tangga', width: 22 },
              { header: 'Nama Kepala Rumah Tangga', key: 'nama_kepala_rumah_tangga', width: 26 },
              { header: 'Status Keluarga', key: 'status_keluarga', width: 18 },
            ],
            rows: formatted,
          },
        ],
        csvHeaders: [
          'ID Jamaah',
          'Nama',
          'Tempat, Tanggal Lahir',
          'Jenis Kelamin',
          'Status Menikah',
          'Dapuan',
          'Daerah',
          'Desa',
          'Kelompok',
          'Kepala Rumah Tangga',
          'Nama Kepala Rumah Tangga',
          'Status Keluarga',
        ],
        csvRows: formatted.map((r) => [
          r.id_jamaah,
          r.nama,
          r.tempat_tanggal_lahir,
          r.jenis_kelamin,
          r.status_menikah,
          r.dapuan,
          r.nama_daerah,
          r.nama_desa,
          r.nama_kelompok,
          r.kepala_rumah_tangga,
          r.nama_kepala_rumah_tangga,
          r.status_keluarga,
        ]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/template', async (req, res, next) => {
    try {
      const sample = [
        {
          nama: 'Ahmad Fauzi',
          tempat_tanggal_lahir: 'Mojokerto, 10 Mei 1990',
          jenis_kelamin: 'Laki-laki',
          status_menikah: 'Menikah',
          dapuan: 'Ketua',
          nama_daerah: 'Bangsal Timur',
          nama_desa: 'Bangsal',
          nama_kelompok: 'Kelompok Barat',
          kepala_rumah_tangga: 'Ya',
          nama_kepala_rumah_tangga: '',
          status_keluarga: '',
        },
        {
          nama: 'Siti Aminah',
          tempat_tanggal_lahir: 'Mojokerto, 15 Agustus 1993',
          jenis_kelamin: 'Perempuan',
          status_menikah: 'Menikah',
          dapuan: 'Anggota',
          nama_daerah: 'Bangsal Timur',
          nama_desa: 'Bangsal',
          nama_kelompok: 'Kelompok Barat',
          kepala_rumah_tangga: 'Tidak',
          nama_kepala_rumah_tangga: 'Ahmad Fauzi',
          status_keluarga: 'Istri',
        },
      ];

      await sendSpreadsheetResponse(res, {
        format: req.query.format,
        filenameBase: 'template-data-jamaah',
        sheets: [
          {
            name: 'Data Jamaah',
            columns: [
              { header: 'Nama', key: 'nama', width: 26 },
              { header: 'Tempat, Tanggal Lahir', key: 'tempat_tanggal_lahir', width: 26 },
              { header: 'Jenis Kelamin', key: 'jenis_kelamin', width: 15 },
              { header: 'Status Menikah', key: 'status_menikah', width: 16 },
              { header: 'Dapuan', key: 'dapuan', width: 18 },
              { header: 'Daerah', key: 'nama_daerah', width: 20 },
              { header: 'Desa', key: 'nama_desa', width: 20 },
              { header: 'Kelompok', key: 'nama_kelompok', width: 22 },
              { header: 'Kepala Rumah Tangga', key: 'kepala_rumah_tangga', width: 22 },
              { header: 'Nama Kepala Rumah Tangga', key: 'nama_kepala_rumah_tangga', width: 26 },
              { header: 'Status Keluarga', key: 'status_keluarga', width: 18 },
            ],
            rows: sample,
          },
          {
            name: 'Panduan',
            columns: [
              { header: 'Kolom', key: 'kolom', width: 26 },
              { header: 'Aturan Pengisian', key: 'aturan', width: 65 },
            ],
            rows: [
              { kolom: 'Nama', aturan: 'Wajib diisi.' },
              { kolom: 'Jenis Kelamin', aturan: 'Isi "Laki-laki" atau "Perempuan".' },
              {
                kolom: 'Status Menikah',
                 aturan: 'Isi "Belum", "Menikah", "Duda", atau "Janda".',
              },
              {
                kolom: 'Daerah / Desa / Kelompok',
                aturan:
                  'Isi nama wilayah. Jika opsi "Buat master wilayah otomatis" aktif saat import, wilayah baru akan dibuat otomatis.',
              },
              {
                kolom: 'Kepala Rumah Tangga',
                aturan: 'Isi "Ya" jika Kepala Rumah Tangga, atau "Tidak" jika Anggota Keluarga.',
              },
              {
                kolom: 'Nama Kepala Rumah Tangga',
                aturan:
                  'Wajib diisi jika Kepala Rumah Tangga = "Tidak". Gunakan nama KRT yang ada di file import atau sudah terdaftar.',
              },
              {
                kolom: 'Status Keluarga',
                aturan:
                  'Wajib diisi jika Kepala Rumah Tangga = "Tidak" (contoh: Istri, Anak, Ibu, Ayah, Nenek, Kakek).',
              },
            ],
          },
        ],
        csvHeaders: [
          'Nama',
          'Tempat, Tanggal Lahir',
          'Jenis Kelamin',
          'Status Menikah',
          'Dapuan',
          'Daerah',
          'Desa',
          'Kelompok',
          'Kepala Rumah Tangga',
          'Nama Kepala Rumah Tangga',
          'Status Keluarga',
        ],
        csvRows: sample.map((r) => [
          r.nama,
          r.tempat_tanggal_lahir,
          r.jenis_kelamin,
          r.status_menikah,
          r.dapuan,
          r.nama_daerah,
          r.nama_desa,
          r.nama_kelompok,
          r.kepala_rumah_tangga,
          r.nama_kepala_rumah_tangga,
          r.status_keluarga,
        ]),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/import', optionalFileUpload, async (req, res, next) => {
    try {
      let parsed;
      try {
        parsed = await extractSpreadsheetFromRequest(req);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }

      if (parsed.rows.length === 0) {
        return res.status(400).json({ error: 'Spreadsheet tidak memiliki baris data untuk diimport.' });
      }

      const autoCreateMaster = parseBooleanInput(req.body?.autoCreateMaster, true);

      const prepared = [];
      for (const entry of parsed.rows) {
        const rowLabel = `Baris ${entry.rowNumber}`;
        const d = entry.data;

        const nama = pickField(d, ['nama', 'nama lengkap', 'nama jamaah']);
        if (!nama) {
          return res.status(400).json({ error: `${rowLabel}: Nama jamaah wajib diisi.` });
        }

        const tempat_tanggal_lahir = pickField(d, [
          'tempat tanggal lahir',
          'ttl',
          'tempat tgl lahir',
        ]);

        const rawGender = pickField(d, ['jenis kelamin', 'gender', 'jk', 'kelamin']);
        const jenis_kelamin = normalizeGenderInput(rawGender);
        if (!jenis_kelamin) {
          return res.status(400).json({
            error: `${rowLabel}: Jenis kelamin "${rawGender}" tidak valid. Gunakan "Laki-laki" atau "Perempuan".`,
          });
        }

        const rawMarital = pickField(d, ['status menikah', 'menikah', 'status perkawinan']);
        const status_menikah = normalizeMaritalInput(rawMarital);
        if (!status_menikah) {
          return res.status(400).json({
            error: `${rowLabel}: Status menikah "${rawMarital}" tidak valid. Gunakan Belum, Menikah, Duda, atau Janda.`,
          });
        }

        const dapuan = pickField(d, ['dapuan', 'jabatan']);
        const namaDaerah = pickField(d, ['daerah', 'nama daerah']);
        const namaDesa = pickField(d, ['desa', 'nama desa']);
        const namaKelompok = pickField(d, ['kelompok', 'nama kelompok']);
        if (!namaKelompok) {
          return res.status(400).json({ error: `${rowLabel}: Kolom Kelompok wajib diisi.` });
        }

        const krtRefName = pickField(d, [
          'nama kepala rumah tangga',
          'kepala keluarga',
          'nama krt',
          'krt induk',
        ]);
        const krtRefIdRaw = pickField(d, ['id kepala rumah tangga', 'id krt']);
        const sourceId = parseJamaahId(pickField(d, ['id jamaah', 'id']));
        const rawIsKrt = pickField(d, [
          'kepala rumah tangga',
          'is kepala rumah tangga',
          'status rt',
          'krt',
        ]);
        const is_kepala_rumah_tangga = parseIsKrtCell(rawIsKrt, Boolean(krtRefName || krtRefIdRaw));
        if (is_kepala_rumah_tangga === null) {
          return res.status(400).json({
            error: `${rowLabel}: Kolom Kepala Rumah Tangga "${rawIsKrt}" tidak valid. Gunakan "Ya" atau "Tidak".`,
          });
        }

        let status_keluarga = null;
        if (!is_kepala_rumah_tangga) {
          if (!krtRefName && !krtRefIdRaw) {
            return res.status(400).json({
              error: `${rowLabel}: Nama/ID Kepala Rumah Tangga wajib diisi karena bukan KRT.`,
            });
          }
          status_keluarga = pickField(d, ['status keluarga', 'hubungan keluarga', 'status']);
          if (!status_keluarga) {
            return res.status(400).json({
              error: `${rowLabel}: Status Keluarga wajib diisi (misal: Istri, Anak, Ibu).`,
            });
          }
          const consistencyErr = validateFamilyConsistency(
            status_keluarga,
            jenis_kelamin,
            status_menikah
          );
          if (consistencyErr) {
            return res.status(400).json({ error: `${rowLabel}: ${consistencyErr}` });
          }
        }

        prepared.push({
          rowNumber: entry.rowNumber,
          rowLabel,
          sourceId,
          nama,
          tempat_tanggal_lahir,
          jenis_kelamin,
          status_menikah,
          dapuan,
          namaDaerah,
          namaDesa,
          namaKelompok,
          is_kepala_rumah_tangga,
          krtRefName,
          krtRefIdRaw,
          status_keluarga,
        });
      }

      const summary = await db.transaction(async (tx) => {
        const createdMaster = { daerah: 0, desa: 0, kelompok: 0, dapuan: 0 };
        const kelompokMetaCache = new Map();

        for (const item of prepared) {
          try {
            item.id_kelompok = await ensureKelompok(tx, {
              namaKelompok: item.namaKelompok,
              namaDesa: item.namaDesa,
              namaDaerah: item.namaDaerah,
              autoCreate: autoCreateMaster,
              stats: createdMaster,
              rowLabel: item.rowLabel,
            });
            if (!kelompokMetaCache.has(item.id_kelompok)) {
              const detail = await findKelompokDetail(tx, item.id_kelompok);
              kelompokMetaCache.set(item.id_kelompok, {
                id_daerah: Number(detail.id_daerah),
                id_desa: Number(detail.id_desa),
                id_kelompok: item.id_kelompok,
              });
            }
            const meta = kelompokMetaCache.get(item.id_kelompok);
            item.id_daerah = meta.id_daerah;
            item.id_desa = meta.id_desa;

            const dpRes = await ensureDapuan(
              tx,
              item.dapuan,
              autoCreateMaster,
              createdMaster,
              item.rowLabel
            );
            item.id_dapuan = dpRes.id_dapuan;
            item.dapuan = dpRes.dapuan;
          } catch (err) {
            throw Object.assign(err, { statusCode: 400 });
          }
        }

        const krtRows = prepared.filter((p) => p.is_kepala_rumah_tangga);
        const anggotaRows = prepared.filter((p) => !p.is_kepala_rumah_tangga);
        const usedIds = new Set();
        const oldIdToNewId = new Map();

        const createdKrtList = [];
        for (const krt of krtRows) {
          const newId = await generateUniqueJamaahId(tx, krt, { usedSet: usedIds });
          await tx.execute(
            `INSERT INTO jamaah
              (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL)`,
            [
              newId,
              krt.nama,
              krt.tempat_tanggal_lahir,
              krt.jenis_kelamin,
              krt.id_dapuan,
              krt.dapuan,
              krt.id_kelompok,
              krt.status_menikah,
            ]
          );
          if (krt.sourceId) {
            oldIdToNewId.set(krt.sourceId, newId);
          }
          createdKrtList.push({
            id_jamaah: newId,
            namaLower: krt.nama.trim().toLowerCase(),
            id_kelompok: krt.id_kelompok,
          });
        }

        for (const ag of anggotaRows) {
          let krtId = null;
          const krtRefIdParsed = parseJamaahId(ag.krtRefIdRaw);

          if (krtRefIdParsed && oldIdToNewId.has(krtRefIdParsed)) {
            krtId = oldIdToNewId.get(krtRefIdParsed);
          } else if (krtRefIdParsed) {
            const foundById = await tx.get(
              'SELECT id_jamaah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
              [krtRefIdParsed]
            );
            if (!foundById || !Number(foundById.is_kepala_rumah_tangga)) {
              throw Object.assign(
                new Error(
                  `${ag.rowLabel}: ID Kepala Rumah Tangga "${ag.krtRefIdRaw}" tidak ditemukan atau bukan KRT.`
                ),
                { statusCode: 400 }
              );
            }
            krtId = String(foundById.id_jamaah);
          } else {
            const targetLower = ag.krtRefName.trim().toLowerCase();
            const fromBatchSameKelompok = createdKrtList.filter(
              (c) => c.namaLower === targetLower && c.id_kelompok === ag.id_kelompok
            );
            const fromBatchAny = createdKrtList.filter((c) => c.namaLower === targetLower);

            if (fromBatchSameKelompok.length === 1) {
              krtId = fromBatchSameKelompok[0].id_jamaah;
            } else if (fromBatchAny.length === 1) {
              krtId = fromBatchAny[0].id_jamaah;
            } else {
              const dbSameKelompok = await tx.query(
                `SELECT id_jamaah FROM jamaah
                 WHERE is_kepala_rumah_tangga = 1 AND LOWER(TRIM(nama)) = LOWER(TRIM(?)) AND id_kelompok = ?`,
                [ag.krtRefName, ag.id_kelompok]
              );
              if (dbSameKelompok.length === 1) {
                krtId = String(dbSameKelompok[0].id_jamaah);
              } else {
                const dbAny = await tx.query(
                  `SELECT id_jamaah FROM jamaah
                   WHERE is_kepala_rumah_tangga = 1 AND LOWER(TRIM(nama)) = LOWER(TRIM(?))`,
                  [ag.krtRefName]
                );
                if (dbAny.length === 1) {
                  krtId = String(dbAny[0].id_jamaah);
                } else if (dbAny.length > 1 || fromBatchAny.length > 1) {
                  throw Object.assign(
                    new Error(
                      `${ag.rowLabel}: Terdapat lebih dari 1 Kepala Rumah Tangga bernama "${ag.krtRefName}". Pastikan kelompok sama atau gunakan ID Kepala Rumah Tangga.`
                    ),
                    { statusCode: 400 }
                  );
                } else {
                  throw Object.assign(
                    new Error(
                      `${ag.rowLabel}: Kepala rumah tangga "${ag.krtRefName}" tidak ditemukan.`
                    ),
                    { statusCode: 400 }
                  );
                }
              }
            }
          }

          const newAgId = await generateUniqueJamaahId(tx, ag, { usedSet: usedIds });
          await tx.execute(
            `INSERT INTO jamaah
              (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
            [
              newAgId,
              ag.nama,
              ag.tempat_tanggal_lahir,
              ag.jenis_kelamin,
              ag.id_dapuan,
              ag.dapuan,
              ag.id_kelompok,
              ag.status_menikah,
              krtId,
              ag.status_keluarga,
            ]
          );
        }

        return {
          imported: prepared.length,
          krtCount: krtRows.length,
          anggotaCount: anggotaRows.length,
          createdMaster,
        };
      });

      res.json(summary);
    } catch (err) {
      if (err.statusCode === 400) {
        return res.status(400).json({ error: err.message });
      }
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      res.json(await queryJamaahRows(req.query));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const id = parseJamaahId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: 'ID jamaah tidak valid.' });
      }

      const jamaah = await getJamaahById(db, id);
      if (!jamaah) {
        return res.status(404).json({ error: 'Data jamaah tidak ditemukan.' });
      }

      const anggota_keluarga = jamaah.is_kepala_rumah_tangga
        ? await getAnggotaByKrtId(db, id)
        : [];
      res.json({ ...jamaah, anggota_keluarga });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const basic = await validateBasicFields(db, req.body);
      if (basic.error) {
        return res.status(400).json({ error: basic.error });
      }

      const is_kepala_rumah_tangga =
        req.body?.is_kepala_rumah_tangga === undefined
          ? true
          : Boolean(req.body.is_kepala_rumah_tangga);

      let id_kepala_rumah_tangga = null;
      let status_keluarga = null;
      let validatedAnggota = [];

      if (!is_kepala_rumah_tangga) {
        const krtId = parseJamaahId(req.body?.id_kepala_rumah_tangga);
        if (!krtId) {
          return res.status(400).json({ error: 'Kepala rumah tangga wajib dipilih.' });
        }

        const krt = await db.get(
          'SELECT id_jamaah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
          [krtId]
        );
        if (!krt || !Number(krt.is_kepala_rumah_tangga)) {
          return res.status(400).json({ error: 'Kepala rumah tangga yang dipilih tidak valid.' });
        }

        status_keluarga =
          typeof req.body?.status_keluarga === 'string' ? req.body.status_keluarga.trim() : '';
        if (!status_keluarga) {
          return res.status(400).json({ error: 'Status keluarga wajib dipilih.' });
        }

        const consistencyErr = validateFamilyConsistency(
          status_keluarga,
          basic.data.jenis_kelamin,
          basic.data.status_menikah
        );
        if (consistencyErr) {
          return res.status(400).json({ error: consistencyErr });
        }

        id_kepala_rumah_tangga = krtId;
      } else {
        const anggotaCheck = await validateAnggotaList(
          db,
          req.body?.anggota_keluarga,
          basic.data.id_kelompok
        );
        if (anggotaCheck.error) {
          return res.status(400).json({ error: anggotaCheck.error });
        }
        validatedAnggota = anggotaCheck.items;
      }

      const createdPayload = await db.transaction(async (tx) => {
        const usedIds = new Set();
        const createdId = await generateUniqueJamaahId(tx, basic.data, { usedSet: usedIds });

        await tx.execute(
          `INSERT INTO jamaah
            (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            createdId,
            basic.data.nama,
            basic.data.tempat_tanggal_lahir,
            basic.data.jenis_kelamin,
            basic.data.id_dapuan,
            basic.data.dapuan,
            basic.data.id_kelompok,
            basic.data.status_menikah,
            is_kepala_rumah_tangga ? 1 : 0,
            id_kepala_rumah_tangga,
            status_keluarga,
          ]
        );

        if (is_kepala_rumah_tangga && validatedAnggota.length > 0) {
          for (const ag of validatedAnggota) {
            const agId = await generateUniqueJamaahId(tx, ag, { usedSet: usedIds });
            await tx.execute(
              `INSERT INTO jamaah
                (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
              [
                agId,
                ag.nama,
                ag.tempat_tanggal_lahir,
                ag.jenis_kelamin,
                ag.id_dapuan,
                ag.dapuan,
                ag.id_kelompok,
                ag.status_menikah,
                createdId,
                ag.status_keluarga,
              ]
            );
          }
        }

        const created = await getJamaahById(tx, createdId);
        const anggota_keluarga = is_kepala_rumah_tangga
          ? await getAnggotaByKrtId(tx, createdId)
          : [];
        return { ...created, anggota_keluarga };
      });

      res.status(201).json(createdPayload);
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const id = parseJamaahId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: 'ID jamaah tidak valid.' });
      }

      const current = await db.get(
        'SELECT id_jamaah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
        [id]
      );
      if (!current) {
        return res.status(404).json({ error: 'Data jamaah tidak ditemukan.' });
      }

      const basic = await validateBasicFields(db, req.body);
      if (basic.error) {
        return res.status(400).json({ error: basic.error });
      }

      const is_kepala_rumah_tangga =
        req.body?.is_kepala_rumah_tangga === undefined
          ? Boolean(current.is_kepala_rumah_tangga)
          : Boolean(req.body.is_kepala_rumah_tangga);

      let id_kepala_rumah_tangga = null;
      let status_keluarga = null;
      let validatedAnggota = [];
      let removedIds = [];

      if (!is_kepala_rumah_tangga) {
        const anggotaCount = await db.get(
          'SELECT COUNT(*) AS total FROM jamaah WHERE id_kepala_rumah_tangga = ?',
          [id]
        );
        if (Number(anggotaCount.total) > 0) {
          return res.status(409).json({
            error: `Tidak dapat mengubah status menjadi bukan kepala rumah tangga karena masih memiliki ${anggotaCount.total} anggota keluarga.`,
          });
        }

        const krtId = parseJamaahId(req.body?.id_kepala_rumah_tangga);
        if (!krtId) {
          return res.status(400).json({ error: 'Kepala rumah tangga wajib dipilih.' });
        }
        if (krtId === id) {
          return res.status(400).json({
            error: 'Jamaah tidak dapat memilih dirinya sendiri sebagai kepala rumah tangga.',
          });
        }

        const krt = await db.get(
          'SELECT id_jamaah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
          [krtId]
        );
        if (!krt || !Number(krt.is_kepala_rumah_tangga)) {
          return res.status(400).json({ error: 'Kepala rumah tangga yang dipilih tidak valid.' });
        }

        status_keluarga =
          typeof req.body?.status_keluarga === 'string' ? req.body.status_keluarga.trim() : '';
        if (!status_keluarga) {
          return res.status(400).json({ error: 'Status keluarga wajib dipilih.' });
        }

        const consistencyErr = validateFamilyConsistency(
          status_keluarga,
          basic.data.jenis_kelamin,
          basic.data.status_menikah
        );
        if (consistencyErr) {
          return res.status(400).json({ error: consistencyErr });
        }

        id_kepala_rumah_tangga = krtId;
      } else {
        if (req.body?.removed_anggota_ids !== undefined) {
          if (!Array.isArray(req.body.removed_anggota_ids)) {
            return res.status(400).json({ error: 'Format daftar hapus anggota tidak valid.' });
          }
          for (const rawId of req.body.removed_anggota_ids) {
            const agId = parseJamaahId(rawId);
            if (!agId) {
              return res.status(400).json({ error: 'ID anggota yang akan dihapus tidak valid.' });
            }
            const member = await db.get(
              'SELECT id_jamaah, id_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
              [agId]
            );
            if (!member || String(member.id_kepala_rumah_tangga) !== id) {
              return res.status(400).json({
                error: 'Anggota yang akan dihapus tidak termasuk dalam keluarga ini.',
              });
            }
            removedIds.push(agId);
          }
        }

        if (req.body?.anggota_keluarga !== undefined) {
          const anggotaCheck = await validateAnggotaList(
            db,
            req.body.anggota_keluarga,
            basic.data.id_kelompok
          );
          if (anggotaCheck.error) {
            return res.status(400).json({ error: anggotaCheck.error });
          }
          validatedAnggota = anggotaCheck.items;
        }
      }

      const updatedPayload = await db.transaction(async (tx) => {
        await tx.execute(
          `UPDATE jamaah
           SET nama = ?, tempat_tanggal_lahir = ?, jenis_kelamin = ?, id_dapuan = ?, dapuan = ?, id_kelompok = ?,
               status_menikah = ?, is_kepala_rumah_tangga = ?, id_kepala_rumah_tangga = ?, status_keluarga = ?
           WHERE id_jamaah = ?`,
          [
            basic.data.nama,
            basic.data.tempat_tanggal_lahir,
            basic.data.jenis_kelamin,
            basic.data.id_dapuan,
            basic.data.dapuan,
            basic.data.id_kelompok,
            basic.data.status_menikah,
            is_kepala_rumah_tangga ? 1 : 0,
            id_kepala_rumah_tangga,
            status_keluarga,
            id,
          ]
        );

        if (is_kepala_rumah_tangga) {
          for (const agId of removedIds) {
            await tx.execute(
              'DELETE FROM jamaah WHERE id_jamaah = ? AND id_kepala_rumah_tangga = ?',
              [agId, id]
            );
          }

          if (req.body?.anggota_keluarga !== undefined) {
            const usedIds = new Set();
            for (const ag of validatedAnggota) {
              if (ag.id_jamaah) {
                if (removedIds.includes(ag.id_jamaah)) continue;
                await tx.execute(
                  `UPDATE jamaah
                   SET nama = ?, tempat_tanggal_lahir = ?, jenis_kelamin = ?, id_dapuan = ?, dapuan = ?, id_kelompok = ?,
                       status_menikah = ?, status_keluarga = ?
                   WHERE id_jamaah = ? AND id_kepala_rumah_tangga = ?`,
                  [
                    ag.nama,
                    ag.tempat_tanggal_lahir,
                    ag.jenis_kelamin,
                    ag.id_dapuan,
                    ag.dapuan,
                    ag.id_kelompok,
                    ag.status_menikah,
                    ag.status_keluarga,
                    ag.id_jamaah,
                    id,
                  ]
                );
              } else {
                const agId = await generateUniqueJamaahId(tx, ag, { usedSet: usedIds });
                await tx.execute(
                  `INSERT INTO jamaah
                    (id_jamaah, nama, tempat_tanggal_lahir, jenis_kelamin, id_dapuan, dapuan, id_kelompok, status_menikah, is_kepala_rumah_tangga, id_kepala_rumah_tangga, status_keluarga)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
                  [
                    agId,
                    ag.nama,
                    ag.tempat_tanggal_lahir,
                    ag.jenis_kelamin,
                    ag.id_dapuan,
                    ag.dapuan,
                    ag.id_kelompok,
                    ag.status_menikah,
                    id,
                    ag.status_keluarga,
                  ]
                );
              }
            }
          }
        }

        const updated = await getJamaahById(tx, id);
        const anggota_keluarga = is_kepala_rumah_tangga ? await getAnggotaByKrtId(tx, id) : [];
        return { ...updated, anggota_keluarga };
      });

      res.json(updatedPayload);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/transfer-krt', async (req, res, next) => {
    try {
      const id = parseJamaahId(req.params.id);
      const idPengganti = parseJamaahId(req.body?.id_pengganti);
      const mode = req.body?.mode === 'delete' ? 'delete' : 'demote';
      const statusKeluargaLama =
        typeof req.body?.status_keluarga_lama === 'string'
          ? req.body.status_keluarga_lama.trim()
          : '';

      if (!id) {
        return res.status(400).json({ error: 'ID kepala rumah tangga tidak valid.' });
      }
      if (!idPengganti) {
        return res.status(400).json({ error: 'Pengganti kepala rumah tangga wajib dipilih.' });
      }
      if (idPengganti === id) {
        return res.status(400).json({ error: 'Pengganti harus salah satu anggota keluarga.' });
      }

      const oldKrt = await db.get(
        'SELECT id_jamaah, nama, jenis_kelamin, status_menikah, is_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
        [id]
      );
      if (!oldKrt) {
        return res.status(404).json({ error: 'Kepala rumah tangga tidak ditemukan.' });
      }
      if (!Number(oldKrt.is_kepala_rumah_tangga)) {
        return res.status(400).json({ error: 'Jamaah yang dipilih bukan kepala rumah tangga.' });
      }

      const pengganti = await db.get(
        'SELECT id_jamaah, nama, id_kepala_rumah_tangga FROM jamaah WHERE id_jamaah = ?',
        [idPengganti]
      );
      if (!pengganti || String(pengganti.id_kepala_rumah_tangga) !== id) {
        return res.status(400).json({
          error: 'Pengganti harus merupakan anggota keluarga dari kepala rumah tangga ini.',
        });
      }

      if (mode === 'demote') {
        if (!statusKeluargaLama) {
          return res.status(400).json({
            error: 'Status keluarga untuk kepala rumah tangga lama wajib dipilih.',
          });
        }
        const consistencyErr = validateFamilyConsistency(
          statusKeluargaLama,
          oldKrt.jenis_kelamin,
          oldKrt.status_menikah
        );
        if (consistencyErr) {
          return res.status(400).json({ error: consistencyErr });
        }
      }

      const resultPayload = await db.transaction(async (tx) => {
        await tx.execute(
          `UPDATE jamaah
           SET is_kepala_rumah_tangga = 1, id_kepala_rumah_tangga = NULL, status_keluarga = NULL
           WHERE id_jamaah = ?`,
          [idPengganti]
        );

        await tx.execute(
          `UPDATE jamaah
           SET id_kepala_rumah_tangga = ?
           WHERE id_kepala_rumah_tangga = ? AND id_jamaah != ?`,
          [idPengganti, id, idPengganti]
        );

        if (mode === 'delete') {
          await tx.execute('DELETE FROM jamaah WHERE id_jamaah = ?', [id]);
        } else {
          await tx.execute(
            `UPDATE jamaah
             SET is_kepala_rumah_tangga = 0, id_kepala_rumah_tangga = ?, status_keluarga = ?
             WHERE id_jamaah = ?`,
            [idPengganti, statusKeluargaLama, id]
          );
        }

        const newKrt = await getJamaahById(tx, idPengganti);
        const anggota_keluarga = await getAnggotaByKrtId(tx, idPengganti);
        return { ...newKrt, anggota_keluarga };
      });

      res.json(resultPayload);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const id = parseJamaahId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: 'ID jamaah tidak valid.' });
      }

      const current = await db.get('SELECT id_jamaah, nama FROM jamaah WHERE id_jamaah = ?', [id]);
      if (!current) {
        return res.status(404).json({ error: 'Data jamaah tidak ditemukan.' });
      }

      const anggotaCount = await db.get(
        'SELECT COUNT(*) AS total FROM jamaah WHERE id_kepala_rumah_tangga = ?',
        [id]
      );
      if (Number(anggotaCount.total) > 0) {
        return res.status(409).json({
          error: `Kepala rumah tangga "${current.nama}" tidak boleh dihapus karena masih memiliki ${anggotaCount.total} anggota keluarga.`,
        });
      }

      await db.execute('DELETE FROM jamaah WHERE id_jamaah = ?', [id]);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createJamaahRouter;
module.exports.validateFamilyConsistency = validateFamilyConsistency;
module.exports.normalizeGenderInput = normalizeGenderInput;
module.exports.normalizeMaritalInput = normalizeMaritalInput;
module.exports.parseIsKrtCell = parseIsKrtCell;
