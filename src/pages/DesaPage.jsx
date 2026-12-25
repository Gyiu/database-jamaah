import { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch, subscribeDataImported } from '../api/client';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import SpreadsheetTools from '../components/SpreadsheetTools';

export default function DesaPage() {
  const [rows, setRows] = useState([]);
  const [daerahList, setDaerahList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterDaerah, setFilterDaerah] = useState('');
  const [pageError, setPageError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [nama, setNama] = useState('');
  const [idDaerah, setIdDaerah] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setPageError('');
    try {
      const [desaData, daerahData] = await Promise.all([
        apiFetch('/api/desa'),
        apiFetch('/api/daerah'),
      ]);
      setRows(desaData);
      setDaerahList(daerahData);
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

  const openCreate = () => {
    setEditing(null);
    setNama('');
    setIdDaerah(daerahList[0]?.id_daerah ? String(daerahList[0].id_daerah) : '');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setNama(row.nama);
    setIdDaerah(String(row.id_daerah));
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = { nama, id_daerah: Number(idDaerah) };
      if (editing) {
        await apiFetch(`/api/desa/${editing.id_desa}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/desa', {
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
      await apiFetch(`/api/desa/${deleteTarget.id_desa}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const filtered = rows.filter((r) => {
    const matchSearch =
      r.nama.toLowerCase().includes(search.trim().toLowerCase()) ||
      r.nama_daerah.toLowerCase().includes(search.trim().toLowerCase());
    const matchDaerah = !filterDaerah || String(r.id_daerah) === filterDaerah;
    return matchSearch && matchDaerah;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari desa atau daerah..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <select
            value={filterDaerah}
            onChange={(e) => setFilterDaerah(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Daerah</option>
            {daerahList.map((d) => (
              <option key={d.id_daerah} value={String(d.id_daerah)}>
                {d.nama}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SpreadsheetTools
            entityLabel="Master Desa"
            exportBasePath="/api/desa/export"
            templateBasePath="/api/desa/template"
            importPath="/api/desa/import"
            exportQueryString={filterDaerah ? `id_daerah=${filterDaerah}` : ''}
            onImported={loadData}
            onError={setPageError}
          />
          <button
            type="button"
            onClick={openCreate}
            disabled={daerahList.length === 0}
            title={daerahList.length === 0 ? 'Tambahkan Master Daerah terlebih dahulu' : ''}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Desa</span>
          </button>
        </div>
      </div>

      {!loading && daerahList.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Belum ada data Daerah. Silakan tambahkan data pada menu <strong>Master Daerah</strong> terlebih dahulu.
        </div>
      )}

      {pageError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {pageError}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-4 py-3 w-24">ID Desa</th>
                <th className="px-4 py-3">Nama Desa</th>
                <th className="px-4 py-3">Daerah</th>
                <th className="px-4 py-3 w-40">Jumlah Kelompok</th>
                <th className="px-4 py-3 w-32 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Memuat data desa...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data desa.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const inUse = row.jumlah_kelompok > 0;
                  return (
                    <tr key={row.id_desa} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{row.id_desa}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.nama}</td>
                      <td className="px-4 py-3 text-slate-700">{row.nama_daerah}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            inUse
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.jumlah_kelompok} kelompok
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            title="Edit Desa"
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
                            disabled={inUse}
                            title={
                              inUse
                                ? `Tidak boleh dihapus: masih digunakan oleh ${row.jumlah_kelompok} kelompok`
                                : 'Hapus Desa'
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

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Desa' : 'Tambah Desa'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Daerah <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={idDaerah}
              onChange={(e) => setIdDaerah(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="">-- Pilih Daerah --</option>
              {daerahList.map((d) => (
                <option key={d.id_daerah} value={String(d.id_daerah)}>
                  {d.nama}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Nama Desa <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Contoh: Bangsal"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Desa"
        message={`Apakah Anda yakin ingin menghapus desa "${deleteTarget?.nama}"?`}
        loading={deleting}
        error={deleteError}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
