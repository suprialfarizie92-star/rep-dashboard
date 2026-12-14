-- =====================================================================
-- Backup otomatis mingguan ke Google Drive
-- Prasyarat (lihat supabase/PANDUAN-FITUR-BARU.md):
--   1. Edge Function `backup-drive` sudah di-deploy (dengan --no-verify-jwt).
--   2. Secret BACKUP_SECRET sudah diisi di Edge Functions → Secrets.
-- Lalu jalankan file ini SEKALI di SQL Editor, SETELAH mengganti GANTI_DENGAN_BACKUP_SECRET
-- di bawah dengan nilai BACKUP_SECRET yang sama persis. Jangan commit file yang sudah berisi rahasia.
-- =====================================================================

create extension if not exists pg_net;

-- Simpan rahasia di Vault (terenkripsi), bukan di teks jadwal.
do $$
begin
  if exists (select 1 from vault.secrets where name = 'backup_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'backup_secret'), 'GANTI_DENGAN_BACKUP_SECRET');
  else
    perform vault.create_secret('GANTI_DENGAN_BACKUP_SECRET', 'backup_secret', 'Rahasia pemanggil Edge Function backup-drive');
  end if;
end $$;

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
