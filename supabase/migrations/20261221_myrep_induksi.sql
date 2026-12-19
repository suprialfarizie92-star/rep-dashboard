-- Induksi: materi dan soal diisi dari dashboard, memakai tabel yang sama dengan Refresh K3LH (ipeak_*).
-- jenis: REFRESH = Refresh K3LH, INDUKSI = materi induksi (dibaca lalu dinyatakan), SOAL_INDUKSI = satu paket soal induksi.
-- Soal induksi baru terbuka setelah semua materi induksi yang aktif dinyatakan telah dibaca. Aman dijalankan ulang.
alter table public.ipeak_materials add column if not exists jenis text not null default 'REFRESH';
alter table public.ipeak_materials drop constraint if exists ipeak_materials_jenis_check;
alter table public.ipeak_materials add constraint ipeak_materials_jenis_check check (jenis in ('REFRESH', 'INDUKSI', 'SOAL_INDUKSI'));
create unique index if not exists ipeak_satu_soal_induksi on public.ipeak_materials (jenis) where jenis = 'SOAL_INDUKSI';
insert into public.ipeak_materials (title, pass_score, jenis) values ('Soal Induksi', 70, 'SOAL_INDUKSI') on conflict do nothing;

create or replace function public.myrep_induksi_dibaca(p_emp uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.ipeak_materials where jenis = 'INDUKSI' and active)
    and not exists (select 1 from public.ipeak_materials m where m.jenis = 'INDUKSI' and m.active
      and not exists (select 1 from public.ipeak_results r where r.material_id = m.id and r.employee_id = p_emp and r.passed));
$$;

create or replace function public.ipeak_soal(p_material uuid)
returns table(id uuid, question text, options jsonb)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from public.ipeak_materials m where m.id = p_material and m.jenis = 'SOAL_INDUKSI')
    and not public.myrep_induksi_dibaca(auth.uid()) then raise exception 'Baca semua materi induksi dulu.'; end if;
  return query select q.id, q.question, q.options from public.ipeak_questions q
    join public.ipeak_materials m on m.id = q.material_id and m.active
    where q.material_id = p_material order by q.urut, q.id;
end $$;

create or replace function public.ipeak_kirim(p_material uuid, p_jawaban jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare n int; b int; nilai int; batas int; jns text;
begin
  if not exists (select 1 from public.employees where id = auth.uid()) then raise exception 'Akun ini bukan karyawan My REP.'; end if;
  select pass_score, jenis into batas, jns from public.ipeak_materials where id = p_material and active;
  if not found then raise exception 'Materi tidak ditemukan.'; end if;
  if jns = 'SOAL_INDUKSI' and not public.myrep_induksi_dibaca(auth.uid()) then raise exception 'Baca semua materi induksi dulu.'; end if;
  select count(*), count(*) filter (where p_jawaban->>(q.id::text) = q.answer::text) into n, b
    from public.ipeak_questions q where q.material_id = p_material;
  if jns = 'SOAL_INDUKSI' and n = 0 then raise exception 'Soal induksi belum diisi.'; end if;
  nilai := case when n = 0 then 100 else floor(100.0 * b / n)::int end;
  -- Pernyataan telah membaca cukup dicatat sekali.
  if jns <> 'INDUKSI' or not exists (select 1 from public.ipeak_results where material_id = p_material and employee_id = auth.uid() and passed) then
    insert into public.ipeak_results (material_id, employee_id, score, passed) values (p_material, auth.uid(), nilai, nilai >= batas);
  end if;
  return jsonb_build_object('skor', nilai, 'lulus', nilai >= batas, 'benar', b, 'jumlah', n, 'batas', batas);
end $$;

revoke all on function public.myrep_induksi_dibaca(uuid), public.ipeak_soal(uuid), public.ipeak_kirim(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.ipeak_soal(uuid), public.ipeak_kirim(uuid, jsonb) to authenticated;
