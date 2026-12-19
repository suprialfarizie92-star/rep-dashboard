import { useKolomTetap } from './kolomTetap.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
// Library Excel cukup besar: baru dimuat saat impor/ekspor dipakai, bukan saat aplikasi dibuka.
const muatXlsx = () => import('xlsx');
import { isSupabaseConfigured, supabase } from './supabase';
import Icon from './Icon.jsx';
import { MODULES } from './modules.js';
import { ModeToggle, ThemeDots, useAppearance } from './appearance.jsx';
import Dashboard from './Dashboard.jsx';
import SidebarNav from './SidebarNav.jsx';
import { daftarSpip, terapkanUnit, sisaHari as sisaSpipHari } from './spip.js';
import { adalahMagang } from './absensi.js';
import Laporan from './Laporan.jsx';
import { NAV, TAB_LABEL } from './nav.js';
import { bacaCache, bacaProfilCache, hapusCache, simpanCache, simpanProfilCache, terapkanPerubahan } from './dataCache.js';
import { bacaAntrean, ringkasGagal, useSinkronAbsensi } from './offlineAbsensi.js';
// Halaman dimuat saat dibuka (bukan semuanya sekaligus) supaya aplikasi cepat terbuka, terutama di HP.
const SettingsPage = React.lazy(() => import('./Settings.jsx'));
const Training = React.lazy(() => import('./Training.jsx'));
const Lisensi = React.lazy(() => import('./Lisensi.jsx'));
const Rooster = React.lazy(() => import('./Rooster.jsx'));
const DokumenKaryawan = React.lazy(() => import('./DokumenKaryawan.jsx'));
const SheReports = React.lazy(() => import('./SheReports.jsx'));
const Spip = React.lazy(() => import('./Spip.jsx'));
const Absensi = React.lazy(() => import('./Absensi.jsx'));
const MyRepHub = React.lazy(() => import('./MyRepHub.jsx'));
const Analisis = React.lazy(() => import('./Analisis.jsx'));
const Smkp = React.lazy(() => import('./Smkp.jsx'));
const TesHR = React.lazy(() => import('./TesHR.jsx'));
const TesKandidat = React.lazy(() => import('./TesKandidat.jsx'));
const Daftar = React.lazy(() => import('./Daftar.jsx'));
const Pendaftaran = React.lazy(() => import('./Pendaftaran.jsx'));
const InputData = React.lazy(() => import('./InputData.jsx'));
const ProfilKaryawan = React.lazy(() => import('./ProfilKaryawan.jsx'));
const Persetujuan = React.lazy(() => import('./Persetujuan.jsx'));
import { licenseExpiringPeople, resignedChecker } from './utils.js';
import { MOD_TNA, adalahTna, basisTna, daftarTahunTna, saringTna, salinTna, tahunAktifTna, tahunBaris, tahunDariTeks } from './tnaTahun.js';
import { bolehMasukWeb, googleAktif, pesanGagalMasuk } from './aksesWeb.js';
import UnitForm, { UNIT_MODULES } from './UnitForm.jsx';
import { backupReminder } from './backup.js';
import FotoKartu, { ambil as ambilKolom } from './FotoKartu.jsx';
import CariGlobal from './CariGlobal.jsx';
import ColumnFilter, { urutNilai } from './ColumnFilter.jsx';
import FilterHp from './FilterHp.jsx';
import FotoMassal from './FotoMassal.jsx';
import Pengingat from './Pengingat.jsx';
import { arrangeEmployee, virtualValue } from './employeeColumns.js';
import { PAGES } from './Pages.jsx';
import KandidatForm, { REK, splitRek } from './KandidatForm.jsx';

// Data karyawan tidak lagi dipisah menjadi data pribadi: semua kolom disimpan di app_data dan tampil di tabel.
// (Daftar kolom pribadi lama dikosongkan; data pelamar di Rekrutmen tetap memakai pemisahan sendiri.)
const PRIVATE_EMPLOYEE_FIELDS = new Set([]);

const DATE_FIELD = /(tanggal|date|expired|berlaku|komisioning|pajak|stnk|kir|lahir|resign|due)/i;

function fieldIsPrivate(key) {
  return PRIVATE_EMPLOYEE_FIELDS.has(String(key).trim().toLowerCase());
}

function splitEmployeeRecord(record) {
  const publicData = {};
  const privateData = {};
  Object.entries(record || {}).forEach(([key, value]) => {
    (fieldIsPrivate(key) ? privateData : publicData)[key] = value;
  });
  return { publicData, privateData };
}

// Tanggal dari Excel (objek Date) diubah ke YYYY-MM-DD memakai jam lokal. toISOString() memakai UTC dan membuat tanggal
// mundur 1 hari di zona waktu UTC+7 sampai UTC+9 (23 Des menjadi 22 Des). Ditambah 12 jam supaya aman dari selisih detik/menit.
function dateIso(d) {
  const t = new Date(d.getTime() + 12 * 3600 * 1000);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function excelSerialToDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return dateIso(value);
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return date.toISOString().slice(0, 10);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s](\d{2,4})$/);
    if (match) {
      const months = {jan:'01',feb:'02',mar:'03',apr:'04',may:'05',mei:'05',jun:'06',jul:'07',aug:'08',agu:'08',sep:'09',oct:'10',okt:'10',nov:'11',dec:'12',des:'12'};
      const month = months[match[2].slice(0,3).toLowerCase()];
      let year = Number(match[3]);
      if (year < 100) year += year >= 70 ? 1900 : 2000;
      if (month) return `${year}-${month}-${String(Number(match[1])).padStart(2,'0')}`;
    }
  }
  return '';
}

const KOLOM_HP = /^(kontak darurat|contact darurat|hp istri|contact person|cp)$/i;
function displayValue(value, key = '') {
  if (value === null || value === undefined || value === '') return '—';
  if (DATE_FIELD.test(key)) {
    const iso = excelSerialToDate(value);
    if (iso) {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    }
  }
  if (typeof value === 'number' && value > 0 && value < 1.01 && /(pemenuhan|ytd|jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des)/i.test(key)) {
    return `${(value * 100).toFixed(1)}%`;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  // Nomor HP dari Excel sering kehilangan angka 0 di depan. Hanya tampilannya yang dilengkapi; data aslinya tidak diubah.
  if (KOLOM_HP.test(String(key).trim())) {
    const polos = String(value).trim().replace(/[\s-]/g, '');
    if (/^8\d{8,12}$/.test(polos)) return `0${polos}`;
  }
  return String(value);
}

// Impor Data Karyawan: isian yang tidak ada di Excel (kolom yang tidak ada di file, atau Foto hasil unggahan) tidak boleh hilang.
// Baris dicocokkan lewat AMODI (atau NRP), bukan nomor baris, supaya aman bila urutan di Excel berubah.
const FOTO_UNGGAH = /^[A-Za-z0-9_-]+\.jpg$/;
async function pertahankanIsianAplikasi(moduleKey, records) {
  if (moduleKey !== 'Data_Karyawan') return 0;
  const { data: lama, error } = await supabase.from('app_data').select('row_index,data').eq('module', moduleKey).range(0, 4999);
  if (error) throw new Error(`${moduleKey}: gagal membaca data lama untuk dipertahankan. ${error.message}`);
  const idOf = (d, re) => { const k = Object.keys(d || {}).find(x => re.test(String(x).trim())); const v = k === undefined ? '' : String(d[k] ?? '').trim().toUpperCase(); return v; };
  const petaA = new Map(); const petaN = new Map();
  (lama || []).forEach(r => { const a = idOf(r.data, /^(amodi|nrp amodi)$/i); const n = idOf(r.data, /^nrp$/i); if (a) petaA.set(a, r.data); if (n) petaN.set(n, r.data); });
  let jumlah = 0;
  records.forEach(rec => {
    const a = idOf(rec.data, /^(amodi|nrp amodi)$/i); const n = idOf(rec.data, /^nrp$/i);
    const lm = (a && petaA.get(a)) || (n && petaN.get(n));
    if (!lm) return;
    const peta = Object.fromEntries(Object.keys(rec.data).map(k => [String(k).trim().toLowerCase(), k]));
    let ubah = false;
    Object.entries(lm).forEach(([k, v]) => {
      const kk = String(k).trim().toLowerCase();
      const kunciBaru = peta[kk];
      if (kunciBaru === undefined) { if (v !== '' && v != null) { rec.data[k] = v; ubah = true; } } // kolom tidak ada di Excel
      else if (kk === 'foto' && (rec.data[kunciBaru] === '' || rec.data[kunciBaru] == null) && FOTO_UNGGAH.test(String(v).trim())) { rec.data[kunciBaru] = v; ubah = true; }
      else if ((kk === 'link mcu' || kk === 'mcu') && (rec.data[kunciBaru] === '' || rec.data[kunciBaru] == null) && /^https?:\/\//i.test(String(v).trim())) { rec.data[kunciBaru] = v; ubah = true; } // tautan MCU yang diisi di aplikasi tidak terhapus oleh sel Excel kosong
    });
    if (ubah) jumlah += 1;
  });
  return jumlah;
}

// Tautan MCU (Google Drive): hanya alamat http/https yang dianggap tautan.
const adalahMcu = col => /^(link mcu|mcu)$/i.test(String(col).trim());
const tautanMcu = d => { const v = ambilKolom(d, 'Link MCU', 'MCU'); return /^https?:\/\//i.test(v) ? v : ''; };

// Teks sel yang dipakai filter kolom (sama dengan yang terlihat di tabel).
function kolomTeks(row, col, foto = false) {
  if (foto && adalahMcu(col)) return tautanMcu(row.data) ? 'Ada link' : 'Belum ada';
  if (col.startsWith('#')) { const v = virtualValue(col, row.data, 0); return v === '' || v === null || v === undefined ? '—' : String(v); }
  if (foto && /^foto$/i.test(col.trim())) return ambilKolom(row.data, 'Foto') ? 'Ada foto' : 'Belum ada';
  return displayValue(row.data?.[col], col);
}

function makeHeaders(rows, moduleKey) {
  const specialTna =
    moduleKey === 'TNA_Plan' ||
    moduleKey === 'TNA_Realisasi';

  // Header khusus Data Rekrutmen
if (moduleKey === 'Data_Rekrutmen') {
  return [
    'NIK',
    'Nama Kandidat',
    'Jabatan Dilamar',
    'Sumber',
    'Tanggal Lamar',
    'Tahap Saat Ini',
    'Hasil Akhir',
    'Alasan Ditolak',
    'Tanggal Diterima',
    'No. HP',
    'Catatan',
    'Time to Hire (Hari)'
  ];
}

  const baseHeader = specialTna
    ? (rows[2] || [])
    : (rows[0] || []);

  const secondaryHeader = specialTna
    ? (rows[1] || [])
    : [];

  const count = Math.max(
    baseHeader.length,
    secondaryHeader.length
  );

  const headers = [];
  const used = new Set();

  for (let i = 0; i < count; i += 1) {
    let label = baseHeader[i];

    if (specialTna && i >= 7 && secondaryHeader[i]) {
      label = secondaryHeader[i];
    }

    if (
      label === null ||
      label === undefined ||
      String(label).trim() === ''
    ) {
      if (moduleKey === 'Data_Kebutuhan' && i === 1) {
        label = 'Departemen';
      } else if (moduleKey === 'Data_ATR' && i === 4) {
        label = 'Departemen';
      } else {
        label = `Kolom_${i + 1}`;
      }
    }

    let clean = String(label).trim();

    if (used.has(clean)) {
      clean = `${clean}_${i + 1}`;
    }

    used.add(clean);
    headers.push(clean);
  }

  return headers;
}


function parseWorkbookSheet(XLSX, sheet, moduleKey) {
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true, blankrows: false });
  const specialTna = moduleKey === 'TNA_Plan' || moduleKey === 'TNA_Realisasi';
  const headers = makeHeaders(rows, moduleKey);
  const startAt = specialTna ? 3 : 1;
  const result = [];
  // Kolom tanpa judul dan tanpa isi sama sekali (di Excel hanya sisa format) tidak ikut diimpor.
  const barisJudul = (specialTna ? rows[2] : rows[0]) || [];
  const kolomKosong = headers.map((h, i) => {
    const tanpaJudul = barisJudul[i] === null || barisJudul[i] === undefined || String(barisJudul[i]).trim() === '';
    return tanpaJudul && /^Kolom_\d+$/.test(h) && !rows.slice(startAt).some(r => r && r[i] !== null && r[i] !== undefined && r[i] !== '');
  });
  rows.slice(startAt).forEach((row, index) => {
    if (!row || !row.some((cell) => cell !== null && cell !== undefined && cell !== '')) return;
    const data = {};
    headers.forEach((header, colIndex) => {
      if (kolomKosong[colIndex]) return;
      const value = row[colIndex];
      data[header] = value instanceof Date ? (Number.isNaN(value.getTime()) ? null : dateIso(value)) : (value === undefined ? null : value);
    });
    result.push({ row_index: startAt + index + 1, data });
  });
  return result;
}

function Login({ onLogin, onGoogleLogin, busy, error, appearance }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [adaGoogle, setAdaGoogle] = useState(false);
  useEffect(() => { let aktif = true; googleAktif().then(v => { if (aktif) setAdaGoogle(v); }); return () => { aktif = false; }; }, []);
  const [lihatSandi, setLihatSandi] = useState(false);
  const [lupa, setLupa] = useState(false);
  const submit = (event) => {
    event.preventDefault();
    onLogin(username.trim(), password);
  };
  return (
    <main className="login-shell">
      <div className="login-tools"><ThemeDots appearance={appearance} /><ModeToggle appearance={appearance} /></div>
      <div className="login-card">
        <div className="login-brand">
  <img
    src="/logo-pt-rep.png"
    alt="Logo PT. Ryan Eka Pratama"
    className="login-logo"
  />
  <div>
    <strong>PT. RYAN EKA PRATAMA</strong>
    <span>SITE BONTANG</span>
  </div>
</div>
        <form className="login-form" onSubmit={submit}>
          <h2>Masuk</h2><p className="subtle">Untuk akun yang diberi akses oleh Admin. Karyawan silakan gunakan aplikasi HP My REP.</p>
          <label>Username atau Email<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" placeholder="mis. admin atau email@gmail.com" required /></label>
          <label>Password<span className="pw-wrap"><input type={lihatSandi ? 'text' : 'password'} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required />
            <button type="button" className="pw-toggle" onClick={()=>setLihatSandi(v=>!v)} aria-label={lihatSandi ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={lihatSandi} title={lihatSandi ? 'Sembunyikan password' : 'Tampilkan password'}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {lihatSandi ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="2" y1="2" x2="22" y2="22"/></> : <><path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z"/><circle cx="12" cy="12" r="3"/></>}
              </svg>
            </button></span></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="btn primary full" type="submit" disabled={busy}>{busy ? 'Memeriksa...' : 'Masuk'}</button>
          {adaGoogle && <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--muted, #64748b)', fontSize: 12, margin: '4px 0' }}>
            <span style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.2 }} />
            <span>atau</span>
            <span style={{ flex: 1, height: 1, background: 'currentColor', opacity: 0.2 }} />
          </div>
          <button type="button" className="btn full" onClick={onGoogleLogin} disabled={busy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Masuk dengan Google
          </button>
          </>}
          <button type="button" className="text-link" style={{ justifySelf: 'center', padding: 0 }} aria-expanded={lupa} onClick={() => setLupa(v => !v)}>Lupa password?</button>
          {lupa && <p className="subtle" role="status" style={{ margin: 0 }}>Hubungi Admin: Admin dapat mengatur password baru untuk Anda di Pengaturan → Akun pengguna. Setelah masuk, ganti password itu di Pengaturan → Akun saya.{adaGoogle && <> Bila akun Anda memakai Gmail terdaftar, gunakan tombol <strong>Masuk dengan Google</strong> di atas.</>}</p>}
        </form>
      </div>
    </main>
  );
}

function DataTablePage({ module, rows, loading, canWrite, onAdd, onEdit, onDelete, preset, onClearPreset, onProfil }) {
  const [query, setQuery] = useState('');
  const [showAllColumns, setShowAllColumns] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [kartu, setKartu] = useState(null); // karyawan yang kartunya dibuka
  const [colFilters, setColFilters] = useState({}); // { kolom: [nilai yang dipilih] }
  const [fotoMassal, setFotoMassal] = useState(false);

  const pageSize = 20;

  useEffect(() => {
    setQuery('');
    setShowAllColumns(false);
    setCurrentPage(1);
    setColFilters({});
  }, [module]);

  useEffect(() => { setCurrentPage(1); }, [preset]);

  
const columns = useMemo(() => {
  // Kolom baris pertama didahulukan, lalu kolom yang hanya ada di baris lain (supaya tidak ada kolom yang hilang).
  const dataColumns = rows.length
    ? [...new Set([Object.keys(rows[0].data || {}), ...rows.slice(1).map(r => Object.keys(r.data || {}))].flat())]
    : [];

  const normalize = (value) =>
    String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const moduleName = normalize(module).replace(/[^a-z0-9]/g, '');

  const employeeColumnOrder = [
    'AMODI', 'NRP', 'NRPP', 'Nama', 'Jabatan',
    'Departemen', 'District', 'Perusahaan',
    'Status Karyawan', 'Tanggal Masuk', 'Awal Kontrak',
    'Akhir Kontrak', 'Tempat Lahir', 'Tanggal Lahir',
    'Jenis Kelamin', 'Status', 'Agama', 'Pendidikan',
    'Email', 'Gol. Darah', 'Alamat', 'Ibu', 'Istri',
    'Domisili', 'Ring', 'HP Istri', 'Kontak Darurat',
    'NIK', 'CP', 'NPWP', 'BPJS TK', 'BPJS Kes',
    'LV', 'Bus', 'P360', 'FMX420', 'FMX400',
    'PC210', 'PC350', 'D85', 'Simpol', 'Simper',
    'Authority', 'Escorting', 'HighRisk',
    'PowerTools', 'Foto',
    'Tanggal Resign', 'Jenis Resign', 'Keterangan'
  ];

  const unitOrder = [
    'CN Unit', 'Equipment', 'Model', 'Tahun', 'Remark',
    'Komisioning', 'Masa Berlaku', 'Keterangan'
  ];

  const kendaraanOrder = [
    'CN', 'Jenis', 'No. Polisi', 'Model', 'Tahun',
    'Pajak', 'STNK', 'KIR', 'Komisioning (Masa Berlaku)', 'Keterangan'
  ];

  const contractOrder = [
    'AMODI', 'NRP', 'Nama', 'Jabatan', 'Departemen',
    'Awal Kontrak', 'Akhir Kontrak', 'Keterangan', 'Dicatat'
  ];

  const resignOrder = [
    'AMODI', 'NRP', 'Nama', 'Jabatan', 'Departemen',
    'Tanggal Masuk', 'Tanggal Resign', 'Jenis', 'Keterangan'
  ];

  const coachingOrder = [
    'AMODI', 'NRP', 'NAMA', 'JABATAN', 'DEPARTEMEN',
    'TANGGAL', 'JENIS PEMBINAAN', 'DESKRIPSI PELANGGARAN',
    'MASA BERLAKU', 'SISA PEMBINAAN', 'STATUS'
  ];

const tnaOrder = [
  'AMODI', 'NRP', 'NAMA', 'JABATAN', 'DEPARTMENT', 'PLAN',

  // LEGAL COMPLIANCE
  'Ahli K3 Umum',
  'Ahli K3 Kebakaran Kelas C (Regu Penanggulangan Kebakaran)',
  'Ahli K3 Kebakaran Kelas D (Petugas Peran Kebakaran)',
  'Ahli K3 Listrik',
  'Teknisi K3 Listrik',
  'Rigger (Juru Ikat)',
  'Auditor SMKP',
  'Juru Las',
  'AK3 Teknisi Pesawat Angkat Angkut',
  'HIMU',
  'Petugas P3K',
  'POP',
  'POM',
  'TIM TANGGAP DARURAT',

  // MANDATORY PROGRAM
  'DDT',
  'DRD',
  'Fatigue Awareness',
  'SHE Pertama',
  'SHE Pertama Plus',
  'High Risk',
  'Work Readiness',
  'Manual Handling',
  'LOTO',
  'Hand & Finger',
  'Power Tools',
  'Remove & Install Tyre',
  'Job Safety Analysis',
  'Training Simulator 7 Danger',
  'Instruktur Representative',
  'Pengelolaan Hidrocarbon',
  'PSMS Coaching',

  // PROGRAM INTERNAL
  'Sertifikasi BMC',
  'SERTIFIKASI OPERATOR DT',
  'SERTIFIKASI OPERATOR A2B',

];
const tnaRealisasiOrder = [
  'AMODI', 'NRP', 'NAMA', 'POSITION', 'DEPARTMENT',
  'AKTUAL',

  'Ahli K3 Umum',
  'Ahli K3 Kebakaran Kelas C (Regu Penanggulangan Kebakaran)',
  'Ahli K3 Kebakaran Kelas D (Petugas Peran Kebakaran)',
  'Ahli K3 Listrik',
  'Teknisi K3 Listrik',
  'Rigger (Juru Ikat)',
  'Auditor SMKP',
  'Juru Las',
  'AK3 Teknisi Pesawat Angkat Angkut',
  'HIMU',
  'Petugas P3K',
  'POP',
  'POM',
  'TIM TANGGAP DARURAT',

  'DDT',
  'DRD',
  'Fatigue Awareness',
  'SHE Pertama',
  'SHE Pertama Plus',
  'High Risk',
  'Work Readiness',
  'Manual Handling',
  'LOTO',
  'Hand & Finger',
  'Power Tools',
  'Remove & Install Tyre',
  'Job Safety Analysis',
  'Training Simulator 7 Danger',
  'Instruktur Representative',
  'Pengelolaan Hidrocarbon',
  'PSMS Coaching',

  'Sertifikasi BMC',
  'SERTIFIKASI OPERATOR DT',
  'SERTIFIKASI OPERATOR A2B',

  'Induksi Pasca Cuti 1',
  'Induksi Pasca Cuti 2',
  'Induksi Pasca Cuti 3'
];

  const competencyOrder = [
    'AMODI', 'NRP', 'NAMA', 'JABATAN', 'DEPARTEMEN',
    'Kategori', 'Kompetensi', 'No. Registrasi',
    'Tgl Sertifikat', 'Expired', 'Keterangan'
  ];

  const atrOrder = [
    'AMODI', 'NRP', 'Nama', 'Jabatan', 'DEPARTEMEN',
    'JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
    'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES', 'YTD'
  ];

  // Mencari nama kolom asli tanpa membedakan huruf besar/kecil.
  // Nama kolom asli tetap dipakai agar data tidak hilang.
  const findColumn = (name) => {
    const aliases = {
  'amodi': ['AMODI', 'NRP AMODI'],
  'department': ['DEPARTMENT', 'DEPARTEMEN', 'DEPARTEMENT'],
  'departemen': ['DEPARTEMEN', 'DEPARTEMENT', 'DEPARTMENT'],
  'jenis': ['Jenis', 'Jenis Resign'],

  'induksi pasca cuti 1': [
    'Induksi Pasca Cuti (referensi, tidak dihitung)'
  ],
  'induksi pasca cuti 2': ['Kolom_26'],
  'induksi pasca cuti 3': ['Kolom_27']
};
    const candidates = aliases[normalize(name)] || [name];

    return dataColumns.find(col =>
      candidates.some(candidate =>
        normalize(col) === normalize(candidate)
      )
    );
  };

  const arrangeColumns = (order) => {
  const orderedColumns = order
    .map(findColumn)
    .filter((col, index, arr) =>
      col && arr.indexOf(col) === index
    );

  const remainingColumns = dataColumns.filter(
    col => !orderedColumns.includes(col)
  );

  const isTnaModule =
    moduleName.includes('tnaplan') ||
    moduleName.includes('tnarealisasi');

  return [
    ...orderedColumns,
    ...remainingColumns.filter(col =>
      !(isTnaModule && normalize(col) === 'no')
    )
  ];
};

  if (moduleName === 'datakaryawan') {
    // Urutan dan judul kolom mengikuti format laporan Data Karyawan (lihat employeeColumns.js).
    return arrangeEmployee(dataColumns, true);
  }

  if (moduleName === 'dataunit') {
    return arrangeColumns(unitOrder);
  }

  if (moduleName === 'datalvbus') {
    return arrangeColumns(kendaraanOrder);
  }

  if (moduleName.includes('kontrak')) {
    return arrangeColumns(contractOrder);
  }

  if (moduleName.includes('resign')) {
  return arrangeColumns(resignOrder);
}

if (
  moduleName === 'rekapsp' ||
  moduleName.includes('pembinaan') ||
  moduleName === 'sp'
) {
  return arrangeColumns(coachingOrder);
}

if (moduleName.includes('tnarealisasi')) {
  return arrangeColumns(tnaRealisasiOrder);
}

if (moduleName.includes('tnaplan')) {
  return arrangeColumns(tnaOrder);
}

if (moduleName.includes('kompetensi')) {
  return arrangeColumns(competencyOrder);
}

if (moduleName === 'atr' || moduleName === 'dataatr') {
  return arrangeColumns(atrOrder);
}
  const amodiColumn = findColumn('AMODI');

  return amodiColumn
    ? [amodiColumn, ...dataColumns.filter(col => col !== amodiColumn)]
    : dataColumns;
}, [rows, module]);

// Mode ringkas: tampilkan sebanyak mungkin kolom yang muat di lebar panel.
// fitCount null = sedang mengukur (semua kolom dirender sesaat, lalu dipangkas sebelum tampil).
const scrollRef = useRef(null);
  useKolomTetap(scrollRef);
// Di layar HP (≤ 720px) baris ditampilkan sebagai kartu, bukan tabel yang harus digeser ke samping.
const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 720px)').matches : false);
useEffect(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return undefined;
  const mq = window.matchMedia('(max-width: 720px)');
  const onChange = e => setMobile(e.matches);
  setMobile(mq.matches);
  if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener(onChange);
  return () => { if (mq.removeEventListener) mq.removeEventListener('change', onChange); else mq.removeListener(onChange); };
}, []);
const [fitCount, setFitCount] = useState(null);
const [measureTick, setMeasureTick] = useState(0);

useEffect(() => {
  const el = scrollRef.current;
  if (!el || typeof ResizeObserver === 'undefined') return;
  let lastWidth = el.clientWidth;
  const ro = new ResizeObserver(() => {
    if (Math.abs(el.clientWidth - lastWidth) > 1) {
      lastWidth = el.clientWidth;
      setMeasureTick(t => t + 1);
    }
  });
  ro.observe(el);
  return () => ro.disconnect();
}, [loading, rows.length === 0, mobile]);

// Ukur ulang saat data, kolom, halaman, atau lebar berubah.
useEffect(() => { setFitCount(null); }, [columns, measureTick, showAllColumns, canWrite]);

useLayoutEffect(() => {
  if (showAllColumns || fitCount !== null) return;
  const el = scrollRef.current;
  const ths = el?.querySelectorAll('thead th');
  if (!el || !ths || ths.length === 0) return;

  const widths = Array.from(ths).map(th => th.getBoundingClientRect().width);
  const actionWidth = canWrite ? widths.pop() : 0;
  const available = el.clientWidth - actionWidth;

  let used = 0;
  let count = 0;
  for (const w of widths) {
    if (used + w > available) break;
    used += w;
    count += 1;
  }
  setFitCount(Math.max(count, Math.min(3, widths.length)));
});

const visibleColumns = showAllColumns || fitCount === null
  ? columns
  : columns.slice(0, fitCount);

// Tabel unit dan kendaraan: kolom Model dan Keterangan rata kiri, kolom lain rata tengah.
const isUnitTable = module === 'Data_Unit' || module === 'Data_LV & Bus';
const isKaryawanTable = module === 'Data_Karyawan';
const alignOf = (col) => {
  if (isUnitTable) return /^(model|keterangan)$/i.test(String(col).trim()) ? 'left' : 'center';
  // Data karyawan: kolom teks panjang rata kiri, kolom lain rata tengah.
  if (isKaryawanTable) return /^(nama|jabatan|departemen|department|departement|tempat lahir|email|alamat|ibu|istri|domisili)$/i.test(String(col).trim()) ? 'left' : 'center';
  return undefined;
};

  
  const baseRows = useMemo(() => {
    let base = preset ? rows.filter(row => preset.test(row.data || {})) : rows;

    // Data Karyawan: karyawan yang sudah resign (kolom Tanggal/Jenis Resign terisi) tidak ditampilkan di tabel ini.
    // Datanya tetap ada di database, di Turnover, dan di unduhan/backup Excel.
    if (module === 'Data_Karyawan') {
      const kosong = v => v === null || v === undefined || String(v).trim() === '' || String(v).trim() === '-' || String(v).trim() === '—';
      const sudahResign = row => Object.entries(row.data || {}).some(([k, v]) => /(resign|tanggal keluar|tgl keluar)/i.test(String(k)) && !/keterangan|ket\.?$/i.test(String(k)) && !kosong(v));
      base = base.filter(row => !sudahResign(row));
    }

    return base;
  }, [rows, preset, module]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let base = baseRows;
    const aktif = Object.keys(colFilters).filter(c => colFilters[c]?.length).map(c => [c, new Set(colFilters[c])]);
    if (aktif.length) base = base.filter(row => aktif.every(([c, st]) => st.has(kolomTeks(row, c, isKaryawanTable))));

    if (!q) return base;

    return base.filter(row =>
      Object.entries(row.data || {}).some(([key, value]) =>
        `${key} ${displayValue(value, key)}`.toLowerCase().includes(q)
      )
    );
  }, [baseRows, query, colFilters]);

  // Nilai yang bisa dipilih di filter satu kolom (mengikuti filter kolom lain, seperti di Excel).
  const optionsFor = col => {
    const lain = Object.keys(colFilters).filter(c => c !== col && colFilters[c]?.length).map(c => [c, new Set(colFilters[c])]);
    const peta = new Map();
    baseRows.forEach(row => {
      if (!lain.every(([c, st]) => st.has(kolomTeks(row, c, isKaryawanTable)))) return;
      const t = kolomTeks(row, col, isKaryawanTable);
      peta.set(t, (peta.get(t) || 0) + 1);
    });
    return [...peta].map(([value, count]) => ({ value, count })).sort(urutNilai);
  };
  const labelKolom = col => columns.labels?.[col] || (col === 'NRP AMODI' ? 'AMODI' : col);
  const setFilter = (col, vals) => setColFilters(cur => { const n = { ...cur }; if (vals.length) n[col] = vals; else delete n[col]; return n; });
  const filterAktif = Object.keys(colFilters);

  // Tanpa paginasi: semua baris ditampilkan, tabel menggulir otomatis
  const totalPages = 1;
  const safePage = 1;
  const startIndex = 0;
  const pageRows = filtered;

  const pageNumbers = [
    ...new Set([
      1
    ].filter(page => page >= 1 && page <= totalPages))
  ].sort((a, b) => a - b);

  const label = MODULES.find(x => x[0] === module)?.[1] || module;

  // Unduh tabel persis seperti yang tampil sekarang: baris sesudah filter dan pencarian, semua kolom (bukan hanya yang muat di layar).
  const unduhTampilan = async () => {
    const XLSX = await muatXlsx();
    const kolom = columns.filter(c => c !== '#no');
    const kepala = ['No', ...kolom.map(labelKolom)];
    const isi = filtered.map((row, i) => [
      i + 1,
      ...kolom.map(c => {
        const mentah = row.data?.[c];
        if (!c.startsWith('#') && typeof mentah === 'number' && displayValue(mentah, c) === String(mentah)) return mentah;
        if (isKaryawanTable && adalahMcu(c)) return tautanMcu(row.data);
        const t = kolomTeks(row, c, isKaryawanTable);
        return t === '—' ? '' : t;
      })
    ]);
    const ws = XLSX.utils.aoa_to_sheet([kepala, ...isi]);
    ws['!cols'] = kepala.map((h, ci) => ({ wch: Math.min(40, Math.max(String(h).length, ...isi.slice(0, 200).map(r => String(r[ci] ?? '').length)) + 2) }));
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, String(label).replace(/[\[\]:*?/\\]/g, '').slice(0, 31) || 'Data');
    const nama = String(label).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_') || 'Data';
    XLSX.writeFile(wb, `${nama}_${dateIso(new Date(Date.now() - 12 * 3600 * 1000))}.xlsx`);
  };

  // Tampilan kartu untuk HP: judul = kolom nama (atau kolom pertama), 3 isian ringkas, sisanya terbuka saat kartu diketuk.
  const kolomKartu = columns.filter(c => c !== '#no');
  const kolomJudul = kolomKartu.find(c => /^(nama|nama karyawan|nama unit|nama lengkap)$/i.test(String(c).trim())) || kolomKartu.find(c => !c.startsWith('#')) || kolomKartu[0];
  const nilaiKartu = (row, c, i) => {
    if (c.startsWith('#')) { const v = virtualValue(c, row.data, i + 1); return v === '' || v == null ? '—' : String(v); }
    return kolomTeks(row, c, isKaryawanTable);
  };
  const kartuHp = (
    <div className="mc-list">
      <div className="mc-bar">
        <FilterHp kolom={kolomKartu.map(c => ({ key: c, label: labelKolom(c) }))} getOptions={optionsFor} filters={colFilters} onChange={setFilter} />
        <span className="mc-count">{filtered.length.toLocaleString('id-ID')} baris</span>
      </div>
      {pageRows.map((row, ri) => {
        const lain = kolomKartu.filter(c => c !== kolomJudul);
        const ringkas = lain.filter(c => nilaiKartu(row, c, ri) !== '—').slice(0, 3);
        const judul = nilaiKartu(row, kolomJudul, ri);
        return (
          <details className="mc-card" key={row.id}>
            <summary>
              <span className="mc-title">{judul === '—' ? `Baris ${ri + 1}` : judul}</span>
              <span className="mc-sum">
                {ringkas.map(c => <span key={c}><em>{labelKolom(c)}</em>{nilaiKartu(row, c, ri)}</span>)}
              </span>
            </summary>
            <dl className="mc-detail">
              {lain.map(c => <div key={c}><dt>{labelKolom(c)}</dt><dd>{nilaiKartu(row, c, ri)}</dd></div>)}
            </dl>
            <div className="mc-actions">
              {isKaryawanTable && <button type="button" className="btn light mini" onClick={() => setKartu(row)}>Lihat kartu</button>}
              {isKaryawanTable && onProfil && <button type="button" className="btn light mini" onClick={() => onProfil(row)}>Profil lengkap</button>}
              {canWrite && <button type="button" className="btn light mini" onClick={() => onEdit(row)}><Icon name="edit" size={14}/> Edit</button>}
              {canWrite && <button type="button" className="btn light mini danger" onClick={() => onDelete(row)}><Icon name="trash" size={14}/> Hapus</button>}
            </div>
          </details>
        );
      })}
      {filtered.length === 0 && <div className="no-results">Tidak ada data yang cocok dengan pencarian.</div>}
    </div>
  );

  return (
    <div className="page-content">
      <div className="welcome-row module-title-row">
        <div>
          <div className="eyebrow muted">DATA MASTER / OPERASIONAL</div>
          <h1>{label}</h1>
          <p className="subtle">
            Kelola, cari, dan pantau catatan {label.toLowerCase()}.
          </p>
        </div>

        <div className="module-actions">
          {canWrite && module === 'Data_Karyawan' && (
            <button className="btn light" onClick={() => setFotoMassal(true)}>
              <Icon name="upload" size={16}/> Unggah Foto Massal
            </button>
          )}
          {canWrite && (
            <button className="btn primary" onClick={onAdd}>
              <Icon name="plus" size={16}/> Tambah Data
            </button>
          )}
        </div>
      </div>

      {preset && (
        <div className="preset-chip">
          <span>Menampilkan: <strong>{preset.label}</strong></span>
          <button type="button" onClick={onClearPreset}>Tampilkan semua data</button>
        </div>
      )}

      <section className="panel table-panel">
        <div className="table-toolbar">
          <div className="table-count">
            <strong>{filtered.length.toLocaleString('id-ID')}</strong>
            {' '}<span>baris data</span>
            <i/>
            <span className="sync-text">
              <span className="pulse"/> realtime aktif
            </span>
          </div>

          <div className="table-tools">
            <div className="search-box">
              <Icon name="search" size={16}/>
              <input
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari data..."
              />
            </div>

            <button
              className="btn light"
              onClick={unduhTampilan}
              disabled={loading || filtered.length === 0}
              title="Unduh baris yang tampil sekarang (sesuai filter dan pencarian) ke Excel"
            >
              <Icon name="download" size={15}/> Unduh Excel
            </button>

            <button
              className="btn light"
              onClick={() => setShowAllColumns(!showAllColumns)}
            >
              {showAllColumns ? 'Ringkas kolom' : 'Semua kolom'}
            </button>
          </div>
        </div>

        {filterAktif.length > 0 && (
          <div className="cf-bar">
            <span>Filter aktif:</span>
            {filterAktif.map(c => (
              <span className="cf-chip" key={c}>
                <span>{labelKolom(c)}: {colFilters[c].map(v => (v === '—' ? '(Kosong)' : v)).join(', ')}</span>
                <button type="button" onClick={() => setFilter(c, [])} aria-label={`Hapus filter ${labelKolom(c)}`}>×</button>
              </span>
            ))}
            <button type="button" className="cf-clear" onClick={() => setColFilters({})}>Hapus semua filter</button>
          </div>
        )}

        {loading ? (
          <div className="loading-state">
            <div className="spinner"/>Memuat data...
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-chart-mark">
              <Icon name="grid" size={24}/>
            </div>
            <strong>Belum ada data pada menu ini</strong>
            <span>Admin perlu mengimpor file Excel sumber terlebih dahulu.</span>
          </div>
        ) : (
          <>
            {mobile ? kartuHp : (
            <div className="table-scroll" ref={scrollRef}>
              <table>
                <thead>
                  <tr>
                    {visibleColumns.map(col => (
  <th key={col} className="wrap-header" style={{ textAlign: alignOf(col) }}>
  <span className="th-in">
  {columns.labels?.[col]
    ? columns.labels[col]
    : col === 'NRP AMODI'
    ? 'AMODI'
    : col === 'Induksi Pasca Cuti (referensi, tidak dihitung)'
      ? 'Induksi Pasca Cuti 1'
      : col === 'Kolom_26'
        ? 'Induksi Pasca Cuti 2'
        : col === 'Kolom_27'
          ? 'Induksi Pasca Cuti 3'
          : col}
  {col !== '#no' && <ColumnFilter label={labelKolom(col)} getOptions={() => optionsFor(col)} selected={colFilters[col] || []} onChange={vals => setFilter(col, vals)} />}
  </span>
</th>
))}
                    {canWrite && <th className="action-head">AKSI</th>}
                  </tr>
                </thead>

    
<tbody>
  {pageRows.map((row, ri) => (
    <tr key={row.id}>
      {visibleColumns.map(col => (
        <td
          key={col}
          title={col.startsWith('#') ? String(virtualValue(col, row.data, startIndex + ri + 1)) : displayValue(row.data?.[col], col)}
          style={{
            textAlign:
              alignOf(col) ??
              ((module === 'Data_ATR' &&
                ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
                 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES', 'YTD']
                  .includes(col.toUpperCase()))
                ? 'center'
                : undefined)
          }}
        >
          {col.startsWith('#') ? virtualValue(col, row.data, startIndex + ri + 1)
            : isKaryawanTable && /^(nama|nama karyawan)$/i.test(col.trim()) && String(row.data?.[col] ?? '').trim()
              ? <button type="button" className="nama-link" title="Klik untuk melihat kartu karyawan" onClick={() => setKartu(row)}>{displayValue(row.data?.[col], col)}</button>
            : isKaryawanTable && adalahMcu(col)
              ? (tautanMcu(row.data) ? <a className="foto-badge" href={tautanMcu(row.data)} target="_blank" rel="noopener noreferrer" title="Buka berkas MCU di Google Drive">Buka MCU</a> : <span className="foto-badge no">Belum ada</span>)
            : isKaryawanTable && /^foto$/i.test(col.trim())
              ? <span className={`foto-badge ${ambilKolom(row.data, 'Foto') ? '' : 'no'}`}>{ambilKolom(row.data, 'Foto') ? 'Ada foto' : 'Belum ada'}</span>
            : displayValue(row.data?.[col], col)}
        </td>
      ))}

      {canWrite && (
        <td className="row-actions">
          <button title="Edit" onClick={() => onEdit(row)}>
            <Icon name="edit" size={15}/>
          </button>
          <button title="Hapus" onClick={() => onDelete(row)}>
            <Icon name="trash" size={15}/>
          </button>
        </td>
      )}
    </tr>
  ))}
</tbody>

              </table>

              {filtered.length === 0 && (
                <div className="no-results">
                  Tidak ada data yang cocok dengan pencarian.
                </div>
              )}
            </div>
            )}

            <div className="table-footer">
              Menampilkan semua {filtered.length.toLocaleString('id-ID')} baris
              <span>{mobile ? 'ketuk kartu untuk detail' : 'gulir untuk melihat lainnya'}</span>
            </div>
          </>
        )}
      </section>

      {fotoMassal && <FotoMassal rows={rows} onClose={() => setFotoMassal(false)} />}

      {kartu && <FotoKartu row={kartu} canWrite={canWrite} onEdit={onEdit} onClose={() => setKartu(null)} onProfil={onProfil} />}

      {!canWrite && (
        <div className="permission-note">
          <Icon name="lock" size={15}/>
          Anda memiliki akses baca. Hubungi administrator untuk mendapatkan hak edit.
        </div>
      )}
    </div>
  );
}


function RecordModal({ module, row, columns, canEditPrivate, onClose, onSave, busy }) {
  const [form, setForm] = useState(() => ({ ...(row?.data || {}) }));
  const [error, setError] = useState('');
  const isEmployee = module === 'Data_Karyawan';
  const fields = columns.length ? columns : Object.keys(form);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (isEmployee) {
      const rk = k => /^(tanggal|tgl) resign$/i.test(String(k).trim());
      const isi = d => Object.entries(d || {}).some(([k, v]) => rk(k) && String(v ?? '').trim() !== '' && String(v).trim() !== '-');
      if (isi(form) && !isi(row?.data) && !window.confirm('Tanggal resign diisi. Karyawan ini akan dianggap sudah resign dan tidak tampil lagi di tabel Data Karyawan.\n\nSimpan?')) return;
    }
    const result = await onSave(form);
    if (result?.error) setError(result.error);
  };
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><form className="record-modal" onSubmit={submit}><div className="modal-head"><div><div className="eyebrow muted">{row ? 'PERBARUI CATATAN' : 'CATATAN BARU'}</div><h2>{row ? 'Edit data' : 'Tambah data'}</h2></div><button type="button" className="icon-btn" onClick={onClose}><Icon name="close"/></button></div><div className="modal-fields">{fields.map(key=>{
    const privateField = isEmployee && fieldIsPrivate(key);
    if (privateField && !canEditPrivate) return null;
    const value = form[key];
    const parsedDate = excelSerialToDate(value);
    const isContractDate = /kontrak/i.test(key) && Boolean(parsedDate);
    const type = (DATE_FIELD.test(key) || isContractDate) && Boolean(parsedDate) ? 'date' : 'text';
    const multiline = typeof value === 'string' && value.length > 90 || /(alamat|deskripsi|catatan|tindakan|keterangan)/i.test(key);
    return <label className={multiline ? 'field-wide' : ''} key={key}><span>{key}{privateField && <em className="private-tag">PRIVAT</em>}</span>{multiline ? <textarea rows="3" value={value ?? ''} onChange={e=>change(key,e.target.value)} /> : <input type={type} value={type==='date' ? parsedDate : (value ?? '')} onChange={e=>change(key,e.target.value)} />}</label>;
  })}</div>{error && <div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="btn light" onClick={onClose}>Batal</button><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan perubahan'}</button></div></form></div>;
}

function AppUtama() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [activeModule, setActiveModule] = useState('Dashboard');
  const [activeNav, setActiveNav] = useState('dashboard');
  const [moduleFilter, setModuleFilter] = useState(null);
  const [inputRow, setInputRow] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tabAwal, setTabAwal] = useState({ k: 0, absensi: null, pendaftaran: null });
  const [versiBaru, setVersiBaru] = useState(false); // ada versi aplikasi yang lebih baru dari yang sedang terbuka
  useEffect(() => {
    const skrip = () => { const s = [...document.querySelectorAll('script[src]')].map(x => x.getAttribute('src')).find(x => /\/assets\/index-[^/]+\.js/.test(x || '')); return s ? s.match(/\/assets\/index-[^/]+\.js/)[0] : ''; };
    const sekarang = skrip();
    if (!sekarang) return undefined;
    let batal = false;
    const cek = async () => {
      try {
        const r = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' }); const t = await r.text();
        const m = t.match(/\/assets\/index-[^"'/]+\.js/);
        if (!batal && m && m[0] !== sekarang) setVersiBaru(true);
      } catch { /* offline: abaikan */ }
    };
    const onFocus = () => { if (document.visibilityState === 'visible') cek(); };
    cek();
    const iv = setInterval(cek, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', onFocus); window.addEventListener('focus', onFocus);
    return () => { batal = true; clearInterval(iv); document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('focus', onFocus); };
  }, []);
  const [inputPrefill, setInputPrefill] = useState(null); // data dari formulir pendaftaran online: { data, pendaftaranId }
  // nav menentukan menu sidebar yang menyala; bila tidak diberikan, dicari dari modulnya.
  const openModule = (key, filter = null, nav) => {
    setModuleFilter(filter);
    setActiveModule(key);
    setActiveNav(nav || filter?.nav || NAV.find(n => n.modules.includes(key))?.id || 'dashboard');
  };
  const [rows, setRows] = useState([]);
  const [overviewAll, setOverviewData] = useState([]);
  // TNA per tahun: semua halaman menerima TNA tahun terpilih saja (modul lain utuh).
  const [pilihTna, setPilihTna] = useState(null);
  const tahunTnaList = useMemo(() => daftarTahunTna(overviewAll), [overviewAll]);
  const tahunTna = tahunAktifTna(tahunTnaList, pilihTna);
  const overviewData = useMemo(() => saringTna(overviewAll, tahunTna), [overviewAll, tahunTna]);
  const rowsTampil = useMemo(() => (adalahTna(activeModule) ? rows.filter(r => tahunBaris(r) === tahunTna) : rows), [rows, activeModule, tahunTna]);
  const [loading, setLoading] = useState(false);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [modal, setModal] = useState(null);
  const [unitForm, setUnitForm] = useState(null);
  const [kandidat, setKandidat] = useState(null);
  const [profilRow, setProfilRow] = useState(null); // karyawan yang profil lengkapnya dibuka
  const [saveBusy, setSaveBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const fileInputRef = React.useRef(null);
  const importOnlyRef = React.useRef(null); // null = semua sheet; daftar modul = hanya menu yang sedang dibuka
  const appearance = useAppearance();

  const isAdmin = profile?.role === 'admin';
  const canEditPrivate = ['admin','hr'].includes(profile?.role);
  const allowedModules = useMemo(() => isAdmin ? MODULES : MODULES.filter(m => permissions.some(p=>p.module_key===m[0] && p.can_read)), [isAdmin, permissions]);
  // Menu terlihat mengikuti centang menu (baris 'menu:<id>'). Akun lama tanpa baris menu memakai aturan lama.
  const punyaBarisMenu = permissions.some(p => String(p.module_key).startsWith('menu:'));
  const bolehMenu = id => permissions.some(p => p.module_key === `menu:${id}` && p.can_read);
  // Pendaftaran: Admin; HR yang boleh baca Data_Rekrutmen; Editor yang diberi izin tulis Data_Rekrutmen.
  const bolehKelolaPendaftar = isAdmin || (profile?.role === 'hr' && permissions.some(p => p.module_key === 'Data_Rekrutmen' && p.can_read)) || (profile?.role === 'editor' && permissions.some(p => p.module_key === 'Data_Rekrutmen' && p.can_write));
  const canSee = item => item.id === 'dashboard' || (item.id === 'persetujuan' ? ['admin','hr','editor'].includes(profile?.role) : item.id === 'pendaftaran' ? bolehKelolaPendaftar : item.id === 'tes' ? (isAdmin || (profile?.role === 'hr' && permissions.some(p => p.module_key === 'Tes_Teori' && p.can_write))) : isAdmin || (punyaBarisMenu ? (bolehMenu(item.id) || (item.id === 'absensi' && bolehMenu('atr'))) : (item.id === 'input' ? permissions.some(p => p.module_key === 'Data_Karyawan' && p.can_write) : (item.perms || item.modules).some(k => permissions.some(p => p.module_key === k && p.can_read)))));
  const visibleNav = NAV.filter(canSee);
  // Jumlah pendaftar online yang belum diproses (hanya Admin dan HR yang bisa membacanya).
  const [pendaftarBaru, setPendaftarBaru] = useState(0);
  // Jumlah pengajuan yang menunggu keputusan peran ini (HR: tahap 1, Admin: tahap 1 dan 2).
  const [persetujuanBaru, setPersetujuanBaru] = useState(0);
  const muatPersetujuanBaru = useCallback(async () => {
    const peran = profile?.role;
    if (!['hr','admin'].includes(peran)) return;
    const r = await supabase.from('persetujuan').select('id', { count: 'exact', head: true }).in('status', peran === 'admin' ? ['menunggu','disetujui_hr'] : ['menunggu']);
    if (!r.error) setPersetujuanBaru(r.count || 0);
  }, [profile?.role]);
  useEffect(() => { muatPersetujuanBaru(); const t = setInterval(muatPersetujuanBaru, 120000); return () => clearInterval(t); }, [muatPersetujuanBaru, activeModule]);
  const bolehLihatPendaftar = bolehKelolaPendaftar;
  const muatPendaftarBaru = useCallback(async () => {
    if (!bolehLihatPendaftar) return;
    const r = await supabase.from('pendaftaran').select('id', { count: 'exact', head: true }).eq('status', 'baru');
    if (!r.error) setPendaftarBaru(r.count || 0);
  }, [bolehLihatPendaftar]);
  useEffect(() => { muatPendaftarBaru(); const t = setInterval(muatPendaftarBaru, 120000); return () => clearInterval(t); }, [muatPendaftarBaru, activeModule]);
  const [sbRingkas, setSbRingkas] = useState(() => { try { return localStorage.getItem('rep.nav.ringkas') === '1'; } catch { return false; } });
  const spipBadge = useMemo(() => terapkanUnit(daftarSpip(overviewData), overviewData).filter(r => { if (r.offHire) return false; const s = sisaSpipHari(r.Expired); return s !== null && s <= 30; }).length, [overviewData]);
  const absensiBadge = useMemo(() => {
    if (!(isAdmin || permissions.some(p => p.module_key === 'Data_Absensi' && p.can_write))) return 0;
    const k = new Date(Date.now() - 86400000); // kemarin: absensi biasanya diisi setelah harinya lewat
    const per = `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, '0')}`; const hari = String(k.getDate());
    const baris = overviewData.filter(x => x.module === 'Data_Absensi' && x.data?.Periode === per && !adalahMagang(x.data.Jabatan));
    return baris.length ? baris.filter(x => !String(x.data[hari] ?? '').trim()).length : 0;
  }, [overviewData, permissions, isAdmin]);
  // Membuka profil dari kartu QR (alamat /?profil=AMODI). Parameter dihapus dari alamat setelah dipakai.
  useEffect(() => {
    if (!overviewData.length) return;
    const qs = new URLSearchParams(window.location.search);
    const id = (qs.get('profil') || '').trim().toUpperCase();
    if (!id) return;
    const cocok = x => Object.keys(x.data || {}).some(k => /^(amodi|nrp amodi|nrp)$/i.test(String(k).trim()) && String(x.data[k] ?? '').trim().toUpperCase() === id);
    const row = overviewData.find(x => x.module === 'Data_Karyawan' && cocok(x));
    qs.delete('profil');
    window.history.replaceState(null, '', `${window.location.pathname}${qs.toString() ? `?${qs}` : ''}${window.location.hash}`);
    if (row) setProfilRow(row); else setNotice(`Karyawan dengan AMODI/NRP ${id} tidak ditemukan atau akun ini tidak punya akses Data Karyawan.`);
  }, [overviewData]);
  const lisensiBadge = useMemo(() => licenseExpiringPeople(overviewData, 30), [overviewData]);
  const bisaTulisAbsensi = isAdmin || permissions.some(p => p.module_key === 'Data_Absensi' && p.can_write);
  // Absensi yang diisi saat tanpa sinyal dikirim otomatis begitu online.
  const loadOverviewRef = useRef(null);
  useSinkronAbsensi(bisaTulisAbsensi ? session?.user?.id : null, h => {
    setNotice(`${h.terkirim} isian absensi yang tersimpan di perangkat sudah terkirim.${ringkasGagal(h.gagal)}`);
    loadOverviewRef.current?.();
  });
  const aksiCepat = useMemo(() => {
    const navAksi = visibleNav.map(it => ({ id: `nav-${it.id}`, label: `Buka ${it.label}`, kata: it.id, ikon: '›', utama: it.id === 'dashboard', run: () => openModule((it.id === 'absensi' && !isAdmin && !permissions.some(p => p.module_key === 'Data_Absensi' && p.can_read)) ? 'Data_ATR' : it.modules[0], it.preset || null, it.id) }));
    const khusus = [];
    if (bisaTulisAbsensi) khusus.push({ id: 'abs-input', label: 'Input absensi hari ini', kata: 'absensi kehadiran isi harian hadir', ikon: '✎', utama: true, run: () => { setTabAwal(t => ({ ...t, k: t.k + 1, absensi: { tab: 'input', k: Date.now() } })); openModule('Absensi', null, 'absensi'); } });
    if (bolehKelolaPendaftar) {
      khusus.push({ id: 'pend-tautan', label: 'Buat tautan pendaftaran', kata: 'formulir link qr calon karyawan lamaran', ikon: '🔗', utama: true, run: () => { setTabAwal(t => ({ ...t, k: t.k + 1, pendaftaran: { tab: 'tautan', k: Date.now() } })); openModule('Pendaftaran', null, 'pendaftaran'); } });
      khusus.push({ id: 'pend-daftar', label: 'Lihat pendaftar baru', kata: 'pendaftar calon karyawan baru', ikon: '👤', run: () => { setTabAwal(t => ({ ...t, k: t.k + 1, pendaftaran: { tab: 'pendaftar', k: Date.now() } })); openModule('Pendaftaran', null, 'pendaftaran'); } });
    }
    if (isAdmin) khusus.push({ id: 'input-baru', label: 'Tambah karyawan baru (input manual)', kata: 'input data karyawan tambah', ikon: '＋', utama: true, run: () => { setInputRow(null); setInputPrefill(null); openModule('Input', null, 'pendaftaran'); } });
    khusus.push({ id: 'muat', label: 'Muat ulang data', kata: 'refresh perbarui segarkan', ikon: '↻', run: () => { setRefreshKey(k => k + 1); loadOverview(); } });
    khusus.push({ id: 'setelan', label: 'Buka Pengaturan', kata: 'setting akun akses riwayat tema', ikon: '⚙', run: () => setActiveModule('Settings') });
    return [...khusus, ...navAksi];
  }, [visibleNav, isAdmin, permissions, bisaTulisAbsensi, bolehKelolaPendaftar]); // eslint-disable-line react-hooks/exhaustive-deps
  const badgeMenu = { persetujuan: { n: persetujuanBaru, title: 'Pengajuan yang menunggu keputusan Anda' }, lisensi: { n: lisensiBadge, title: 'Lisensi yang akan habis dalam 30 hari' }, pendaftaran: { n: pendaftarBaru, title: 'Pendaftar baru yang belum diproses' }, spip: { n: spipBadge, title: 'SPIP expired atau habis dalam 30 hari' }, absensi: { n: absensiBadge, title: 'Orang yang absensinya kemarin belum diisi' } };
  const curNav = NAV.find(n => n.id === activeNav);
  const activeCanWrite = isAdmin || permissions.some(p=>p.module_key===activeModule && p.can_write);
  // Pengingat backup berkala untuk admin (sekali per sesi login).
  useEffect(() => { if (!isAdmin) return; const m = backupReminder(); if (m) setNotice(m); }, [isAdmin]);
const exportAllData = async (selectedModules = []) => {
  if (!isAdmin || exportBusy) return;

  if (!selectedModules.length) {
    setNotice('Pilih minimal satu sheet untuk diunduh.');
    return;
  }

  setExportBusy(true);

  try {
    const XLSX = await muatXlsx();
    const workbook = XLSX.utils.book_new();
    const usedSheetNames = new Set();

    for (const [moduleKey, moduleLabel] of MODULES) {
      if (!selectedModules.includes(moduleKey)) continue;

      let allRows = [];
      let offset = 0;
      let batch = [];

      do {
        const { data, error } = await supabase
          .from('app_data')
          .select('row_index,data')
          .eq('module', moduleKey)
          .order('row_index', { ascending: true })
          .range(offset, offset + 999);

        if (error) throw new Error(`${moduleLabel}: ${error.message}`);

        batch = data || [];
        allRows.push(...batch);
        offset += batch.length;
      } while (batch.length === 1000);

      const headers = [...new Set(
        allRows.flatMap(row => Object.keys(row.data || {}))
      )];

      const sheetRows = headers.length
        ? [
            headers,
            ...allRows.map(row =>
              headers.map(header => row.data?.[header] ?? '')
            )
          ]
        : [['Tidak ada data']];

      const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);

      let sheetName = String(moduleLabel || moduleKey)
        .replace(/[\\/?*[\]:]/g, ' ')
        .trim()
        .slice(0, 31) || 'Data';

      const baseName = sheetName;
      let suffix = 2;

      while (usedSheetNames.has(sheetName)) {
        const tail = `_${suffix++}`;
        sheetName = `${baseName.slice(0, 31 - tail.length)}${tail}`;
      }

      usedSheetNames.add(sheetName);
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    }

    XLSX.writeFile(
      workbook,
      `REP_Data_Terpilih_${dateIso(new Date(Date.now() - 12 * 3600 * 1000))}.xlsx`
    );

    setNotice('Data terpilih berhasil diunduh.');
  } catch (error) {
    setNotice(`Gagal mengunduh data: ${error.message || 'Terjadi kesalahan.'}`);
  } finally {
    setExportBusy(false);
  }
};
  
  const sesiUserRef = useRef(null);
  const [gagalProfil, setGagalProfil] = useState(null); // akun yang hak aksesnya gagal diperiksa (gangguan jaringan)
  const loadProfile = useCallback(async (user) => {
    if (!user) { setProfile(null); setPermissions([]); return; }
    const [{ data: prof, error: e1 }, { data: perms, error: e2 }] = await Promise.all([
      supabase.from('profiles').select('user_id,username,display_name,role').eq('user_id', user.id).maybeSingle(),
      supabase.from('module_permissions').select('module_key,can_read,can_write').eq('user_id', user.id)
    ]);
    if (sesiUserRef.current !== user.id) return; // sudah keluar atau berganti akun selama memuat
    // Akses web ditentukan peran & izin di database (Pengaturan → Akun pengguna), bukan daftar email di kode.
    if (!(e1 || e2) && !bolehMasukWeb(prof, perms)) {
      await hapusCache();
      if (sesiUserRef.current !== user.id) return;
      await supabase.auth.signOut({ scope: 'local' }); // hanya sesi web ini; sesi My REP di HP tetap masuk
      setSession(null);
      setProfile(null);
      setPermissions([]);
      setAuthError('Akun ini belum diberi akses ke website. Minta Admin membuka aksesnya di Pengaturan → Akun pengguna. Karyawan silakan gunakan aplikasi HP My REP.');
      return;
    }
    if (e1 || e2) {
      // Tanpa sinyal: pakai profil & izin terakhir yang tersimpan di perangkat agar menu tetap sama.
      const c = await bacaProfilCache(user.id);
      if (c?.profile) { setProfile(c.profile); setPermissions(c.permissions || []); return; }
      setProfile(lama => (lama?.user_id === user.id ? lama : null));
      setGagalProfil(user);
      return;
    }
    if (prof) simpanProfilCache(user.id, prof, perms || []);
    setGagalProfil(null);
    setProfile(prof || { user_id: user.id, username: user.email?.split('@')[0] || 'user', display_name: user.user_metadata?.display_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Pengguna', role: 'viewer' });
    setPermissions(perms || []);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let mounted = true;
    const gagal = pesanGagalMasuk(window.location.hash || window.location.search);
    if (gagal) { setAuthError(gagal); window.history.replaceState(null, '', window.location.pathname); }
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      sesiUserRef.current = data.session?.user?.id || null;
      setSession(data.session);
      if (data.session?.user) await loadProfile(data.session.user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      // Sesi berakhir atau berganti akun (mis. token habis, keluar di tab lain): jangan biarkan data akun lama tampil.
      const idBaru = nextSession?.user?.id || null;
      if (sesiUserRef.current && sesiUserRef.current !== idBaru) { jumlahOverviewRef.current = 0; setOverviewData([]); setRows([]); }
      sesiUserRef.current = idBaru;
      setSession(nextSession);
      if (nextSession?.user) setTimeout(() => loadProfile(nextSession.user), 0);
      else { setProfile(null); setPermissions([]); }
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, [loadProfile]);

  // Jumlah baris yang sedang tampil: bila sudah ada (dari salinan di perangkat), muat ulang berjalan di latar belakang tanpa layar "memuat".
  const jumlahOverviewRef = useRef(0);
  const activeModuleRef = useRef(activeModule);
  useEffect(() => { activeModuleRef.current = activeModule; }, [activeModule]);
  const memuatRef = useRef(false);       // sedang memuat semua data
  const memuatUlangRef = useRef(false);  // ada perubahan realtime selama memuat → muat sekali lagi
  useEffect(() => { jumlahOverviewRef.current = overviewAll.length; }, [overviewAll]);
  const loadOverview = useCallback(async () => {
    if (!session?.user) return;
    if (!jumlahOverviewRef.current) setOverviewLoading(true);
    memuatRef.current = true; memuatUlangRef.current = false;
    let all = [];
    let from = 0;
    let failed = false;
    for (;;) {
      const { data, error } = await supabase.from('app_data').select('id,module,row_index,data,updated_at').order('id', { ascending: true }).range(from, from + 999);
      if (error) { failed = true; break; }
      all = all.concat(data || []);
      if (!data || data.length < 1000) break;
      from += 1000;
    }
    if (!failed) { setOverviewData(all); simpanCache(session.user.id, all); }
    memuatRef.current = false;
    setOverviewLoading(false);
    if (memuatUlangRef.current) { memuatUlangRef.current = false; loadOverviewRef.current?.(); }
  }, [session]);
  loadOverviewRef.current = loadOverview;

  
const loadModule = useCallback(async (moduleKey) => {
  if (!session?.user || moduleKey === 'Dashboard' || moduleKey === 'Settings' || moduleKey === 'Training' || moduleKey === 'Lisensi' || moduleKey === 'Rooster' || moduleKey === 'Dokumen' || moduleKey === 'Absensi' || moduleKey === 'Analisis' || moduleKey === 'Tes' || moduleKey === 'Pendaftaran' || moduleKey === 'Input' || moduleKey === 'SMKP_Elemen' || moduleKey === 'Laporan' || moduleKey === 'SPIP' || moduleKey === 'ImporExcel' || moduleKey === 'Persetujuan' || moduleKey === 'MyREP') return;

  setLoading(true);

  const { data, error } = await supabase
    .from('app_data')
    .select('id,module,row_index,data,updated_at')
    .eq('module', moduleKey)
    .order('row_index', { ascending: true });

  if (error) {
    setNotice(`Gagal memuat data: ${error.message}`);
    setRows([]);
    setLoading(false);
    return;
  }

  let out = data || [];
  if (moduleKey === REK && out.length) {
    out = out.map(r => {
      const d = { ...(r.data || {}) };
      Object.keys(d).forEach(k => { if (k.trim().toLowerCase() === 'id') delete d[k]; });
      return { ...r, data: { NIK: '', 'No. HP': '', ...d } };
    });
  }
  setRows(out);
  setLoading(false);
}, [session, canEditPrivate]);


  useEffect(() => {
    if (!session?.user) return;
    let batal = false;
    // Tampilkan salinan terakhir di perangkat lebih dulu (bila ada), lalu ambil data terbaru dari server.
    bacaCache(session.user.id).then(c => {
      if (batal) return;
      if (c?.rows?.length && !jumlahOverviewRef.current) { jumlahOverviewRef.current = c.rows.length; setOverviewData(c.rows); }
      loadOverview();
    });
    return () => { batal = true; };
  }, [session, loadOverview]);

  useEffect(() => {
    if (activeModule !== 'Dashboard' && activeModule !== 'Settings') loadModule(activeModule);
  }, [activeModule, loadModule]);

  useEffect(() => {
    if (!session?.user) return;
    // Perubahan dari komputer lain dikumpulkan sebentar lalu diterapkan sekaligus: hanya baris yang berubah,
    // bukan mengunduh ulang semua data. Bila perubahannya sangat banyak (mis. impor Excel), data dimuat ulang penuh.
    let antrean = [];
    let timer = null;
    const proses = () => {
      timer = null;
      const evs = antrean; antrean = [];
      if (!evs.length) return;
      const aktif = activeModuleRef.current;
      if (evs.some(e => (e.new?.module || e.old?.module) === aktif)) loadModule(aktif);
      if (memuatRef.current) { memuatUlangRef.current = true; return; } // sedang muat penuh: ulangi setelah selesai supaya perubahan ini tidak tertimpa
      if (evs.length > 300) { loadOverview(); return; }
      setOverviewData(cur => { const hasil = evs.reduce(terapkanPerubahan, cur); simpanCache(session.user.id, hasil); return hasil; });
    };
    const channel = supabase.channel('rep-dashboard-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_data' }, payload => {
        if (!(payload.new?.module || payload.old?.module)) return;
        antrean.push(payload);
        if (!timer) timer = setTimeout(proses, 500);
      })
      .subscribe();
    return () => { if (timer) { clearTimeout(timer); proses(); } supabase.removeChannel(channel); };
  }, [session, loadModule, loadOverview]);

  const handleLogin = async (username, password) => {
    setAuthBusy(true); setAuthError('');
    const raw = String(username || '').trim().toLowerCase();
    let emailTarget = '';
    if (raw.includes('@')) {
      emailTarget = raw;
    } else {
      const clean = raw.replace(/[^a-z0-9._-]/g, '');
      if (!clean || clean !== raw) { setAuthError('Username hanya boleh menggunakan huruf, angka, titik, garis bawah, atau strip.'); setAuthBusy(false); return; }
      emailTarget = `${clean}@login.rep.local`;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: emailTarget, password });
    if (error) setAuthError('Username/email atau password tidak sesuai. Hubungi administrator bila akun belum aktif.');
    setAuthBusy(false);
  };

  const handleGoogleLogin = async () => {
    setAuthBusy(true); setAuthError('');
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setAuthError('Login Google gagal dimulai. Pastikan provider Google sudah aktif di Supabase Authentication.');
      setAuthBusy(false);
    }
  };

  const logout = async () => { if (bacaAntrean().length && !window.confirm(`Masih ada ${bacaAntrean().length} isian absensi di perangkat ini yang belum terkirim (menunggu sinyal). Bila keluar sekarang, isian itu tetap tersimpan dan akan dikirim oleh akun berikutnya yang masuk di perangkat ini. Keluar?`)) return; await hapusCache(); await supabase.auth.signOut({ scope: 'local' }); openModule('Dashboard'); setRows([]); setOverviewData([]); };


const openImport = () => { importOnlyRef.current = null; fileInputRef.current?.click(); };

// Menu apa memakai sheet apa. SHE_KK dan SHE_BMI sengaja tidak ikut: keduanya punya tombol impor sendiri per bulan.
const PAGE_IMPORT = {
  Data_Karyawan: ['Data_Karyawan'], Lisensi: ['Data_Karyawan'], Data_Unit: ['Data_Unit', 'Data_LV & Bus'], 'Data_LV & Bus': ['Data_Unit', 'Data_LV & Bus'],
  Data_Kompetensi: ['Data_Kompetensi'], Data_ATR: ['Data_ATR'], Data_Resign: ['Data_Resign'], Data_Kontrak: ['Data_Kontrak', 'Data_Karyawan'],
  Data_Kebutuhan: ['Data_Kebutuhan', 'Data_PICA'], Data_PICA: ['Data_Kebutuhan', 'Data_PICA'], Data_Rekrutmen: ['Data_Rekrutmen'], REKAP_SP: ['REKAP_SP'],
  Rooster: ['Rooster'], Training: ['TNA_Plan', 'TNA_Realisasi'], TNA_Plan: ['TNA_Plan', 'TNA_Realisasi'], TNA_Realisasi: ['TNA_Plan', 'TNA_Realisasi'],
  SMKP_Elemen: ['SMKP_Elemen', 'SMKP_Item', 'SMKP_Temuan'], SMKP_Item: ['SMKP_Elemen', 'SMKP_Item', 'SMKP_Temuan'], SMKP_Temuan: ['SMKP_Elemen', 'SMKP_Item', 'SMKP_Temuan'],
  Laporan: MODULES.map(m => m[0]).filter(k => /^SHE_/.test(k) && k !== 'SHE_KK' && k !== 'SHE_BMI')
};
const openImportFor = () => {
  const mods = PAGE_IMPORT[activeModule];
  if (!mods || !isAdmin) return;
  const names = mods.map(k => MODULES.find(m => m[0] === k)?.[1] || k).join(', ');
  if (!window.confirm(`Perbarui data dari Excel: ${names}.\n\nPilih file Excel master yang punya sheet bernama ${mods.join(', ')}. Isi menu ini akan diganti dengan isi sheet tersebut (baris yang tidak ada di file ikut terhapus). Lanjutkan?`)) return;
  importOnlyRef.current = mods;
  fileInputRef.current?.click();
};

// Buat TNA tahun baru tanpa impor: plan disalin dari tahun yang sedang dipilih, realisasi dikosongkan.
const [tnaBusy, setTnaBusy] = useState(false);
const buatTnaBaru = async () => {
  if (!isAdmin || tnaBusy) return;
  const usul = Math.max(tahunTna, ...tahunTnaList) + 1;
  const isian = window.prompt(`Buat TNA tahun berapa?\n\nPlan (jadwal training per karyawan) disalin dari TNA ${tahunTna}. Realisasi dikosongkan. Karyawan yang sudah resign tidak ikut.`, String(usul));
  if (isian === null) return;
  const ke = Number(String(isian).trim());
  if (!Number.isInteger(ke) || ke < 2000 || ke > 2100) { setNotice('Tahun tidak valid.'); return; }
  if (tahunTnaList.includes(ke)) { setNotice(`TNA ${ke} sudah ada. Pilih tahun ${ke} di pilihan Tahun TNA.`); return; }
  const recs = salinTna(overviewAll, tahunTna, ke, resignedChecker(overviewAll));
  const nPlan = recs.filter(r => r.module === 'TNA_Plan').length;
  if (!nPlan) { setNotice(`TNA ${tahunTna} kosong, tidak ada yang bisa disalin.`); return; }
  if (!window.confirm(`Buat TNA ${ke} dari TNA ${tahunTna}: ${nPlan} karyawan.\n\nSetelah dibuat, ubah plan lewat tab TNA Plan atau tombol "Atur plan" di Ringkasan training. TNA ${tahunTna} tidak berubah. Lanjutkan?`)) return;
  setTnaBusy(true);
  try {
    // Pastikan di server belum ada baris tahun itu (mis. dibuat dari perangkat lain).
    const { data: ada, error: e1 } = await supabase.from('app_data').select('row_index').in('module', MOD_TNA).eq('data->>Tahun', String(ke)).limit(1);
    if (e1) throw e1;
    if (ada?.length) throw new Error(`TNA ${ke} sudah ada di server. Muat ulang halaman.`);
    for (let i = 0; i < recs.length; i += 100) {
      const { error } = await supabase.from('app_data').insert(recs.slice(i, i + 100));
      if (error) {
        // Jangan tinggalkan tahun setengah jadi: hapus yang sudah masuk supaya bisa diulang.
        await supabase.from('app_data').delete().in('module', MOD_TNA).gte('row_index', basisTna(ke)).lt('row_index', basisTna(ke + 1));
        throw error;
      }
    }
    setPilihTna(ke);
    setNotice(`TNA ${ke} dibuat dari TNA ${tahunTna} (${nPlan} karyawan).`);
    await loadOverview();
    if (adalahTna(activeModule)) await loadModule(activeModule);
  } catch (error) {
    setNotice(`Gagal membuat TNA ${ke}: ${error.message}`);
    await loadOverview();
  } finally {
    setTnaBusy(false);
  }
};

const importWorkbook = async (file, only = null) => {
  if (!file || !isAdmin) return;

  setImportBusy(true);
  setImportStatus('Membaca workbook...');

  try {
    const XLSX = await muatXlsx();
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, {
      type: 'array',
      cellDates: true
    });

    // Persiapkan dan validasi semua sheet sebelum mengubah database
    const preparedSheets = [];

    for (const moduleKey of MODULES.map(m => m[0]).filter(k => !only || only.includes(k))) {
      const sheet = workbook.Sheets[moduleKey];

      if (!sheet) continue;

      const parsed = parseWorkbookSheet(XLSX, sheet, moduleKey);

      if (!parsed.length) {
        throw new Error(
          `${moduleKey}: tidak ditemukan data. Impor dibatalkan agar data lama aman.`
        );
      }

      preparedSheets.push({ moduleKey, parsed, sheet });
    }

    // TNA disimpan per tahun: tanyakan tahunnya (tebakan dari judul sheet / nama file) sebelum mengubah apa pun.
    let tahunImporTna = null;
    const sheetTna = preparedSheets.filter(x => adalahTna(x.moduleKey));
    if (sheetTna.length) {
      const judul = sheetTna.flatMap(x => XLSX.utils.sheet_to_json(x.sheet, { header: 1, defval: '', raw: false }).slice(0, 3).flat());
      const tebakan = tahunDariTeks(...judul, file.name) || tahunTna;
      const isian = window.prompt(`Sheet TNA (${sheetTna.map(x => x.moduleKey).join(', ')}) diimpor sebagai TNA tahun berapa?\n\nIsi TNA tahun itu akan diganti dengan isi file. TNA tahun lain tidak berubah.`, String(tebakan));
      if (isian === null) { setImportStatus('Impor dibatalkan.'); return; }
      tahunImporTna = Number(String(isian).trim());
      if (!Number.isInteger(tahunImporTna) || tahunImporTna < 2000 || tahunImporTna > 2100) throw new Error('Tahun TNA tidak valid. Impor dibatalkan.');
      const ringkas = sheetTna.map(x => {
        const ada = overviewAll.filter(r => r.module === x.moduleKey && tahunBaris(r) === tahunImporTna).length;
        return `- ${x.moduleKey}: ${ada ? `${ada} baris TNA ${tahunImporTna} saat ini diganti dengan` : 'baru,'} ${x.parsed.length} baris dari file`;
      }).join('\n');
      if (!window.confirm(`Impor sebagai TNA ${tahunImporTna}:\n${ringkas}\n\nTNA tahun lain tidak berubah. Data lama disimpan sebagai snapshot lebih dulu. Lanjutkan?`)) { setImportStatus('Impor dibatalkan.'); return; }
    }

    if (!preparedSheets.length) {
      throw new Error(only ? `Sheet ${only.join(' / ')} tidak ditemukan di file ini. Pastikan nama sheet sama persis.` : 'Tidak ditemukan sheet yang cocok dengan modul aplikasi.');
    }

    // Simpan salinan data lama dulu. Kalau gagal, impor dibatalkan supaya data lama tetap aman.
    setImportStatus('Menyimpan snapshot data lama...');
    const snap = await supabase.rpc('buat_snapshot', { p_modul: preparedSheets.map(x => x.moduleKey), p_alasan: `Sebelum impor ${file.name}` });
    if (snap.error) throw new Error(`Snapshot data lama gagal dibuat (${snap.error.message}). Impor dibatalkan agar data lama aman.`);

    let completed = 0;
    let dipertahankan = 0;

    for (const { moduleKey, parsed } of preparedSheets) {
      setImportStatus(
        `Mengimpor ${MODULES.find(m => m[0] === moduleKey)?.[1] || moduleKey}...`
      );

      // Semua kolom disimpan langsung, tanpa pemisahan data privat
      const isRek = moduleKey === REK;
      const tnaIni = adalahTna(moduleKey);
      const records = parsed.map((record, i) => ({
        module: moduleKey,
        row_index: tnaIni ? basisTna(tahunImporTna) + i + 1 : record.row_index,
        data: isRek ? splitRek(record.data).pub : tnaIni ? { ...record.data, Tahun: tahunImporTna } : record.data
      }));

      // Jaga isian yang hanya ada di aplikasi (mis. foto unggahan) agar tidak tertimpa
      dipertahankan += await pertahankanIsianAplikasi(moduleKey, records);

      // Simpan data baru terlebih dahulu
      for (let i = 0; i < records.length; i += 100) {
        const { error } = await supabase
          .from('app_data')
          .upsert(records.slice(i, i + 100), {
            onConflict: 'module,row_index'
          });

        if (error) {
          throw new Error(`${moduleKey}: ${error.message}`);
        }
      }

      // Setelah data baru berhasil disimpan, bersihkan baris lama
      const { data: existingRows, error: readError } = await supabase
        .from('app_data')
        .select(tnaIni ? 'row_index,data' : 'row_index')
        .eq('module', moduleKey);

      if (readError) {
        throw new Error(`${moduleKey}: gagal memeriksa data lama. ${readError.message}`);
      }

      const validIndexes = new Set(records.map(record => record.row_index));

      // TNA: hanya baris tahun yang diimpor yang boleh dibersihkan; tahun lain tetap.
      const staleIndexes = (existingRows || [])
        .filter(row => !tnaIni || tahunBaris(row) === tahunImporTna)
        .map(row => row.row_index)
        .filter(index => !validIndexes.has(index));

      for (let i = 0; i < staleIndexes.length; i += 100) {
        const { error } = await supabase
          .from('app_data')
          .delete()
          .eq('module', moduleKey)
          .in('row_index', staleIndexes.slice(i, i + 100));

        if (error) {
          throw new Error(`${moduleKey}: gagal membersihkan baris lama. ${error.message}`);
        }
      }

      completed += 1;
    }

    setImportStatus(`Impor selesai. ${completed} sheet berhasil diproses.`);
    if (tahunImporTna) setPilihTna(tahunImporTna);
    setNotice(`Impor workbook berhasil: ${completed} sheet diproses.${tahunImporTna ? ` TNA masuk ke tahun ${tahunImporTna}.` : ''}${dipertahankan ? ` Isian yang tidak ada di Excel (mis. foto) dipertahankan untuk ${dipertahankan} karyawan.` : ''}`);

    await loadOverview();

    if (activeModule !== 'Dashboard' && activeModule !== 'Settings') {
      await loadModule(activeModule);
    }

  } catch (error) {
    setImportStatus(`Impor belum selesai: ${error.message}`);
    setNotice(`Impor gagal: ${error.message}`);
  } finally {
    setImportBusy(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }
};

  const openAddModal = () => {
    if (activeModule === REK) { setKandidat({ rowIndex: null }); return; }
    if (activeModule === 'Data_Karyawan') { setInputRow(null); openModule('Input', null, 'karyawan'); return; }
    if (UNIT_MODULES.includes(activeModule)) { setUnitForm({ row: null, module: activeModule }); return; }
    const columns = rowsTampil.length ? Object.keys(rowsTampil[0].data || {}) : [];
    setModal({ row: null, columns });
  };
  const openEditModal = (row) => {
    if (activeModule === REK) { setKandidat({ rowIndex: row.row_index }); return; }
    if (activeModule === 'Data_Karyawan') { setInputRow(row); openModule('Input', null, 'karyawan'); return; }
    if (UNIT_MODULES.includes(activeModule)) { setUnitForm({ row, module: activeModule }); return; }
    setModal({ row, columns: Object.keys(row.data || {}) });
  };

  
const saveRecord = async (formData) => {
  setSaveBusy(true);

  try {
    const tna = adalahTna(activeModule);
    const maxIndex = rowsTampil.reduce(
      (max, r) => Math.max(max, Number(r.row_index) || 0),
      tna ? basisTna(tahunTna) : 0
    );

    const rowIndex = modal.row?.row_index ?? maxIndex + 1;
    // Baris TNA baru masuk ke tahun yang sedang dipilih.
    // Baris lama tetap di tahunnya (kolom Tahun tidak bisa dipindah lewat form).
    if (tna) formData = { ...formData, Tahun: modal.row ? tahunBaris(modal.row) : tahunTna };

    if (modal.row) {
      const { error } = await supabase
        .from('app_data')
        .update({
          data: formData,
          updated_at: new Date().toISOString()
        })
        .eq('id', modal.row.id);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('app_data')
        .insert({
          module: activeModule,
          row_index: rowIndex,
          data: formData
        });

      if (error) throw error;
    }

    setModal(null);
    setNotice('Data berhasil disimpan.');

    await loadModule(activeModule);
    await loadOverview();

    return { ok: true };

  } catch (error) {
    return { error: error.message || 'Gagal menyimpan data.' };
  } finally {
    setSaveBusy(false);
  }
};

  const deleteRecord = async (row) => {
    if (!window.confirm('Hapus baris data ini? Tindakan ini tidak dapat dibatalkan.')) return;
    const { error } = await supabase.from('app_data').delete().eq('id', row.id);
    if (error) setNotice(`Gagal menghapus: ${error.message}`);
    else {
      setNotice('Data berhasil dihapus.'); await loadModule(activeModule); await loadOverview();
    }
  };

  if (!isSupabaseConfigured) return <div className="setup-screen"><div className="setup-card"><div className="brand-mark">REP</div><div className="eyebrow muted">PENGATURAN AWAL</div><h1>Hubungkan database Supabase</h1><p>Salin file <code>.env.example</code> menjadi <code>.env</code>, lalu isi URL project dan anon key dari Supabase.</p><div className="setup-code">VITE_SUPABASE_URL=...<br/>VITE_SUPABASE_ANON_KEY=...</div><p className="subtle">Langkah lengkap tersedia di README.md pada paket aplikasi.</p></div></div>;

  if (!session) return <Login onLogin={handleLogin} onGoogleLogin={handleGoogleLogin} busy={authBusy} error={authError} appearance={appearance}/>;
  if (!profile && gagalProfil?.id === session.user.id) return <div className="loading-screen"><p>Hak akses akun gagal diperiksa. Periksa koneksi internet, lalu coba lagi.</p><button type="button" className="btn primary" onClick={() => { setGagalProfil(null); loadProfile(session.user); }}>Coba lagi</button><button type="button" className="btn light" onClick={logout}>Keluar</button></div>;
  if (!profile) return <div className="loading-screen"><div className="spinner"/>Menyiapkan akun...</div>;

  return <div className="app-shell">
    <aside className={`sidebar${sbRingkas?' compact':''}`}><div className="sidebar-brand">
  <img
  src="/logo-pt-rep.png"
  alt="Logo PT. Ryan Eka Pratama"
  className="brand-logo"
/>
  <div>
    <strong>PT. RYAN EKA PRATAMA</strong>
    <span>Site Bontang</span>
  </div>
</div>
      <SidebarNav items={visibleNav} activeNav={activeNav} settingsAktif={activeModule==='Settings'} compact={sbRingkas} badges={badgeMenu}
        onOpen={item=>openModule((item.id==='absensi' && !isAdmin && !permissions.some(p=>p.module_key==='Data_Absensi'&&p.can_read)) ? 'Data_ATR' : item.modules[0], item.preset||null, item.id)}/>
      <div className="sidebar-bottom"><button type="button" className="sb-toggle" title={sbRingkas?'Lebarkan sidebar':'Ringkas sidebar'} onClick={()=>setSbRingkas(v=>{ const n=!v; try{localStorage.setItem('rep.nav.ringkas',n?'1':'0');}catch{} return n; })}><Icon name="panel" size={16}/><span>{sbRingkas?'Lebarkan':'Ringkas sidebar'}</span></button><button className={`nav-item ${activeModule==='Settings'?'active':''}`} onClick={()=>setActiveModule('Settings')}><Icon name="settings"/><span>Pengaturan</span></button><div className="database-status"><span className="pulse"/><div><strong>Database online</strong><small>Realtime connected</small></div></div><div className="user-mini"><div className="avatar">{(profile.display_name||profile.username||'U').slice(0,1).toUpperCase()}</div><div className="user-mini-text"><strong>{profile.display_name || profile.username}</strong><small>{String(profile.role || 'viewer').toUpperCase()}</small></div><button title="Keluar" onClick={logout}><Icon name="logout" size={17}/></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumb"><span>PT. RYAN EKA PRATAMA</span><b>/</b><strong>{activeModule==='Settings'?'Pengaturan':curNav?.label || activeModule}</strong></div><div className="topbar-right"><span className="secure-label"><Icon name="lock" size={14}/> INTERNAL</span>{activeModule!=='Settings' && <button className="icon-btn refresh-btn" title="Muat ulang" aria-label="Muat ulang" onClick={()=>{ if(versiBaru){ window.location.reload(); return; } setRefreshKey(k=>k+1); (['Dashboard','Training','Lisensi','Rooster','Dokumen','Absensi','Analisis','SMKP_Elemen','Laporan','SPIP','Pendaftaran','Tes','Input','ImporExcel','Persetujuan','MyREP'].includes(activeModule)?loadOverview():loadModule(activeModule)); }}><Icon name="refresh" size={17}/></button>}{isAdmin && PAGE_IMPORT[activeModule] && <button type="button" className="btn light mini" title="Perbarui data menu ini dari file Excel" onClick={openImportFor} disabled={importBusy}><Icon name="upload" size={14}/> Perbarui dari Excel</button>}<CariGlobal aksi={aksiCepat} data={overviewData} onProfil={setProfilRow} onBuka={(m,f)=>openModule(m,{...f,nav:NAV.find(n=>n.modules.includes(m))?.id})}/><Pengingat data={overviewData} onGo={m=>openModule(m)}/><ModeToggle appearance={appearance}/><button className={`icon-btn ${activeModule==='Settings'?'active':''}`} title="Pengaturan" aria-label="Pengaturan" onClick={()=>setActiveModule('Settings')}><Icon name="settings" size={17}/></button><button type="button" className="icon-btn logout-top" title="Keluar" aria-label="Keluar" onClick={()=>{ if (window.confirm('Keluar dari akun?')) logout(); }}><Icon name="logout" size={17}/></button><div className="top-avatar">{(profile.display_name||'U').slice(0,1).toUpperCase()}</div></div></header>
      {activeModule!=='Settings' && curNav?.modules.length>1 && !(PAGES[activeModule] && !moduleFilter?.raw && curNav.id!=='absensi') && <div className="module-tabs" role="tablist">{curNav.modules.filter(k=>k==='Training'||isAdmin||(k==='Pendaftaran'?bolehKelolaPendaftar:k==='Input'?activeModule==='Input':k==='ImporExcel'?false:permissions.some(p=>p.module_key===(k==='Absensi'?'Data_Absensi':k)&&p.can_read))).map(k=><button key={k} type="button" role="tab" aria-selected={activeModule===k} className={`module-tab ${activeModule===k?'active':''}`} onClick={()=>{ if(k==='Input'){ setInputRow(null); setInputPrefill(null); } openModule(k,null,curNav.id); }}>{TAB_LABEL[k]||MODULES.find(m=>m[0]===k)?.[1]||k}</button>)}</div>}
      {curNav?.id==='training' && activeModule!=='Settings' && <div className="tna-tahun"><label>Tahun TNA<select value={tahunTna} onChange={e=>setPilihTna(Number(e.target.value))}>{(tahunTnaList.includes(tahunTna)?tahunTnaList:[tahunTna,...tahunTnaList]).map(y=><option key={y} value={y}>{y}</option>)}</select></label>{isAdmin && <button type="button" className="btn light mini" onClick={buatTnaBaru} disabled={tnaBusy}><Icon name="plus" size={14}/> {tnaBusy?'Membuat...':'Buat TNA tahun baru'}</button>}</div>}
      <React.Suspense fallback={<MemuatHalaman/>}>{activeModule==='Input' ? <InputData key={inputRow?.id||inputPrefill?.pendaftaranId||'new'} prefill={inputPrefill?.data} onBaru={async()=>{ const pid=inputPrefill?.pendaftaranId; if(!pid) return; const r=await supabase.from('pendaftaran').update({status:'diterima',ditinjau_at:new Date().toISOString()}).eq('id',pid); if(!r.error){ setNotice('Karyawan baru tersimpan. Pendaftar ditandai diterima.'); } }} canPrivate={canEditPrivate} isAdmin={isAdmin} initialRow={inputRow} split={splitEmployeeRecord} toDate={excelSerialToDate} onImport={openImport} onSaved={loadOverview}/> : activeModule==='ImporExcel' ? (isAdmin ? <div className="page-content dash"><div className="dash-top"><div><h1>Impor Excel</h1><p className="subtle">Perbarui data semua menu dari file Excel master (satu sheet per menu). Khusus Admin.</p></div></div><section className="panel tr-panel" style={{padding:'16px 18px',display:'grid',gap:10,maxWidth:640}}><p className="subtle" style={{margin:0}}>Isi tiap menu akan diganti dengan isi sheet yang bernama sama di file. Baris yang tidak ada di file ikut terhapus, jadi pastikan file yang dipilih adalah master terbaru. Data lama disimpan sebagai snapshot lebih dulu. Untuk memperbarui satu menu saja, pakai tombol impor di menu itu.</p><div><button type="button" className="btn primary" onClick={()=>{ if(window.confirm('Impor seluruh data dari file Excel master? Isi menu akan diganti dengan isi sheet di file.')) openImport(); }}>Pilih file Excel master</button></div></section></div> : <div className="no-results">Khusus Admin.</div>) : activeModule==='Persetujuan' ? <Persetujuan key={refreshKey} data={overviewData} profile={profile} onNotice={setNotice} onJumlah={setPersetujuanBaru}/> : activeModule==='Settings' ? <SettingsPage appearance={appearance} isAdmin={isAdmin} profile={profile} onNotice={setNotice} onExportAll={exportAllData} exportBusy={exportBusy}/> : activeModule==='Pendaftaran' ? <Pendaftaran tabAwal={tabAwal.pendaftaran} data={overviewData} refreshKey={refreshKey} onNotice={setNotice} onRefreshData={loadOverview} onTerimaKaryawan={x=>{ setInputRow(null); setInputPrefill(x); openModule('Input', null, 'pendaftaran'); }}/> : activeModule==='Tes' ? <TesHR data={overviewData} onChanged={loadOverview}/> : activeModule==='Laporan' ? <SheReports laporan={{ data: overviewData, loading: overviewLoading, canPrivate: canEditPrivate, canWrite: isAdmin||permissions.some(p=>p.module_key==='SHE_Statistik'&&p.can_write), canHealth: isAdmin||canEditPrivate||permissions.some(p=>p.module_key==='SHE_KK'&&p.can_read), canHealthWrite: isAdmin||canEditPrivate||permissions.some(p=>p.module_key==='SHE_KK'&&p.can_write), onRefresh: loadOverview, onNotice: setNotice }} fisik={{ bolehLihat: isAdmin||permissions.some(p=>p.module_key==='Data_KondisiFisik'&&p.can_read), props: { data: overviewData, loading: overviewLoading, canWrite: isAdmin||permissions.some(p=>p.module_key==='Data_KondisiFisik'&&p.can_write), onRefresh: loadOverview, onNotice: setNotice } }} sl={{ bolehLihat: isAdmin||permissions.some(p=>p.module_key==='Data_SL'&&p.can_read), data: overviewData, loading: overviewLoading, canWrite: isAdmin||permissions.some(p=>p.module_key==='Data_SL'&&p.can_write), onRefresh: loadOverview, onNotice: setNotice }} ss={{ bolehLihat: isAdmin||permissions.some(p=>p.module_key==='Data_SS'&&p.can_read), data: overviewData, loading: overviewLoading, canWrite: isAdmin||permissions.some(p=>p.module_key==='Data_SS'&&p.can_write), onRefresh: loadOverview, onNotice: setNotice }}/> : activeModule==='SPIP' ? <Spip data={overviewData} loading={overviewLoading} isAdmin={isAdmin} canWrite={isAdmin||permissions.some(p=>p.module_key==='Data_SPIP'&&p.can_write)} onRefresh={loadOverview} onNotice={setNotice}/> : activeModule==='SMKP_Elemen' ? <Smkp data={overviewData} loading={overviewLoading} isAdmin={isAdmin} canWrite={isAdmin||permissions.some(p=>p.module_key==='SMKP_Temuan'&&p.can_write)} canAudit={isAdmin||permissions.some(p=>p.module_key==='SMKP_Item'&&p.can_write)} canDok={isAdmin||['hr','editor'].includes(profile?.role)||permissions.some(p=>p.module_key==='Data_SMKPDok'&&p.can_read)} canDokTulis={isAdmin||(['hr','editor'].includes(profile?.role)&&permissions.some(p=>p.module_key==='Data_SMKPDok'&&p.can_write))} bacaTsp={isAdmin||permissions.some(p=>p.module_key==='SMKP_TSP'&&p.can_read)} bacaRkab={isAdmin||permissions.some(p=>p.module_key==='SMKP_RKAB'&&p.can_read)} tulisTsp={isAdmin||permissions.some(p=>p.module_key==='SMKP_TSP'&&p.can_write)} tulisRkab={isAdmin||permissions.some(p=>p.module_key==='SMKP_RKAB'&&p.can_write)} onRefresh={loadOverview} onNotice={setNotice}/> : activeModule==='Analisis' ? <Analisis data={overviewData} loading={overviewLoading} onGo={m=>openModule(m)} onProfil={setProfilRow} onRefresh={loadOverview} bolehTulis={m=>isAdmin||permissions.some(p=>p.module_key===m&&p.can_write)}/> : activeModule==='MyREP' ? <MyRepHub isAdmin={isAdmin} canWrite={isAdmin||permissions.some(p=>p.module_key==='Data_Absensi'&&p.can_write)} data={overviewData} onRefresh={loadOverview} /> : activeModule==='Absensi' ? <Absensi tabAwal={tabAwal.absensi} data={overviewData} loading={overviewLoading} canWrite={isAdmin||permissions.some(p=>p.module_key==='Data_Absensi'&&p.can_write)} onRefresh={loadOverview}/> : activeModule==='Dokumen' ? <DokumenKaryawan data={overviewData} loading={overviewLoading} canWrite={isAdmin||permissions.some(p=>p.module_key==='Data_Dokumen'&&p.can_write)} onRefresh={loadOverview}/> : activeModule==='Rooster' ? <Rooster data={overviewData} loading={overviewLoading} canWrite={isAdmin||permissions.some(p=>(p.module_key==='Rooster'||p.module_key==='Data_Karyawan')&&p.can_write)} onRefresh={loadOverview} onNotice={setNotice}/> : activeModule==='Lisensi' ? <Lisensi data={overviewData} loading={overviewLoading} canWrite={isAdmin||permissions.some(p=>p.module_key==='Data_Karyawan'&&p.can_write)} preset={moduleFilter} onRefresh={loadOverview} onOpen={openModule}/> : activeModule==='Training' ? <Training data={overviewData} loading={overviewLoading} onRefresh={loadOverview} onOpen={openModule}/> : activeModule==='Dashboard' ? <Dashboard data={overviewData} loading={overviewLoading} hasData={overviewData.length>0} isAdmin={isAdmin} onImport={openImport} onRefresh={loadOverview} onOpen={openModule} pendaftarBaru={pendaftarBaru} absensiBelum={absensiBadge}/> : (PAGES[activeModule] && !moduleFilter?.raw) ? React.createElement(PAGES[activeModule], { data: overviewData, loading: overviewLoading, onRefresh: loadOverview, onOpen: openModule, onInput: () => { setInputRow(null); openModule('Input', null, 'input'); }, canPrivate: canEditPrivate, canWrite: isAdmin || permissions.some(p => p.module_key === REK && p.can_write), canWriteKontrak: isAdmin || permissions.some(p => p.module_key === 'Data_Kontrak' && p.can_write), canWriteATR: isAdmin || permissions.some(p => p.module_key === 'Data_ATR' && p.can_write), onAddKandidat: () => setKandidat({ rowIndex: null }), canWriteUnit: isAdmin || permissions.some(p => UNIT_MODULES.includes(p.module_key) && p.can_write), onAddUnit: () => setUnitForm({ row: null, module: activeModule }), onEditKandidat: ri => setKandidat({ rowIndex: ri }), onProfil: setProfilRow }) : <DataTablePage module={activeModule} rows={rowsTampil} loading={loading} canWrite={activeCanWrite} onAdd={openAddModal} onEdit={openEditModal} onDelete={deleteRecord} preset={moduleFilter} onClearPreset={()=>setModuleFilter(null)} onProfil={setProfilRow}/>}</React.Suspense>
      <footer className="app-footer"><span>PT. RYAN EKA PRATAMA • SITE BONTANG</span><span>VERSI 1.1.0 <i/> PROTECTED WORKSPACE</span></footer>
    </main>
    <input ref={fileInputRef} className="hidden" type="file" accept=".xlsx,.xls" onChange={e=>{ const only = importOnlyRef.current; importOnlyRef.current = null; importWorkbook(e.target.files?.[0], only); }}/>
    {importBusy && <div className="modal-backdrop"><div className="progress-modal"><div className="spinner"/><strong>Memproses workbook</strong><p>{importStatus}</p><small>Jangan tutup halaman selama proses impor berlangsung.</small></div></div>}
    {versiBaru && <div role="alert" style={{position:'fixed',left:'50%',bottom:18,transform:'translateX(-50%)',zIndex:9999,background:'#0f766e',color:'#fff',padding:'10px 14px',borderRadius:10,boxShadow:'0 6px 24px rgba(0,0,0,.25)',display:'flex',gap:12,alignItems:'center',fontSize:'.875rem'}}><span>Versi baru aplikasi tersedia.</span><button type="button" className="btn light mini" onClick={()=>window.location.reload()}>Muat ulang sekarang</button></div>}
    {importStatus && !importBusy && <div className="import-status"><div><strong>Status impor</strong><span>{importStatus}</span></div><button onClick={()=>setImportStatus('')}><Icon name="close" size={15}/></button></div>}
    {profilRow && <React.Suspense fallback={null}><ProfilKaryawan row={profilRow} data={overviewData} isAdmin={isAdmin} onClose={() => setProfilRow(null)} /></React.Suspense>}
    {kandidat && <KandidatForm key={kandidat.rowIndex ?? 'baru'} rowIndex={kandidat.rowIndex} data={overviewData} canPrivate={canEditPrivate} onClose={()=>setKandidat(null)} onSaved={async()=>{ await loadOverview(); if (activeModule === REK) await loadModule(REK); }}/>}
    {modal && <RecordModal module={activeModule} row={modal.row} columns={modal.columns} canEditPrivate={canEditPrivate} onClose={()=>setModal(null)} onSave={saveRecord} busy={saveBusy}/>}
    {unitForm && <UnitForm key={unitForm.row?.id || 'baru'} row={unitForm.row} module={unitForm.module} data={overviewData} toDate={excelSerialToDate} onClose={() => setUnitForm(null)} onSaved={async (mod, baru, cn) => {
      setUnitForm(null);
      setNotice(baru ? `${mod === 'Data_Unit' ? 'Unit' : 'Kendaraan'} ${cn} berhasil ditambahkan.` : 'Data berhasil disimpan.');
      await loadOverview();
      if (moduleFilter?.raw && (baru || mod !== activeModule)) {
        // Sedang di tabel data: tampilkan data yang baru ditambahkan (pindah ke tab jenis yang dipilih bila perlu).
        const target = String(cn).replace(/\s+/g, '').toLowerCase();
        openModule(mod, { raw: true, nav: NAV.find(n => n.modules.includes(mod))?.id, label: `${mod === 'Data_Unit' ? 'Unit' : 'Kendaraan'} ${cn}`, test: r => Object.keys(r).some(k => /^cn/i.test(k) && String(r[k] ?? '').replace(/\s+/g, '').toLowerCase() === target) });
      }
      await loadModule(moduleFilter?.raw ? mod : activeModule);
    }} />}
    {notice && <div className="toast"><span>{notice}</span><button onClick={()=>setNotice('')}><Icon name="close" size={14}/></button></div>}
  </div>;
}

function MemuatHalaman() {
  return <div className="loading-screen" role="status" style={{ minHeight: 240 }}><div className="spinner"/>Memuat halaman...</div>;
}

// Halaman tes untuk kandidat (alamat /tes) dibuka tanpa login dan tanpa menu dashboard.
export default function App() {
  const jalur = typeof window !== 'undefined' ? window.location.pathname : '';
  if (/^\/tes\/?$/i.test(jalur)) return <React.Suspense fallback={<MemuatHalaman/>}><TesKandidat /></React.Suspense>;
  if (/^\/daftar(\/|$)/i.test(jalur)) return <React.Suspense fallback={<MemuatHalaman/>}><Daftar /></React.Suspense>;
  return <AppUtama />;
}
