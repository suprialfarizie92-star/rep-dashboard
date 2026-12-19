// Web Push tanpa pustaka luar: enkripsi aes128gcm (RFC 8291) dan tanda tangan VAPID (RFC 8292) memakai WebCrypto.
const enc = new TextEncoder();
const gabung = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; a.forEach(x => { o.set(x, i); i += x.length; }); return o; };
export const keB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const dariB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };

async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8));
}

/** `uji` ({ kunci, salt }) hanya untuk mencocokkan dengan contoh di RFC. */
export async function enkripsi(teks, p256dh, auth, uji = {}) {
  const ua = dariB64(p256dh), salt = uji.salt || crypto.getRandomValues(new Uint8Array(16));
  const as = uji.kunci || await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const rahasia = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, ECDH, false, []) }, as.privateKey, 256));
  const ikm = await hkdf(dariB64(auth), rahasia, gabung(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const isi = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), gabung(enc.encode(teks), new Uint8Array([2])));
  return gabung(salt, new Uint8Array([0, 0, 16, 0, asPub.length]), asPub, new Uint8Array(isi)); // ukuran rekaman 4096
}

export async function buatVapid() {
  const k = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']);
  return JSON.stringify({ publik: keB64(await crypto.subtle.exportKey('raw', k.publicKey)), privat: await crypto.subtle.exportKey('jwk', k.privateKey) });
}

export async function kepalaVapid(endpoint, vapid, subjek, kini = Date.now()) {
  const kunci = await crypto.subtle.importKey('jwk', vapid.privat, ECDSA, false, ['sign']);
  const b = o => keB64(enc.encode(JSON.stringify(o)));
  const isi = `${b({ typ: 'JWT', alg: 'ES256' })}.${b({ aud: new URL(endpoint).origin, exp: Math.floor(kini / 1000) + 12 * 3600, sub: subjek })}`;
  const ttd = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kunci, enc.encode(isi));
  return `vapid t=${isi}.${keB64(ttd)}, k=${vapid.publik}`;
}
