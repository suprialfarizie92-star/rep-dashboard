-- My REP: kode bahaya pada P2H sesuai form PT. REP (Sarana, Dump Truck, A2B).
--   AA = stop & perbaiki segera    -> otomatis STOP, baru boleh operasi setelah perbaikannya selesai
--   A  = perbaiki dalam 7,5 jam    -> menunggu arahan pengawas: STOP atau TETAP OPERASI
--   B  = perbaiki dalam 3 hari, C = perbaiki saat Service I / PS I -> tetap operasi sambil dijadwalkan
-- Laporan dari aplikasi lama (tanpa kode) diperlakukan seperti sebelumnya. Aman dijalankan ulang.
alter table public.p2h_reports
  add column if not exists bahaya text check (bahaya in ('AA', 'A', 'B', 'C')),
  add column if not exists keputusan text check (keputusan in ('STOP', 'MENUNGGU', 'OPERASI')),
  add column if not exists keputusan_alasan text,
  add column if not exists keputusan_oleh text,
  add column if not exists keputusan_at timestamptz;

-- Kode tertinggi dihitung server dari isi checklist, jadi tidak bisa diubah dari HP. Namanya sengaja lebih dulu dari myrep_p2h_cap.
create or replace function public.myrep_p2h_bahaya()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  select min(case x->>'kode' when 'AA' then '1AA' when 'A' then '2A' when 'B' then '3B' when 'C' then '4C' end) into new.bahaya
    from jsonb_array_elements(case when jsonb_typeof(new.checklist) = 'array' then new.checklist else '[]' end) x
    where x->>'status' = 'TIDAK BAIK';
  new.bahaya := substr(new.bahaya, 2);
  if new.bahaya is not null then new.condition_status := 'PERLU_PERBAIKAN'; end if;
  new.keputusan := case when new.bahaya is null then null when new.bahaya = 'AA' then 'STOP' when new.bahaya = 'A' then 'MENUNGGU' else 'OPERASI' end;
  new.keputusan_alasan := null; new.keputusan_oleh := null; new.keputusan_at := null;
  return new;
end $$;
drop trigger if exists myrep_p2h_bahaya on public.p2h_reports;
create trigger myrep_p2h_bahaya before insert on public.p2h_reports for each row execute function public.myrep_p2h_bahaya();

create or replace function public.myrep_p2h_peringatan()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if upper(new.condition_status) <> 'LAYAK' then
    perform public.myrep_beri_peringatan(case when new.bahaya = 'A' then 'P2H A' else 'P2H' end,
      case when new.bahaya in ('B', 'C') then 'SEDANG' else 'TINGGI' end, 'p2h_reports', new.id, new.employee_id,
      'Unit ' || new.unit_code || ': ' || case new.bahaya when 'AA' then 'STOP OPERASI (kode AA)' when 'A' then 'menunggu arahan pengawas (kode A)'
        when 'B' then 'perbaiki dalam 3 hari (kode B)' when 'C' then 'perbaiki saat Service I / PS I (kode C)' else replace(new.condition_status, '_', ' ') end, new.notes);
  end if;
  return null;
end $$;

-- Arahan pengawas untuk kode A. Alasannya wajib, sama dengan kolom ALASAN di form.
create or replace function public.p2h_putuskan(p_id uuid, p_operasi boolean, p_alasan text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r public.p2h_reports; v_alasan text := nullif(left(trim(p_alasan), 600), '');
  v_hasil text := case when p_operasi then 'TETAP OPERASI' else 'STOP OPERASI' end;
begin
  if not public.is_myrep_admin() then raise exception 'Hanya pengawas yang bisa memberi arahan.'; end if;
  if p_operasi is null then raise exception 'Pilih STOP atau TETAP OPERASI.'; end if;
  if v_alasan is null then raise exception 'Isi dulu alasannya.'; end if;
  select * into r from public.p2h_reports where id = p_id for update;
  if not found then raise exception 'P2H tidak ditemukan.'; end if;
  if r.bahaya is distinct from 'A' then raise exception 'Arahan hanya untuk temuan kode A. Kode AA wajib stop sampai selesai diperbaiki.'; end if;
  if r.status = 'CLOSED' then raise exception 'Unit ini sudah selesai diperbaiki.'; end if;
  update public.p2h_reports set keputusan = case when p_operasi then 'OPERASI' else 'STOP' end, keputusan_alasan = v_alasan,
    keputusan_oleh = public.myrep_nama_saya(), keputusan_at = now() where id = p_id;
  update public.myrep_alerts set status = 'SELESAI', tindak_lanjut = left(v_hasil || ': ' || v_alasan, 600) where source_table = 'p2h_reports' and source_id = p_id;
  perform public.myrep_beri_notif(array[r.employee_id], r.unit_code || ': ' || v_hasil, v_alasan || '. Oleh ' || public.myrep_nama_saya());
end $$;

revoke all on function public.myrep_p2h_bahaya() from public, anon, authenticated;
revoke all on function public.myrep_p2h_peringatan() from public, anon, authenticated;
revoke all on function public.p2h_putuskan(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.p2h_putuskan(uuid, boolean, text) to authenticated;
