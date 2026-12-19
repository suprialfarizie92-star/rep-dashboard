-- My REP: laporan kesehatan yang berisi keluhan diberi tanda di menu Peringatan, supaya di-follow up pengawas. Presence In tidak ditahan.
-- Semua pengawas/admin My REP bisa membuka tandanya dan mendapat notifikasi (lewat myrep_alerts). Aman dijalankan ulang.
create or replace function public.myrep_kesehatan_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare keluhan text := concat_ws(', ', case when new.has_symptoms then 'gejala sakit (demam, batuk, pilek, dan sejenisnya)' end, case when new.chest_pain then 'nyeri dada' end,
  case when new.shortness_of_breath then 'sesak napas' end, case when new.heartburn then 'nyeri ulu hati' end, case when new.cold_sweat then 'keringat dingin' end);
begin
  if keluhan <> '' then
    perform public.myrep_beri_peringatan('KESEHATAN', case when new.chest_pain or new.shortness_of_breath or new.cold_sweat then 'TINGGI' else 'SEDANG' end,
      'health_records', new.id, new.employee_id, 'Ada keluhan kesehatan, silakan di-follow up', 'Keluhan: ' || keluhan);
  end if;
  return null;
end $$;
revoke all on function public.myrep_kesehatan_peringatan() from public, anon, authenticated;
drop trigger if exists myrep_kesehatan_peringatan on public.health_records;
create trigger myrep_kesehatan_peringatan after insert on public.health_records for each row execute function public.myrep_kesehatan_peringatan();
