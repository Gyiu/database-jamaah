import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch, subscribeDataImported } from '../api/client';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import SearchableSelect from '../components/SearchableSelect';
import SpreadsheetTools from '../components/SpreadsheetTools';

const STATUS_MENIKAH_OPTIONS = ['Belum', 'Menikah', 'Duda', 'Janda'];

const PRESET_STATUS_KELUARGA = [
  'Istri',
  'Suami',
  'Anak',
  'Ibu',
  'Ayah',
  'Nenek',
  'Kakek',
  'Saudara',
  'Cucu',
  'Menantu',
  'Mertua',
];

const EMPTY_FORM = {
  nama: '',
  tempat_tanggal_lahir: '',
  jenis_kelamin: 'Laki-laki',
  id_dapuan: '',
  id_kelompok: '',
  status_menikah: 'Belum',
  is_kepala_rumah_tangga: true,
  id_kepala_rumah_tangga: '',
  status_keluarga: 'Istri',
  status_keluarga_custom: '',
};

function splitStatusValue(value) {
  if (!value) {
    return { status_keluarga: 'Istri', status_keluarga_custom: '' };
  }
  if (PRESET_STATUS_KELUARGA.includes(value)) {
    return { status_keluarga: value, status_keluarga_custom: '' };
  }
  return { status_keluarga: 'Lainnya', status_keluarga_custom: value };
}

function resolveStatusValue(status, custom) {
  return status === 'Lainnya' ? custom.trim() : status;
}

function getDefaultsForStatusKeluarga(status) {
  const key = (status || '').trim().toLowerCase();
  if (key === 'istri') return { jenis_kelamin: 'Perempuan', status_menikah: 'Menikah' };
  if (key === 'suami') return { jenis_kelamin: 'Laki-laki', status_menikah: 'Menikah' };
  if (key === 'ibu' || key === 'nenek') return { jenis_kelamin: 'Perempuan' };
  if (key === 'ayah' || key === 'kakek') return { jenis_kelamin: 'Laki-laki' };
  if (key === 'anak' || key === 'cucu') return { status_menikah: 'Belum' };
  return {};
}

function createEmptyAnggota(defaultKelompokId) {
  return {
    id_jamaah: null,
    nama: '',
    tempat_tanggal_lahir: '',
    jenis_kelamin: 'Perempuan',
    id_dapuan: '',
    id_kelompok: defaultKelompokId || '',
    status_menikah: 'Menikah',
    status_keluarga: 'Istri',
    status_keluarga_custom: '',
  };
}

function getMaritalBadgeClass(status) {
  switch (status) {
    case 'Menikah':
      return 'bg-emerald-50 text-emerald-700';
    case 'Duda':
      return 'bg-sky-50 text-sky-700';
    case 'Janda':
      return 'bg-purple-50 text-purple-700';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

export default function JamaahPage() {
  const [rows, setRows] = useState([]);
  const [kelompokList, setKelompokList] = useState([]);
  const [desaList, setDesaList] = useState([]);
  const [daerahList, setDaerahList] = useState([]);
  const [dapuanList, setDapuanList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [search, setSearch] = useState('');
  const [filterDaerah, setFilterDaerah] = useState('');
  const [filterDesa, setFilterDesa] = useState('');
  const [filterKelompok, setFilterKelompok] = useState('');
  const [filterDapuan, setFilterDapuan] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [filterMenikah, setFilterMenikah] = useState('');
  const [filterKrt, setFilterKrt] = useState('');
  const [collapsedKrtIds, setCollapsedKrtIds] = useState(() => new Set());

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [anggotaList, setAnggotaList] = useState([]);
  const [removedAnggotaIds, setRemovedAnggotaIds] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [transferKrt, setTransferKrt] = useState(null);
  const [transferMembers, setTransferMembers] = useState([]);
  const [transferPenggantiId, setTransferPenggantiId] = useState('');
  const [transferMode, setTransferMode] = useState('demote');
  const [transferStatusLama, setTransferStatusLama] = useState('Ayah');
  const [transferStatusCustom, setTransferStatusCustom] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setPageError('');
    try {
      const [jamaahData, kelompokData, desaData, daerahData, dapuanData] = await Promise.all([
        apiFetch('/api/jamaah'),
        apiFetch('/api/kelompok'),
        apiFetch('/api/desa'),
        apiFetch('/api/daerah'),
        apiFetch('/api/dapuan'),
      ]);
      setRows(jamaahData);
      setKelompokList(kelompokData);
      setDesaList(desaData);
      setDaerahList(daerahData);
      setDapuanList(dapuanData);
    } catch (err) {
      setPageError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return subscribeDataImported(loadData);
  }, []);

  const krtSelectOptions = rows
    .filter((r) => r.is_kepala_rumah_tangga && r.id_jamaah !== editing?.id_jamaah)
    .map((krt) => ({
      value: String(krt.id_jamaah),
      label: krt.nama,
      sublabel: `${krt.nama_kelompok} • ${krt.nama_desa} (${krt.nama_daerah})`,
    }));

  const openCreate = () => {
    const defaultKelompok = kelompokList[0]?.id_kelompok
      ? String(kelompokList[0].id_kelompok)
      : '';
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      id_kelompok: defaultKelompok,
    });
    setAnggotaList([]);
    setRemovedAnggotaIds([]);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = async (row) => {
    setEditing(row);
    const statusParts = splitStatusValue(row.status_keluarga);
    setForm({
      nama: row.nama,
      tempat_tanggal_lahir: row.tempat_tanggal_lahir || '',
      jenis_kelamin: row.jenis_kelamin,
      id_dapuan: row.id_dapuan ? String(row.id_dapuan) : '',
      id_kelompok: String(row.id_kelompok),
      status_menikah: row.status_menikah || 'Belum',
      is_kepala_rumah_tangga: Boolean(row.is_kepala_rumah_tangga),
      id_kepala_rumah_tangga: row.id_kepala_rumah_tangga
        ? String(row.id_kepala_rumah_tangga)
        : '',
      ...statusParts,
    });
    setAnggotaList([]);
    setRemovedAnggotaIds([]);
    setFormError('');
    setModalOpen(true);

    if (row.is_kepala_rumah_tangga) {
      setLoadingDetail(true);
      try {
        const detail = await apiFetch(`/api/jamaah/${row.id_jamaah}`);
        if (Array.isArray(detail?.anggota_keluarga)) {
          setAnggotaList(
            detail.anggota_keluarga.map((ag) => ({
              id_jamaah: ag.id_jamaah,
              nama: ag.nama,
              tempat_tanggal_lahir: ag.tempat_tanggal_lahir || '',
              jenis_kelamin: ag.jenis_kelamin,
              id_dapuan: ag.id_dapuan ? String(ag.id_dapuan) : '',
              id_kelompok: String(ag.id_kelompok),
              status_menikah: ag.status_menikah || 'Belum',
              ...splitStatusValue(ag.status_keluarga),
            }))
          );
        }
      } catch (err) {
        setFormError(err.message);
      } finally {
        setLoadingDetail(false);
      }
    }
  };

  const openTransferModal = async (row) => {
    setTransferKrt(row);
    setTransferError('');
    setTransferMode('demote');
    setTransferStatusLama(row.jenis_kelamin === 'Perempuan' ? 'Ibu' : 'Ayah');
    setTransferStatusCustom('');
    setTransferPenggantiId('');
    setTransferMembers([]);

    try {
      const detail = await apiFetch(`/api/jamaah/${row.id_jamaah}`);
      const members = Array.isArray(detail?.anggota_keluarga) ? detail.anggota_keluarga : [];
      setTransferMembers(members);
      if (members[0]) {
        setTransferPenggantiId(String(members[0].id_jamaah));
      }
    } catch (err) {
      setTransferError(err.message);
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferKrt) return;
    setTransferError('');
    setTransferring(true);
    try {
      await apiFetch(`/api/jamaah/${transferKrt.id_jamaah}/transfer-krt`, {
        method: 'POST',
        body: JSON.stringify({
          id_pengganti: transferPenggantiId,
          mode: transferMode,
          status_keluarga_lama:
            transferMode === 'demote'
              ? resolveStatusValue(transferStatusLama, transferStatusCustom)
              : null,
        }),
      });
      setTransferKrt(null);
      await loadData();
    } catch (err) {
      setTransferError(err.message);
    } finally {
      setTransferring(false);
    }
  };

  const handleMainStatusKeluargaChange = (nextStatus) => {
    const defaults = getDefaultsForStatusKeluarga(nextStatus);
    setForm((prev) => ({
      ...prev,
      status_keluarga: nextStatus,
      ...(defaults.jenis_kelamin ? { jenis_kelamin: defaults.jenis_kelamin } : {}),
      ...(defaults.status_menikah ? { status_menikah: defaults.status_menikah } : {}),
    }));
  };

  const addAnggotaRow = () => {
    setAnggotaList((prev) => [...prev, createEmptyAnggota(form.id_kelompok)]);
  };

  const updateAnggotaRow = (idx, patch) => {
    setAnggotaList((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleAnggotaStatusChange = (idx, nextStatus) => {
    const defaults = getDefaultsForStatusKeluarga(nextStatus);
    updateAnggotaRow(idx, {
      status_keluarga: nextStatus,
      ...(defaults.jenis_kelamin ? { jenis_kelamin: defaults.jenis_kelamin } : {}),
      ...(defaults.status_menikah ? { status_menikah: defaults.status_menikah } : {}),
    });
  };

  const removeAnggotaRow = (idx) => {
    const target = anggotaList[idx];
    if (target?.id_jamaah) {
      setRemovedAnggotaIds((prev) =>
        prev.includes(target.id_jamaah) ? prev : [...prev, target.id_jamaah]
      );
    } else {
      setAnggotaList((prev) => prev.filter((_, i) => i !== idx));
    }
  };

  const restoreRemovedAnggota = (idJamaah) => {
    setRemovedAnggotaIds((prev) => prev.filter((id) => id !== idJamaah));
  };

  const syncKelompokToAnggota = () => {
    if (!form.id_kelompok) return;
    setAnggotaList((prev) =>
      prev.map((ag) => ({ ...ag, id_kelompok: String(form.id_kelompok) }))
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.is_kepala_rumah_tangga && !form.id_kepala_rumah_tangga) {
      setFormError('Kepala rumah tangga wajib dipilih.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nama: form.nama,
        tempat_tanggal_lahir: form.tempat_tanggal_lahir,
        jenis_kelamin: form.jenis_kelamin,
        id_dapuan: form.id_dapuan ? Number(form.id_dapuan) : null,
        id_kelompok: Number(form.id_kelompok),
        status_menikah: form.status_menikah,
        is_kepala_rumah_tangga: Boolean(form.is_kepala_rumah_tangga),
      };

      if (!form.is_kepala_rumah_tangga) {
        payload.id_kepala_rumah_tangga = String(form.id_kepala_rumah_tangga);
        payload.status_keluarga = resolveStatusValue(
          form.status_keluarga,
          form.status_keluarga_custom
        );
      } else {
        const activeAnggota = anggotaList.filter(
          (ag) => !ag.id_jamaah || !removedAnggotaIds.includes(ag.id_jamaah)
        );
        payload.anggota_keluarga = activeAnggota.map((ag) => ({
          ...(ag.id_jamaah ? { id_jamaah: ag.id_jamaah } : {}),
          nama: ag.nama,
          tempat_tanggal_lahir: ag.tempat_tanggal_lahir,
          jenis_kelamin: ag.jenis_kelamin,
          id_dapuan: ag.id_dapuan ? Number(ag.id_dapuan) : null,
          id_kelompok: Number(ag.id_kelompok || form.id_kelompok),
          status_menikah: ag.status_menikah || 'Belum',
          status_keluarga: resolveStatusValue(ag.status_keluarga, ag.status_keluarga_custom),
        }));
        if (editing && removedAnggotaIds.length > 0) {
          payload.removed_anggota_ids = removedAnggotaIds;
        }
      }

      if (editing) {
        await apiFetch(`/api/jamaah/${editing.id_jamaah}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/jamaah', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await apiFetch(`/api/jamaah/${deleteTarget.id_jamaah}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const desaOptions = filterDaerah
    ? desaList.filter((d) => String(d.id_daerah) === filterDaerah)
    : desaList;

  const kelompokOptions = kelompokList.filter((k) => {
    if (filterDesa && String(k.id_desa) !== filterDesa) return false;
    if (filterDaerah && String(k.id_daerah) !== filterDaerah) return false;
    return true;
  });

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      r.nama.toLowerCase().includes(q) ||
      (r.tempat_tanggal_lahir || '').toLowerCase().includes(q) ||
      (r.dapuan || '').toLowerCase().includes(q) ||
      (r.status_keluarga || '').toLowerCase().includes(q) ||
      (r.nama_kepala_rumah_tangga || '').toLowerCase().includes(q) ||
      r.nama_kelompok.toLowerCase().includes(q);
    const matchDaerah = !filterDaerah || String(r.id_daerah) === filterDaerah;
    const matchDesa = !filterDesa || String(r.id_desa) === filterDesa;
    const matchKelompok = !filterKelompok || String(r.id_kelompok) === filterKelompok;
    const matchDapuan = !filterDapuan || String(r.id_dapuan || '') === filterDapuan;
    const matchGender = !filterGender || r.jenis_kelamin === filterGender;
    const matchMenikah = !filterMenikah || r.status_menikah === filterMenikah;
    const matchKrt =
      !filterKrt ||
      (filterKrt === 'krt' && r.is_kepala_rumah_tangga) ||
      (filterKrt === 'anggota' && !r.is_kepala_rumah_tangga);
    return (
      matchSearch &&
      matchDaerah &&
      matchDesa &&
      matchKelompok &&
      matchDapuan &&
      matchGender &&
      matchMenikah &&
      matchKrt
    );
  });

  const visibleKrtIds = new Set();
  for (const r of filtered) {
    if (r.is_kepala_rumah_tangga) {
      visibleKrtIds.add(r.id_jamaah);
    }
  }

  const visibleChildrenCountByKrt = new Map();
  for (const r of filtered) {
    if (
      !r.is_kepala_rumah_tangga &&
      r.id_kepala_rumah_tangga &&
      visibleKrtIds.has(r.id_kepala_rumah_tangga)
    ) {
      visibleChildrenCountByKrt.set(
        r.id_kepala_rumah_tangga,
        (visibleChildrenCountByKrt.get(r.id_kepala_rumah_tangga) || 0) + 1
      );
    }
  }

  const collapsibleKrtIds = Array.from(visibleChildrenCountByKrt.keys());
  const allFamiliesCollapsed =
    collapsibleKrtIds.length > 0 && collapsibleKrtIds.every((id) => collapsedKrtIds.has(id));

  const displayedRows = filtered.filter((r) => {
    if (
      !r.is_kepala_rumah_tangga &&
      r.id_kepala_rumah_tangga &&
      visibleKrtIds.has(r.id_kepala_rumah_tangga) &&
      collapsedKrtIds.has(r.id_kepala_rumah_tangga)
    ) {
      return false;
    }
    return true;
  });

  const toggleFamilyGroup = (krtId) => {
    setCollapsedKrtIds((prev) => {
      const next = new Set(prev);
      if (next.has(krtId)) {
        next.delete(krtId);
      } else {
        next.add(krtId);
      }
      return next;
    });
  };

  const toggleAllFamilies = () => {
    if (allFamiliesCollapsed) {
      setCollapsedKrtIds(new Set());
    } else {
      setCollapsedKrtIds(new Set(collapsibleKrtIds));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, TTL, dapuan..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <select
            value={filterDaerah}
            onChange={(e) => {
              setFilterDaerah(e.target.value);
              setFilterDesa('');
              setFilterKelompok('');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Daerah</option>
            {daerahList.map((d) => (
              <option key={d.id_daerah} value={String(d.id_daerah)}>
                {d.nama}
              </option>
            ))}
          </select>

          <select
            value={filterDesa}
            onChange={(e) => {
              setFilterDesa(e.target.value);
              setFilterKelompok('');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Desa</option>
            {desaOptions.map((ds) => (
              <option key={ds.id_desa} value={String(ds.id_desa)}>
                {ds.nama} ({ds.nama_daerah})
              </option>
            ))}
          </select>

          <select
            value={filterKelompok}
            onChange={(e) => setFilterKelompok(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Kelompok</option>
            {kelompokOptions.map((k) => (
              <option key={k.id_kelompok} value={String(k.id_kelompok)}>
                {k.nama} ({k.nama_desa})
              </option>
            ))}
          </select>

          <select
            value={filterDapuan}
            onChange={(e) => setFilterDapuan(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Dapuan</option>
            {dapuanList.map((dp) => (
              <option key={dp.id_dapuan} value={String(dp.id_dapuan)}>
                {dp.nama}
              </option>
            ))}
          </select>

          <select
            value={filterGender}
            onChange={(e) => setFilterGender(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Gender</option>
            <option value="Laki-laki">Laki-laki</option>
            <option value="Perempuan">Perempuan</option>
          </select>

          <select
            value={filterMenikah}
            onChange={(e) => setFilterMenikah(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Status Menikah</option>
            {STATUS_MENIKAH_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={filterKrt}
            onChange={(e) => setFilterKrt(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Status RT</option>
            <option value="krt">Kepala Rumah Tangga</option>
            <option value="anggota">Anggota Keluarga</option>
          </select>
        </div>

        <div className="flex flex-wrap shrink-0 items-center gap-2">
          <SpreadsheetTools
            entityLabel="Data Jamaah"
            exportBasePath="/api/jamaah/export"
            templateBasePath="/api/jamaah/template"
            importPath="/api/jamaah/import"
            exportQueryString={new URLSearchParams({
              ...(search.trim() ? { search: search.trim() } : {}),
              ...(filterDaerah ? { id_daerah: filterDaerah } : {}),
              ...(filterDesa ? { id_desa: filterDesa } : {}),
              ...(filterKelompok ? { id_kelompok: filterKelompok } : {}),
              ...(filterDapuan ? { id_dapuan: filterDapuan } : {}),
              ...(filterGender ? { jenis_kelamin: filterGender } : {}),
              ...(filterMenikah ? { status_menikah: filterMenikah } : {}),
              ...(filterKrt === 'krt' ? { is_kepala_rumah_tangga: '1' } : {}),
              ...(filterKrt === 'anggota' ? { is_kepala_rumah_tangga: '0' } : {}),
            }).toString()}
            onImported={loadData}
            onError={setPageError}
          />
          <button
            type="button"
            onClick={openCreate}
            disabled={kelompokList.length === 0}
            title={kelompokList.length === 0 ? 'Tambahkan Master Kelompok terlebih dahulu' : ''}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Jamaah</span>
          </button>
        </div>
      </div>

      {!loading && kelompokList.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Belum ada data Kelompok. Silakan lengkapi <strong>Master Daerah → Master Desa → Master Kelompok</strong> terlebih dahulu.
        </div>
      )}

      {pageError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {pageError}
        </div>
      )}

      {!loading && filtered.length > 0 && collapsibleKrtIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            {filtered.length} jamaah • {visibleKrtIds.size} kepala rumah tangga
          </span>
          <button
            type="button"
            onClick={toggleAllFamilies}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {allFamiliesCollapsed ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Buka Semua Keluarga</span>
              </>
            ) : (
              <>
                <ChevronRight className="h-3.5 w-3.5" />
                <span>Tutup Semua Keluarga</span>
              </>
            )}
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-4 py-3 w-20">ID</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Tempat, Tanggal Lahir</th>
                <th className="px-4 py-3">Gender</th>
                <th className="px-4 py-3">Status Menikah</th>
                <th className="px-4 py-3">Status Rumah Tangga</th>
                <th className="px-4 py-3">Dapuan</th>
                <th className="px-4 py-3">Kelompok</th>
                <th className="px-4 py-3 w-32 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Memuat data jamaah...
                  </td>
                </tr>
              ) : displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data jamaah.
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => {
                  const hasAnggota = row.is_kepala_rumah_tangga && row.jumlah_anggota > 0;
                  const visibleChildCount = row.is_kepala_rumah_tangga
                    ? visibleChildrenCountByKrt.get(row.id_jamaah) || 0
                    : 0;
                  const isGroupCollapsed =
                    visibleChildCount > 0 && collapsedKrtIds.has(row.id_jamaah);
                  const isAnggota = !row.is_kepala_rumah_tangga;
                  return (
                    <tr
                      key={row.id_jamaah}
                      className={
                        isAnggota ? 'bg-slate-50/50 hover:bg-slate-100/60' : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500">
                        {row.id_jamaah}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {isAnggota ? (
                          <div className="flex items-center gap-1.5 pl-6">
                            <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>{row.nama}</span>
                          </div>
                        ) : visibleChildCount > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleFamilyGroup(row.id_jamaah)}
                              aria-expanded={!isGroupCollapsed}
                              aria-label={
                                isGroupCollapsed
                                  ? `Tampilkan anggota keluarga ${row.nama}`
                                  : `Sembunyikan anggota keluarga ${row.nama}`
                              }
                              title={
                                isGroupCollapsed
                                  ? 'Tampilkan anggota keluarga'
                                  : 'Sembunyikan anggota keluarga'
                              }
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer"
                            >
                              {isGroupCollapsed ? (
                                <ChevronRight className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                            <span>{row.nama}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-block w-6 shrink-0" />
                            <span>{row.nama}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.tempat_tanggal_lahir || <span className="text-slate-400">-</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            row.jenis_kelamin === 'Laki-laki'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {row.jenis_kelamin}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getMaritalBadgeClass(
                            row.status_menikah
                          )}`}
                        >
                          {row.status_menikah || 'Belum'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {row.is_kepala_rumah_tangga ? (
                          <div>
                            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                              Kepala Rumah Tangga
                            </span>
                            {row.jumlah_anggota > 0 && (
                              <div className="mt-0.5 text-xs text-slate-500">
                                {row.jumlah_anggota} anggota keluarga
                                {isGroupCollapsed ? ` (${visibleChildCount} disembunyikan)` : ''}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              {row.status_keluarga || 'Anggota'}
                            </span>
                            {row.nama_kepala_rumah_tangga && (
                              <div className="mt-0.5 text-xs text-slate-500">
                                KRT: {row.nama_kepala_rumah_tangga}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {row.dapuan || <span className="text-slate-400">-</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{row.nama_kelompok}</div>
                        <div className="text-xs text-slate-500">
                          {row.nama_desa} • {row.nama_daerah}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {hasAnggota && (
                            <button
                              type="button"
                              onClick={() => openTransferModal(row)}
                              title="Alihkan Kepala Rumah Tangga"
                              className="rounded-lg p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                            >
                              <ArrowRightLeft className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            title="Edit Jamaah"
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-emerald-700 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(row);
                            }}
                            disabled={hasAnggota}
                            title={
                              hasAnggota
                                ? `Tidak boleh dihapus: masih memiliki ${row.jumlah_anggota} anggota keluarga`
                                : 'Hapus Jamaah'
                            }
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-600 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-600 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit Jamaah */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Jamaah' : 'Tambah Jamaah'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Nama <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                placeholder="Masukkan nama lengkap jamaah"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Tempat, Tanggal Lahir
              </label>
              <input
                type="text"
                value={form.tempat_tanggal_lahir}
                onChange={(e) => setForm({ ...form, tempat_tanggal_lahir: e.target.value })}
                placeholder="Contoh: Mojokerto, 15 Mei 1995"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Jenis Kelamin <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.jenis_kelamin}
                onChange={(e) => setForm({ ...form, jenis_kelamin: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Status Menikah <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.status_menikah}
                onChange={(e) => setForm({ ...form, status_menikah: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {STATUS_MENIKAH_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="jamaah-dapuan-select"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Dapuan
              </label>
              <select
                id="jamaah-dapuan-select"
                value={form.id_dapuan}
                onChange={(e) => setForm({ ...form, id_dapuan: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="">-- Pilih Dapuan --</option>
                {dapuanList.map((dp) => (
                  <option key={dp.id_dapuan} value={String(dp.id_dapuan)}>
                    {dp.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Kelompok <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.id_kelompok}
                onChange={(e) => setForm({ ...form, id_kelompok: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="">-- Pilih Kelompok --</option>
                {kelompokList.map((k) => (
                  <option key={k.id_kelompok} value={String(k.id_kelompok)}>
                    {k.nama} — {k.nama_desa} ({k.nama_daerah})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Pilihan Kepala Rumah Tangga atau Tidak */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-800">
                Apakah Kepala Rumah Tangga? <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="is_kepala_rumah_tangga"
                    checked={form.is_kepala_rumah_tangga === true}
                    onChange={() => setForm({ ...form, is_kepala_rumah_tangga: true })}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Ya, Kepala Rumah Tangga</span>
                </label>
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="is_kepala_rumah_tangga"
                    checked={form.is_kepala_rumah_tangga === false}
                    onChange={() => setForm({ ...form, is_kepala_rumah_tangga: false })}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Tidak (Anggota Keluarga)</span>
                </label>
              </div>
            </div>

            {!form.is_kepala_rumah_tangga ? (
              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Pilih Kepala Rumah Tangga <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    ariaLabel="Pilih Kepala Rumah Tangga"
                    options={krtSelectOptions}
                    value={form.id_kepala_rumah_tangga}
                    onChange={(val) => setForm({ ...form, id_kepala_rumah_tangga: val })}
                    placeholder="-- Pilih Kepala Rumah Tangga --"
                    searchPlaceholder="Ketik nama KRT, kelompok, desa..."
                    emptyText="Kepala rumah tangga tidak ditemukan."
                  />
                  {krtSelectOptions.length === 0 && (
                    <p className="mt-1 text-xs text-amber-700">
                      Belum ada jamaah berstatus Kepala Rumah Tangga.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    Status Keluarga <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.status_keluarga}
                    onChange={(e) => handleMainStatusKeluargaChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {PRESET_STATUS_KELUARGA.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                    <option value="Lainnya">Lainnya...</option>
                  </select>
                  {form.status_keluarga === 'Lainnya' && (
                    <input
                      type="text"
                      required
                      value={form.status_keluarga_custom}
                      onChange={(e) => setForm({ ...form, status_keluarga_custom: e.target.value })}
                      placeholder="Sebutkan status keluarga..."
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <Users className="h-4 w-4 text-emerald-600" />
                    <span>Form Anggota Keluarga</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {anggotaList.length > 0 && form.id_kelompok && (
                      <button
                        type="button"
                        onClick={syncKelompokToAnggota}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Samakan Kelompok dengan KRT
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={addAnggotaRow}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Tambah Anggota Keluarga</span>
                    </button>
                  </div>
                </div>

                {loadingDetail ? (
                  <p className="text-xs text-slate-500">Memuat anggota keluarga...</p>
                ) : anggotaList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada anggota keluarga. Klik &quot;Tambah Anggota Keluarga&quot; jika ingin
                    mengisi istri, anak, orang tua, atau keluarga lainnya.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {anggotaList.map((ag, idx) => {
                      const markedForDelete =
                        Boolean(ag.id_jamaah) && removedAnggotaIds.includes(ag.id_jamaah);

                      if (markedForDelete) {
                        return (
                          <div
                            key={`removed-${ag.id_jamaah}`}
                            className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                          >
                            <span>
                              <strong>{ag.nama}</strong> ({ag.status_keluarga}) akan dihapus saat
                              Simpan.
                            </span>
                            <button
                              type="button"
                              onClick={() => restoreRemovedAnggota(ag.id_jamaah)}
                              className="font-semibold underline hover:text-red-900 cursor-pointer"
                            >
                              Batalkan
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={ag.id_jamaah ? `existing-${ag.id_jamaah}` : `new-${idx}`}
                          className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                              Anggota Keluarga #{idx + 1}
                              {ag.id_jamaah ? ' (Tersimpan)' : ' (Baru)'}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeAnggotaRow(idx)}
                              className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                            >
                              {ag.id_jamaah ? 'Hapus Anggota' : 'Hapus Baris'}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Status Keluarga <span className="text-red-500">*</span>
                              </label>
                              <select
                                required
                                value={ag.status_keluarga}
                                onChange={(e) => handleAnggotaStatusChange(idx, e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              >
                                {PRESET_STATUS_KELUARGA.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                                <option value="Lainnya">Lainnya...</option>
                              </select>
                              {ag.status_keluarga === 'Lainnya' && (
                                <input
                                  type="text"
                                  required
                                  value={ag.status_keluarga_custom}
                                  onChange={(e) =>
                                    updateAnggotaRow(idx, {
                                      status_keluarga_custom: e.target.value,
                                    })
                                  }
                                  placeholder="Sebutkan status..."
                                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                                />
                              )}
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Nama <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                required
                                value={ag.nama}
                                onChange={(e) => updateAnggotaRow(idx, { nama: e.target.value })}
                                placeholder="Nama anggota keluarga"
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Tempat, Tanggal Lahir
                              </label>
                              <input
                                type="text"
                                value={ag.tempat_tanggal_lahir}
                                onChange={(e) =>
                                  updateAnggotaRow(idx, { tempat_tanggal_lahir: e.target.value })
                                }
                                placeholder="Contoh: Mojokerto, 12 Juni 2000"
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Jenis Kelamin <span className="text-red-500">*</span>
                              </label>
                              <select
                                required
                                value={ag.jenis_kelamin}
                                onChange={(e) =>
                                  updateAnggotaRow(idx, { jenis_kelamin: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              >
                                <option value="Laki-laki">Laki-laki</option>
                                <option value="Perempuan">Perempuan</option>
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Status Menikah <span className="text-red-500">*</span>
                              </label>
                              <select
                                required
                                value={ag.status_menikah}
                                onChange={(e) =>
                                  updateAnggotaRow(idx, { status_menikah: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              >
                                {STATUS_MENIKAH_OPTIONS.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Dapuan
                              </label>
                              <select
                                aria-label={`Dapuan Anggota ${idx + 1}`}
                                value={ag.id_dapuan}
                                onChange={(e) =>
                                  updateAnggotaRow(idx, { id_dapuan: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              >
                                <option value="">-- Pilih Dapuan --</option>
                                {dapuanList.map((dp) => (
                                  <option key={dp.id_dapuan} value={String(dp.id_dapuan)}>
                                    {dp.nama}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="mb-1 block text-xs font-medium text-slate-700">
                                Kelompok <span className="text-red-500">*</span>
                              </label>
                              <select
                                required
                                value={ag.id_kelompok}
                                onChange={(e) =>
                                  updateAnggotaRow(idx, { id_kelompok: e.target.value })
                                }
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                              >
                                <option value="">-- Pilih Kelompok --</option>
                                {kelompokList.map((k) => (
                                  <option key={k.id_kelompok} value={String(k.id_kelompok)}>
                                    {k.nama} — {k.nama_desa}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Alihkan Kepala Rumah Tangga */}
      <Modal
        open={Boolean(transferKrt)}
        title={`Alihkan Kepala Rumah Tangga: ${transferKrt?.nama || ''}`}
        onClose={() => setTransferKrt(null)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          {transferError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {transferError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Pilih Pengganti Kepala Rumah Tangga <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={transferPenggantiId}
              onChange={(e) => setTransferPenggantiId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- Pilih Anggota Keluarga --</option>
              {transferMembers.map((m) => (
                <option key={m.id_jamaah} value={String(m.id_jamaah)}>
                  {m.nama} ({m.status_keluarga || 'Anggota'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              Status Kepala Rumah Tangga Lama ({transferKrt?.nama})
            </label>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="transferMode"
                  checked={transferMode === 'demote'}
                  onChange={() => setTransferMode('demote')}
                  className="text-emerald-600 focus:ring-emerald-500"
                />
                <span>Jadikan anggota keluarga dari KRT baru</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="transferMode"
                  checked={transferMode === 'delete'}
                  onChange={() => setTransferMode('delete')}
                  className="text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hapus data KRT lama</span>
              </label>
            </div>
          </div>

          {transferMode === 'demote' && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Status Keluarga KRT Lama <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={transferStatusLama}
                onChange={(e) => setTransferStatusLama(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {PRESET_STATUS_KELUARGA.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
                <option value="Lainnya">Lainnya...</option>
              </select>
              {transferStatusLama === 'Lainnya' && (
                <input
                  type="text"
                  required
                  value={transferStatusCustom}
                  onChange={(e) => setTransferStatusCustom(e.target.value)}
                  placeholder="Sebutkan status keluarga..."
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTransferKrt(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={transferring}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {transferring ? 'Memproses...' : 'Alihkan KRT'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Jamaah"
        message={`Apakah Anda yakin ingin menghapus data jamaah "${deleteTarget?.nama}"?`}
        loading={deleting}
        error={deleteError}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
