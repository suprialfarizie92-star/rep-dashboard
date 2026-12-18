import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import Icon from './Icon.jsx';
import { FormModal, deleteRec, saveMany, saveRec } from './LaporanShe.jsx';
import { useTabelPintar } from './TabelPintar.jsx';
import { supabase } from './supabase.js';
import { DEPT, val } from './utils.js';
import { KETERANGAN, KODE, MOD_ABSENSI, WARNA, BARIS_KONFIG, GRUP, POLA_SHIFT, adalahMagang, bacaKonfig, planEfektif, shiftEfektif, bacaLembarAbsensi, periksaImpor, samakanNama, hitungKpiYtd, kosongAgg, nk, pencocokAmodi, periodeKey, rekapAgg, tambahAgg, barisIndex, dataBaris, grupDari, hariDalam, hariList, hitungKpi, rekap } from './absensi.js';
import AbsensiInput from './AbsensiInput.jsx';
import { rencanaSinkronAtr } from './sinkronAtr.js';
import './dashboard.css';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const NAMA_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const label = key => { const [y, m] = key.split('-').map(Number); return `${BULAN[m - 1]} ${y}`; };
const pct = v => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);
const hariIni = () => { const d = new Date(Date.now() - 12 * 3600 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const OFF = 3; // kolom tanggal 1 mulai di indeks 3 (Nama, AMODI, Jabatan di depannya)
const KODE_KARTU = ['P1', 'P2', 'S', 'A', 'C', 'L', 'SC'];
const TONE_KODE = { P1: 'gray', P2: 'gray', S: 'amber', A: 'red', C: 'green', L: 'gray', SC: 'amber' };
const bln3 = key => BULAN[Number(key.slice(5)) - 1].slice(0, 3);
const REKAP_HEAD = ['W', 'M', 'Kerja', 'Off', 'P1', 'P2', 'S', 'A', 'C', 'L', 'SC', 'ATR'];

export default function Absensi({ data, loading, canWrite, onRefresh, tabAwal }) {
  const [tab, setTab] = useState(tabAwal?.tab || 'matriks');
  useEffect(() => { if (tabAwal?.tab) setTab(tabAwal.tab); }, [tabAwal?.k]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pilih, setPilih] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null); // {id, d}
  const [form, setForm] = useState(null); // {row_index|null, data}
  const [atur, setAtur] = useState(false); // dialog target ATR dan plan manpower
  const [pesan, setPesan] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const berkas = useRef(null);

  const semuaBaris = useMemo(() => (data || []).filter(x => x.module === MOD_ABSENSI && x.data?.Periode), [data]);
  const periodeList = useMemo(() => [...new Set(semuaBaris.map(x => x.data.Periode))].sort().reverse(), [semuaBaris]);
  const tahunList = useMemo(() => [...new Set(periodeList.map(p => p.slice(0, 4)))].sort().reverse(), [periodeList]);
  const ytd = pilih.startsWith('YTD-') && tahunList.includes(pilih.slice(4));
  const tahun = ytd ? pilih.slice(4) : '';
  const periode = ytd ? '' : (periodeList.includes(pilih) ? pilih : periodeList[0] || '');
  const n = periode ? hariDalam(periode) : 31;

  // AMODI dan Jabatan diambil dari Data Karyawan menurut nama (AMODI bisa diisi manual lewat tombol Ubah). Bila tidak ditemukan, dipakai isian dari file Excel.
  const kary = useMemo(() => (data || []).filter(x => x.module === 'Data_Karyawan').map(x => ({ nama: val(x.data || {}, 'Nama', 'NAMA'), jabatan: String(val(x.data || {}, 'Jabatan') ?? '').trim(), dept: String(val(x.data || {}, ...DEPT) ?? '').trim(), amodi: String(val(x.data || {}, 'AMODI', 'Amodi') ?? '').trim() })), [data]);
  const cocok = useMemo(() => pencocokAmodi(kary), [kary]);
  const infoByAmodi = useMemo(() => new Map(kary.filter(k => k.amodi).map(k => [k.amodi.toLowerCase(), k])), [kary]);
  const bangunOrang = (x, hariN) => {
    const nama = String(x.data.Nama || ''); const jabExcel = String(x.data.Jabatan || '');
    const manual = String(x.data.AMODI || '').trim(); const m = manual ? null : cocok(nama, jabExcel);
    const amodi = manual || (m ? m.amodi : '');
    const info = manual ? infoByAmodi.get(manual.toLowerCase()) : m;
    const jabatan = info?.jabatan || jabExcel; const dept = info?.dept || '';
    return { id: x.row_index, d: x.data, nama, jabatan, dept, jabExcel, amodi, perkiraan: !manual && !!m && !m.pasti, hari: hariList(x.data, hariN) };
  };
  const semuaOrang = useMemo(() => {
    const per = new Map();
    semuaBaris.filter(x => !adalahMagang(x.data.Jabatan)).sort((a, b) => a.row_index - b.row_index).forEach(x => {
      const p = x.data.Periode; if (!per.has(p)) per.set(p, []);
      per.get(p).push(bangunOrang(x, hariDalam(p)));
    });
    return per;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semuaBaris, cocok, infoByAmodi]);
  const orang = useMemo(() => semuaOrang.get(periode) || [], [semuaOrang, periode]);
  const konfig = useMemo(() => bacaKonfig(data), [data]);
  const TARGET_ATR = konfig.target;
  const rek = useMemo(() => new Map(orang.map(o => [o.id, rekap(o.hari)])), [orang]);
  const kpi = useMemo(() => hitungKpi(orang, n, konfig.target, konfig.plan, konfig.shift), [orang, n, konfig]);

  // Year to date: semua bulan di tahun terpilih digabung per orang (kunci: AMODI, atau nama bila AMODI kosong).
  const bulanYtd = useMemo(() => (ytd ? periodeList.filter(p => p.startsWith(tahun)).sort() : []), [ytd, periodeList, tahun]);
  const orangYtd = useMemo(() => {
    const m = new Map();
    bulanYtd.forEach(p => (semuaOrang.get(p) || []).forEach(o => {
      const key = o.amodi ? `A:${o.amodi.toLowerCase()}` : `N:${nk(o.nama)}`;
      if (!m.has(key)) m.set(key, { key, nama: o.nama, amodi: o.amodi, jabatan: o.jabatan, bln: {}, agg: kosongAgg() });
      const e = m.get(key); e.nama = o.nama; e.jabatan = o.jabatan || e.jabatan; if (o.amodi) e.amodi = o.amodi;
      const a = kosongAgg(); o.hari.forEach(k => { if (k) a[k] += 1; });
      e.bln[p] = rekapAgg(a).atr; e.agg = tambahAgg(e.agg, a);
    }));
    return [...m.values()].map(e => ({ ...e, r: rekapAgg(e.agg) }));
  }, [bulanYtd, semuaOrang]);
  const kpiY = useMemo(() => hitungKpiYtd(bulanYtd.map(p => ({ periode: p, n: hariDalam(p), orang: semuaOrang.get(p) || [] })), konfig.target, konfig.plan, konfig.shift), [bulanYtd, semuaOrang, konfig]);

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orang.filter(o => !t || o.nama.toLowerCase().includes(t) || o.jabatan.toLowerCase().includes(t) || o.amodi.toLowerCase().includes(t));
  }, [orang, q]);

  const HEAD = useMemo(() => ['AMODI', 'Nama', 'Jabatan', ...Array.from({ length: n }, (_, i) => String(i + 1)), ...REKAP_HEAD], [n]);
  const T = useTabelPintar({
    head: HEAD, items,
    teks: (o, j) => {
      if (j === 0) return o.amodi; if (j === 1) return o.nama; if (j === 2) return o.jabatan;
      if (j < OFF + n) return o.hari[j - OFF];
      const r = rek.get(o.id); const k = REKAP_HEAD[j - OFF - n];
      return k === 'ATR' ? pct(r.atr) : k === 'Kerja' ? r.kerja : r[k];
    },
    nilai: (o, j) => { if (j < OFF + n) return undefined; const r = rek.get(o.id); const k = REKAP_HEAD[j - OFF - n]; return k === 'ATR' ? r.atr : k === 'Kerja' ? r.kerja : r[k]; }
  });
  const tampil = T.tampil;

  const itemsY = useMemo(() => { const t = q.trim().toLowerCase(); return orangYtd.filter(o => !t || o.nama.toLowerCase().includes(t) || o.jabatan.toLowerCase().includes(t) || o.amodi.toLowerCase().includes(t)); }, [orangYtd, q]);
  const HEAD_Y = useMemo(() => ['AMODI', 'Nama', 'Jabatan', ...bulanYtd.map(bln3), ...REKAP_HEAD], [bulanYtd]);
  const TY = useTabelPintar({
    head: HEAD_Y, items: itemsY,
    teks: (o, j) => {
      if (j === 0) return o.amodi; if (j === 1) return o.nama; if (j === 2) return o.jabatan;
      const nb = bulanYtd.length;
      if (j < OFF + nb) return pct(o.bln[bulanYtd[j - OFF]] ?? null);
      const k = REKAP_HEAD[j - OFF - nb]; return k === 'ATR' ? pct(o.r.atr) : k === 'Kerja' ? o.r.kerja : o.r[k];
    },
    nilai: (o, j) => { if (j < OFF) return undefined; const nb = bulanYtd.length; if (j < OFF + nb) return o.bln[bulanYtd[j - OFF]] ?? null; const k = REKAP_HEAD[j - OFF - nb]; return k === 'ATR' ? o.r.atr : k === 'Kerja' ? o.r.kerja : o.r[k]; }
  });

  const sorotBawah = ytd ? orangYtd.filter(o => o.r.atr !== null && o.r.atr < TARGET_ATR).length : orang.filter(o => { const r = rek.get(o.id); return r.atr !== null && r.atr < TARGET_ATR; }).length;
  const resume = ytd ? kpiY.resume : kpi.resume;
  const jml = k => resume[k] || 0;
  const atrKartu = ytd ? kpiY.total.ytd : kpi.total.mtd;
  const jmlOrang = ytd ? orangYtd.length : orang.length;

  const simpanKode = async (o, d, kode) => {
    const baru = { ...o.d }; if (kode) baru[String(d)] = kode; else delete baru[String(d)];
    try { await saveRec(MOD_ABSENSI, o.id, baru); if (onRefresh) await onRefresh(); } catch (e) { window.alert(`Gagal menyimpan: ${e.message}`); }
    setEdit(null);
  };

  const impor = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setSibuk(true); setPesan('');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      let hasil = null; let galat = '';
      for (const nama of wb.SheetNames) {
        try { hasil = bacaLembarAbsensi(XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, raw: true, defval: null, blankrows: true })); break; } catch (err) { galat = err.message; }
      }
      if (!hasil) throw new Error(galat || 'Format tidak dikenali.');
      const ada = semuaBaris.filter(x => x.data.Periode === hasil.periode).length;
      const sebelumnya = periodeList.filter(p => p < hasil.periode)[0];
      const jmlSebelum = sebelumnya ? semuaBaris.filter(x => x.data.Periode === sebelumnya).length : 0;
      const pk = periksaImpor(hasil, cocok, jmlSebelum);
      const rapi = samakanNama(hasil.orang, cocok);
      const gantiNama = rapi.diubah.length ? `\n\nNama disamakan dengan Data Karyawan (${rapi.diubah.length}):${rapi.diubah.slice(0, 15).map(x => `\n- ${x.lama} → ${x.baru} (${x.amodi})`).join('')}${rapi.diubah.length > 15 ? `\n- dan ${rapi.diubah.length - 15} lainnya` : ''}` : '';
      const sebut = (judul, a) => (a.length ? `\n- ${judul} (${a.length}): ${a.slice(0, 5).join(', ')}${a.length > 5 ? ', ...' : ''}` : '');
      const catatan = `${sebut('Nama tidak cocok dengan Data Karyawan, AMODI tidak bisa diisi', pk.tanpaAmodi)}${sebut('Lebih dari satu baris mirip karyawan yang sama, nama dan AMODI tidak diisi', rapi.ganda)}${sebut('Baris tanpa satu pun kode absensi', pk.kosong)}${sebut('Nama dan jabatan kembar', pk.kembar)}${pk.turunBanyak ? `\n- Jumlah orang turun jauh: ${jmlSebelum} di ${label(sebelumnya)} menjadi ${hasil.orang.length}. Pastikan ini file yang benar.` : ''}`;
      const ok = window.confirm(`Impor ${label(hasil.periode)}: ${hasil.orang.length} orang${hasil.magang ? ` (${hasil.magang} peserta magang tidak dimasukkan)` : ''}${jmlSebelum && !pk.turunBanyak ? `, ${pk.selisih >= 0 ? '+' : ''}${pk.selisih} dibanding ${label(sebelumnya)}` : ''}.\n${ada ? `Data absensi ${label(hasil.periode)} yang sudah ada (${ada} orang) akan DIGANTI.` : 'Periode ini belum ada datanya.'}${gantiNama}${catatan ? `\n\nPerlu diperiksa:${catatan}` : '\n\nSemua nama cocok dengan Data Karyawan.'}\n\nLanjutkan?`);
      if (!ok) return;
      try { await supabase.rpc('buat_snapshot', { p_modul: [MOD_ABSENSI], p_alasan: `Sebelum impor absensi ${hasil.periode}` }); } catch (err) { /* snapshot opsional */ }
      const dasar = Number(hasil.periode.replace('-', '')) * 1000;
      if (ada) { const { error } = await supabase.from('app_data').delete().eq('module', MOD_ABSENSI).gt('row_index', dasar).lt('row_index', dasar + 1000); if (error) throw new Error(error.message); }
      await saveMany(MOD_ABSENSI, rapi.orang.map((o, i) => ({ row_index: barisIndex(hasil.periode, i + 1), data: dataBaris(hasil.periode, o) })));
      setPilih(hasil.periode);
      setPesan(`Absensi ${label(hasil.periode)} diimpor: ${hasil.orang.length} orang${rapi.diubah.length ? `, ${rapi.diubah.length} nama disamakan dengan Data Karyawan` : ''}.`);
      if (onRefresh) await onRefresh();
    } catch (err) { setPesan(`Gagal impor: ${err.message}`); } finally { setSibuk(false); }
  };

  // Salin ATR bulan terpilih ke menu ATR (Data_ATR). Selalu konfirmasi dulu dan membuat snapshot.
  const kirimKeAtr = async () => {
    if (!periode) return;
    const barisAtr = (data || []).filter(x => x.module === 'Data_ATR').map(x => ({ row_index: x.row_index, data: x.data || {} }));
    if (!barisAtr.length) { window.alert('Menu ATR belum punya data, atau Anda belum punya akses ke menu ATR.'); return; }
    const r = rencanaSinkronAtr(orang, periode, barisAtr);
    if (!r.updates.length) { window.alert('Tidak ada baris ATR yang cocok dengan orang di absensi ini.'); return; }
    const daftarTak = r.tidakCocok.length ? `\n\nTidak ditemukan di menu ATR (${r.tidakCocok.length}): ${r.tidakCocok.slice(0, 6).join(', ')}${r.tidakCocok.length > 6 ? ', ...' : ''}. Orang ini dilewati.` : '';
    const ok = window.confirm(`Kirim ATR ${label(periode)} ke menu ATR?\n\n${r.updates.length} orang akan diisi kolom ${r.bulan} (${r.beda} nilainya berubah dari yang sekarang). YTD dihitung ulang dari rata-rata bulan yang terisi.${daftarTak}\n\nLanjutkan?`);
    if (!ok) return;
    setSibuk(true); setPesan('');
    try {
      try { await supabase.rpc('buat_snapshot', { p_modul: ['Data_ATR'], p_alasan: `Sebelum kirim ATR ${periode} dari Absensi` }); } catch (err) { /* snapshot opsional */ }
      await saveMany('Data_ATR', r.updates.map(u => ({ row_index: u.ri, data: u.rec })));
      setPesan(`ATR ${label(periode)} terkirim ke menu ATR: ${r.updates.length} orang${r.tidakCocok.length ? `, ${r.tidakCocok.length} dilewati karena tidak ditemukan` : ''}.`);
      if (onRefresh) await onRefresh();
    } catch (err) { setPesan(`Gagal mengirim ke menu ATR: ${err.message}`); } finally { setSibuk(false); }
  };

  // Samakan plan KPI dengan Database Manpower (Data_Kebutuhan): plan per grup = jumlah Plan semua jabatan di grup itu.
  const samakanPlan = async () => {
    const peta = {};
    (data || []).filter(x => x.module === 'Data_Kebutuhan').forEach(x => {
      const r = x.data || {}; if (/^total/i.test(String(val(r, ...DEPT) ?? ''))) return;
      const g = grupDari(String(val(r, 'Jabatan') ?? '')); const v = Number(val(r, 'Plan'));
      if (g && Number.isFinite(v)) peta[g.id] = (peta[g.id] || 0) + v;
    });
    const beda = GRUP.filter(g => peta[g.id] !== undefined && peta[g.id] !== planEfektif(konfig.plan, g));
    if (!Object.keys(peta).length) { window.alert('Data Kebutuhan Tenaga Kerja tidak ditemukan atau akun ini belum punya akses ke Database Manpower.'); return; }
    if (!beda.length) { window.alert('Plan di KPI sudah sama dengan Database Manpower.'); return; }
    if (!window.confirm(`Samakan plan KPI dengan Database Manpower?\n\n${beda.map(g => `${g.nama}: ${planEfektif(konfig.plan, g)} menjadi ${peta[g.id]}`).join('\n')}\n\nLanjutkan?`)) return;
    try { await saveRec(MOD_ABSENSI, BARIS_KONFIG, { Tipe: 'konfig', target: konfig.target, plan: { ...konfig.plan, ...peta }, shift: konfig.shift }); setPesan(`Plan ${beda.length} grup disamakan dengan Database Manpower.`); if (onRefresh) await onRefresh(); } catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); }
  };

  const unduhYtd = () => {
    const kepala = ['AMODI', 'Nama', 'Jabatan', ...bulanYtd.map(p => `ATR ${bln3(p)}`), 'W', 'M', 'Hari Kerja', 'Off', 'P1', 'P2', 'S', 'A', 'C', 'L', 'SC', 'ATR YTD'];
    const rows = [kepala, ...orangYtd.map(o => [o.amodi, o.nama, o.jabatan, ...bulanYtd.map(p => (o.bln[p] === null || o.bln[p] === undefined ? '' : Number(o.bln[p].toFixed(4)))), o.r.W, o.r.M, o.r.kerja, o.r.Off, o.r.P1, o.r.P2, o.r.S, o.r.A, o.r.C, o.r.L, o.r.SC, o.r.atr === null ? '' : Number(o.r.atr.toFixed(4))])];
    const k = [['Departemen', 'Deskripsi', ...bulanYtd.map(bln3), 'YTD', 'Target', 'Achievement', 'Plan Manpower', 'Aktual Manpower', 'Pola Shift']];
    kpiY.baris.forEach(b => k.push([b.dept || '', b.nama, ...b.bulan.map(x => (x.atr === null ? '' : Number(x.atr.toFixed(4)))), b.ytd === null ? '' : Number(b.ytd.toFixed(4)), b.target, b.capaian === null ? '' : Number(b.capaian.toFixed(4)), b.plan, b.aktual, b.shift]));
    k.push(['T O T A L', '', ...kpiY.total.bulan.map(x => (x.atr === null ? '' : Number(x.atr.toFixed(4)))), kpiY.total.ytd === null ? '' : Number(kpiY.total.ytd.toFixed(4)), kpiY.total.target, kpiY.total.capaian === null ? '' : Number(kpiY.total.capaian.toFixed(4)), kpiY.total.plan, kpiY.total.aktual, '']);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), `YTD ${tahun}`);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(k), 'KPI YTD');
    XLSX.writeFile(wb, `ATR_REP_YTD_${tahun}_${hariIni()}.xlsx`);
  };

  const unduh = () => {
    if (ytd) { unduhYtd(); return; }
    const [y, m] = periode.split('-').map(Number);
    const hdrTgl = Array.from({ length: n }, (_, i) => i + 1);
    const hdrHari = Array.from({ length: n }, (_, i) => NAMA_HARI[new Date(y, m - 1, i + 1).getDay()]);
    const matriks = [['PT. RYAN EKA PRATAMA'], ['JOB SITE PAMA-IMM BONTANG'], ['INPUTAN DAILY ATTENDANCE'], [`Periode: ${label(periode)}`], [],
      ['No', 'AMODI', 'Nama', 'Jabatan', ...hdrTgl, 'W', 'M', 'Hari Kerja', 'Off', 'P1', 'P2', 'S', 'A', 'C', 'L', 'SC', 'ATR'],
      ['', '', '', '', ...hdrHari]];
    orang.forEach((o, i) => { const r = rek.get(o.id); matriks.push([i + 1, o.amodi, o.nama, o.jabatan, ...o.hari, r.W, r.M, r.kerja, r.Off, r.P1, r.P2, r.S, r.A, r.C, r.L, r.SC, r.atr === null ? '' : Number(r.atr.toFixed(4))]); });
    const k = [['Departemen', 'Deskripsi', 'Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4', 'MTD', 'Target', 'Achievement', 'Plan Manpower', 'Actual Manpower', 'Pola Shift']];
    kpi.baris.forEach(b => k.push([b.dept || '', b.nama, ...b.pekan.map(v => (v === null ? '' : Number(v.toFixed(4)))), b.mtd === null ? '' : Number(b.mtd.toFixed(4)), b.target, b.capaian === null ? '' : Number(b.capaian.toFixed(4)), b.plan, b.aktual, b.shift]));
    k.push(['T O T A L', '', ...kpi.total.pekan.map(v => (v === null ? '' : Number(v.toFixed(4)))), kpi.total.mtd === null ? '' : Number(kpi.total.mtd.toFixed(4)), kpi.total.target, kpi.total.capaian === null ? '' : Number(kpi.total.capaian.toFixed(4)), kpi.total.plan, kpi.total.aktual, '']);
    k.push([], ['RESUME', ...KODE.filter(c => c !== 'P3' || kpi.resume.P3).map(c => c)], ['', ...KODE.filter(c => c !== 'P3' || kpi.resume.P3).map(c => kpi.resume[c])]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matriks), 'ATTENDANCE THIS MONTH');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(k), 'KPI');
    XLSX.writeFile(wb, `ATR_REP_${periode}_${hariIni()}.xlsx`);
  };

  const hari = Array.from({ length: n }, (_, i) => i + 1);
  const [py, pm] = periode ? periode.split('-').map(Number) : [0, 0];
  const akhirPekan = d => { const w = new Date(py, pm - 1, d).getDay(); return w === 0 || w === 6; };
  // Buat periode (bulan) baru tanpa impor Excel: daftar orang disalin dari periode terdekat sebelumnya, kode harian dikosongkan.
  const buatPeriode = async () => {
    const t = new Date(); const sekarang = periodeKey(t.getFullYear(), t.getMonth() + 1);
    const terakhir = periodeList[0];
    let usul = sekarang;
    if (terakhir && periodeList.includes(sekarang)) { const [ty, tm] = terakhir.split('-').map(Number); usul = tm === 12 ? periodeKey(ty + 1, 1) : periodeKey(ty, tm + 1); }
    const isi = window.prompt('Buat periode baru (format TAHUN-BULAN, mis. 2026-12):', usul);
    if (!isi) return;
    const key = isi.trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) { window.alert('Format periode salah. Contoh yang benar: 2026-12'); return; }
    if (periodeList.includes(key)) { window.alert(`Periode ${label(key)} sudah ada.`); setPilih(key); return; }
    const sumber = [...periodeList].filter(p => p < key).sort().pop() || periodeList[0];
    const baris = semuaBaris.filter(x => x.data.Periode === sumber).sort((a, b) => a.row_index - b.row_index);
    if (!baris.length) { window.alert('Belum ada periode sebelumnya untuk disalin. Impor Excel ATR dulu.'); return; }
    if (!window.confirm(`Buat periode ${label(key)} dengan ${baris.length} orang (disalin dari ${label(sumber)})? Kode harian dikosongkan.`)) return;
    setSibuk(true); setPesan('');
    try {
      await saveMany(MOD_ABSENSI, baris.map((x, i) => ({ row_index: barisIndex(key, i + 1), data: { Periode: key, No: i + 1, Nama: x.data.Nama, Jabatan: x.data.Jabatan, ...(x.data.AMODI ? { AMODI: x.data.AMODI } : {}) } })));
      setPilih(key); setTab('input'); setPesan(`Periode ${label(key)} dibuat dengan ${baris.length} orang. Silakan isi lewat tab Input harian.`);
      if (onRefresh) await onRefresh();
    } catch (e) { window.alert(`Gagal membuat periode: ${e.message}`); } finally { setSibuk(false); }
  };

  const geser = k => { const i = periodeList.indexOf(periode) + k; if (i >= 0 && i < periodeList.length) setPilih(periodeList[i]); };

  return (
    <div className="page-content dash">
      <div className="dash-top">
        <div>
          <h1>Absensi Harian</h1>
          <p className="subtle">Kehadiran harian per orang dan ATR, mengikuti format file ATR REP. Impor dari Excel bulanan, klik sel untuk mengubah kode.</p>
        </div>
        <div className="dash-filters">
          {periodeList.length > 0 && (
            <label>Periode<select value={ytd ? `YTD-${tahun}` : periode} onChange={e => setPilih(e.target.value)}>
              {tahunList.map(y => <option key={`y${y}`} value={`YTD-${y}`}>Year to date {y}</option>)}
              {periodeList.map(p => <option key={p} value={p}>{label(p)}</option>)}</select></label>
          )}
          <button type="button" className="btn light" onClick={onRefresh}><Icon name="refresh" size={15} /> Perbarui</button>
        </div>
      </div>

      {pesan && <div className="lic-done" role="status">{pesan}</div>}
      {atur && (
        <FormModal title="Target ATR, plan manpower, dan pola shift" eyebrow="Berlaku untuk semua bulan"
          init={{ target: Math.round(konfig.target * 1000) / 10, ...Object.fromEntries(GRUP.map(g => [`p_${g.id}`, planEfektif(konfig.plan, g)])), ...Object.fromEntries(GRUP.map(g => [`s_${g.id}`, shiftEfektif(konfig.shift, g)])) }}
          fields={[{ key: 'target', label: 'Target ATR (%)', type: 'number', required: true }, ...GRUP.map(g => ({ key: `p_${g.id}`, label: `Plan manpower • ${g.nama.length > 34 ? `${g.nama.slice(0, 34)}…` : g.nama}`, type: 'number' })), ...GRUP.map(g => ({ key: `s_${g.id}`, label: `Pola shift • ${g.nama.length > 34 ? `${g.nama.slice(0, 34)}…` : g.nama}`, type: 'select', options: POLA_SHIFT }))]}
          onClose={() => setAtur(false)}
          onSave={async f => {
            const t = Number(f.target);
            if (!Number.isFinite(t) || t <= 0 || t > 100) { window.alert('Target ATR harus antara 0 dan 100 (%).'); return; }
            const plan = {}; GRUP.forEach(g => { const v = Number(f[`p_${g.id}`]); if (Number.isFinite(v) && v >= 0 && String(f[`p_${g.id}`]).trim() !== '') plan[g.id] = Math.round(v); });
            try { const shift = {}; GRUP.forEach(g => { if (POLA_SHIFT.includes(f[`s_${g.id}`])) shift[g.id] = f[`s_${g.id}`]; });
            await saveRec(MOD_ABSENSI, BARIS_KONFIG, { Tipe: 'konfig', target: t / 100, plan, shift }); setAtur(false); setPesan('Target, plan manpower, dan pola shift disimpan.'); if (onRefresh) await onRefresh(); } catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); }
          }} />
      )}
      {form && (
        <FormModal title={form.row_index ? 'Ubah orang' : 'Tambah orang'} eyebrow={label(periode)} init={{ Nama: form.data.Nama || '', AMODI: form.data.AMODI || '', Jabatan: form.data.Jabatan || '' }}
          fields={[{ key: 'Nama', label: 'Nama', required: true }, { key: 'AMODI', label: 'AMODI (kosongkan agar otomatis dari Data Karyawan)' }, { key: 'Jabatan', label: 'Jabatan (dipakai bila nama tidak ditemukan di Data Karyawan)', required: true }]}
          onClose={() => setForm(null)}
          onDelete={form.row_index ? async () => { if (!window.confirm('Hapus orang ini dari absensi periode ini?')) return; try { await deleteRec(MOD_ABSENSI, form.row_index); setForm(null); if (onRefresh) await onRefresh(); } catch (err) { window.alert(err.message); } } : undefined}
          onSave={async f => {
            try {
              const idx = form.row_index || barisIndex(periode, 1 + orang.reduce((mx, o) => Math.max(mx, o.id % 1000), 0));
              await saveRec(MOD_ABSENSI, idx, { ...form.data, Periode: periode, No: form.data.No || orang.length + 1, Nama: f.Nama.trim(), Jabatan: f.Jabatan.trim(), AMODI: String(f.AMODI || '').trim() });
              setForm(null); if (onRefresh) await onRefresh();
            } catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); }
          }} />
      )}

      <div className="dgrid ab-cards">
        <div className="dcard" data-tone={atrKartu !== null && atrKartu >= TARGET_ATR ? 'green' : 'red'}><b>{pct(atrKartu)}</b><span>{ytd ? `ATR year to date ${tahun}` : 'ATR bulan ini'} (target {Math.round(TARGET_ATR * 100)}%)</span></div>
        <div className="dcard" data-tone="gray"><b>{jmlOrang}</b><span>Orang tercatat{ytd ? ` (${bulanYtd.length} bulan)` : ''}</span></div>
        <div className="dcard" data-tone="amber"><b>{sorotBawah}</b><span>Di bawah target</span></div>
        {KODE_KARTU.map(k => <div key={k} className="dcard" data-tone={TONE_KODE[k]}><b>{jml(k)}</b><span>{k} • {KETERANGAN[k]}</span></div>)}
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <div className="seg-tabs" role="group" aria-label="Tampilan">
            <button type="button" aria-pressed={tab === 'matriks'} onClick={() => setTab('matriks')}>{ytd ? 'Rekap per orang' : 'Matriks harian'}</button>
            <button type="button" aria-pressed={tab === 'kpi'} onClick={() => setTab('kpi')}>KPI per grup</button>
            {canWrite && !ytd && periode && <button type="button" aria-pressed={tab === 'input'} onClick={() => setTab('input')}>Input harian</button>}
          </div>
          {!ytd && periodeList.length > 1 && <>
            <button type="button" className="btn light" onClick={() => geser(1)} disabled={periodeList.indexOf(periode) >= periodeList.length - 1}>‹</button>
            <button type="button" className="btn light" onClick={() => geser(-1)} disabled={periodeList.indexOf(periode) <= 0}>›</button>
          </>}
          {tab === 'matriks' && <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama, AMODI, atau jabatan" aria-label="Cari" />}
          <span className="count">{ytd ? `Year to date ${tahun}` : periode ? label(periode) : 'Belum ada data'}</span>
          {canWrite && tab === 'kpi' && <button type="button" className="btn light" onClick={() => setAtur(true)}>Atur plan, target &amp; shift</button>}
          {canWrite && tab === 'kpi' && <button type="button" className="btn light" onClick={samakanPlan} title="Isi plan KPI dari menu Database Manpower">Samakan plan dengan Database Manpower</button>}
          {(periode || ytd) && <button type="button" className="btn light" onClick={unduh}><Icon name="download" size={15} /> Unduh Excel</button>}
          {canWrite && !ytd && periodeList.length > 0 && <button type="button" className="btn light" disabled={sibuk} onClick={buatPeriode} title="Buat bulan baru tanpa impor Excel"><Icon name="plus" size={15} /> Bulan baru</button>}
          {canWrite && periode && !ytd && <button type="button" className="btn light" onClick={() => setForm({ row_index: null, data: {} })}><Icon name="plus" size={15} /> Orang</button>}
          {canWrite && periode && !ytd && <button type="button" className="btn light" disabled={sibuk} onClick={kirimKeAtr} title="Isi kolom bulan ini di menu ATR dari data absensi"><Icon name="upload" size={15} /> Kirim ke menu ATR</button>}
          {canWrite && <button type="button" className="btn primary" disabled={sibuk} onClick={() => berkas.current && berkas.current.click()}><Icon name="upload" size={15} /> {sibuk ? 'Mengimpor...' : 'Impor Excel ATR'}</button>}
          <input ref={berkas} type="file" accept=".xlsx,.xlsm" hidden onChange={impor} />
        </div>
        <div className="ab-legend">{KODE.filter(k => k !== 'P3' || jml('P3')).map(k => <span key={k}><i style={{ background: WARNA[k] }} />{k} {KETERANGAN[k]}</span>)}</div>

        {loading && !data.length ? (
          <div className="loading-state"><div className="spinner" />Memuat data...</div>
        ) : !periode && !ytd ? (
          <div className="no-results">Belum ada data absensi. {canWrite ? 'Klik "Impor Excel ATR" dan pilih file ATR REP bulanan.' : 'Minta admin atau HR mengimpor file ATR bulanan.'}</div>
        ) : ytd ? (
          tab === 'matriks' ? (
            <>
              {TY.bar}
              <div className="tr-scroll">
                <table className="ttable ab-table">
                  <thead><tr>{HEAD_Y.map((h, j) => TY.th(j, { className: j < OFF ? `ab-s${j + 1}` : undefined }))}</tr></thead>
                  <tbody>
                    {TY.tampil.map(o => (
                      <tr key={o.key}>
                        <td className="ab-s1">{o.amodi || <span className="muted-cell">—</span>}</td>
                        <td className="ab-s2"><strong>{o.nama}</strong></td>
                        <td className="ab-s3">{o.jabatan || '—'}</td>
                        {bulanYtd.map(p => { const v = o.bln[p]; return <td key={p} style={v !== null && v !== undefined && v < TARGET_ATR ? { color: 'var(--alert)' } : undefined}>{pct(v ?? null)}</td>; })}
                        <td>{o.r.W}</td><td>{o.r.M}</td><td><b>{o.r.kerja}</b></td><td>{o.r.Off}</td><td>{o.r.P1}</td><td>{o.r.P2}</td><td>{o.r.S}</td><td>{o.r.A}</td><td>{o.r.C}</td><td>{o.r.L}</td><td>{o.r.SC}</td>
                        <td><b style={o.r.atr !== null && o.r.atr < TARGET_ATR ? { color: 'var(--alert)' } : undefined}>{pct(o.r.atr)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!TY.tampil.length && <div className="no-results">Tidak ada yang cocok dengan filter ini.</div>}
              </div>
            </>
          ) : (
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr><th>Departemen</th><th>Deskripsi</th>{bulanYtd.map(p => <th key={p}>{bln3(p)}</th>)}<th>YTD</th><th>Target</th><th>Achievement</th><th>Plan</th><th>Aktual (bulan terakhir)</th><th>Selisih</th><th>Pola shift</th></tr></thead>
                <tbody>
                  {kpiY.baris.map(b => {
                    const rendah = v => (v !== null && v < b.target ? { color: 'var(--alert)' } : undefined);
                    return (
                      <tr key={b.id}>
                        <td>{b.dept || '—'}</td><td className="ab-nama"><strong>{b.nama}</strong></td>
                        {b.bulan.map(x => <td key={x.periode} style={rendah(x.atr)}>{pct(x.atr)}</td>)}
                        <td><b style={rendah(b.ytd)}>{pct(b.ytd)}</b></td><td>{pct(b.target)}</td><td>{pct(b.capaian)}</td>
                        <td>{b.plan}</td><td>{b.aktual}</td><td style={b.aktual < b.plan ? { color: 'var(--alert)' } : undefined}>{b.aktual - b.plan > 0 ? '+' : ''}{b.aktual - b.plan}</td><td>{b.shift}</td>
                      </tr>
                    );
                  })}
                  <tr style={{ fontWeight: 800 }}>
                    <td colSpan={2}>T O T A L</td>
                    {kpiY.total.bulan.map(x => <td key={x.periode}>{pct(x.atr)}</td>)}
                    <td>{pct(kpiY.total.ytd)}</td><td>{pct(kpiY.total.target)}</td><td>{pct(kpiY.total.capaian)}</td>
                    <td>{kpiY.total.plan}</td><td>{kpiY.total.aktual}</td><td>{kpiY.total.aktual - kpiY.total.plan > 0 ? '+' : ''}{kpiY.total.aktual - kpiY.total.plan}</td><td />
                  </tr>
                </tbody>
              </table>
              <p className="subtle" style={{ padding: '10px 14px 12px' }}>YTD = semua hari dari semua bulan {tahun} yang sudah diimpor ({bulanYtd.map(bln3).join(', ')}), dihitung dengan rumus ATR yang sama. Bulan yang belum diimpor otomatis belum ikut.</p>
            </div>
          )
        ) : tab === 'input' && canWrite ? (
          <AbsensiInput orang={orang} periode={periode} onRefresh={onRefresh} onPesan={setPesan} />
        ) : tab === 'matriks' ? (
          <>
            {T.bar}
            <div className="tr-scroll">
              <table className="ttable ab-table">
                <thead><tr>
                  {HEAD.map((h, j) => T.th(j, { className: j < OFF ? `ab-s${j + 1}` : j >= OFF && j < OFF + n && akhirPekan(j - OFF + 1) ? 'ab-we' : undefined }))}
                  {canWrite && <th>Aksi</th>}
                </tr></thead>
                <tbody>
                  {tampil.map(o => {
                    const r = rek.get(o.id);
                    return (
                      <tr key={o.id}>
                        <td className="ab-s1" title={o.perkiraan ? 'Dicocokkan perkiraan dari nama. Cek dan koreksi lewat tombol Ubah bila salah.' : undefined}>{o.amodi || <span className="muted-cell">—</span>}{o.perkiraan && <small> ≈</small>}</td>
                        <td className="ab-s2"><strong>{o.nama}</strong></td>
                        <td className="ab-s3">{o.jabatan || '—'}{!grupDari(o.jabatan) && <small title="Jabatan ini tidak masuk grup KPI" style={{ color: 'var(--alert)' }}> • tanpa grup</small>}</td>
                        {hari.map(d => {
                          const kode = o.hari[d - 1];
                          const sedangEdit = canWrite && edit && edit.id === o.id && edit.d === d;
                          return (
                            <td key={d} className="ab-cell" style={{ background: kode ? WARNA[kode] : undefined }} onClick={() => canWrite && !sedangEdit && setEdit({ id: o.id, d })} title={kode ? KETERANGAN[kode] : 'Kosong'}>
                              {sedangEdit
                                ? <select autoFocus value={kode} onChange={e => simpanKode(o, d, e.target.value)} onBlur={() => setEdit(null)}><option value="">—</option>{KODE.map(k => <option key={k} value={k}>{k}</option>)}</select>
                                : kode || ''}
                            </td>
                          );
                        })}
                        <td>{r.W}</td><td>{r.M}</td><td><b>{r.kerja}</b></td><td>{r.Off}</td><td>{r.P1}</td><td>{r.P2}</td><td>{r.S}</td><td>{r.A}</td><td>{r.C}</td><td>{r.L}</td><td>{r.SC}</td>
                        <td><b style={r.atr !== null && r.atr < TARGET_ATR ? { color: 'var(--alert)' } : undefined}>{pct(r.atr)}</b></td>
                        {canWrite && <td><button type="button" className="btn amber mini" onClick={() => setForm({ row_index: o.id, data: o.d })}>Ubah</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!tampil.length && <div className="no-results">Tidak ada yang cocok dengan filter ini.</div>}
            </div>
          </>
        ) : (
          <div className="tr-scroll">
            <table className="ttable">
              <thead><tr><th>Departemen</th><th>Deskripsi</th><th>Minggu 1</th><th>Minggu 2</th><th>Minggu 3</th><th>Minggu 4</th><th>MTD</th><th>Target</th><th>Achievement</th><th>Plan</th><th>Aktual</th><th>Selisih</th><th>Pola shift</th></tr></thead>
              <tbody>
                {kpi.baris.map(b => {
                  const rendah = v => (v !== null && v < b.target ? { color: 'var(--alert)' } : undefined);
                  return (
                    <tr key={b.id}>
                      <td>{b.dept || '—'}</td><td className="ab-nama"><strong>{b.nama}</strong></td>
                      {b.pekan.map((v, i) => <td key={i} style={rendah(v)}>{pct(v)}</td>)}
                      <td><b style={rendah(b.mtd)}>{pct(b.mtd)}</b></td><td>{pct(b.target)}</td><td>{pct(b.capaian)}</td>
                      <td>{b.plan}</td><td>{b.aktual}</td><td style={b.aktual < b.plan ? { color: 'var(--alert)' } : undefined}>{b.aktual - b.plan > 0 ? '+' : ''}{b.aktual - b.plan}</td><td>{b.shift}</td>
                    </tr>
                  );
                })}
                <tr style={{ fontWeight: 800 }}>
                  <td colSpan={2}>T O T A L</td>
                  {kpi.total.pekan.map((v, i) => <td key={i}>{pct(v)}</td>)}
                  <td>{pct(kpi.total.mtd)}</td><td>{pct(kpi.total.target)}</td><td>{pct(kpi.total.capaian)}</td>
                  <td>{kpi.total.plan}</td><td>{kpi.total.aktual}</td><td>{kpi.total.aktual - kpi.total.plan > 0 ? '+' : ''}{kpi.total.aktual - kpi.total.plan}</td><td />
                </tr>
              </tbody>
            </table>
            {kpi.tanpaGrup.length > 0 && <p className="subtle" style={{ padding: '10px 14px' }}>Tidak masuk grup KPI (ikut dihitung di total): {kpi.tanpaGrup.map(o => `${o.nama} (${o.jabatan || '—'})`).join(', ')}</p>}
            <p className="subtle" style={{ padding: '4px 14px 12px' }}>ATR = (W + M + Off + P1 + C + L) ÷ semua kode. Grup dihitung menurut Jabatan, Plan Manpower, target, dan pola shift dapat diatur lewat tombol "Atur plan, target & shift". Minggu 1–3 = tanggal 1–7, 8–14, 15–21; Minggu 4 = tanggal 22 sampai akhir bulan.</p>
          </div>
        )}
      </section>
    </div>
  );
}
