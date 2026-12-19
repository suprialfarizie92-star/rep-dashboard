-- Surat kontrak otomatis: template Word (PKWT/PKWTT) dan isian bawaannya (nomor terakhir, gaji, atasan per departemen).
-- Disimpan di database, bukan di berkas website, karena berkas website bisa dibuka siapa saja.
-- Hanya Admin dan akun dengan izin ubah menu Kontrak (Data_Kontrak).
create table if not exists public.surat_template (
  kode text primary key check (kode in ('PKWT', 'PKWTT', 'PENGATURAN')),
  nama_berkas text,
  berkas text check (berkas is null or length(berkas) < 4000000), -- docx dalam base64
  isi jsonb not null default '{}'::jsonb,
  diubah_at timestamptz not null default now(),
  check ((kode = 'PENGATURAN') = (berkas is null))
);
alter table public.surat_template enable row level security;
revoke all on public.surat_template from anon, authenticated;
grant select, insert, update on public.surat_template to authenticated;
drop policy if exists "surat_template_baca" on public.surat_template;
drop policy if exists "surat_template_tambah" on public.surat_template;
drop policy if exists "surat_template_ubah" on public.surat_template;
create policy "surat_template_baca" on public.surat_template for select to authenticated
  using ((select public.current_app_role()) = 'admin' or (select public.has_module_access('Data_Kontrak', 'write')));
create policy "surat_template_tambah" on public.surat_template for insert to authenticated
  with check ((select public.current_app_role()) = 'admin' or (select public.has_module_access('Data_Kontrak', 'write')));
create policy "surat_template_ubah" on public.surat_template for update to authenticated
  using ((select public.current_app_role()) = 'admin' or (select public.has_module_access('Data_Kontrak', 'write')))
  with check ((select public.current_app_role()) = 'admin' or (select public.has_module_access('Data_Kontrak', 'write')));
