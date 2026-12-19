-- My REP: jabatan resmi milik sendiri (Data Karyawan, acuan AMODI = NRP) untuk kartu identitas di HP. Aman dijalankan ulang.
create or replace function public.jabatan_saya()
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(
    (select nullif(trim(d.data->>'Jabatan'), '') from public.app_data d
      where d.module = 'Data_Karyawan' and lower(trim(d.data->>'Amodi')) = lower(trim(e.employee_no)) and nullif(trim(d.data->>'Jabatan'), '') is not null limit 1),
    nullif(trim(e.position), ''))
  from public.employees e where e.id = auth.uid();
$$;
revoke all on function public.jabatan_saya() from public, anon, authenticated;
grant execute on function public.jabatan_saya() to authenticated;
