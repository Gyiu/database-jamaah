import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, Link2, Upload } from 'lucide-react';
import { apiDownload, apiImportSpreadsheet } from '../api/client';
import Modal from './Modal';

export default function SpreadsheetTools({
  entityLabel,
  exportBasePath,
  templateBasePath,
  importPath,
  exportQueryString = '',
  showAutoCreateMaster = true,
  onImported,
  onError,
}) {
  const [exportOpen, setExportOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const dropdownRef = useRef(null);

  const [importOpen, setImportOpen] = useState(false);
  const [sourceType, setSourceType] = useState('file');
  const [selectedFile, setSelectedFile] = useState(null);
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [autoCreateMaster, setAutoCreateMaster] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [exportOpen]);

  const handleDownload = async (basePath, format, fallbackPrefix) => {
    setExportOpen(false);
    setDownloading(true);
    try {
      const sep = basePath.includes('?') ? '&' : '?';
      const queryPart = exportQueryString ? `&${exportQueryString}` : '';
      await apiDownload(
        `${basePath}${sep}format=${format}${queryPart}`,
        `${fallbackPrefix}.${format}`
      );
    } catch (err) {
      if (onError) onError(err.message);
    } finally {
      setDownloading(false);
    }
  };

  const openImportModal = () => {
    setSourceType('file');
    setSelectedFile(null);
    setGoogleSheetUrl('');
    setAutoCreateMaster(true);
    setImportError('');
    setImportResult(null);
    setImportOpen(true);
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    setImportError('');
    setImportResult(null);

    if (sourceType === 'file' && !selectedFile) {
      setImportError('Silakan pilih file Excel (.xlsx) atau CSV (.csv) terlebih dahulu.');
      return;
    }
    if (sourceType === 'google' && !googleSheetUrl.trim()) {
      setImportError('Silakan masukkan link Google Spreadsheet.');
      return;
    }

    setImporting(true);
    try {
      const res = await apiImportSpreadsheet(importPath, {
        file: sourceType === 'file' ? selectedFile : null,
        googleSheetUrl: sourceType === 'google' ? googleSheetUrl.trim() : '',
        autoCreateMaster,
      });
      setImportResult(res);
      if (onImported) {
        await onImported(res);
      }
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div className="inline-flex items-center gap-2">
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            disabled={downloading}
            onClick={() => setExportOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>{downloading ? 'Mengunduh...' : 'Export'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 z-40 mt-1 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              <button
                type="button"
                onClick={() => handleDownload(exportBasePath, 'xlsx', `export-${entityLabel}`)}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                <span>Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload(exportBasePath, 'csv', `export-${entityLabel}`)}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4 text-sky-600" />
                <span>CSV / Google Sheets (.csv)</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={openImportModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <Upload className="h-4 w-4 text-indigo-600" />
          <span>Import</span>
        </button>
      </div>

      <Modal
        open={importOpen}
        title={`Import ${entityLabel}`}
        onClose={() => setImportOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-2">
            <p>
              Mendukung file <strong>Microsoft Excel (.xlsx)</strong>, <strong>CSV (.csv)</strong>,
              atau langsung dari <strong>Google Spreadsheet</strong>.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-700">Unduh Template:</span>
              <button
                type="button"
                onClick={() => handleDownload(templateBasePath, 'xlsx', `template-${entityLabel}`)}
                className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
              >
                Template Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => handleDownload(templateBasePath, 'csv', `template-${entityLabel}`)}
                className="rounded border border-sky-300 bg-white px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 cursor-pointer"
              >
                Template CSV (.csv)
              </button>
            </div>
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
              <span>Upload File (.xlsx / .csv)</span>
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
                Pilih File Spreadsheet
              </label>
              <input
                key="spreadsheet-file-input"
                type="file"
                accept=".xlsx,.csv"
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
                key="spreadsheet-url-input"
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

          {showAutoCreateMaster && (
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCreateMaster}
                onChange={(e) => setAutoCreateMaster(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs leading-relaxed">
                <strong>Buat otomatis Master Wilayah</strong> (Daerah / Desa / Kelompok) jika nama
                wilayah pada spreadsheet belum terdaftar.
              </span>
            </label>
          )}

          {importError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {importError}
            </div>
          )}

          {importResult && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 space-y-1">
              <div className="font-semibold">Import berhasil!</div>
              <div className="text-xs">
                {importResult.imported} data baru diimport
                {importResult.skipped ? `, ${importResult.skipped} duplikat dilewati` : ''}.
                {importResult.krtCount !== undefined &&
                  ` (${importResult.krtCount} KRT, ${importResult.anggotaCount} Anggota Keluarga)`}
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
              {importing ? 'Mengimport...' : 'Mulai Import'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
