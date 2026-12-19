// Firebase Cloud Messaging HTTP v1 tanpa pustaka. Pesannya kosong: hanya membangunkan aplikasi, isi notifikasi tidak lewat Google.
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const teks = s => new TextEncoder().encode(s);

/** Isi file JSON akun layanan Firebase -> objek, atau null bila belum diisi / tidak lengkap. */
export function bacaAkun(s) {
  if (!s) return null;
  try { const a = JSON.parse(s); return a.project_id && a.client_email && a.private_key ? a : null; } catch { return null; }
}

export async function jwtAkun(akun, kini = Math.floor(Date.now() / 1000)) {
  const der = Uint8Array.from(atob(akun.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const kunci = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const isi = [{ alg: 'RS256', typ: 'JWT' }, { iss: akun.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: kini, exp: kini + 3600 }]
    .map(x => b64u(teks(JSON.stringify(x)))).join('.');
  return `${isi}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kunci, teks(isi)))}`;
}

export async function tokenFcm(akun) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await jwtAkun(akun) }) });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error(`izin Firebase ditolak: ${j.error_description || j.error || r.status}`);
  return j.access_token;
}

/** 'ok', 'mati' (aplikasi sudah dihapus dari HP), atau keterangan galat. */
export async function bangunkan(akun, token, tujuan) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(akun.project_id)}/messages:send`, { method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: tujuan, data: { jenis: 'ambil' }, android: { priority: 'HIGH', ttl: '86400s', collapse_key: 'ambil' } } }) });
  if (r.ok) return 'ok';
  const j = await r.json().catch(() => ({})), kode = j.error?.details?.find(d => d.errorCode)?.errorCode || j.error?.status || String(r.status);
  return kode === 'UNREGISTERED' ? 'mati' : kode;
}
