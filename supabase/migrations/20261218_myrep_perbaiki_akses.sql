-- Sudah diterapkan di Supabase pada 18 Desember 2026 (myrep_perbaiki_akses). Aman dijalankan ulang.
-- Admin website otomatis diakui sebagai admin My REP; peran di data karyawan My REP tetap berlaku.
create or replace function public.is_myrep_admin()
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin')
      or exists (select 1 from public.employees where id = auth.uid()
                   and lower(coalesce(role, '')) in ('admin', 'she', 'hr', 'supervisor'));
$$;

-- Perangkat HP: karyawan hanya boleh mendaftar (pending) dan melihat miliknya; menyetujui/mencabut/menghapus hanya admin.
drop policy if exists "kelola_devices_myrep" on public.devices;
drop policy if exists "baca_devices_myrep" on public.devices;
drop policy if exists "daftar_devices_myrep" on public.devices;
drop policy if exists "ubah_devices_admin" on public.devices;
drop policy if exists "hapus_devices_admin" on public.devices;
create policy "baca_devices_myrep" on public.devices for select to authenticated
  using (employee_id = auth.uid() or public.is_myrep_admin());
create policy "daftar_devices_myrep" on public.devices for insert to authenticated
  with check ((employee_id = auth.uid() and status = 'pending') or public.is_myrep_admin());
create policy "ubah_devices_admin" on public.devices for update to authenticated
  using (public.is_myrep_admin()) with check (public.is_myrep_admin());
create policy "hapus_devices_admin" on public.devices for delete to authenticated
  using (public.is_myrep_admin());
