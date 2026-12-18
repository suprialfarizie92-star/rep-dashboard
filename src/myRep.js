// Logika murni My REP (aplikasi HP): aturan shift, pembacaan absen, dan penyusunan sinkron ke matriks absensi.
const WITA_TZ = 'Asia/Makassar';

const getWitaParts = iso => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: WITA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short'
  });
  const parts = {};
  fmt.formatToParts(d).forEach(p => {
    parts[p.type] = p.value;
  });
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute || 0);
  const tanggal = `${parts.year}-${parts.month}-${parts.day}`;
  const periode = `${parts.year}-${parts.month}`;
  const hari = Number(parts.day);
  return { tanggal, periode, hari, hour, minute, weekday: parts.weekday, date: d };
};

/**
 * Klasifikasi jam shift PT. REP (WITA) -> kode matriks ATR ('W' atau 'M'):
 * - Operator (3 shift): 07-15 (W), 15-23 (W), 23-07 (M); khusus Jumat: 07-19 (W), 19-07 (M)
 * - Staff office & admin: 07-18 (W)
 * - GL & non-shift: 06-18 (W), 18-06 (M)
 * - Selain operator: 07-18 (W), 19-07 (M)
 */
export function tentukanShiftDanKode(jabatan, iso) {
  const p = getWitaParts(iso);
  if (!p) return { kode: 'W', shift: '—', periode: '', hari: 0, tanggal: '' };
  const j = String(jabatan || '').toLowerCase();
  const h = p.hour + p.minute / 60;
  const isJumat = p.weekday === 'Fri';

  const isOperator = j.includes('operator');
  const isGlOrNonShift = /\bgl\b/.test(j) || j.includes('group leader') || j.includes('nonshift') || j.includes('non-shift') || j.includes('non shift');
  const isStaffOffice = ['staff', 'office', 'admin', 'adm ', 'planner', 'hr ', 'she ', 'logistic', 'logistik'].some(k => j.includes(k)) || j === 'hr' || j === 'she' || j === 'adm';

  let kode = 'W';
  let shift = 'Siang';

  if (isOperator) {
    if (isJumat) {
      if (h >= 5 && h < 17) {
        kode = 'W';
        shift = 'Op Jumat S1 (07–19)';
      } else {
        kode = 'M';
        shift = 'Op Jumat S2 (19–07)';
      }
    } else {
      if (h >= 5 && h < 13) {
        kode = 'W';
        shift = 'Op S1 (07–15)';
      } else if (h >= 13 && h < 21) {
        kode = 'W';
        shift = 'Op S2 (15–23)';
      } else {
        kode = 'M';
        shift = 'Op S3 (23–07)';
      }
    }
  } else if (isStaffOffice) {
    kode = 'W';
    shift = 'Staff/Admin (07–18)';
  } else if (isGlOrNonShift) {
    if (h >= 4 && h < 16) {
      kode = 'W';
      shift = 'GL/Non-Shift (06–18)';
    } else {
      kode = 'M';
      shift = 'GL/Non-Shift (18–06)';
    }
  } else {
    if (h >= 5 && h < 17) {
      kode = 'W';
      shift = 'Non-Op Siang (07–18)';
    } else {
      kode = 'M';
      shift = 'Non-Op Malam (19–07)';
    }
  }

  return { kode, shift, periode: p.periode, hari: p.hari, tanggal: p.tanggal };
}

const normNama = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** 'in' | 'out'. Android mengisi `kind`; web-HP mengisi kind='presence' dan arahnya di `event_type`. */
export function jenisAbsen(r) {
  const t = `${r?.kind || ''} ${r?.event_type || ''}`.toLowerCase();
  return /out|pulang/.test(t) ? 'out' : 'in';
}

/** Absen yang tidak boleh dihitung hadir: lokasi palsu atau ditolak/ditandai sistem. */
export const absenPalsu = r => r?.is_mocked === true || ['flagged', 'rejected'].includes(String(r?.status || '').toLowerCase());

/** Tanggal 'YYYY-MM-DD' menurut WITA. */
export const tanggalWita = iso => getWitaParts(iso)?.tanggal || '';

/** Awal bulan WITA dikurangi sehari sebagai toleransi jam HP; penyaringan tepatnya di susunSinkron. */
export const awalBulanWita = periode => new Date(new Date(`${periode}-01T00:00:00+08:00`).getTime() - 864e5).toISOString();

/** Ambil semua baris (Supabase membatasi 1000 per permintaan). `buat` harus memberi query baru dengan urutan tetap. */
export async function ambilSemua(buat) {
  let semua = [];
  for (;;) {
    const { data, error } = await buat().range(semua.length, semua.length + 999);
    if (error) return { data: null, error };
    semua = semua.concat(data || []);
    if (!data || data.length < 1000) return { data: semua, error: null };
  }
}

/** Jam absen berasal dari HP. Janggal bila lebih maju dari waktu diterima server, atau terlambat dikirim lebih dari 7 hari. */
export function waktuJanggal(r) {
  if (!r.client_time || !r.created_at) return false;
  const selisih = new Date(r.created_at) - new Date(r.client_time);
  return selisih < -10 * 60e3 || selisih > 7 * 864e5;
}

/** Periode 'YYYY-MM' sebelumnya. */
export const periodeSebelum = p => { const [t, b] = p.split('-').map(Number); return b === 1 ? `${t - 1}-12` : `${t}-${String(b - 1).padStart(2, '0')}`; };

/** Peta NIK/AMODI -> jabatan resmi dari Data Karyawan. */
export function petaJabatan(data) {
  const m = new Map();
  (data || []).filter(x => x.module === 'Data_Karyawan').forEach(x => {
    const amodi = String(x.data?.Amodi ?? x.data?.AMODI ?? '').trim().toLowerCase();
    const jabatan = String(x.data?.Jabatan ?? '').trim();
    if (amodi && jabatan) m.set(amodi, jabatan);
  });
  return m;
}

/** Susun isian W/M untuk sel matriks yang masih kosong. Sel yang sudah terisi tidak disentuh. */
export function susunSinkron({ absensi, matriks, periode, cariKaryawan }) {
  const byNik = new Map();
  const byNama = new Map();
  matriks.forEach(x => {
    if (x.data?.AMODI) byNik.set(String(x.data.AMODI).trim().toLowerCase(), x);
    const nama = normNama(x.data?.Nama);
    if (nama) byNama.set(nama, byNama.has(nama) ? null : x); // nama kembar: jangan menebak
  });
  const waktu = r => r.client_time || r.created_at;
  const perBaris = new Map();
  const belumCocok = new Set();
  let diisi = 0, sudahTerisi = 0, palsu = 0, janggal = 0;
  [...absensi].sort((a, b) => new Date(waktu(a)) - new Date(waktu(b))).forEach(r => {
    if (jenisAbsen(r) === 'out') return;
    const p = getWitaParts(waktu(r));
    if (!p || p.periode !== periode) return;
    if (absenPalsu(r)) { palsu += 1; return; }
    if (waktuJanggal(r)) { janggal += 1; return; }
    const e = cariKaryawan(r.employee_id);
    const baris = (e.nik !== '—' && byNik.get(String(e.nik).trim().toLowerCase())) || byNama.get(normNama(e.nama));
    if (!baris) { belumCocok.add(e.nama); return; }
    const hari = String(p.hari);
    const draf = perBaris.get(baris.row_index)?.data || { ...baris.data };
    if (String(draf[hari] ?? '').trim() !== '') { sudahTerisi += 1; return; }
    draf[hari] = tentukanShiftDanKode(e.jabatan || baris.data?.Jabatan || e.dept, waktu(r)).kode;
    perBaris.set(baris.row_index, { row_index: baris.row_index, data: draf, versi: baris.updated_at });
    diisi += 1;
  });
  return { updates: [...perBaris.values()], diisi, sudahTerisi, palsu, janggal, belumCocok: [...belumCocok] };
}
