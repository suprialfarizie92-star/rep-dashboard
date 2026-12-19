// Apakah kata sandi ini pernah bocor di internet (haveibeenpwned.com)? Yang dikirim hanya 5 huruf pertama sidik SHA-1,
// jadi kata sandinya tidak pernah keluar dari perangkat. Bila layanan itu tidak bisa dihubungi, dianggap aman supaya tidak menghalangi.
export const PESAN_BOCOR = 'Kata sandi ini pernah bocor di internet, jadi mudah ditebak. Pakai kata sandi lain.';
export async function sandiBocor(sandi) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(sandi)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(6000) });
    return r.ok && (await r.text()).split(/\r?\n/).some(b => { const [s, n] = b.split(':'); return s === h.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
