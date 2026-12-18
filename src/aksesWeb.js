// Siapa yang boleh masuk website: peran penulis, atau akun yang punya minimal satu izin menu.
export function bolehMasukWeb(profil, izin) {
  if (!profil) return false;
  if (['admin', 'hr', 'editor'].includes(profil.role)) return true;
  return (izin || []).some(p => p.can_read || p.can_write);
}

/** Tombol Google hanya berguna bila provider-nya aktif di Supabase. */
export async function googleAktif() {
  try {
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: key } });
    return res.ok && (await res.json())?.external?.google === true;
  } catch { return false; }
}

/** Login Google yang ditolak kembali ke web dengan keterangan error di alamat. */
export function pesanGagalMasuk(teks) {
  const p = new URLSearchParams(String(teks || '').replace(/^[#?]/, ''));
  if (!p.get('error')) return '';
  return /signup|sign up/i.test(`${p.get('error_code')} ${p.get('error_description')}`)
    ? 'Akun Google ini belum terdaftar. Minta Admin mendaftarkannya dulu.'
    : `Login gagal: ${p.get('error_description') || p.get('error')}`;
}
