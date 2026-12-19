// Logika murni My REP (aplikasi HP): aturan shift, pembacaan absen, dan penyusunan sinkron ke matriks absensi.
import { tahunBaris } from './tnaTahun.js';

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
export const absenPalsu = r => {
  if (r?.review_status === 'DISETUJUI') return false; // keputusan pengawas menang atas penilaian otomatis
  if (r?.review_status === 'DITOLAK') return true;
  return r?.is_mocked === true || ['flagged', 'rejected'].includes(String(r?.status || '').toLowerCase());
};

/** Waktu mundur 4 jam: hari kerja baru mulai jam 04.00 WITA, jadi masuk shift malam lewat tengah malam tetap ikut hari shiftnya. */
const mundurShift = iso => { const t = new Date(iso).getTime(); return Number.isNaN(t) ? '' : new Date(t - 4 * 36e5).toISOString(); };
export const hariKerja = iso => getWitaParts(mundurShift(iso))?.tanggal || '';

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
    const p = getWitaParts(mundurShift(waktu(r)));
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

/** Urutan tampil hasil FTW: yang paling perlu perhatian di atas. */
export const URUT_FTW = { 'TIDAK FIT': 0, PANTAU: 1, FIT: 2 };

export const sapTerlambat = (r, hariIni) => String(r?.status || '').toUpperCase() !== 'CLOSED' && !!r?.due_date && String(r.due_date).slice(0, 10) < hariIni;

const samaNama = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Isi tanggal lulus iPeak ke TNA_Realisasi pada baris karyawan di tahun kelulusannya. Tanggal yang sudah ada tidak disentuh. */
export function susunTraining({ hasil, realisasi, training, cariKaryawan }) {
  const lulus = new Map(); // karyawan -> tanggal lulus pertama
  hasil.forEach(h => { const t = tanggalWita(h.created_at); if (!lulus.has(h.employee_id) || t < lulus.get(h.employee_id)) lulus.set(h.employee_id, t); });
  const updates = [], belumCocok = [];
  let sudahAda = 0;
  lulus.forEach((tgl, id) => {
    const e = cariKaryawan(id);
    const baris = realisasi.find(x => tahunBaris(x) === Number(tgl.slice(0, 4)) && samaNama(x.data?.AMODI) === samaNama(e.nik));
    if (!baris) { belumCocok.push(e.nama); return; }
    const kolom = Object.keys(baris.data).find(k => samaNama(k) === samaNama(training)) || training;
    const lama = String(baris.data[kolom] ?? '').trim();
    if (lama && lama !== '-' && lama !== '0') { sudahAda += 1; return; }
    updates.push({ row_index: baris.row_index, data: { ...baris.data, [kolom]: tgl }, versi: baris.updated_at });
  });
  return { updates, sudahAda, belumCocok };
}

/** Kemajuan induksi per karyawan aktif. Yang belum lulus di atas. */
export function rekapInduksi({ materi, hasil, employees }) {
  const aktif = new Set(materi.filter(m => m.jenis === 'INDUKSI' && m.active).map(m => m.id)), soal = materi.find(m => m.jenis === 'SOAL_INDUKSI')?.id;
  const per = new Map();
  hasil.forEach(h => {
    const r = per.get(h.employee_id) || { baca: new Set(), nilai: null, lulus: false };
    if (aktif.has(h.material_id) && h.passed) r.baca.add(h.material_id);
    if (soal && h.material_id === soal) { r.nilai = Math.max(r.nilai ?? 0, h.score); r.lulus ||= h.passed; }
    per.set(h.employee_id, r);
  });
  return employees.filter(e => e.active !== false).map(e => {
    const r = per.get(e.id), dibaca = r?.baca.size || 0;
    return { id: e.id, nik: e.employee_no, nama: e.full_name, dept: e.department, dibaca, jumlah: aktif.size, nilai: r?.nilai ?? null, status: r?.lulus ? 'LULUS' : r?.nilai != null ? 'BELUM LULUS' : dibaca ? 'MEMBACA' : 'BELUM MULAI' };
  }).sort((a, b) => (a.status === 'LULUS') - (b.status === 'LULUS') || String(a.nama).localeCompare(String(b.nama)));
}

/** Baris total dari laporan bulanan per departemen. */
export const jumlahLaporan = baris => baris.reduce((t, b) => { Object.entries(b).forEach(([k, v]) => { if (k !== 'dept') t[k] = (t[k] || 0) + Number(v || 0); }); return t; }, { dept: 'TOTAL' });
const persen = (a, b) => (Number(b) ? `${(Number(a) / Number(b) * 100).toFixed(1).replace('.', ',')}%` : '—');
export const barisLaporan = b => ({ ...b, atr: persen(b.atr_hadir, b.atr_total), ftwPct: persen(b.hari_ftw, b.hari_hadir), p2hPct: persen(b.hari_p2h, b.hari_unit), pelaporPct: persen(b.pelapor_sap, b.karyawan), sapPct: persen(b.sap_selesai, b.sap) });

/* ---------- Kepatuhan harian ---------- */
/** P2H diwajibkan untuk operator dan driver, sama dengan hitungan laporan bulanan. */
export const wajibP2h = jabatan => /operator|driver/i.test(String(jabatan || ''));
export const normUnit = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Siapa yang bekerja pada `tanggal` (absen masuk di HP, atau W/M di matriks absensi) dan apakah FTW / P2H-nya sudah diisi.
 * @returns {{id,nik,nama,dept,jabatan,sumber,ftw:string|null,p2h:boolean|null,lengkap:boolean}[]} yang belum lengkap di atas
 */
export function kepatuhanHarian({ employees, absensi, ftw, p2h, matriks, tanggal, cariKaryawan }) {
  const periode = tanggal.slice(0, 7), hari = String(Number(tanggal.slice(8)));
  const padaHari = (rows, waktu) => rows.filter(r => hariKerja(waktu(r)) === tanggal);
  const masuk = new Set(padaHari(absensi, r => r.client_time || r.created_at).filter(r => jenisAbsen(r) === 'in' && !absenPalsu(r)).map(r => r.employee_id));
  const hasilFtw = new Map();
  padaHari(ftw, r => r.submitted_at).sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at)).forEach(r => hasilFtw.set(r.employee_id, r.fit_result || 'TERISI'));
  const sudahP2h = new Set(padaHari(p2h, r => r.submitted_at || r.created_at).map(r => r.employee_id));
  const nikMatriks = new Set(matriks.filter(x => x.data?.Periode === periode && /^(W|M)$/i.test(String(x.data?.[hari] ?? '').trim())).map(x => String(x.data.AMODI ?? '').trim().toLowerCase()).filter(Boolean));
  return employees.filter(e => e.active !== false).map(e => {
    const { jabatan, dept, nama, nik } = cariKaryawan(e.id);
    const sumber = masuk.has(e.id) ? 'Absen HP' : nikMatriks.has(String(nik).trim().toLowerCase()) ? 'Matriks absensi' : '';
    const f = hasilFtw.get(e.id) || null, p = wajibP2h(jabatan) ? sudahP2h.has(e.id) : null;
    return { id: e.id, nik, nama, dept, jabatan, sumber, ftw: f, p2h: p, lengkap: Boolean(f) && p !== false };
  }).filter(r => r.sumber).sort((a, b) => a.lengkap - b.lengkap || String(a.dept).localeCompare(String(b.dept)) || String(a.nama).localeCompare(String(b.nama)));
}

/** Ringkasan kepatuhan per departemen, yang paling rendah di atas, diakhiri TOTAL. */
export function kepatuhanDept(baris) {
  const per = new Map(), kosong = dept => ({ dept, bekerja: 0, ftw: 0, wajib: 0, p2h: 0, lengkap: 0 }), total = kosong('TOTAL');
  baris.forEach(r => {
    if (!per.has(r.dept)) per.set(r.dept, kosong(r.dept));
    [per.get(r.dept), total].forEach(t => { t.bekerja += 1; t.ftw += r.ftw ? 1 : 0; t.wajib += r.p2h === null ? 0 : 1; t.p2h += r.p2h ? 1 : 0; t.lengkap += r.lengkap ? 1 : 0; });
  });
  return baris.length ? [...[...per.values()].sort((a, b) => a.lengkap / a.bekerja - b.lengkap / b.bekerja || String(a.dept).localeCompare(String(b.dept))), total] : [];
}
export const persenDari = persen;

/* ---------- Riwayat per unit ---------- */
/** Gabungkan P2H dan breakdown per nomor unit. Unit yang paling sering rusak di atas. */
export function riwayatUnit({ p2h, breakdown }) {
  const per = new Map();
  const ambil = (kode, jenis) => {
    const key = normUnit(kode);
    if (!key) return null;
    if (!per.has(key)) per.set(key, { key, unit: String(kode).trim().toUpperCase(), jenis: '', p2h: 0, temuan: 0, rusak: 0, terbuka: 0, hm: null, terakhir: '', kejadian: [] });
    const u = per.get(key);
    if (!u.jenis && jenis) u.jenis = jenis;
    return u;
  };
  const catat = (u, x) => { u.kejadian.push(x); if (x.waktu > u.terakhir) u.terakhir = x.waktu; };
  p2h.forEach(r => {
    const u = ambil(r.unit_code, r.unit_type); if (!u) return;
    const buruk = String(r.condition_status).toUpperCase() !== 'LAYAK', waktu = r.submitted_at || r.created_at;
    u.p2h += 1; u.temuan += buruk ? 1 : 0;
    if (r.hm_km && (!u.hm || waktu > u.hm.waktu)) u.hm = { nilai: r.hm_km, waktu };
    catat(u, { tabel: 'p2h_reports', jenis: 'P2H', buruk, waktu, r });
  });
  breakdown.forEach(r => {
    const u = ambil(r.hull_no, r.unit_type); if (!u) return;
    const terbuka = ['OPEN', 'PROGRESS'].includes(r.status);
    u.rusak += 1; u.terbuka += terbuka ? 1 : 0;
    catat(u, { tabel: 'breakdown_reports', jenis: 'Breakdown', buruk: true, terbuka, waktu: r.created_at, r });
  });
  per.forEach(u => u.kejadian.sort((a, b) => String(b.waktu).localeCompare(String(a.waktu))));
  return [...per.values()].sort((a, b) => b.rusak - a.rusak || b.temuan - a.temuan || String(b.terakhir).localeCompare(String(a.terakhir)));
}
