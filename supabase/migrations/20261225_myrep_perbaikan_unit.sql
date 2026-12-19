-- My REP: Breakdown ikut menu Perbaikan Unit, foto sesudah perbaikan, dan notifikasi ke pelapor yang menyebut unitnya.
-- Aman dijalankan ulang. p2h_tugas() dan p2h_tindak() tetap ada untuk APK 1.0.2 ke bawah.

-- ---------------------------------------------------------------- 1. Foto sesudah perbaikan
alter table public.p2h_reports add column if not exists repair_photo text;
alter table public.breakdown_reports add column if not exists repair_photo text;
alter table public.p2h_reports add column if not exists ada_foto_perbaikan boolean generated always as (repair_photo is not null) stored;
alter table public.breakdown_reports add column if not exists ada_foto_perbaikan boolean generated always as (repair_photo is not null) stored;
alter table public.p2h_reports drop constraint if exists p2h_repair_photo_check;
alter table public.p2h_reports add constraint p2h_repair_photo_check check (repair_photo is null or (repair_photo like 'data:image/%' and length(repair_photo) < 1500000));
alter table public.breakdown_reports drop constraint if exists breakdown_repair_photo_check;
alter table public.breakdown_reports add constraint breakdown_repair_photo_check check (repair_photo is null or (repair_photo like 'data:image/%' and length(repair_photo) < 1500000));

-- Pelapor tidak bisa mengisi foto perbaikan; kolomnya hanya ditulis perbaikan_tindak().
create or replace function public.myrep_tanpa_foto_perbaikan()
returns trigger language plpgsql set search_path to 'public' as $$ begin new.repair_photo := null; return new; end $$;
drop trigger if exists myrep_tanpa_foto_perbaikan on public.p2h_reports;
drop trigger if exists myrep_tanpa_foto_perbaikan on public.breakdown_reports;
create trigger myrep_tanpa_foto_perbaikan before insert on public.p2h_reports for each row execute function public.myrep_tanpa_foto_perbaikan();
create trigger myrep_tanpa_foto_perbaikan before insert on public.breakdown_reports for each row execute function public.myrep_tanpa_foto_perbaikan();

-- ---------------------------------------------------------------- 2. Daftar dan tindakan tim Plant
drop policy if exists "baca_breakdown_perbaikan" on public.breakdown_reports;
create policy "baca_breakdown_perbaikan" on public.breakdown_reports for select to authenticated using ((select public.boleh_perbaikan()));

create or replace function public.perbaikan_tugas()
returns table(tabel text, id uuid, unit_code text, unit_type text, hm_km text, lokasi text, uraian text, pelapor text, dilaporkan_at timestamptz,
  status text, reply text, handled_by_name text, handled_at timestamptz, ada_foto boolean, ada_foto_perbaikan boolean)
language sql stable security definer set search_path to 'public' as $$
  with semua as (
    select 'p2h_reports'::text tabel, r.id, r.employee_id, r.unit_code, r.unit_type, r.hm_km, r.location_name lokasi, r.notes uraian, r.submitted_at waktu,
      r.status, r.reply, r.handled_by_name, r.handled_at, r.ada_foto, r.ada_foto_perbaikan from public.p2h_reports r where r.status is not null
    union all
    select 'breakdown_reports', b.id, b.employee_id, b.hull_no, b.unit_type, b.odometer, b.location, b.damage_desc, b.created_at,
      b.status, b.reply, b.handled_by_name, b.handled_at, b.ada_foto, b.ada_foto_perbaikan from public.breakdown_reports b)
  select s.tabel, s.id, s.unit_code, s.unit_type, s.hm_km, s.lokasi, s.uraian, e.full_name, s.waktu, s.status, s.reply, s.handled_by_name, s.handled_at, s.ada_foto, s.ada_foto_perbaikan
  from semua s left join public.employees e on e.id = s.employee_id
  where public.boleh_perbaikan() and (s.status in ('OPEN', 'PROGRESS') or (s.status = 'CLOSED' and s.handled_at > now() - interval '14 days'))
  order by (s.status = 'CLOSED'), s.waktu desc limit 300;
$$;

-- p_foto kosong = foto perbaikan yang sudah ada tidak diubah.
create or replace function public.perbaikan_tindak(p_tabel text, p_id uuid, p_status text, p_catatan text, p_foto text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_catatan text := nullif(left(trim(p_catatan), 600), '');
begin
  if not public.boleh_perbaikan() then raise exception 'Hanya tim Plant dan pengawas yang bisa menindaklanjuti.'; end if;
  if p_status is null or p_status not in ('OPEN', 'PROGRESS', 'CLOSED') then raise exception 'Status tidak dikenal.'; end if;
  if p_status = 'CLOSED' and v_catatan is null then raise exception 'Isi dulu perbaikan yang sudah dilakukan.'; end if;
  if p_tabel = 'p2h_reports' then
    update public.p2h_reports set status = p_status, reply = v_catatan, repair_photo = coalesce(nullif(p_foto, ''), repair_photo) where id = p_id and status is not null;
  elsif p_tabel = 'breakdown_reports' then
    update public.breakdown_reports set status = p_status, reply = v_catatan, repair_photo = coalesce(nullif(p_foto, ''), repair_photo) where id = p_id;
  else raise exception 'Jenis laporan tidak dikenal.';
  end if;
  if not found then raise exception 'Laporan tidak ditemukan.'; end if;
end $$;

-- ---------------------------------------------------------------- 3. Notifikasi
-- Ke pelapor, dari HP maupun dashboard: judulnya menyebut unit dan hasilnya, isinya catatan perbaikan dan siapa yang mengerjakan.
create or replace function public.myrep_notif_perbaikan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare unit text := coalesce(nullif(trim(to_jsonb(new)->>tg_argv[0]), ''), 'Unit');
begin
  if new.status is distinct from old.status or new.reply is distinct from old.reply then
    perform public.myrep_beri_notif(array[new.employee_id],
      unit || ': ' || case new.status when 'PROGRESS' then 'sedang diperbaiki' when 'CLOSED' then 'selesai diperbaiki' else 'ada balasan' end,
      concat_ws('. ', rtrim(new.reply, '. '), case when new.status = 'CLOSED' and new.repair_photo is not null then 'Ada foto hasil perbaikan' end, 'Oleh ' || new.handled_by_name));
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_layanan on public.p2h_reports;
drop trigger if exists myrep_notif_layanan on public.breakdown_reports;
drop trigger if exists myrep_notif_perbaikan on public.p2h_reports;
drop trigger if exists myrep_notif_perbaikan on public.breakdown_reports;
create trigger myrep_notif_perbaikan after update of status, reply on public.p2h_reports for each row execute function public.myrep_notif_perbaikan('unit_code');
create trigger myrep_notif_perbaikan after update of status, reply on public.breakdown_reports for each row execute function public.myrep_notif_perbaikan('hull_no');

-- Ke tim Plant saat ada Breakdown baru.
create or replace function public.myrep_notif_breakdown()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.myrep_beri_notif(array(select id from public.employees where department ilike 'plant%' and id is distinct from new.employee_id),
    'Breakdown: ' || new.hull_no, concat_ws(': ', new.location, new.damage_desc));
  return null;
end $$;
drop trigger if exists myrep_notif_breakdown on public.breakdown_reports;
create trigger myrep_notif_breakdown after insert on public.breakdown_reports for each row execute function public.myrep_notif_breakdown();

-- ---------------------------------------------------------------- 4. Cadangan: foto perbaikan juga tidak ikut
create or replace function public.backup_tabel(p_tabel text, p_dari int, p_batas int)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare urut text; h jsonb;
begin
  if p_tabel not in (select public.backup_daftar()) then raise exception 'Tabel % tidak dicadangkan.', p_tabel; end if;
  select string_agg(quote_ident(a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into urut
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[])
    where i.indrelid = format('public.%I', p_tabel)::regclass and i.indisprimary;
  execute format('select coalesce(jsonb_agg(to_jsonb(t) - array[''photo'', ''hazard_photo'', ''closeout_photo'', ''repair_photo'']), ''[]'') from (select * from public.%I order by %s offset $1 limit $2) t', p_tabel, coalesce(urut, 'ctid'))
    into h using p_dari, p_batas;
  return h;
end $$;

-- ---------------------------------------------------------------- Hak menjalankan fungsi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure nama, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('myrep_tanpa_foto_perbaikan', 'perbaikan_tugas', 'perbaikan_tindak', 'myrep_notif_perbaikan', 'myrep_notif_breakdown', 'backup_tabel')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nama);
    if f.proname = 'backup_tabel' then execute format('grant execute on function %s to service_role', f.nama);
    elsif f.proname in ('perbaikan_tugas', 'perbaikan_tindak') then execute format('grant execute on function %s to authenticated', f.nama);
    end if;
  end loop;
end $$;
