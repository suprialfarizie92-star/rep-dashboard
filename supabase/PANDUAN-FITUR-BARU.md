# Panduan mengaktifkan fitur baru (Desember 2026)

Fitur yang **langsung jalan** setelah aplikasi di-deploy (tanpa langkah di bawah):
aplikasi lebih ringan, data tampil seketika dari salinan di perangkat, ganti password sendiri
(Pengaturan → Akun saya), kartu QR di profil karyawan, absensi tanpa sinyal, Matriks Kompetensi
untuk Admin.

**Status 15 Des 2026: ketiga bagian di bawah SUDAH TERPASANG** di project kjbsmftecmltintlcfgc
(backup percobaan pertama berhasil, 2.441 baris). Langkah di bawah hanya untuk memasang ulang di project lain.

---

## 1. Persetujuan berjenjang + izin Matriks Kompetensi

Supabase → **SQL Editor** → jalankan seluruh isi `supabase/migrations/20261214_fitur_baru.sql`.
Menu **Persetujuan** muncul untuk Editor, HR, dan Admin.

Alur: Editor/HR/Admin mengajukan → HR menyetujui tahap 1 → Admin menyetujui tahap 2.
Admin yang menyetujui di tahap 1 langsung menyelesaikan kedua tahap. Pengaju tidak bisa
menyetujui pengajuannya sendiri (kecuali Admin).

## 2. Admin mengatur ulang password pengguna lain

```bash
supabase functions deploy admin-reset-password --project-ref kjbsmftecmltintlcfgc
```

## 3. Backup otomatis mingguan ke Google Drive

Memakai kredensial Google yang sudah ada (sama dengan upload foto). Backup masuk ke folder
**"Backup REP Dashboard"**. Tidak ada kata rahasia yang perlu diisi: database membuatnya acak sendiri
di Vault, dan fungsi membacanya dari sana.

1. Deploy fungsinya:
   ```bash
   supabase functions deploy backup-drive --project-ref kjbsmftecmltintlcfgc --no-verify-jwt
   ```
2. Jalankan `supabase/migrations/20261214_backup_drive.sql` di SQL Editor apa adanya.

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

---

## 4. SMKP: Program kerja (TSP) dan Anggaran (RKAB) — 15 Des 2026

Supabase → **SQL Editor** → jalankan `supabase/migrations/20261215_smkp_tsp_rkab.sql`. Akun yang sudah punya
izin menu SMKP otomatis mendapat izin TSP dan RKAB. Sebelum ini dijalankan, kedua tab hanya muncul untuk Admin.

Cara pakai: menu SMKP → tab **Program kerja (TSP)** / **Anggaran (RKAB)** → Admin klik **Impor Excel**.
- TSP: file berisi sheet `TSP` dan/atau `EVALUASI TSP`. Bila ada sheet evaluasi, rencana (revisi) dan aktual diambil dari sana.
- RKAB: sheet `PLAN RKAB` (Kegiatan & IDR per bulan). Realisasi diisi di aplikasi per bulan.
- Impor ulang: rencana diganti isi file; aktual yang diisi di aplikasi tetap dipakai bila sel yang sama di file kosong.
  Data lama disimpan sebagai snapshot lebih dulu.

Catatan: siapa pun yang punya izin ubah menu SMKP bisa mengisi aktual TSP/RKAB (dan juga data audit SMKP).

---

## 5. Memulihkan data dari cadangan Google Drive

Cadangan berisi semua tabel (jawaban tes, absen, FTW, P2H, kontrak, dan lainnya), kecuali catatan teknis, akun login, dan foto laporan.
Latihan 19 Des 2026 di database salinan: 45 tabel kembali persis setelah dikosongkan.

1. Unduh `REP_Backup_Otomatis_<tanggal>.json` dari folder "Backup REP Dashboard" di Google Drive.
2. Isi variabel lingkungan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di terminal. Jangan simpan kuncinya di berkas.
3. `node scripts/pulihkan-cadangan.mjs <berkas>` hanya membandingkan jumlah baris, tidak mengubah apa pun.
4. Tambahkan `--jalankan` untuk mengisi baris yang hilang, dan `--timpa` bila baris yang sudah berubah juga harus dikembalikan.

## 6. Notifikasi langsung di Android (Firebase)

Tanpa langkah ini Android tetap mengambil notifikasi kira-kira tiap 15 menit.

1. Firebase Console: buat proyek, tambah aplikasi Android `com.perusahaan.absensi`, simpan `google-services.json` di `absensi_app/android/app/`.
2. Project settings > Service accounts > Generate new private key. Tempel isinya ke Supabase > Edge Functions > Secrets dengan nama `FCM_SERVICE_ACCOUNT`, lalu hapus berkasnya.
3. Buat APK baru.
