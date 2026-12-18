-- Nomor unit untuk P2H di aplikasi HP, diambil dari menu Unit di dashboard (Data_Unit dan Data_LV & Bus).
-- Nama jenis disamakan dengan pilihan P2H di aplikasi. Unit off hire tidak ditampilkan. Aman dijalankan ulang.
create or replace function public.daftar_unit()
returns table(jenis text, nomor text, model text)
language sql stable security definer set search_path to 'public' as $$
  with unit as (
    select case
        when d.data->>'Equipment' ~* 'dozer' then 'Dozer'
        when d.data->>'Equipment' ~* 'exca' then 'Excavator'
        when d.data->>'Equipment' ~* 'water' then 'Water Truck'
        when d.data->>'Equipment' ~* 'crane' then 'Crane Truck'
        when d.data->>'Equipment' ~* 'dump' then 'Dump Truck'
        else trim(d.data->>'Equipment') end jenis,
      d.data->>'CN Unit' nomor, d.data
    from public.app_data d where d.module = 'Data_Unit'
    union all
    select case
        when coalesce(d.data->>'Jenis', '') !~* 'bus' then 'LV 4X4'
        when d.data->>'Model' ~* '4\s*x\s*4' then 'Bus 4X4'
        else 'Bus 4X2' end,
      d.data->>'CN', d.data
    from public.app_data d where d.module = 'Data_LV & Bus')
  select distinct on (u.jenis, upper(trim(u.nomor))) u.jenis, upper(trim(u.nomor)), trim(u.data->>'Model')
  from unit u
  where coalesce(trim(u.nomor), '') <> '' and coalesce(u.data->>'Keterangan', '') !~* 'off\s*hire'
    and (exists (select 1 from public.employees where id = auth.uid()) or public.is_myrep_admin())
  order by 1, 2;
$$;
revoke all on function public.daftar_unit() from public, anon, authenticated;
grant execute on function public.daftar_unit() to authenticated;
