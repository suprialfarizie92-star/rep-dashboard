-- =====================================================================
-- Backup otomatis mingguan ke Google Drive
-- Prasyarat: Edge Function `backup-drive` sudah di-deploy (verify_jwt = false;
-- fungsi itu memeriksa sendiri: rahasia jadwal atau login Admin).
-- Tidak ada yang perlu diisi manual: rahasia pemanggil dibuat ACAK oleh database,
-- disimpan terenkripsi di Vault, dan tidak pernah ditampilkan ke siapa pun.
-- Aman dijalankan ulang.
-- =====================================================================

create extension if not exists pg_net;

-- Rahasia acak 64 karakter, hanya dibuat bila belum ada.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'backup_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'backup_secret', 'Rahasia pemanggil Edge Function backup-drive (dibuat otomatis)');
  end if;
end $$;

-- Edge Function membaca rahasia lewat fungsi ini; hanya service_role (server) yang boleh memanggilnya.
create or replace function public.backup_rahasia()
returns text
language sql
stable
security definer
set search_path = vault, public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'backup_secret';
$$;
revoke all on function public.backup_rahasia() from public, anon, authenticated;
grant execute on function public.backup_rahasia() to service_role;

-- Setiap Minggu 19:00 UTC (Senin 03:00 WITA): panggil fungsi backup.
-- Jadwal snapshot-mingguan yang sudah ada (Sabtu 18:00 UTC) tetap berjalan; keduanya saling melengkapi.
select cron.unschedule('backup-drive-mingguan') where exists (select 1 from cron.job where jobname = 'backup-drive-mingguan');
select cron.schedule(
  'backup-drive-mingguan',
  '0 19 * * 0',
  $$
  select net.http_post(
    url := 'https://kjbsmftecmltintlcfgc.supabase.co/functions/v1/backup-drive',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-backup-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'backup_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);

-- Cek hasil:
--   select waktu, tabel, data_baru from public.audit_log where tabel in ('backup_drive', 'backup_drive_gagal') order by waktu desc limit 5;
