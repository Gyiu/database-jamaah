# Database Bangsal Timur

Aplikasi web & desktop (`.exe`) untuk pengelolaan data Jamaah, Kelompok, Desa, Daerah, dan Users dengan arsitektur **1 Codebase** yang mendukung **SQLite** (otomatis untuk Desktop `.exe` tanpa instalasi XAMPP/MySQL/phpMyAdmin) dan **MySQL** (untuk deploy ke hosting & domain).

## Login Awal
- **Username:** `admin`
- **Password:** `password`

---

## Struktur Menu & Fitur
1. **Halaman Login** — Autentikasi user aktif dengan password terenkripsi (`scrypt`).
2. **Dashboard** — Halaman dashboard awal (kosong sesuai spesifikasi).
3. **Master**
   - **Master Daerah** (`id_daerah`, `nama`) — Nama daerah harus unik. Tidak dapat dihapus jika masih digunakan oleh desa.
   - **Master Desa** (`id_desa`, `nama`, `id_daerah`) — Dapat ganti nama dan pindah daerah. Nama desa tidak boleh sama dalam 1 daerah yang sama. Tidak dapat dihapus jika masih digunakan oleh kelompok.
   - **Master Kelompok** (`id_kelompok`, `nama`, `id_desa`) — Dapat ganti nama dan pindah desa. Nama kelompok tidak boleh sama dalam 1 desa yang sama. Tidak dapat dihapus jika masih digunakan oleh jamaah.
   - **Master Jamaah** (`id_jamaah`, `nama`, `tempat_tanggal_lahir`, `jenis_kelamin`, `dapuan`, `id_kelompok`) — CRUD lengkap beserta pencarian dan filter wilayah.
4. **Users** — CRUD user (`id_user`, `username`, `password`, `aktif`, `role = admin`).

---

## Menjalankan di Desktop / Lokal (SQLite)

### 1. Mode Development Web (Browser)
```bash
npm run dev
```
Buka `http://localhost:5173`.

### 2. Mode Aplikasi Desktop (Electron)
```bash
npm run build
npm run electron:start
```

### 3. Build Installer Windows (`.exe`)
```bash
npm run electron:build
```
File installer & portable `.exe` akan dihasilkan di folder `release/`.
Saat `.exe` dijalankan di komputer mana pun, database SQLite (`bangsal-timur.db`) otomatis dibuat di folder `AppData` user tanpa perlu menginstall XAMPP, MySQL, atau phpMyAdmin.

---

## Publish ke Hosting & Domain (MySQL)

Tidak perlu mengubah kode aplikasi untuk pindah ke MySQL di server/hosting:
1. Buat database MySQL kosong di hosting Anda (misalnya `database_bangsal_timur`).
2. Salin `.env.example` menjadi `.env` lalu isi konfigurasi MySQL:
   ```env
   DB_TYPE=mysql
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=user_mysql_anda
   DB_PASSWORD=password_mysql_anda
   DB_NAME=database_bangsal_timur
   PORT=3001
   JWT_SECRET=isi-dengan-string-acak-yang-panjang
   ```
3. Build frontend dan jalankan server:
   ```bash
   npm run build
   npm start
   ```
Tabel-tabel MySQL dan akun admin default (`admin` / `password`) akan dibuat otomatis saat server pertama kali dijalankan.
