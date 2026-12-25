import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import LoginPage from '../../src/pages/LoginPage';
import DashboardPage from '../../src/pages/DashboardPage';
import DaerahPage from '../../src/pages/DaerahPage';
import DesaPage from '../../src/pages/DesaPage';
import KelompokPage from '../../src/pages/KelompokPage';
import DapuanPage from '../../src/pages/DapuanPage';
import JamaahPage from '../../src/pages/JamaahPage';
import UsersPage from '../../src/pages/UsersPage';

function mockJsonResponse(data, { ok = true, status = 200 } = {}) {
  return Promise.resolve({
    ok,
    status,
    headers: { get: () => 'application/json' },
    json: async () => data,
  });
}

describe('Pages Unit Tests', () => {
  it('LoginPage: toggle lihat password, tampilkan error saat gagal, dan panggil onLoginSuccess saat sukses', async () => {
    const onLoginSuccess = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockReturnValueOnce(
      mockJsonResponse({ error: 'Username atau password salah.' }, { ok: false, status: 401 })
    );

    render(<LoginPage onLoginSuccess={onLoginSuccess} />);

    const passInput = screen.getByLabelText('Password');
    expect(passInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByLabelText('Lihat password'));
    expect(passInput).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(passInput, { target: { value: 'salah' } });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

    await waitFor(() => {
      expect(screen.getByText('Username atau password salah.')).toBeInTheDocument();
    });

    fetchSpy.mockReturnValueOnce(
      mockJsonResponse({
        token: 'tok-ok',
        user: { id_user: 1, username: 'admin', aktif: true, role: 'admin' },
      })
    );
    fireEvent.change(passInput, { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

    await waitFor(() => {
      expect(onLoginSuccess).toHaveBeenCalledWith('tok-ok', {
        id_user: 1,
        username: 'admin',
        aktif: true,
        role: 'admin',
      });
    });
  });

  it('DashboardPage: menampilkan statistik Bangsal Timur sebagai default filter dan mendukung ubah filter', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('id_daerah=all')) {
        return mockJsonResponse({
          daerahList: [
            { id_daerah: 1, nama: 'Bangsal Timur' },
            { id_daerah: 2, nama: 'Mojosari' },
          ],
          desaList: [],
          kelompokList: [],
          bangsalTimurFound: true,
          appliedFilter: {
            id_daerah: null,
            nama_daerah: 'Semua Daerah',
            id_desa: null,
            id_kelompok: null,
          },
          summary: {
            total_jamaah: 25,
            laki_laki: 13,
            perempuan: 12,
            sudah_menikah: 10,
            belum_menikah: 13,
            duda: 1,
            janda: 1,
            jumlah_kk: 9,
            usia: {
              balita: 2,
              caberawit: 5,
              remaja: 6,
              usia_nikah: 12,
              usia_nikah_belum_menikah: 3,
              gte_4: 23,
              gte_12: 18,
              gte_18: 12,
              tidak_diketahui: 0,
            },
          },
        });
      }

      return mockJsonResponse({
        daerahList: [
          { id_daerah: 1, nama: 'Bangsal Timur' },
          { id_daerah: 2, nama: 'Mojosari' },
        ],
        desaList: [{ id_desa: 1, nama: 'Bangsal', id_daerah: 1 }],
        kelompokList: [{ id_kelompok: 1, nama: 'Barat', id_desa: 1, nama_desa: 'Bangsal' }],
        bangsalTimurFound: true,
        appliedFilter: {
          id_daerah: 1,
          nama_daerah: 'Bangsal Timur',
          id_desa: null,
          id_kelompok: null,
        },
        summary: {
          total_jamaah: 15,
          laki_laki: 8,
          perempuan: 7,
          sudah_menikah: 6,
          belum_menikah: 8,
          duda: 0,
          janda: 1,
          jumlah_kk: 5,
          usia: {
            balita: 1,
            caberawit: 3,
            remaja: 4,
            usia_nikah: 7,
            usia_nikah_belum_menikah: 2,
            gte_4: 14,
            gte_12: 11,
            gte_18: 7,
            tidak_diketahui: 0,
          },
        },
      });
    });

    render(<DashboardPage />);

    await waitFor(() => {
      expect(screen.getByText('Total Jamaah')).toBeInTheDocument();
      expect(screen.getByText('15')).toBeInTheDocument();
      expect(screen.getByText('Jumlah KK')).toBeInTheDocument();
      expect(screen.getByText('Usia Caberawit (≥ 4 Tahun)')).toBeInTheDocument();
      expect(screen.getByText('Usia Remaja (≥ 12 Tahun)')).toBeInTheDocument();
      expect(screen.getByText('Usia Nikah (≥ 18 Tahun)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Filter Daerah Dashboard'), {
      target: { value: 'all' },
    });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/dashboard?id_daerah=all', expect.any(Object));
      expect(screen.getByText('25')).toBeInTheDocument();
    });
  });

  it('DapuanPage: menampilkan daftar dapuan, menonaktifkan hapus jika dipakai jamaah, dan tambah dapuan', async () => {
    const dapuanRows = [
      { id_dapuan: 1, nama: 'Ketua', jumlah_jamaah: 2 },
      { id_dapuan: 2, nama: 'Sekretaris', jumlah_jamaah: 0 },
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/dapuan' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(dapuanRows);
      }
      if (url === '/api/dapuan' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = { id_dapuan: 3, nama: body.nama, jumlah_jamaah: 0 };
        dapuanRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({ success: true });
    });

    render(<DapuanPage />);

    await waitFor(() => {
      expect(screen.getByText('Ketua')).toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByTitle(/Hapus|Tidak boleh dihapus/);
    expect(deleteButtons[0]).toBeDisabled();
    expect(deleteButtons[1]).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Dapuan' }));
    fireEvent.change(screen.getByPlaceholderText('Contoh: Ketua / Pengurus / Mubaligh'), {
      target: { value: 'Mubaligh' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(screen.getByText('Mubaligh')).toBeInTheDocument();
    });
  });

  it('DaerahPage: menampilkan data, menonaktifkan hapus jika dipakai desa, serta tambah & edit daerah', async () => {
    const daerahRows = [
      { id_daerah: 1, nama: 'Bangsal Timur', jumlah_desa: 2 },
      { id_daerah: 2, nama: 'Mojosari', jumlah_desa: 0 },
    ];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/daerah' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(daerahRows);
      }
      if (url === '/api/daerah' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = { id_daerah: 3, nama: body.nama, jumlah_desa: 0 };
        daerahRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({ success: true });
    });

    render(<DaerahPage />);

    await waitFor(() => {
      expect(screen.getByText('Bangsal Timur')).toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByTitle(/Hapus|Tidak boleh dihapus/);
    expect(deleteButtons[0]).toBeDisabled();
    expect(deleteButtons[1]).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Daerah' }));
    fireEvent.change(screen.getByPlaceholderText('Contoh: Bangsal Timur'), {
      target: { value: 'Trowulan' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/daerah',
        expect.objectContaining({ method: 'POST' })
      );
      expect(screen.getByText('Trowulan')).toBeInTheDocument();
    });
  });

  it('DesaPage: menampilkan data desa, filter daerah, dan tambah desa', async () => {
    const desaRows = [
      { id_desa: 1, nama: 'Bangsal', id_daerah: 1, nama_daerah: 'Bangsal Timur', jumlah_kelompok: 1 },
      { id_desa: 2, nama: 'Seduri', id_daerah: 2, nama_daerah: 'Mojosari', jumlah_kelompok: 0 },
    ];
    const daerahRows = [
      { id_daerah: 1, nama: 'Bangsal Timur', jumlah_desa: 1 },
      { id_daerah: 2, nama: 'Mojosari', jumlah_desa: 1 },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/desa' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(desaRows);
      }
      if (url === '/api/daerah') {
        return mockJsonResponse(daerahRows);
      }
      if (url === '/api/desa' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = {
          id_desa: 3,
          nama: body.nama,
          id_daerah: body.id_daerah,
          nama_daerah: 'Bangsal Timur',
          jumlah_kelompok: 0,
        };
        desaRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({});
    });

    render(<DesaPage />);

    await waitFor(() => {
      expect(screen.getByText('Bangsal')).toBeInTheDocument();
      expect(screen.getByText('Seduri')).toBeInTheDocument();
    });

    // Filter by daerah
    fireEvent.change(screen.getByDisplayValue('Semua Daerah'), { target: { value: '1' } });
    expect(screen.getByText('Bangsal')).toBeInTheDocument();
    expect(screen.queryByText('Seduri')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Desa' }));
    fireEvent.change(screen.getByPlaceholderText('Contoh: Bangsal'), {
      target: { value: 'Ngingas' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(screen.getByText('Ngingas')).toBeInTheDocument();
    });
  });

  it('KelompokPage: menampilkan data kelompok, menonaktifkan hapus jika dipakai jamaah, dan tambah kelompok', async () => {
    const kelompokRows = [
      {
        id_kelompok: 1,
        nama: 'Kelompok Barat',
        id_desa: 1,
        nama_desa: 'Bangsal',
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
        jumlah_jamaah: 3,
      },
    ];
    const desaRows = [
      { id_desa: 1, nama: 'Bangsal', id_daerah: 1, nama_daerah: 'Bangsal Timur', jumlah_kelompok: 1 },
    ];
    const daerahRows = [{ id_daerah: 1, nama: 'Bangsal Timur', jumlah_desa: 1 }];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/kelompok' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(kelompokRows);
      }
      if (url === '/api/desa') return mockJsonResponse(desaRows);
      if (url === '/api/daerah') return mockJsonResponse(daerahRows);
      if (url === '/api/kelompok' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = {
          id_kelompok: 2,
          nama: body.nama,
          id_desa: body.id_desa,
          nama_desa: 'Bangsal',
          id_daerah: 1,
          nama_daerah: 'Bangsal Timur',
          jumlah_jamaah: 0,
        };
        kelompokRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({});
    });

    render(<KelompokPage />);

    await waitFor(() => {
      expect(screen.getByText('Kelompok Barat')).toBeInTheDocument();
    });

    expect(screen.getByTitle(/Tidak boleh dihapus/)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Kelompok' }));
    fireEvent.change(screen.getByPlaceholderText('Contoh: Kelompok Barat'), {
      target: { value: 'Kelompok Timur' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(screen.getByText('Kelompok Timur')).toBeInTheDocument();
    });
  });

  it('JamaahPage: menampilkan status menikah, pilihan KRT/non-KRT, form anggota keluarga, serta tambah dan filter jamaah', async () => {
    const jamaahRows = [
      {
        id_jamaah: '0101012612140001',
        nama: 'Ahmad Fauzi',
        tempat_tanggal_lahir: 'Mojokerto, 10 Mei 1995',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        is_kepala_rumah_tangga: true,
        id_kepala_rumah_tangga: null,
        status_keluarga: null,
        nama_kepala_rumah_tangga: null,
        jumlah_anggota: 0,
        dapuan: 'Ketua',
        id_kelompok: 1,
        nama_kelompok: 'Kelompok Barat',
        id_desa: 1,
        nama_desa: 'Bangsal',
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
      },
    ];
    const kelompokRows = [
      {
        id_kelompok: 1,
        nama: 'Kelompok Barat',
        id_desa: 1,
        nama_desa: 'Bangsal',
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
        jumlah_jamaah: 1,
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/jamaah' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(jamaahRows);
      }
      if (url === '/api/kelompok') return mockJsonResponse(kelompokRows);
      if (url === '/api/desa') {
        return mockJsonResponse([
          { id_desa: 1, nama: 'Bangsal', id_daerah: 1, nama_daerah: 'Bangsal Timur' },
        ]);
      }
      if (url === '/api/daerah') {
        return mockJsonResponse([{ id_daerah: 1, nama: 'Bangsal Timur' }]);
      }
      if (url === '/api/dapuan') {
        return mockJsonResponse([
          { id_dapuan: 1, nama: 'Ketua', jumlah_jamaah: 1 },
          { id_dapuan: 2, nama: 'Anggota', jumlah_jamaah: 0 },
        ]);
      }
      if (url === '/api/jamaah' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = {
          id_jamaah: '0101012612140002',
          ...body,
          dapuan: body.id_dapuan === 1 ? 'Ketua' : body.id_dapuan === 2 ? 'Anggota' : '',
          nama_kepala_rumah_tangga: body.is_kepala_rumah_tangga ? null : 'Ahmad Fauzi',
          jumlah_anggota: body.anggota_keluarga?.length || 0,
          nama_kelompok: 'Kelompok Barat',
          id_desa: 1,
          nama_desa: 'Bangsal',
          id_daerah: 1,
          nama_daerah: 'Bangsal Timur',
        };
        jamaahRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({ success: true });
    });

    render(<JamaahPage />);

    await waitFor(() => {
      expect(screen.getByText('Ahmad Fauzi')).toBeInTheDocument();
    });

    // Buka form Tambah Jamaah -> pilih Bukan Kepala Rumah Tangga -> muncul SearchableSelect KRT & auto-default Status Keluarga
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Jamaah' }));
    expect(screen.getByText('Form Anggota Keluarga')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Tidak (Anggota Keluarga)'));
    expect(screen.getByLabelText('Pilih Kepala Rumah Tangga')).toBeInTheDocument();

    // Kembali ke Ya, Kepala Rumah Tangga -> tambah 1 anggota keluarga (default Istri = Perempuan + Menikah)
    fireEvent.click(screen.getByLabelText('Ya, Kepala Rumah Tangga'));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Anggota Keluarga' }));
    expect(screen.getByText(/Anggota Keluarga #1/)).toBeInTheDocument();

    // Tombol samakan kelompok dengan KRT muncul saat ada anggota
    expect(screen.getByRole('button', { name: 'Samakan Kelompok dengan KRT' })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Masukkan nama lengkap jamaah'), {
      target: { value: 'Bapak Hasan' },
    });
    fireEvent.change(screen.getByLabelText('Dapuan'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nama anggota keluarga'), {
      target: { value: 'Ibu Fatimah' },
    });
    fireEvent.change(screen.getByLabelText('Dapuan Anggota 1'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(screen.getByText('Bapak Hasan')).toBeInTheDocument();
    });

    // Search filter
    fireEvent.change(screen.getByPlaceholderText('Cari nama, TTL, dapuan...'), {
      target: { value: 'Hasan' },
    });
    expect(screen.getByText('Bapak Hasan')).toBeInTheDocument();
    expect(screen.queryByText('Ahmad Fauzi')).not.toBeInTheDocument();
  });

  it('JamaahPage: mendukung hapus anggota di modal Edit KRT serta modal Alihkan Kepala Rumah Tangga', async () => {
    const jamaahRows = [
      {
        id_jamaah: '0101012612140001',
        nama: 'Bapak Budi',
        tempat_tanggal_lahir: '',
        jenis_kelamin: 'Laki-laki',
        status_menikah: 'Menikah',
        is_kepala_rumah_tangga: true,
        id_kepala_rumah_tangga: null,
        status_keluarga: null,
        nama_kepala_rumah_tangga: null,
        jumlah_anggota: 1,
        dapuan: '',
        id_kelompok: 1,
        nama_kelompok: 'Kelompok Barat',
        id_desa: 1,
        nama_desa: 'Bangsal',
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
      },
      {
        id_jamaah: '0101012612140002',
        nama: 'Ibu Ani',
        tempat_tanggal_lahir: '',
        jenis_kelamin: 'Perempuan',
        status_menikah: 'Menikah',
        is_kepala_rumah_tangga: false,
        id_kepala_rumah_tangga: '0101012612140001',
        status_keluarga: 'Istri',
        nama_kepala_rumah_tangga: 'Bapak Budi',
        jumlah_anggota: 0,
        dapuan: '',
        id_kelompok: 1,
        nama_kelompok: 'Kelompok Barat',
        id_desa: 1,
        nama_desa: 'Bangsal',
        id_daerah: 1,
        nama_daerah: 'Bangsal Timur',
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/jamaah' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(jamaahRows);
      }
      if (url === '/api/jamaah/0101012612140001' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse({ ...jamaahRows[0], anggota_keluarga: [jamaahRows[1]] });
      }
      if (url === '/api/jamaah/0101012612140001/transfer-krt' && opts?.method === 'POST') {
        return mockJsonResponse({ ...jamaahRows[1], is_kepala_rumah_tangga: true });
      }
      if (url === '/api/kelompok') {
        return mockJsonResponse([
          {
            id_kelompok: 1,
            nama: 'Kelompok Barat',
            id_desa: 1,
            nama_desa: 'Bangsal',
            id_daerah: 1,
            nama_daerah: 'Bangsal Timur',
            jumlah_jamaah: 2,
          },
        ]);
      }
      if (url === '/api/desa') {
        return mockJsonResponse([
          { id_desa: 1, nama: 'Bangsal', id_daerah: 1, nama_daerah: 'Bangsal Timur' },
        ]);
      }
      if (url === '/api/daerah') {
        return mockJsonResponse([{ id_daerah: 1, nama: 'Bangsal Timur' }]);
      }
      if (url === '/api/dapuan') {
        return mockJsonResponse([{ id_dapuan: 1, nama: 'Ketua', jumlah_jamaah: 0 }]);
      }
      return mockJsonResponse({ success: true });
    });

    render(<JamaahPage />);

    await waitFor(() => {
      expect(screen.getByText('Bapak Budi')).toBeInTheDocument();
      expect(screen.getByText('Ibu Ani')).toBeInTheDocument();
    });

    // Collapsible/expandable per family group (individual & semua grup)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan anggota keluarga Bapak Budi' }));
    expect(screen.queryByText('Ibu Ani')).not.toBeInTheDocument();
    expect(screen.getByText('1 anggota keluarga (1 disembunyikan)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan anggota keluarga Bapak Budi' }));
    expect(screen.getByText('Ibu Ani')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tutup Semua Keluarga' }));
    expect(screen.queryByText('Ibu Ani')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Buka Semua Keluarga' }));
    expect(screen.getByText('Ibu Ani')).toBeInTheDocument();

    // Edit KRT -> hapus anggota tersimpan -> bisa Batalkan
    const editButtons = screen.getAllByTitle('Edit Jamaah');
    fireEvent.click(editButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Hapus Anggota' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Anggota' }));
    expect(screen.getByText(/akan dihapus saat Simpan/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Batalkan' }));
    expect(screen.getByRole('button', { name: 'Hapus Anggota' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));

    // Alihkan Kepala Rumah Tangga
    fireEvent.click(screen.getByTitle('Alihkan Kepala Rumah Tangga'));
    await waitFor(() => {
      expect(screen.getByText('Ibu Ani (Istri)')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Alihkan KRT' }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/jamaah/0101012612140001/transfer-krt',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"id_pengganti":"0101012612140002"'),
        })
      );
    });
  });

  it('UsersPage: menampilkan daftar user, mencegah hapus diri sendiri, dan tambah/edit user', async () => {
    const userRows = [
      { id_user: 1, username: 'admin', aktif: true, role: 'admin' },
      { id_user: 2, username: 'petugas', aktif: false, role: 'admin' },
    ];
    const onUserUpdated = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      if (url === '/api/users' && (!opts?.method || opts.method === 'GET')) {
        return mockJsonResponse(userRows);
      }
      if (url === '/api/users' && opts?.method === 'POST') {
        const body = JSON.parse(opts.body);
        const created = {
          id_user: 3,
          username: body.username,
          aktif: body.aktif,
          role: 'admin',
        };
        userRows.push(created);
        return mockJsonResponse(created, { status: 201 });
      }
      return mockJsonResponse({});
    });

    render(
      <UsersPage
        currentUser={{ id_user: 1, username: 'admin', aktif: true, role: 'admin' }}
        onUserUpdated={onUserUpdated}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('petugas')).toBeInTheDocument();
      expect(screen.getByText('Tidak Aktif')).toBeInTheDocument();
    });

    expect(screen.getByTitle('Tidak dapat menghapus akun yang sedang digunakan')).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah User' }));
    fireEvent.change(screen.getByPlaceholderText('Minimal 3 karakter tanpa spasi'), {
      target: { value: 'operator2' },
    });
    fireEvent.change(screen.getByPlaceholderText('Minimal 4 karakter'), {
      target: { value: 'pass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(screen.getByText('operator2')).toBeInTheDocument();
    });
  });
});
