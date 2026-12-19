-- My REP: laporan kesehatan paling banyak satu kali per hari kerja (04.00 sampai 04.00 WITA, sama dengan absen dan FTW).
-- Aman dijalankan ulang. Catatan lama yang ganda tidak dihapus.
create or replace function public.myrep_kesehatan_sekali()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.checked_at is null or new.checked_at > now() then new.checked_at := now(); end if; -- jam HP yang terlalu cepat
  perform pg_advisory_xact_lock(hashtext('kesehatan' || new.employee_id));
  if exists (select 1 from public.health_records h where h.employee_id = new.employee_id
      and h.checked_at > new.checked_at - interval '2 days' and h.checked_at < new.checked_at + interval '2 days'
      and public.myrep_hari_kerja(h.checked_at) = public.myrep_hari_kerja(new.checked_at)) then
    -- Kode "data ganda": kiriman ulang dari HP yang sempat tanpa sinyal dianggap sudah masuk.
    raise exception 'Laporan kesehatan hari ini sudah diisi.' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function public.myrep_kesehatan_sekali() from public, anon, authenticated;
drop trigger if exists myrep_kesehatan_sekali on public.health_records;
create trigger myrep_kesehatan_sekali before insert on public.health_records for each row execute function public.myrep_kesehatan_sekali();
create index if not exists health_records_milik on public.health_records (employee_id, checked_at desc);
