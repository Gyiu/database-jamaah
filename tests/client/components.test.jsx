import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Modal from '../../src/components/Modal';
import ConfirmDialog from '../../src/components/ConfirmDialog';
import SearchableSelect from '../../src/components/SearchableSelect';
import SpreadsheetTools from '../../src/components/SpreadsheetTools';
import BackupAllTools from '../../src/components/BackupAllTools';
import Layout from '../../src/components/Layout';
import App from '../../src/App';

describe('UI Components & App', () => {
  describe('Modal', () => {
    it('tidak merender saat open=false dan menutup saat tombol close atau Escape ditekan', () => {
      const onClose = vi.fn();
      const { rerender } = render(
        <Modal open={false} title="Judul Modal" onClose={onClose}>
          Isi
        </Modal>
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      rerender(
        <Modal open={true} title="Judul Modal" onClose={onClose}>
          Isi
        </Modal>
      );
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Judul Modal')).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Tutup'));
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });

  describe('ConfirmDialog', () => {
    it('menampilkan pesan, error opsional, dan memanggil onConfirm/onClose', () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();
      render(
        <ConfirmDialog
          open={true}
          title="Hapus Item"
          message="Yakin hapus?"
          error="Gagal hapus"
          onConfirm={onConfirm}
          onClose={onClose}
        />
      );
      expect(screen.getByText('Yakin hapus?')).toBeInTheDocument();
      expect(screen.getByText('Gagal hapus')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
      expect(onConfirm).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('SearchableSelect', () => {
    it('membuka dropdown, memfilter berdasarkan pencarian, memilih opsi, dan menghapus pilihan', () => {
      const onChange = vi.fn();
      const options = [
        { value: '1', label: 'Ahmad Fauzi', sublabel: 'Barat • Bangsal' },
        { value: '2', label: 'Hendra Wijaya', sublabel: 'Timur • Seduri' },
      ];
      const { rerender } = render(
        <SearchableSelect
          ariaLabel="Pilih KRT"
          options={options}
          value=""
          onChange={onChange}
          placeholder="-- Pilih KRT --"
          searchPlaceholder="Cari KRT..."
        />
      );

      fireEvent.click(screen.getByLabelText('Pilih KRT'));
      fireEvent.change(screen.getByPlaceholderText('Cari KRT...'), {
        target: { value: 'Timur' },
      });
      expect(screen.queryByText('Ahmad Fauzi')).not.toBeInTheDocument();
      expect(screen.getByText('Hendra Wijaya')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Hendra Wijaya'));
      expect(onChange).toHaveBeenCalledWith('2');

      rerender(
        <SearchableSelect
          ariaLabel="Pilih KRT"
          options={options}
          value="2"
          onChange={onChange}
          placeholder="-- Pilih KRT --"
          searchPlaceholder="Cari KRT..."
        />
      );
      fireEvent.click(screen.getByLabelText('Hapus pilihan'));
      expect(onChange).toHaveBeenCalledWith('');
    });
  });

  describe('SpreadsheetTools', () => {
    it('menampilkan menu Export Excel/CSV dan membuka modal Import dengan opsi Upload & Google Sheet', async () => {
      if (!URL.createObjectURL) URL.createObjectURL = vi.fn();
      if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      const onImported = vi.fn();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (String(url).includes('/export')) {
          return {
            ok: true,
            status: 200,
            headers: {
              get: () => 'attachment; filename="data-jamaah.xlsx"',
            },
            blob: async () => new Blob(['xlsx']),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ imported: 3, krtCount: 1, anggotaCount: 2 }),
        };
      });

      render(
        <SpreadsheetTools
          entityLabel="Data Jamaah"
          exportBasePath="/api/jamaah/export"
          templateBasePath="/api/jamaah/template"
          importPath="/api/jamaah/import"
          onImported={onImported}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Export/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Excel (.xlsx)' }));
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/jamaah/export?format=xlsx',
          expect.any(Object)
        );
      });

      fireEvent.click(screen.getByRole('button', { name: 'Import' }));
      expect(screen.getByText('Import Data Jamaah')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Link Google Sheet' }));
      fireEvent.change(
        screen.getByPlaceholderText('https://docs.google.com/spreadsheets/d/...'),
        { target: { value: 'https://docs.google.com/spreadsheets/d/xyz/edit' } }
      );
      fireEvent.click(screen.getByRole('button', { name: 'Mulai Import' }));

      await waitFor(() => {
        expect(screen.getByText('Import berhasil!')).toBeInTheDocument();
        expect(onImported).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('BackupAllTools', () => {
    it('menjalankan Export All dan membuka modal Import All serta memicu event refresh', async () => {
      if (!URL.createObjectURL) URL.createObjectURL = vi.fn();
      if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:all');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      const eventSpy = vi.fn();
      window.addEventListener('dbt:data-imported', eventSpy);

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (String(url).includes('/export-all')) {
          return {
            ok: true,
            status: 200,
            headers: {
              get: () => 'attachment; filename="database-bangsal-timur-all.xlsx"',
            },
            blob: async () => new Blob(['xlsx']),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            mode: 'replace',
            imported: { daerah: 1, desa: 1, kelompok: 1, dapuan: 1, jamaah: 2 },
            skipped: { daerah: 0, desa: 0, kelompok: 0, dapuan: 0 },
          }),
        };
      });

      try {
        render(<BackupAllTools />);

        fireEvent.click(screen.getByRole('button', { name: 'Export All' }));
        await waitFor(() => {
          expect(fetchSpy).toHaveBeenCalledWith('/api/data/export-all', expect.any(Object));
        });

        fireEvent.click(screen.getByRole('button', { name: 'Import All' }));
        expect(
          screen.getByText('Import All Data (Excel / Google Spreadsheet)')
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Link Google Sheet' }));
        fireEvent.change(
          screen.getByPlaceholderText('https://docs.google.com/spreadsheets/d/...'),
          { target: { value: 'https://docs.google.com/spreadsheets/d/all123/edit' } }
        );
        fireEvent.click(screen.getByLabelText(/Timpa \/ Restore Penuh/));
        fireEvent.click(screen.getByRole('button', { name: 'Mulai Import All' }));

        await waitFor(() => {
          expect(screen.getByText('Import All berhasil!')).toBeInTheDocument();
          expect(eventSpy).toHaveBeenCalledTimes(1);
        });
      } finally {
        window.removeEventListener('dbt:data-imported', eventSpy);
      }
    });
  });

  describe('Layout', () => {
    it('menavigasi menu Dashboard, Master submenu, Users, dan Logout', () => {
      const onNavigate = vi.fn();
      const onLogout = vi.fn();
      render(
        <Layout
          activePage="dashboard"
          onNavigate={onNavigate}
          user={{ username: 'admin', role: 'admin' }}
          onLogout={onLogout}
        >
          <div>Konten</div>
        </Layout>
      );

      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Master Jamaah' }));
      expect(onNavigate).toHaveBeenCalledWith('master-jamaah');

      fireEvent.click(screen.getByRole('button', { name: 'Master Dapuan' }));
      expect(onNavigate).toHaveBeenCalledWith('master-dapuan');

      fireEvent.click(screen.getByRole('button', { name: 'Users' }));
      expect(onNavigate).toHaveBeenCalledWith('users');

      // Toggle Master submenu tutup lalu buka
      fireEvent.click(screen.getByRole('button', { name: 'Master' }));
      expect(screen.queryByRole('button', { name: 'Master Desa' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Master' }));
      expect(screen.getByRole('button', { name: 'Master Desa' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
      expect(onLogout).toHaveBeenCalledTimes(1);
    });
  });

  describe('App', () => {
    const dashboardPayload = {
      daerahList: [{ id_daerah: 1, nama: 'Bangsal Timur' }],
      desaList: [],
      kelompokList: [],
      bangsalTimurFound: true,
      appliedFilter: {
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
        id_desa: null,
        id_kelompok: null,
      },
      summary: {
        total_jamaah: 0,
        laki_laki: 0,
        perempuan: 0,
        sudah_menikah: 0,
        belum_menikah: 0,
        duda: 0,
        janda: 0,
        jumlah_kk: 0,
        usia: {
          balita: 0,
          caberawit: 0,
          remaja: 0,
          usia_nikah: 0,
          usia_nikah_belum_menikah: 0,
          gte_4: 0,
          gte_12: 0,
          gte_18: 0,
          tidak_diketahui: 0,
        },
      },
    };

    it('menampilkan LoginPage saat belum login, lalu masuk ke Dashboard setelah login dan bisa pindah halaman', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (url === '/api/auth/login') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({
              token: 'tok-1',
              user: { id_user: 1, username: 'admin', aktif: true, role: 'admin' },
            }),
          };
        }
        if (String(url).startsWith('/api/dashboard')) {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => dashboardPayload,
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => [],
        };
      });

      render(<App />);

      expect(screen.getByText('Silakan masuk untuk melanjutkan')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
      fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

      await waitFor(() => {
        expect(screen.getByText(/Ringkasan Data Jamaah:/)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Master Daerah' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Master Daerah' })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
      expect(screen.getByText('Silakan masuk untuk melanjutkan')).toBeInTheDocument();
    });

    it('memvalidasi token tersimpan melalui /api/auth/me saat mount', async () => {
      localStorage.setItem('dbt_auth_token', 'existing-token');
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (url === '/api/auth/me') {
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({
              user: { id_user: 1, username: 'admin', aktif: true, role: 'admin' },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => dashboardPayload,
        };
      });

      render(<App />);
      await waitFor(() => {
        expect(screen.getByText(/Ringkasan Data Jamaah:/)).toBeInTheDocument();
      });
    });
  });
});
