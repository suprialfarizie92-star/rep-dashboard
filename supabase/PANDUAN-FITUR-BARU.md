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
