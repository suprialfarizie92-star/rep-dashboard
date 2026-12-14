-- =====================================================================
-- Fitur baru REP Dashboard (14 Des 2026)
-- Jalankan SEKALI di Supabase → SQL Editor. Aman dijalankan ulang (idempotent).
--   1. Izin Matriks Kompetensi untuk akun lama
--   2. Tabel & aturan Persetujuan berjenjang (SP, perpanjangan kontrak, cuti)
--   3. Fungsi cabut sesi login (untuk reset password oleh Admin)
-- Backup mingguan ke Google Drive ada di file terpisah: 20261214_backup_drive.sql
-- =====================================================================

-- ---------- 1. Matriks Kompetensi ----------
-- Data matriks disimpan di app_data (module = 'Matriks_Kompetensi'). Akun yang sudah punya izin
-- Data_Kompetensi otomatis mendapat izin yang sama untuk matriksnya.
insert into public.module_permissions (user_id, module_key, can_read, can_write)
select user_id, 'Matriks_Kompetensi', can_read, can_write
from public.module_permissions
where module_key = 'Data_Kompetensi'
on conflict (user_id, module_key) do update
set can_read = excluded.can_read, can_write = excluded.can_write;

-- ---------- 2. Persetujuan berjenjang ----------
-- Alur: diajukan (Editor/HR/Admin) → level 1 diperiksa HR → level 2 disetujui Admin.
-- Ditolak bisa di level mana pun. Pengaju bisa membatalkan selama belum diputuskan.
create table if not exists public.persetujuan (
  id uuid primary key default gen_random_uuid(),
  jenis text not null check (jenis in ('sp', 'kontrak', 'cuti', 'lainnya')),
  judul text not null check (length(judul) between 3 and 200),
  karyawan text,
  amodi text,
  detail jsonb not null default '{}'::jsonb,
  status text not null default 'menunggu'
    check (status in ('menunggu', 'disetujui_hr', 'disetujui', 'ditolak', 'dibatalkan')),
  diajukan_oleh uuid default auth.uid() references auth.users(id) on delete set null, -- kosong bila akun pengaju dihapus
  diajukan_at timestamptz not null default now(),
  riwayat jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists persetujuan_status_idx on public.persetujuan (status, diajukan_at desc);

alter table public.persetujuan enable row level security;

-- Baca: pengaju melihat pengajuannya sendiri; HR dan Admin melihat semua.
drop policy if exists persetujuan_baca on public.persetujuan;
create policy persetujuan_baca on public.persetujuan for select to authenticated
  using (diajukan_oleh = auth.uid() or public.current_app_role() in ('admin', 'hr'));

-- Ajukan: Editor/HR/Admin, atas nama diri sendiri, selalu mulai dari 'menunggu'.
drop policy if exists persetujuan_ajukan on public.persetujuan;
create policy persetujuan_ajukan on public.persetujuan for insert to authenticated
  with check (
    diajukan_oleh = auth.uid()
    and status = 'menunggu'
    and riwayat = '[]'::jsonb
    and public.current_app_role() in ('admin', 'hr', 'editor')
  );
-- Tidak ada policy UPDATE/DELETE: perubahan status hanya lewat fungsi di bawah (aturan alur dijaga server).

create or replace function public.persetujuan_putuskan(p_id uuid, p_aksi text, p_catatan text default null)
returns public.persetujuan
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.persetujuan;
  peran text := public.current_app_role();
  nama text;
  baru text;
begin
  select * into r from public.persetujuan where id = p_id for update;
  if not found then raise exception 'Pengajuan tidak ditemukan.'; end if;
  select coalesce(display_name, username) into nama from public.profiles where user_id = auth.uid();

  if p_aksi = 'batal' then
    if r.diajukan_oleh is distinct from auth.uid() then raise exception 'Hanya pengaju yang bisa membatalkan.'; end if;
    if r.status <> 'menunggu' then raise exception 'Pengajuan sudah diproses, tidak bisa dibatalkan.'; end if;
    baru := 'dibatalkan';
  elsif p_aksi = 'tolak' then
    if not ((r.status = 'menunggu' and peran in ('hr', 'admin')) or (r.status = 'disetujui_hr' and peran = 'admin')) then
      raise exception 'Anda tidak berwenang memutuskan pengajuan pada tahap ini.';
    end if;
    if coalesce(trim(p_catatan), '') = '' then raise exception 'Alasan penolakan wajib diisi.'; end if;
    baru := 'ditolak';
  elsif p_aksi = 'setuju' then
    if r.status = 'menunggu' and peran in ('hr', 'admin') then
      -- Admin yang menyetujui di tahap pertama langsung menyelesaikan kedua tahap.
      baru := case when peran = 'admin' then 'disetujui' else 'disetujui_hr' end;
    elsif r.status = 'disetujui_hr' and peran = 'admin' then
      baru := 'disetujui';
    else
      raise exception 'Anda tidak berwenang memutuskan pengajuan pada tahap ini.';
    end if;
    if r.diajukan_oleh is not distinct from auth.uid() and peran <> 'admin' then
      raise exception 'Pengajuan sendiri tidak bisa disetujui sendiri.';
    end if;
  else
    raise exception 'Aksi tidak dikenal.';
  end if;

  update public.persetujuan
  set status = baru,
      updated_at = now(),
      riwayat = riwayat || jsonb_build_array(jsonb_build_object(
        'waktu', now(), 'oleh', auth.uid(), 'nama', nama, 'peran', peran,
        'aksi', p_aksi, 'dari', r.status, 'ke', baru, 'catatan', nullif(trim(coalesce(p_catatan, '')), '')))
  where id = p_id
  returning * into r;
  return r;
end;
$$;

revoke all on function public.persetujuan_putuskan(uuid, text, text) from public, anon;
grant execute on function public.persetujuan_putuskan(uuid, text, text) to authenticated;

-- Nama pengaju untuk ditampilkan (profiles tidak selalu bisa dibaca semua peran).
create or replace function public.persetujuan_nama_pengaju(p_ids uuid[])
returns table (user_id uuid, nama text)
language sql stable security definer set search_path = public
as $$
  select p.user_id, coalesce(p.display_name, p.username)
  from public.profiles p
  where p.user_id = any (p_ids)
    and (public.current_app_role() in ('admin', 'hr') or p.user_id = auth.uid());
$$;
revoke all on function public.persetujuan_nama_pengaju(uuid[]) from public, anon;
grant execute on function public.persetujuan_nama_pengaju(uuid[]) to authenticated;

-- Perubahan langsung terlihat di komputer lain.
do $$ begin
  alter publication supabase_realtime add table public.persetujuan;
exception when duplicate_object then null; end $$;

-- ---------- 3. Cabut semua sesi login satu akun (dipakai Edge Function admin-reset-password) ----------
-- Setelah Admin mengatur ulang password, perangkat yang masih login dengan password lama ikut keluar.
create or replace function public.admin_cabut_sesi(p_user uuid)
returns void
language sql
security definer
set search_path = auth, public
as $$
  delete from auth.sessions where user_id = p_user;
$$;
revoke all on function public.admin_cabut_sesi(uuid) from public, anon, authenticated;
grant execute on function public.admin_cabut_sesi(uuid) to service_role;
