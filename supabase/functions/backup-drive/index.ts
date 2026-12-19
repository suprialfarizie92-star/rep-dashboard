import { createClient } from 'jsr:@supabase/supabase-js@2';
// Server Supabase tidak mengizinkan impor dari cdn.sheetjs.com. Celah keamanan xlsx 0.18.5 hanya pada
// saat MEMBACA file Excel; fungsi ini hanya MENULIS, jadi aman dipakai di sini.
import * as XLSX from 'npm:xlsx@0.18.5';

// Backup otomatis ke Google Drive (folder "Backup REP Dashboard").
// Dipanggil oleh jadwal pg_cron tiap minggu (header x-backup-secret) atau oleh Admin dari Pengaturan (login Admin).
// Rahasia yang dipakai (Supabase > Edge Functions > Secrets):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN  — sudah ada, sama dengan upload-foto-drive
// Rahasia pemanggil jadwal dibuat otomatis di Vault database; tidak perlu diisi manual.
// Hasil tiap backup: 1 file Excel (satu sheet per menu, format sama dengan Backup Lengkap di aplikasi)
// dan 1 file JSON (data mentah persis, untuk pemulihan). Backup yang lebih lama dari SIMPAN file dihapus otomatis.
const FOLDER = 'Backup REP Dashboard';
const SIMPAN = 12; // jumlah backup terakhir yang disimpan (±3 bulan bila mingguan)
// Semua tabel ikut, termasuk yang dibuat nanti (daftarnya dari fungsi database backup_daftar). Foto laporan P2H, Breakdown, dan SAP tidak ikut karena terlalu besar.
const HANYA_JSON = ['snapshot_data', 'tes_jawaban', 'surat_template']; // isinya besar atau bukan untuk dibaca di Excel
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const balas = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function tokenGoogle() {
  const id = Deno.env.get('GOOGLE_CLIENT_ID'); const secret = Deno.env.get('GOOGLE_CLIENT_SECRET'); const refresh = Deno.env.get('GOOGLE_REFRESH_TOKEN');
  if (!id || !secret || !refresh) throw Object.assign(new Error('Google Drive belum disiapkan di server (rahasia belum diisi).'), { status: 503 });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }) });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw Object.assign(new Error(`Izin Google ditolak: ${j.error_description || j.error || r.status}`), { status: 502 });
  return j.access_token as string;
}

async function folderId(token: string) {
  const h = { Authorization: `Bearer ${token}` };
  // Hanya folder MILIK akun ini di root Drive-nya, bukan folder bernama sama yang dibagikan orang lain.
  const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false and 'me' in owners and 'root' in parents`);
  const l = await (await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, { headers: h })).json();
  if (l.files?.length) return l.files[0].id as string;
  const c = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] }) });
  const j = await c.json();
  if (!c.ok || !j.id) throw new Error(`Gagal membuat folder Drive: ${j.error?.message || c.status}`);
  return j.id as string;
}

async function unggah(token: string, parent: string, nama: string, tipe: string, isi: Uint8Array) {
  const batas = `b${crypto.randomUUID().replace(/-/g, '')}`;
  const enc = new TextEncoder();
  const kepala = enc.encode(`--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: nama, parents: [parent] })}\r\n--${batas}\r\nContent-Type: ${tipe}\r\n\r\n`);
  const ekor = enc.encode(`\r\n--${batas}--`);
  const badan = new Uint8Array(kepala.length + isi.length + ekor.length);
  badan.set(kepala, 0); badan.set(isi, kepala.length); badan.set(ekor, kepala.length + isi.length);
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${batas}` }, body: badan });
  const j = await r.json();
  if (!r.ok || !j.id) throw new Error(`Drive menolak unggahan ${nama}: ${j.error?.message || r.status}`);
  return j as { id: string; webViewLink?: string };
}

/** Hapus backup lama: per jenis file (xlsx/json) simpan SIMPAN terbaru. Hanya file buatan fungsi ini (awalan REP_Backup_Otomatis_). */
async function rapikan(token: string, parent: string) {
  const h = { Authorization: `Bearer ${token}` };
  const q = encodeURIComponent(`'${parent}' in parents and name contains 'REP_Backup_Otomatis_' and trashed=false`);
  const l = await (await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,createdTime)&orderBy=createdTime desc&pageSize=200`, { headers: h })).json();
  const files: { id: string; name: string }[] = l.files || [];
  let dihapus = 0;
  for (const ext of ['.xlsx', '.json']) {
    for (const f of files.filter(x => x.name.endsWith(ext)).slice(SIMPAN)) {
      const d = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE', headers: h });
      if (d.ok) dihapus += 1;
    }
  }
  return dihapus;
}

// deno-lint-ignore no-explicit-any
async function semua(admin: any, tabel: string, per = 1000) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += per) {
    const { data, error } = await admin.rpc('backup_tabel', { p_tabel: tabel, p_dari: from, p_batas: per });
    if (error) throw new Error(`${tabel}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < per) break;
  }
  return out;
}

const sel = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 32000) : typeof v === 'string' ? v.slice(0, 32000) : v);
const namaSheet = (s: string, dipakai: Set<string>) => {
  const dasar = s.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data';
  let n = dasar; let i = 2;
  while (dipakai.has(n)) { const ekor = `_${i++}`; n = dasar.slice(0, 31 - ekor.length) + ekor; }
  dipakai.add(n); return n;
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return balas({ error: 'Metode tidak didukung.' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    // Izin: jadwal (rahasia cocok) atau Admin yang sedang login.
    // Rahasia jadwal dibuat acak di Vault database (migrasi 20261214_backup_drive.sql) dan dibaca lewat fungsi
    // yang hanya boleh dipanggil service_role, jadi tidak ada yang perlu mengisi atau mengetahuinya.
    const { data: rahasiaVault } = await admin.rpc('backup_rahasia');
    const rahasia = String(rahasiaVault || Deno.env.get('BACKUP_SECRET') || '');
    const dikirim = req.headers.get('x-backup-secret') || '';
    const dariJadwal = rahasia.length >= 32 && dikirim.length === rahasia.length && dikirim === rahasia;
    if (!dariJadwal) {
      const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
      const { data: u } = await anon.auth.getUser();
      if (!u?.user) return balas({ error: 'Tidak berwenang.' }, 401);
      const { data: prof } = await admin.from('profiles').select('role').eq('user_id', u.user.id).maybeSingle();
      if (prof?.role !== 'admin') return balas({ error: 'Hanya Admin yang boleh menjalankan backup.' }, 403);
    }

    const appData = await semua(admin, 'app_data');
    const lain: Record<string, Record<string, unknown>[]> = {};
    const dilewati: string[] = [];
    const { data: daftar, error: galatDaftar } = await admin.rpc('backup_daftar');
    if (galatDaftar) throw new Error(`Daftar tabel: ${galatDaftar.message}`);
    for (const t of (daftar as string[]).filter(x => x !== 'app_data')) {
      try { lain[t] = await semua(admin, t, t === 'snapshot_data' || t === 'surat_template' ? 1 : 1000); } catch (e) { dilewati.push(`${t} (${(e as Error).message})`); }
    }

    // Excel: satu sheet per modul app_data + tabel lain.
    const wb = XLSX.utils.book_new();
    const dipakai = new Set<string>(['Info Backup']);
    const perModul = new Map<string, Record<string, unknown>[]>();
    appData.forEach(r => { const m = String(r.module); if (!perModul.has(m)) perModul.set(m, []); perModul.get(m)!.push(r); });
    const info: (string | number)[][] = [];
    [...perModul.keys()].sort().forEach(m => {
      const rows = perModul.get(m)!.sort((a, b) => Number(a.row_index) - Number(b.row_index));
      const head = [...new Set(rows.flatMap(r => Object.keys((r.data as Record<string, unknown>) || {})))];
      const aoa = head.length ? [head, ...rows.map(r => head.map(h => sel((r.data as Record<string, unknown>)?.[h])))] : [['Tidak ada data']];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), namaSheet(m, dipakai));
      info.push([m, rows.length]);
    });
    Object.entries(lain).forEach(([t, rows]) => {
      if (HANYA_JSON.includes(t)) { info.push([`${t} (hanya di JSON)`, rows.length]); return; }
      if (!rows.length) { info.push([t, 0]); return; }
      const head = [...new Set(rows.flatMap(r => Object.keys(r)))];
      const aoa = head.length ? [head, ...rows.map(r => head.map(h => sel(r[h])))] : [['Tidak ada data']];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), namaSheet(t, dipakai));
      info.push([t, rows.length]);
    });
    const waktu = new Date();
    const infoWs = XLSX.utils.aoa_to_sheet([['Backup otomatis REP Dashboard'], ['Waktu (UTC)', waktu.toISOString()], ['Pemicu', dariJadwal ? 'Jadwal mingguan' : 'Admin (manual)'], [], ['Modul / tabel', 'Jumlah baris'], ...info, [], ['Tidak ikut', 'Foto laporan P2H, Breakdown, dan SAP'], ...(dilewati.length ? [['GAGAL dibaca', dilewati.join(', ')]] : [])]);
    XLSX.utils.book_append_sheet(wb, infoWs, 'Info Backup');
    wb.SheetNames.unshift(wb.SheetNames.pop()!); // Info Backup di depan
    const xlsx = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }));
    const json = new TextEncoder().encode(JSON.stringify({ versi: 2, waktu: waktu.toISOString(), app_data: appData, ...lain }));

    const tgl = new Date(waktu.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', '_').replace(':', ''); // WITA
    const token = await tokenGoogle();
    const parent = await folderId(token);
    const fx = await unggah(token, parent, `REP_Backup_Otomatis_${tgl}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsx);
    await unggah(token, parent, `REP_Backup_Otomatis_${tgl}.json`, 'application/json', json);
    const dihapus = await rapikan(token, parent);

    await admin.from('audit_log').insert({ tabel: 'backup_drive', aksi: 'INSERT', module: 'Backup', user_id: null, data_baru: { file: `REP_Backup_Otomatis_${tgl}`, baris: appData.length, dilewati, dihapus } }).then(() => {}, () => {});
    return balas({ ok: true, file: `REP_Backup_Otomatis_${tgl}.xlsx`, url: fx.webViewLink, baris: appData.length, dilewati, dihapus });
  } catch (e) {
    const err = e as Error & { status?: number };
    await admin.from('audit_log').insert({ tabel: 'backup_drive_gagal', aksi: 'INSERT', module: 'Backup', user_id: null, data_baru: { error: err.message } }).then(() => {}, () => {});
    return balas({ error: err.message || 'Backup gagal.' }, err.status || 500);
  }
});
