import { useState } from 'react';
import { Download, FileSpreadsheet, Link2, Upload } from 'lucide-react';
import { apiDownload, apiImportSpreadsheet } from '../api/client';
import Modal from './Modal';

export default function BackupAllTools() {
  const [exporting, setExporting] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [sourceType, setSourceType] = useState('file');
  const [selectedFile, setSelectedFile] = useState(null);
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [mode, setMode] = useState('merge');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState(null);

  const handleExportAll = async () => {
    setErrorBanner('');
    setExporting(true);
    try {
      await apiDownload('/api/data/export-all', 'database-bangsal-timur-all.xlsx');
    } catch (err) {
      setErrorBanner(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleTemplateAll = async () => {
    setImportError('');
    try {
      await apiDownload('/api/data/template-all', 'template-database-bangsal-timur-all.xlsx');
    } catch (err) {
      setImportError(err.message);
    }
  };

  const openImportModal = () => {
    setSourceType('file');
    setSelectedFile(null);
    setGoogleSheetUrl('');
    setMode('merge');
    setImportError('');
    setImportResult(null);
    setImportOpen(true);
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    setImportError('');
    setImportResult(null);

    if (sourceType === 'file' && !selectedFile) {
      setImportError('Silakan pilih file Excel (.xlsx) hasil Export All atau Template All.');
      return;
    }
    if (sourceType === 'google' && !googleSheetUrl.trim()) {
      setImportError('Silakan masukkan link Google Spreadsheet.');
      return;
    }

    setImporting(true);
    try {
      const res = await apiImportSpreadsheet('/api/data/import-all', {
        file: sourceType === 'file' ? selectedFile : null,
        googleSheetUrl: sourceType === 'google' ? googleSheetUrl.trim() : '',
        extraFields: { mode },
      });
      setImportResult(res);
      window.dispatchEvent(new CustomEvent('dbt:data-imported'));
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          onClick={handleExportAll}
          disabled={exporting}
          title="Export seluruh data (Daerah, Desa, Kelompok, Dapuan, Jamaah) ke 1 file Excel"
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{exporting ? 'Exporting...' : 'Export All'}</span>
        </button>

        <button
          type="button"
          onClick={openImportModal}
          title="Import seluruh data (Daerah, Desa, Kelompok, Dapuan, Jamaah) dari Excel / Google Sheet"
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-600 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Import All</span>
        </button>
      </div>

      {errorBanner && (
        <span className="text-xs text-red-600" role="alert">
          {errorBanner}
        </span>
      )}

      <Modal
        open={importOpen}
        title="Import All Data (Excel / Google Spreadsheet)"
        onClose={() => setImportOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-2">
            <p>
              Import sekaligus seluruh sheet (<strong>Daerah</strong>, <strong>Desa</strong>,{' '}
              <strong>Kelompok</strong>, <strong>Dapuan</strong>, dan <strong>Jamaah</strong>)
              dari 1 file <strong>.xlsx</strong> atau link <strong>Google Spreadsheet</strong>.
            </p>
            <button
              type="button"
              onClick={handleTemplateAll}
              className="inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Unduh Template All (.xlsx)</span>
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSourceType('file')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium cursor-pointer ${
                sourceType === 'file'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Upload className="h-4 w-4" />
              <span>Upload File (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceType('google')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium cursor-pointer ${
                sourceType === 'google'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Link2 className="h-4 w-4" />
              <span>Link Google Sheet</span>
            </button>
          </div>

          {sourceType === 'file' ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Pilih File Excel (.xlsx)
              </label>
              <input
                key="import-all-file"
                type="file"
                accept=".xlsx"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Link Google Spreadsheet
              </label>
              <input
                key="import-all-url"
                type="url"
                value={googleSheetUrl}
                onChange={(e) => setGoogleSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Pastikan akses berbagi diset ke &quot;Siapa saja yang memiliki link dapat
                melihat&quot;.
              </p>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="text-xs font-semibold text-slate-800">Mode Import</div>
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="importAllMode"
                checked={mode === 'merge'}
                onChange={() => setMode('merge')}
                className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <strong>Gabung / Tambah (Merge):</strong> Data master yang sudah ada dipertahankan,
                data baru ditambahkan.
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="importAllMode"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
                className="mt-0.5 text-red-600 focus:ring-red-500"
              />
              <span>
                <strong>Timpa / Restore Penuh (Replace):</strong> Menghapus seluruh data Daerah,
                Desa, Kelompok, Dapuan, dan Jamaah lama lalu menggantinya dengan isi file (akun Users
                tetap aman).
              </span>
            </label>
          </div>

          {importError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {importError}
            </div>
          )}

          {importResult && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900 space-y-1">
              <div className="text-sm font-semibold">Import All berhasil!</div>
              <div>
                Masuk: {importResult.imported.daerah} Daerah, {importResult.imported.desa} Desa,{' '}
                {importResult.imported.kelompok} Kelompok, {importResult.imported.dapuan} Dapuan,{' '}
                {importResult.imported.jamaah} Jamaah.
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={importing}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {importing ? 'Mengimport...' : 'Mulai Import All'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
