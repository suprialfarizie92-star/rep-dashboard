-- =====================================================================
-- SMKP: tab Program kerja (TSP) dan Anggaran (RKAB)  (15 Des 2026)
-- Jalankan SEKALI di Supabase -> SQL Editor. Aman dijalankan ulang.
--
-- Data TSP dan RKAB disimpan di app_data (module 'SMKP_TSP' dan 'SMKP_RKAB').
-- Akun yang sudah punya izin menu SMKP (dilihat dari izin SMKP_Elemen) otomatis
-- mendapat izin yang sama untuk kedua modul ini. Tanpa langkah ini, hanya Admin
-- yang bisa melihat dan mengisi TSP/RKAB sampai izin akun disimpan ulang di Pengaturan.
-- =====================================================================
insert into public.module_permissions (user_id, module_key, can_read, can_write)
select mp.user_id, m.module_key, mp.can_read, mp.can_write
from public.module_permissions mp
cross join (values ('SMKP_TSP'), ('SMKP_RKAB')) as m(module_key)
where mp.module_key = 'SMKP_Elemen'
on conflict (user_id, module_key) do update
set can_read = excluded.can_read, can_write = excluded.can_write;
