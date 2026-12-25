import { describe, it, expect, vi } from 'vitest';
import {
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  apiFetch,
  apiDownload,
  apiImportSpreadsheet,
} from '../../src/api/client';

describe('src/api/client.js', () => {
  it('getStoredToken dan setStoredToken menyimpan serta menghapus token di localStorage', () => {
    expect(getStoredToken()).toBeNull();
    setStoredToken('abc.123');
    expect(getStoredToken()).toBe('abc.123');
    setStoredToken(null);
    expect(getStoredToken()).toBeNull();
  });

  it('apiFetch mengirim header Authorization jika token tersedia dan mengembalikan JSON', async () => {
    setStoredToken('token-xyz');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ hello: 'world' }),
    });

    const res = await apiFetch('/api/daerah');
    expect(res).toEqual({ hello: 'world' });
    expect(fetchMock).toHaveBeenCalledWith('/api/daerah', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token-xyz',
      },
    });
  });

  it('apiFetch memanggil unauthorizedHandler saat status 401 (kecuali endpoint login)', async () => {
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Sesi habis' }),
    });

    await expect(apiFetch('/api/daerah')).rejects.toMatchObject({
      message: 'Sesi habis',
      status: 401,
    });
    expect(onUnauth).toHaveBeenCalledTimes(1);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Password salah' }),
    });

    await expect(apiFetch('/api/auth/login', { method: 'POST' })).rejects.toThrow('Password salah');
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it('apiFetch menangani respons error non-JSON dengan pesan fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 502,
      headers: { get: () => 'text/plain' },
    });

    await expect(apiFetch('/api/health')).rejects.toMatchObject({
      message: 'Permintaan gagal (502)',
      status: 502,
    });
  });

  it('apiDownload mengunduh blob dengan nama file dari header Content-Disposition', async () => {
    setStoredToken('tok-dl');
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn();
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (h) =>
          h.toLowerCase() === 'content-disposition'
            ? 'attachment; filename="data-jamaah.xlsx"'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      blob: async () => new Blob(['xlsx-bytes']),
    });

    await apiDownload('/api/jamaah/export?format=xlsx', 'fallback.xlsx');
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-url');
  });

  it('apiImportSpreadsheet mengirim FormData untuk file dan JSON untuk Google Sheet URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ imported: 2 }),
    });

    const fakeFile = new File(['abc'], 'jamaah.xlsx');
    await apiImportSpreadsheet('/api/jamaah/import', {
      file: fakeFile,
      autoCreateMaster: true,
    });
    expect(fetchSpy.mock.calls[0][1].body instanceof FormData).toBe(true);

    await apiImportSpreadsheet('/api/jamaah/import', {
      googleSheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
      autoCreateMaster: false,
    });
    expect(fetchSpy.mock.calls[1][1].body).toBe(
      JSON.stringify({
        googleSheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
        autoCreateMaster: false,
      })
    );
  });
});
