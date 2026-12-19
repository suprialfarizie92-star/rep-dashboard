import { createClient } from 'jsr:@supabase/supabase-js@2';
import { buatVapid, enkripsi, kepalaVapid } from './webpush.js';
import { bacaAkun, bangunkan, tokenFcm } from './fcm.js';

// Notifikasi My REP: web (iPhone dan browser) dan Android lewat Firebase Cloud Messaging (FCM).
//   GET  : kunci publik untuk mendaftarkan HP (memang boleh diketahui siapa saja).
//   POST : kirim antrean. Dipanggil trigger database dengan rahasia x-notif-secret.
// verify_jwt = false. Rahasia dan kunci VAPID dibuat otomatis di Vault, tidak ada yang diisi manual.
// FCM aktif hanya bila secret FCM_SERVICE_ACCOUNT (isi file JSON akun layanan Firebase) diisi. Tanpa itu Android tetap mengambil sendiri tiap 15 menit.
const SUBJEK = 'https://myrep-pwa.vercel.app';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const balas = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
type Kiriman = { penerima: string; endpoint: string; p256dh: string; auth: string; judul: string; isi: string | null; fcm: string | null };

async function rpc(nama: string, isi = {}) {
  const { data, error } = await db.rpc(nama, isi);
  if (error) throw new Error(`${nama}: ${error.message}`);
  return data;
}
const ambilVapid = async () => JSON.parse(await rpc('notif_server_vapid') || await rpc('notif_server_vapid', { p_baru: await buatVapid() }));

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (req.method === 'GET') return balas({ kunci: (await ambilVapid()).publik });
    const rahasia = await rpc('notif_server_rahasia');
    if (!rahasia || req.headers.get('x-notif-secret') !== rahasia) return balas({ error: 'Tidak diizinkan.' }, 401);
    const vapid = await ambilVapid(), antrean = await rpc('notif_server_antrean') as Kiriman[];
    const mati = new Set<string>(); let terkirim = 0, gagal = 0;
    // Android: cukup dibangunkan sekali per HP, lalu HP mengambil isinya sendiri.
    const android = [...new Map(antrean.filter(a => a.fcm).map(a => [a.penerima, a])).values()];
    const akun = android.length ? bacaAkun(Deno.env.get('FCM_SERVICE_ACCOUNT')) : null;
    if (akun) {
      try {
        const token = await tokenFcm(akun);
        for (let i = 0; i < android.length; i += 20) {
          await Promise.all(android.slice(i, i + 20).map(async a => {
            const h = await bangunkan(akun, token, a.fcm!).catch(e => (e as Error).message);
            if (h === 'ok') terkirim += 1; else { gagal += 1; if (h === 'mati') mati.add(a.penerima); else console.error('fcm', h); }
          }));
        }
      } catch (e) { gagal += android.length; console.error('fcm', (e as Error).message); }
    }
    const web = antrean.filter(a => a.endpoint);
    for (let i = 0; i < web.length; i += 20) {
      await Promise.all(web.slice(i, i + 20).map(async a => {
        try {
          const r = await fetch(a.endpoint, {
            method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
            headers: { Authorization: await kepalaVapid(a.endpoint, vapid, SUBJEK), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' },
            body: await enkripsi(JSON.stringify({ judul: a.judul, isi: a.isi || '' }), a.p256dh, a.auth)
          });
          if (r.ok) terkirim += 1;
          else { gagal += 1; if (r.status === 404 || r.status === 410) mati.add(a.penerima); else console.error('push', new URL(a.endpoint).host, r.status); }
        } catch (e) { gagal += 1; console.error('push', (e as Error).message); }
      }));
    }
    if (mati.size) await rpc('notif_server_buang', { p_id: [...mati] }); // izinnya sudah dicabut di HP
    return balas({ terkirim, gagal, dibuang: mati.size });
  } catch (e) {
    console.error((e as Error).message);
    return balas({ error: 'Notifikasi gagal diproses.' }, 500);
  }
});
