# Panduan mengaktifkan fitur baru (Desember 2026)

Fitur yang **langsung jalan** setelah aplikasi di-deploy (tanpa langkah di bawah):
aplikasi lebih ringan, data tampil seketika dari salinan di perangkat, ganti password sendiri
(Pengaturan → Akun saya), kartu QR di profil karyawan, absensi tanpa sinyal, Matriks Kompetensi
untuk Admin.

Fitur yang **perlu langkah di Supabase** ada di bawah. Kerjakan berurutan.

---

## 1. Persetujuan berjenjang + izin Matriks Kompetensi

1. Buka Supabase → **SQL Editor** → New query.
2. Salin seluruh isi `supabase/migrations/20261214_fitur_baru.sql`, lalu **Run**.
3. Selesai. Menu **Persetujuan** muncul untuk Editor, HR, dan Admin. Akun yang sudah punya akses
   menu Kompetensi otomatis bisa melihat/mengubah Matriks Kompetensi.

Alur persetujuan: Editor/HR/Admin mengajukan → HR menyetujui tahap 1 → Admin menyetujui tahap 2.
Admin yang menyetujui di tahap 1 langsung menyelesaikan kedua tahap. Pengaju tidak bisa
menyetujui pengajuannya sendiri (kecuali Admin).

## 2. Admin mengatur ulang password pengguna lain

Butuh Supabase CLI (`npm i -g supabase`, lalu `supabase login`). Dari folder proyek:

```bash
supabase functions deploy admin-reset-password --project-ref kjbsmftecmltintlcfgc
```

Tidak perlu secret baru. Setelah itu tombol gembok di Pengaturan → Akun pengguna berfungsi.

## 3. Backup otomatis mingguan ke Google Drive

Memakai kredensial Google yang **sudah ada** (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
GOOGLE_REFRESH_TOKEN, yang juga dipakai upload foto). Backup masuk ke folder
**"Backup REP Dashboard"** di Drive yang sama.

1. Buat satu kata rahasia acak yang panjang (mis. dari pengelola password), sebut saja `RAHASIA`.
2. Supabase → **Edge Functions → Secrets** → tambah `BACKUP_SECRET` = `RAHASIA`.
3. Deploy fungsinya (tanpa cek JWT, karena dipanggil oleh jadwal; fungsi memeriksa rahasia/akun Admin sendiri):
   ```bash
   supabase functions deploy backup-drive --project-ref kjbsmftecmltintlcfgc --no-verify-jwt
   ```
4. Uji dulu dari aplikasi: login Admin → Pengaturan → Unduh Data → **Backup ke Drive sekarang**.
   Cek file `REP_Backup_Otomatis_....xlsx` dan `.json` muncul di Drive.
5. Buka `supabase/migrations/20261214_backup_drive.sql`, ganti `GANTI_DENGAN_BACKUP_SECRET`
   dengan `RAHASIA` **di SQL Editor saja** (jangan simpan ke file/commit), lalu **Run**.

Jadwal: setiap Minggu 19:00 UTC = **Senin 03:00 WITA**. 12 backup terakhir disimpan; yang lebih lama
dihapus otomatis (hanya file buatan fungsi ini). Cek riwayat:

```sql
select waktu, tabel, data_baru from public.audit_log
where tabel in ('backup_drive', 'backup_drive_gagal') order by waktu desc limit 5;
```

---

## Catatan keamanan

- Salinan data di perangkat (untuk tampil cepat & offline) **dihapus saat pengguna menekan Keluar**.
  Di komputer bersama, biasakan keluar setelah selesai.
- Isian absensi yang belum terkirim disimpan di perangkat sampai ada sinyal. Aplikasi memperingatkan
  bila pengguna mencoba keluar sebelum isian itu terkirim.
- Kartu QR hanya berisi alamat aplikasi + AMODI/NRP. Yang memindai tetap harus login dan punya akses
  Data Karyawan untuk melihat profil.
