import { useEffect, useState } from 'react';
import {
  Baby,
  Heart,
  HeartHandshake,
  Home,
  RotateCcw,
  Sparkles,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch, subscribeDataImported } from '../api/client';

function StatCard({ title, value, subtitle, icon: Icon, accent = 'emerald' }) {
  const accentMap = {
    emerald: 'bg-emerald-50 text-emerald-700',
    sky: 'bg-sky-50 text-sky-700',
    rose: 'bg-rose-50 text-rose-700',
    indigo: 'bg-indigo-50 text-indigo-700',
    amber: 'bg-amber-50 text-amber-700',
    purple: 'bg-purple-50 text-purple-700',
    slate: 'bg-slate-100 text-slate-700',
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
          {subtitle && <p className="mt-1.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              accentMap[accent] || accentMap.emerald
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedDaerah, setSelectedDaerah] = useState('');
  const [selectedDesa, setSelectedDesa] = useState('');
  const [selectedKelompok, setSelectedKelompok] = useState('');

  const loadDashboard = async (params = {}) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (params.id_daerah) qs.set('id_daerah', params.id_daerah);
      if (params.id_desa) qs.set('id_desa', params.id_desa);
      if (params.id_kelompok) qs.set('id_kelompok', params.id_kelompok);
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiFetch(`/api/dashboard${query}`);
      setData(res);

      setSelectedDaerah(
        res.appliedFilter.id_daerah ? String(res.appliedFilter.id_daerah) : 'all'
      );
      setSelectedDesa(res.appliedFilter.id_desa ? String(res.appliedFilter.id_desa) : '');
      setSelectedKelompok(
        res.appliedFilter.id_kelompok ? String(res.appliedFilter.id_kelompok) : ''
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    return subscribeDataImported(() => loadDashboard());
  }, []);

  const handleDaerahChange = (val) => {
    setSelectedDaerah(val);
    setSelectedDesa('');
    setSelectedKelompok('');
    loadDashboard({ id_daerah: val });
  };

  const handleDesaChange = (val) => {
    setSelectedDesa(val);
    setSelectedKelompok('');
    loadDashboard({ id_daerah: selectedDaerah, id_desa: val });
  };

  const handleKelompokChange = (val) => {
    setSelectedKelompok(val);
    loadDashboard({
      id_daerah: selectedDaerah,
      id_desa: selectedDesa,
      id_kelompok: val,
    });
  };

  const handleResetDefault = () => {
    loadDashboard();
  };

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Ringkasan Data Jamaah:{' '}
            <span className="text-emerald-700">
              {data?.appliedFilter?.nama_daerah || 'Bangsal Timur'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Default filter difokuskan pada daerah Bangsal Timur. Anda dapat mengubah wilayah di
            samping.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter Daerah Dashboard"
            value={selectedDaerah}
            onChange={(e) => handleDaerahChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="all">Semua Daerah</option>
            {(data?.daerahList || []).map((d) => (
              <option key={d.id_daerah} value={String(d.id_daerah)}>
                {d.nama}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Desa Dashboard"
            value={selectedDesa}
            onChange={(e) => handleDesaChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Desa</option>
            {(data?.desaList || []).map((ds) => (
              <option key={ds.id_desa} value={String(ds.id_desa)}>
                {ds.nama}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Kelompok Dashboard"
            value={selectedKelompok}
            onChange={(e) => handleKelompokChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          >
            <option value="">Semua Kelompok</option>
            {(data?.kelompokList || []).map((k) => (
              <option key={k.id_kelompok} value={String(k.id_kelompok)}>
                {k.nama} ({k.nama_desa})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleResetDefault}
            title="Kembali ke filter default Bangsal Timur"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Default</span>
          </button>
        </div>
      </div>

      {data && !data.bangsalTimurFound && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Daerah bernama <strong>Bangsal Timur</strong> belum ditemukan di Master Daerah. Saat ini
          menampilkan statistik dari semua daerah yang tersedia.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat statistik dashboard...
        </div>
      ) : summary ? (
        <>
          {/* Utama: Total, KK, Gender */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Jamaah"
              value={summary.total_jamaah}
              subtitle="Seluruh jamaah sesuai filter"
              icon={Users}
              accent="emerald"
            />
            <StatCard
              title="Jumlah KK"
              value={summary.jumlah_kk}
              subtitle="Kepala Rumah Tangga (KK)"
              icon={Home}
              accent="indigo"
            />
            <StatCard
              title="Laki-laki"
              value={summary.laki_laki}
              subtitle="Jamaah berjenis kelamin laki-laki"
              icon={User}
              accent="sky"
            />
            <StatCard
              title="Perempuan"
              value={summary.perempuan}
              subtitle="Jamaah berjenis kelamin perempuan"
              icon={UserCheck}
              accent="rose"
            />
          </div>

          {/* Status Menikah */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-800">Status Pernikahan</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                title="Sudah Menikah"
                value={summary.sudah_menikah}
                subtitle="Status menikah: Menikah"
                icon={Heart}
                accent="emerald"
              />
              <StatCard
                title="Belum Menikah"
                value={summary.belum_menikah}
                subtitle="Status menikah: Belum"
                icon={Sparkles}
                accent="slate"
              />
              <StatCard
                title="Duda / Janda"
                value={summary.duda + summary.janda}
                subtitle={`Duda: ${summary.duda} • Janda: ${summary.janda}`}
                icon={HeartHandshake}
                accent="purple"
              />
            </div>
          </div>

          {/* Kelompok Usia */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">
                Kelompok Usia (Berdasarkan Tempat, Tanggal Lahir)
              </h3>
              <span className="text-xs text-slate-500">
                Usia &lt; 4 th: {summary.usia.balita} • TTL belum terbaca:{' '}
                {summary.usia.tidak_diketahui}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <StatCard
                title="Usia Caberawit (≥ 4 Tahun)"
                value={summary.usia.caberawit}
                subtitle={`Rentang 4–11 tahun • Total ≥ 4 th: ${summary.usia.gte_4}`}
                icon={Baby}
                accent="amber"
              />
              <StatCard
                title="Usia Remaja (≥ 12 Tahun)"
                value={summary.usia.remaja}
                subtitle={`Rentang 12–17 tahun • Total ≥ 12 th: ${summary.usia.gte_12}`}
                icon={Users}
                accent="sky"
              />
              <StatCard
                title="Usia Nikah (≥ 18 Tahun)"
                value={summary.usia.usia_nikah}
                subtitle={`Status belum menikah ≥ 18 th (dari ${summary.usia.gte_18} total ≥ 18 th)`}
                icon={Heart}
                accent="rose"
              />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
