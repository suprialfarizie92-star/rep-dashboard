import { createClient } from 'jsr:@supabase/supabase-js@2';

// Admin mengatur ulang password akun lain. Mengubah password pengguna lain butuh service_role,
// jadi dijalankan di sini (server), bukan di browser. Hanya akun ber-role 'admin' yang boleh memanggil.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const balas = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const kuat = (p: string) => p.length >= 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return balas({ error: 'Metode tidak didukung.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } });
    const { data: u, error: eu } = await anon.auth.getUser();
    if (eu || !u?.user) return balas({ error: 'Sesi login tidak valid.' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: prof } = await admin.from('profiles').select('role').eq('user_id', u.user.id).maybeSingle();
    if (prof?.role !== 'admin') return balas({ error: 'Hanya Admin yang boleh mengatur ulang password.' }, 403);

    const { user_id, password } = await req.json().catch(() => ({}));
    if (typeof user_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user_id)) return balas({ error: 'Akun tidak dikenal.' }, 400);
    if (user_id === u.user.id) return balas({ error: 'Untuk akun sendiri, pakai Pengaturan → Akun saya.' }, 400);
    if (typeof password !== 'string' || !kuat(password)) return balas({ error: 'Password minimal 8 karakter dengan huruf besar, huruf kecil, angka, dan simbol.' }, 400);

    const { data: target } = await admin.from('profiles').select('username').eq('user_id', user_id).maybeSingle();
    if (!target) return balas({ error: 'Akun tidak ditemukan.' }, 404);

    const { error } = await admin.auth.admin.updateUserById(user_id, { password });
    if (error) return balas({ error: `Password belum dapat diatur ulang: ${error.message}` }, 400);

    // Keluarkan semua perangkat yang masih login dengan password lama (fungsi dari migrasi 20261214_fitur_baru.sql).
    const { error: eSesi } = await admin.rpc('admin_cabut_sesi', { p_user: user_id });

    // Catat siapa mengatur ulang password siapa (tanpa menyimpan passwordnya).
    await admin.from('audit_log').insert({ aksi: 'UPDATE', tabel: 'reset_password', module: 'Akun', user_id: u.user.id, data_baru: { akun: target.username, keterangan: 'Password diatur ulang oleh Admin' } }).then(() => {}, () => {});
    return balas({ ok: true, sesi_dicabut: !eSesi });
  } catch (e) {
    return balas({ error: (e as Error).message || 'Terjadi kesalahan.' }, 500);
  }
});
