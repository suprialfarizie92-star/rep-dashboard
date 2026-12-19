-- My REP: isi kebijakan dari dashboard, tindak lanjut temuan P2H, notifikasi Android langsung (FCM), dan cadangan semua tabel.
-- Aman dijalankan ulang. Sesudahnya deploy ulang Edge Function `kirim-notifikasi` dan `backup-drive` (keduanya verify_jwt = false).

-- ---------------------------------------------------------------- 1. Isi Kebijakan K3LH dan Komitmen Karyawan
-- Satu baris per versi. `kode` sama dengan policy_acknowledgements.policy_code, jadi versi baru = tanda tangan baru.
-- isi: satu baris satu paragraf; baris berawalan "- " tampil sebagai poin.
create table if not exists public.myrep_kebijakan (
  kode text primary key,
  jenis text not null check (jenis in ('K3LH', 'PAKTA')),
  judul text not null check (length(trim(judul)) between 3 and 150),
  isi text not null check (length(trim(isi)) between 10 and 20000),
  pernyataan text not null default '' check (length(pernyataan) <= 1000),
  aktif boolean not null default true,
  dibuat_at timestamptz not null default now(),
  diubah_at timestamptz not null default now(),
  diubah_oleh text
);
create unique index if not exists myrep_kebijakan_satu_aktif on public.myrep_kebijakan (jenis) where aktif;
alter table public.myrep_kebijakan enable row level security;
revoke all on public.myrep_kebijakan from anon, authenticated;
grant select on public.myrep_kebijakan to authenticated; -- diubah hanya lewat simpan_kebijakan()
drop policy if exists "baca_kebijakan" on public.myrep_kebijakan;
create policy "baca_kebijakan" on public.myrep_kebijakan for select to authenticated using (true);

insert into public.myrep_kebijakan (kode, jenis, judul, isi, pernyataan)
select * from (values
  ('K3LH_2026_V1', 'K3LH', 'Kebijakan KP, LH & Energi',
   E'- Rencana perancangan, perubahan, dan modifikasi terhadap sarana prasarana, instalasi, dan peralatan pertambangan, proses pembelian serta pengelolaan jasa pertambangan harus mempertimbangkan aspek keselamatan pertambangan, lingkungan hidup, dan energi.\n- Bahaya, risiko, dan peluang keselamatan pertambangan, aspek dan dampak lingkungan, melakukan konservasi energi dengan efektif dengan menjamin ketersediaan informasi dan sumber daya yang diperlukan.\n- Akuntabilitas karyawan dalam aspek keselamatan pertambangan, lingkungan hidup, dan energi ditingkatkan dengan partisipasi, konsultasi, dan pemenuhan kompetensi.\nKebijakan ini dibuat untuk dilaksanakan oleh seluruh karyawan, mitra kerja, dan pihak berkepentingan lainnya di wilayah operasional perusahaan.',
   'Saya telah menerima, mengetahui, dan memahami Kebijakan Keselamatan Pertambangan (K3 & KO), Lingkungan Hidup, & Energi Perusahaan'),
  ('PAKTA_INTEGRITAS_2026', 'PAKTA', 'Komitmen Karyawan',
   'Saya berkomitmen menjaga kejujuran data absensi, tidak memanipulasi lokasi GPS, tidak menitipkan absen, serta mematuhi seluruh peraturan perusahaan dan K3LH.', '')
) v(kode, jenis, judul, isi, pernyataan)
where not exists (select 1 from public.myrep_kebijakan k where k.jenis = v.jenis);

-- p_ulang = true: versi baru, semua karyawan diminta tanda tangan lagi. false: memperbaiki tulisan, tanda tangan lama tetap berlaku.
create or replace function public.simpan_kebijakan(p_jenis text, p_judul text, p_isi text, p_pernyataan text, p_ulang boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_kode text; n int;
begin
  if not public.is_myrep_admin() then raise exception 'Akun ini tidak punya akses admin My REP.'; end if;
  if p_jenis is null or p_jenis not in ('K3LH', 'PAKTA') then raise exception 'Jenis kebijakan tidak dikenal.'; end if;
  perform pg_advisory_xact_lock(hashtext('myrep_kebijakan'));
  select kode into v_kode from public.myrep_kebijakan where jenis = p_jenis and aktif;
  if v_kode is not null and not coalesce(p_ulang, false) then
    update public.myrep_kebijakan set judul = trim(p_judul), isi = trim(p_isi), pernyataan = trim(coalesce(p_pernyataan, '')), diubah_at = now(), diubah_oleh = public.myrep_nama_saya()
      where kode = v_kode;
    return v_kode;
  end if;
  update public.myrep_kebijakan set aktif = false where jenis = p_jenis and aktif;
  select count(*) + 1 into n from public.myrep_kebijakan where jenis = p_jenis;
  v_kode := p_jenis || '_' || to_char(now() at time zone 'Asia/Makassar', 'YYYY') || '_V' || n;
  insert into public.myrep_kebijakan (kode, jenis, judul, isi, pernyataan, diubah_oleh)
    values (v_kode, p_jenis, trim(p_judul), trim(p_isi), trim(coalesce(p_pernyataan, '')), public.myrep_nama_saya());
  perform public.myrep_beri_notif(array(select id from public.employees), trim(p_judul) || ' diperbarui', 'Baca lalu tandatangani ulang di menu ' || case p_jenis when 'K3LH' then 'Kebijakan K3LH.' else 'Komitmen Karyawan.' end);
  return v_kode;
end $$;

-- ---------------------------------------------------------------- 2. Tindak lanjut temuan P2H
-- status: kosong = tidak ada temuan, OPEN -> PROGRESS -> CLOSED. reply = catatan perbaikan.
alter table public.p2h_reports add column if not exists status text check (status in ('OPEN', 'PROGRESS', 'CLOSED')),
  add column if not exists reply text, add column if not exists handled_by_name text, add column if not exists handled_at timestamptz;
create index if not exists p2h_belum_selesai on public.p2h_reports (submitted_at desc) where status in ('OPEN', 'PROGRESS');
update public.p2h_reports set status = 'OPEN' where status is null and upper(condition_status) <> 'LAYAK';

-- Yang mengerjakan perbaikan: karyawan departemen Plant dan pengawas/admin My REP.
create or replace function public.boleh_perbaikan()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.is_myrep_admin() or exists (select 1 from public.employees where id = auth.uid() and active and department ilike 'plant%');
$$;

create or replace function public.myrep_p2h_cap()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.status := case when upper(coalesce(new.condition_status, 'LAYAK')) = 'LAYAK' then null else 'OPEN' end;
    new.reply := null; new.handled_by_name := null; new.handled_at := null;
  elsif new.status is distinct from old.status or new.reply is distinct from old.reply then
    if old.status is null or new.status is null then raise exception 'P2H ini tidak punya temuan.'; end if;
    if new.status = 'CLOSED' and coalesce(trim(new.reply), '') = '' then raise exception 'Isi dulu perbaikan yang sudah dilakukan.'; end if;
    new.handled_by_name := public.myrep_nama_saya(); new.handled_at := now();
  end if;
  return new;
end $$;
drop trigger if exists myrep_p2h_cap on public.p2h_reports;
create trigger myrep_p2h_cap before insert or update of status, reply on public.p2h_reports for each row execute function public.myrep_p2h_cap();

revoke update on public.p2h_reports from anon, authenticated;
grant update (status, reply) on public.p2h_reports to authenticated;
drop policy if exists "tanggapi_admin_myrep" on public.p2h_reports;
create policy "tanggapi_admin_myrep" on public.p2h_reports for update to authenticated using (public.is_myrep_admin()) with check (public.is_myrep_admin());
drop policy if exists "baca_p2h_perbaikan" on public.p2h_reports;
create policy "baca_p2h_perbaikan" on public.p2h_reports for select to authenticated using (status is not null and (select public.boleh_perbaikan()));

-- Daftar tugas di HP: semua yang belum selesai, ditambah yang selesai dalam 14 hari terakhir.
create or replace function public.p2h_tugas()
returns table(id uuid, unit_code text, unit_type text, hm_km text, location_name text, notes text, pelapor text, submitted_at timestamptz,
  status text, reply text, handled_by_name text, handled_at timestamptz, ada_foto boolean)
language sql stable security definer set search_path to 'public' as $$
  select r.id, r.unit_code, r.unit_type, r.hm_km, r.location_name, r.notes, e.full_name, r.submitted_at, r.status, r.reply, r.handled_by_name, r.handled_at, r.ada_foto
  from public.p2h_reports r left join public.employees e on e.id = r.employee_id
  where public.boleh_perbaikan() and (r.status in ('OPEN', 'PROGRESS') or (r.status = 'CLOSED' and r.handled_at > now() - interval '14 days'))
  order by (r.status = 'CLOSED'), r.submitted_at desc limit 200;
$$;

create or replace function public.p2h_tindak(p_id uuid, p_status text, p_catatan text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.boleh_perbaikan() then raise exception 'Hanya tim Plant dan pengawas yang bisa menindaklanjuti.'; end if;
  if p_status is null or p_status not in ('OPEN', 'PROGRESS', 'CLOSED') then raise exception 'Status tidak dikenal.'; end if;
  update public.p2h_reports set status = p_status, reply = nullif(left(trim(p_catatan), 600), '') where id = p_id and status is not null;
  if not found then raise exception 'Temuan tidak ditemukan.'; end if;
end $$;

drop trigger if exists myrep_notif_layanan on public.p2h_reports;
create trigger myrep_notif_layanan after update of status, reply on public.p2h_reports for each row execute function public.myrep_notif_layanan('Temuan P2H');

create or replace function public.myrep_notif_temuan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'OPEN' then
    perform public.myrep_beri_notif(array(select id from public.employees where department ilike 'plant%' and id is distinct from new.employee_id),
      'Temuan P2H: ' || coalesce(nullif(trim(new.unit_code), ''), new.unit_type, 'unit'), new.notes);
  end if;
  return null;
end $$;
drop trigger if exists myrep_notif_temuan on public.p2h_reports;
create trigger myrep_notif_temuan after insert on public.p2h_reports for each row execute function public.myrep_notif_temuan();

-- ---------------------------------------------------------------- 3. Notifikasi Android langsung (Firebase Cloud Messaging)
-- FCM hanya membangunkan aplikasi; judul dan isi tetap diambil HP dari server ini, jadi tidak lewat Google.
alter table public.myrep_notif_penerima add column if not exists fcm_token text;

create or replace function public.notif_token_android(p_kode text, p_token text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_:-]+$' or length(p_token) not between 100 and 400 then raise exception 'Token notifikasi tidak valid.'; end if;
  update public.myrep_notif_penerima set fcm_token = null where fcm_token = p_token and sidik is distinct from public.myrep_sidik(p_kode);
  update public.myrep_notif_penerima set fcm_token = p_token, aktif_at = now() where sidik = public.myrep_sidik(p_kode);
end $$;

drop function if exists public.notif_server_antrean();
create function public.notif_server_antrean()
returns table(penerima uuid, endpoint text, p256dh text, auth text, judul text, isi text, fcm text)
language sql security definer set search_path to 'public' as $$
  with n as (update public.myrep_notifikasi set web_diproses = true
    where not web_diproses and created_at > now() - interval '1 day' returning employee_id, judul, isi)
  select p.id, p.endpoint, p.p256dh, p.auth, n.judul, n.isi, p.fcm_token from n join public.myrep_notif_penerima p on p.employee_id = n.employee_id and (p.endpoint is not null or p.fcm_token is not null);
$$;
-- Web: hapus penerimanya. Android: cukup lepas token FCM, pengambilan berkala tetap jalan.
create or replace function public.notif_server_buang(p_id uuid[])
returns void language sql security definer set search_path to 'public' as $$
  update public.myrep_notif_penerima set fcm_token = null where id = any(p_id) and sidik is not null;
  delete from public.myrep_notif_penerima where id = any(p_id) and endpoint is not null;
$$;

create or replace function public.myrep_notif_kirim_web()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from baru b join public.myrep_notif_penerima p on p.employee_id = b.employee_id and (p.endpoint is not null or p.fcm_token is not null)) then
    perform net.http_post(url := 'https://kjbsmftecmltintlcfgc.supabase.co/functions/v1/kirim-notifikasi',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notif-secret', public.notif_server_rahasia()),
      body := '{}'::jsonb, timeout_milliseconds := 30000);
  end if;
  return null;
exception when others then raise warning 'Notifikasi gagal dikirim: %', sqlerrm; return null;
end $$;

-- ---------------------------------------------------------------- 4. Cadangan: semua tabel, termasuk yang dibuat nanti
-- Tidak dicadangkan: catatan teknis yang besar atau hanya berlaku sebentar. Foto base64 juga tidak ikut (lihat backup_tabel).
create or replace function public.backup_daftar()
returns setof text language sql stable security definer set search_path to 'public' as $$
  select c.relname::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and c.relname not in ('audit_log', 'mobile_audit_log', 'webauthn_challenges', 'meeting_code_tries', 'myrep_notif_penerima', 'myrep_notifikasi')
  order by 1;
$$;

create or replace function public.backup_tabel(p_tabel text, p_dari int, p_batas int)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare urut text; h jsonb;
begin
  if p_tabel not in (select public.backup_daftar()) then raise exception 'Tabel % tidak dicadangkan.', p_tabel; end if;
  select string_agg(quote_ident(a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into urut
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[])
    where i.indrelid = format('public.%I', p_tabel)::regclass and i.indisprimary;
  execute format('select coalesce(jsonb_agg(to_jsonb(t) - array[''photo'', ''hazard_photo'', ''closeout_photo'']), ''[]'') from (select * from public.%I order by %s offset $1 limit $2) t', p_tabel, coalesce(urut, 'ctid'))
    into h using p_dari, p_batas;
  return h;
end $$;

-- Pemulihan: mengisi kembali baris yang hilang. p_timpa = true juga mengembalikan baris yang sudah berubah. Hanya untuk service_role.
create or replace function public.pulihkan_tabel(p_tabel text, p_baris jsonb, p_timpa boolean default false)
returns int language plpgsql security definer set search_path to 'public' as $$
declare kolom text; kunci text; ubah text; n int; jati text;
begin
  if p_tabel not in (select public.backup_daftar()) then raise exception 'Tabel % tidak dicadangkan.', p_tabel; end if;
  -- Hanya kolom yang ada di cadangan, supaya kolom lain (foto, kolom baru) tidak dikosongkan.
  select string_agg(quote_ident(a.attname), ', '), string_agg(format('%1$I = excluded.%1$I', a.attname), ', '), case when bool_or(a.attidentity = 'a') then 'overriding system value' else '' end
    into kolom, ubah, jati from pg_attribute a
    where a.attrelid = format('public.%I', p_tabel)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
      and a.attname in (select jsonb_object_keys(p_baris->0));
  -- Kunci pencocokan: kunci utama, atau indeks unik lain yang semua kolomnya ada di cadangan.
  select k into kunci from (
    select (select string_agg(quote_ident(a.attname), ', ') from pg_attribute a where a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[])) k, i.indisprimary
    from pg_index i where i.indrelid = format('public.%I', p_tabel)::regclass and i.indisunique and i.indpred is null and i.indexprs is null
      and not exists (select 1 from pg_attribute a where a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[]) and not (p_baris->0) ? a.attname)) x
    order by indisprimary desc limit 1;
  if kolom is null or kunci is null then raise exception 'Isi cadangan tabel % tidak lengkap.', p_tabel; end if;
  execute format('alter table public.%I disable trigger user', p_tabel); -- notifikasi dan cap waktu tidak ikut jalan
  execute format('insert into public.%1$I (%2$s) %3$s select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) on conflict (%4$s) %5$s',
    p_tabel, kolom, jati, kunci, case when p_timpa then 'do update set ' || ubah else 'do nothing' end) using p_baris;
  get diagnostics n = row_count;
  execute format('alter table public.%I enable trigger user', p_tabel);
  return n;
end $$;

-- ---------------------------------------------------------------- Hak menjalankan fungsi
do $$
declare f record;
begin
  for f in select p.oid::regprocedure nama, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('simpan_kebijakan', 'boleh_perbaikan', 'myrep_p2h_cap', 'p2h_tugas', 'p2h_tindak', 'myrep_notif_temuan', 'notif_token_android',
      'notif_server_antrean', 'notif_server_buang', 'myrep_notif_kirim_web', 'backup_daftar', 'backup_tabel', 'pulihkan_tabel')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.nama);
    if f.proname in ('notif_server_antrean', 'notif_server_buang', 'backup_daftar', 'backup_tabel', 'pulihkan_tabel') then execute format('grant execute on function %s to service_role', f.nama);
    elsif f.proname = 'notif_token_android' then execute format('grant execute on function %s to anon, authenticated', f.nama);
    elsif f.proname in ('simpan_kebijakan', 'boleh_perbaikan', 'p2h_tugas', 'p2h_tindak') then execute format('grant execute on function %s to authenticated', f.nama);
    end if;
  end loop;
end $$;
