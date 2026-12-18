-- Sudah diterapkan di Supabase pada 18 Desember 2026 (myrep_absen_hanya_hp_disetujui). Aman dijalankan ulang.
-- Jalankan sesudah 20261217_myrep_tabel.sql dan 20261218_myrep_perbaiki_akses.sql.
-- Absen hanya diterima dari HP milik karyawan itu sendiri yang sudah disetujui admin.
drop policy if exists "isi_att_myrep" on public.attendance_events;
create policy "isi_att_myrep" on public.attendance_events for insert to authenticated
  with check (
    employee_id = auth.uid()
    and exists (
      select 1 from public.devices d
      where d.credential_id = attendance_events.device_credential_id
        and d.employee_id = auth.uid()
        and d.status = 'approved'
    )
  );

-- Untuk kembali ke aturan lama (absen dari HP mana pun):
-- drop policy if exists "isi_att_myrep" on public.attendance_events;
-- create policy "isi_att_myrep" on public.attendance_events for insert to authenticated with check (employee_id = auth.uid());
