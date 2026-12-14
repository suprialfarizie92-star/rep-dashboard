// Syarat password sama dengan saat Admin membuat akun.
export function cekPasswordBaru(baru, ulang, lama = '') {
  if (baru.length < 8) return 'Password baru minimal 8 karakter.';
  if (!/[a-z]/.test(baru) || !/[A-Z]/.test(baru) || !/\d/.test(baru) || !/[^A-Za-z0-9]/.test(baru)) return 'Password baru harus memuat huruf besar, huruf kecil, angka, dan simbol.';
  if (baru !== ulang) return 'Ulangi password baru belum sama.';
  if (lama && baru === lama) return 'Password baru tidak boleh sama dengan password lama.';
  return '';
}
