// Memulihkan data dari cadangan Google Drive (REP_Backup_Otomatis_*.json) ke database.
//
//   node scripts/pulihkan-cadangan.mjs <berkas.json>                         hanya membandingkan, tidak mengubah apa pun
//   node scripts/pulihkan-cadangan.mjs <berkas.json> --jalankan              mengisi baris yang hilang
//   node scripts/pulihkan-cadangan.mjs <berkas.json> --jalankan --timpa      juga mengembalikan baris yang sudah berubah
//   tambahkan --tabel=app_data,employees untuk tabel tertentu saja
//
// Perlu dua variabel lingkungan: SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (Supabase > Project Settings > API). Jangan simpan kuncinya di berkas.
// Akun login (auth.users) dan foto laporan tidak ada di cadangan. Karyawan yang akun loginnya ikut terhapus harus dibuatkan akun lagi lebih dulu.
import fs from 'node:fs';

// Tabel induk lebih dulu, supaya baris yang merujuknya bisa masuk.
const INDUK = ['app_data', 'profiles', 'employees', 'work_areas', 'tes_paket', 'tes_soal', 'tes_sesi', 'tes_peserta', 'tes_pesan', 'ipeak_materials', 'meetings', 'pendaftaran_tautan'];

export async function pulihkan(isi, rpc, { jalankan = false, timpa = false, tabel = null, catat = console.log } = {}) {
  const ada = Object.keys(isi).filter(t => Array.isArray(isi[t]) && isi[t].length && (!tabel || tabel.includes(t)));
  const urut = [...INDUK.filter(t => ada.includes(t)), ...ada.filter(t => !INDUK.includes(t)).sort()];
  let gagal = 0;
  for (const t of urut) {
    try {
      if (!jalankan) {
        let kini = 0;
        for (let n = 1000; n === 1000; kini += n) n = (await rpc('backup_tabel', { p_tabel: t, p_dari: kini, p_batas: 1000 })).length;
        catat(`${t}: ${isi[t].length} baris di cadangan, ${kini} baris sekarang`);
      } else {
        let n = 0; const per = ['snapshot_data', 'surat_template'].includes(t) ? 1 : 500;
        for (let i = 0; i < isi[t].length; i += per) n += Number(await rpc('pulihkan_tabel', { p_tabel: t, p_baris: isi[t].slice(i, i + per), p_timpa: timpa }));
        catat(`${t}: ${n} dari ${isi[t].length} baris ${timpa ? 'dipulihkan' : 'yang hilang diisi kembali'}`);
      }
    } catch (e) { gagal += 1; catat(`${t}: GAGAL, ${e.message}`); }
  }
  return gagal;
}

if (process.argv[1]?.endsWith('pulihkan-cadangan.mjs')) {
  const [berkas, ...opsi] = process.argv.slice(2), { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: kunci } = process.env;
  if (!berkas || !url || !kunci) { console.error('Pemakaian: lihat keterangan di awal berkas ini. SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY harus diisi.'); process.exit(2); }
  const rpc = async (nama, badan) => {
    const r = await fetch(`${url}/rest/v1/rpc/${nama}`, { method: 'POST', headers: { apikey: kunci, Authorization: `Bearer ${kunci}`, 'Content-Type': 'application/json' }, body: JSON.stringify(badan) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
    return j;
  };
  const isi = JSON.parse(fs.readFileSync(berkas, 'utf8')), t = opsi.find(o => o.startsWith('--tabel='));
  console.log(`Cadangan dibuat ${isi.waktu}`);
  const gagal = await pulihkan(isi, rpc, { jalankan: opsi.includes('--jalankan'), timpa: opsi.includes('--timpa'), tabel: t ? t.slice(8).split(',') : null });
  process.exitCode = gagal ? 1 : 0;
}
