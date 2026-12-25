const express = require('express');
const { calculateAgeFromTtl } = require('../utils/age');

function summarizeJamaahRows(rows, referenceDate = new Date()) {
  let laki_laki = 0;
  let perempuan = 0;
  let sudah_menikah = 0;
  let belum_menikah = 0;
  let duda = 0;
  let janda = 0;
  let jumlah_kk = 0;

  const usia = {
    balita: 0,
    caberawit: 0,
    remaja: 0,
    usia_nikah: 0,
    usia_nikah_belum_menikah: 0,
    gte_4: 0,
    gte_12: 0,
    gte_18: 0,
    tidak_diketahui: 0,
  };

  for (const r of rows) {
    if (r.jenis_kelamin === 'Laki-laki') laki_laki += 1;
    else if (r.jenis_kelamin === 'Perempuan') perempuan += 1;

    if (r.status_menikah === 'Menikah') sudah_menikah += 1;
    else if (r.status_menikah === 'Duda') duda += 1;
    else if (r.status_menikah === 'Janda') janda += 1;
    else belum_menikah += 1;

    if (Number(r.is_kepala_rumah_tangga) === 1) {
      jumlah_kk += 1;
    }

    const age = calculateAgeFromTtl(r.tempat_tanggal_lahir, referenceDate);
    if (age === null) {
      usia.tidak_diketahui += 1;
    } else {
      if (age >= 4) usia.gte_4 += 1;
      if (age >= 12) usia.gte_12 += 1;
      if (age >= 18) usia.gte_18 += 1;

      if (age < 4) {
        usia.balita += 1;
      } else if (age < 12) {
        usia.caberawit += 1;
      } else if (age < 18) {
        usia.remaja += 1;
      } else if (r.status_menikah === 'Belum') {
        usia.usia_nikah += 1;
        usia.usia_nikah_belum_menikah += 1;
      }
    }
  }

  return {
    total_jamaah: rows.length,
    laki_laki,
    perempuan,
    sudah_menikah,
    belum_menikah,
    duda,
    janda,
    jumlah_kk,
    usia,
  };
}

function createDashboardRouter(db) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const daerahRows = await db.query(
        'SELECT id_daerah, nama FROM daerah ORDER BY nama ASC'
      );
      const daerahList = daerahRows.map((d) => ({
        id_daerah: Number(d.id_daerah),
        nama: d.nama,
      }));

      const bangsalTimur = daerahList.find(
        (d) => d.nama.trim().toLowerCase() === 'bangsal timur'
      );

      const rawIdDaerah = req.query.id_daerah;
      let appliedIdDaerah = null;

      if (rawIdDaerah === 'all') {
        appliedIdDaerah = null;
      } else if (rawIdDaerah !== undefined && rawIdDaerah !== '') {
        const parsed = Number(rawIdDaerah);
        if (Number.isInteger(parsed) && parsed > 0) {
          appliedIdDaerah = parsed;
        }
      } else if (bangsalTimur) {
        appliedIdDaerah = bangsalTimur.id_daerah;
      }

      const rawIdDesa = req.query.id_desa ? Number(req.query.id_desa) : null;
      const rawIdKelompok = req.query.id_kelompok ? Number(req.query.id_kelompok) : null;

      const desaParams = [];
      let desaWhere = '';
      if (appliedIdDaerah) {
        desaWhere = 'WHERE id_daerah = ?';
        desaParams.push(appliedIdDaerah);
      }
      const desaRows = await db.query(
        `SELECT id_desa, nama, id_daerah FROM desa ${desaWhere} ORDER BY nama ASC`,
        desaParams
      );
      const desaList = desaRows.map((ds) => ({
        id_desa: Number(ds.id_desa),
        nama: ds.nama,
        id_daerah: Number(ds.id_daerah),
      }));

      const appliedIdDesa =
        rawIdDesa && desaList.some((ds) => ds.id_desa === rawIdDesa) ? rawIdDesa : null;

      const klParams = [];
      const klCond = [];
      if (appliedIdDesa) {
        klCond.push('k.id_desa = ?');
        klParams.push(appliedIdDesa);
      } else if (appliedIdDaerah) {
        klCond.push('ds.id_daerah = ?');
        klParams.push(appliedIdDaerah);
      }
      const klWhere = klCond.length > 0 ? `WHERE ${klCond.join(' AND ')}` : '';
      const klRows = await db.query(
        `SELECT k.id_kelompok, k.nama, k.id_desa, ds.nama AS nama_desa
         FROM kelompok k
         INNER JOIN desa ds ON ds.id_desa = k.id_desa
         ${klWhere}
         ORDER BY ds.nama ASC, k.nama ASC`,
        klParams
      );
      const kelompokList = klRows.map((k) => ({
        id_kelompok: Number(k.id_kelompok),
        nama: k.nama,
        id_desa: Number(k.id_desa),
        nama_desa: k.nama_desa,
      }));

      const appliedIdKelompok =
        rawIdKelompok && kelompokList.some((k) => k.id_kelompok === rawIdKelompok)
          ? rawIdKelompok
          : null;

      const jamaahCond = [];
      const jamaahParams = [];
      if (appliedIdKelompok) {
        jamaahCond.push('j.id_kelompok = ?');
        jamaahParams.push(appliedIdKelompok);
      } else if (appliedIdDesa) {
        jamaahCond.push('k.id_desa = ?');
        jamaahParams.push(appliedIdDesa);
      } else if (appliedIdDaerah) {
        jamaahCond.push('ds.id_daerah = ?');
        jamaahParams.push(appliedIdDaerah);
      }
      const jamaahWhere = jamaahCond.length > 0 ? `WHERE ${jamaahCond.join(' AND ')}` : '';

      const jamaahRows = await db.query(
        `SELECT j.id_jamaah, j.jenis_kelamin, j.status_menikah, j.is_kepala_rumah_tangga, j.tempat_tanggal_lahir
         FROM jamaah j
         INNER JOIN kelompok k ON k.id_kelompok = j.id_kelompok
         INNER JOIN desa ds ON ds.id_desa = k.id_desa
         ${jamaahWhere}`,
        jamaahParams
      );

      const appliedDaerahObj =
        daerahList.find((d) => d.id_daerah === appliedIdDaerah) || null;

      res.json({
        daerahList,
        desaList,
        kelompokList,
        bangsalTimurFound: Boolean(bangsalTimur),
        appliedFilter: {
          id_daerah: appliedIdDaerah,
          nama_daerah: appliedDaerahObj ? appliedDaerahObj.nama : 'Semua Daerah',
          id_desa: appliedIdDesa,
          id_kelompok: appliedIdKelompok,
        },
        summary: summarizeJamaahRows(jamaahRows),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createDashboardRouter;
module.exports.summarizeJamaahRows = summarizeJamaahRows;
