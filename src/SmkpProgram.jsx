import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import Icon from './Icon.jsx';
import { supabase } from './supabase';
import { fmt, norm } from './utils.js';
import {
  BLN, BULAN, BULAN_PANJANG, KOLOM_AKTUAL_TSP, KOLOM_REAL_RKAB, MOD_RKAB, MOD_TSP, angka, bulanBerjalan, gabungImpor, kunciRkab, kunciTsp,
  parseRkab, parseTsp, rasio, ringkasRkab, ringkasTsp, rkPlanIdr, rkPlanKeg, rkRealIdr, rkRealKeg, tspAktual, tspPlan
} from './smkpProgram.js';

const pct = v => (v === null || v === undefined ? '—' : `${fmt(v * 100, 1)}%`);
const tone = v => (v === null ? 'gray' : v < 0.7 ? 'red' : v < 0.9 ? 'amber' : 'green');
// Serapan anggaran: di atas 100% berarti melebihi rencana (bukan kabar baik).
const toneSerapan = v => (v !== null && v > 1.0001 ? 'red' : tone(v));
const rp = v => `Rp ${Math.round(v || 0).toLocaleString('id-ID')}`;
const rpSingkat = v => {
  const a = Math.abs(v || 0);
  if (a >= 1e9) return `Rp ${fmt(v / 1e9, 2)} M`;
  if (a >= 1e6) return `Rp ${fmt(v / 1e6, 1)} jt`;
  return rp(v);
};
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const jml = (r, f, sampai) => BLN.filter(b => b <= sampai).reduce((s, b) => s + f(r, b), 0);
const Bar = ({ v, t }) => (
  <div className="pcell" data-tone={t || tone(v)}><div className="pbar"><i style={{ width: `${Math.min(100, (v || 0) * 100)}%` }} /></div><span>{pct(v)}</span></div>
);
/** Persentase ringkas berwarna; '—' bila belum bisa dihitung. */
const Ach = ({ v }) => (v === null || v === undefined ? <span className="pg-ach">—</span> : <span className="pg-ach" data-tone={tone(v)}>{pct(v)}</span>);
const Kartu = ({ v, label, t }) => <div className="dcard static" data-tone={t}><b>{v}</b><span>{label}</span></div>;

/** Sel angka yang disimpan saat fokus pindah (atau Enter). Esc membatalkan. */
function SelAngka({ value, onSave, label, lebar = 64 }) {
  const asal = value === '' || value === null || value === undefined ? '' : String(value);
  const [draf, setDraf] = useState(asal);
  const [salah, setSalah] = useState(false);
  useEffect(() => { setDraf(asal); setSalah(false); }, [asal]);
  const simpan = async () => {
    const t = draf.trim();
    if (t === asal) return;
    const n = t === '' ? '' : angka(t);
    if (t !== '' && (n === '' || n < 0)) { setSalah(true); return; }
    setSalah(false);
    const ok = await onSave(n);
    if (!ok) setDraf(asal);
  };
  return (
    <input className="pg-sel" style={{ width: lebar }} inputMode="decimal" value={draf} aria-label={label} aria-invalid={salah || undefined} title={salah ? 'Isi angka 0 atau lebih (kosongkan untuk menghapus). Esc membatalkan.' : undefined}
      onChange={e => setDraf(e.target.value)} onBlur={simpan}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraf(asal); setSalah(false); } }} />
  );
}

/** Data satu modul program (TSP/RKAB) per tahun, simpan per sel (optimistis), dan impor Excel. */
function useProgram({ data, module, onNotice, onRefresh }) {
  const semua = useMemo(() => (data || []).filter(r => r.module === module), [data, module]);
  const [ov, setOv] = useState({});
  const ovRef = useRef({});
  const putOv = next => { ovRef.current = next; setOv(next); };
  // Hapus perubahan optimistis yang sudah tercermin di data dari server.
  useEffect(() => {
    const keys = Object.keys(ovRef.current);
    if (!keys.length) return;
    const byRi = new Map(semua.map(r => [String(r.row_index), r.data || {}]));
    const next = {};
    keys.forEach(k => {
      const base = byRi.get(k) || {};
      const sisa = Object.fromEntries(Object.entries(ovRef.current[k]).filter(([f, v]) => (base[f] ?? '') !== (v ?? '')));
      if (Object.keys(sisa).length) next[k] = sisa;
    });
    putOv(next);
  }, [semua]);
  const baris = useMemo(() => semua.map(r => ({ ...(r.data || {}), ...(ov[r.row_index] || {}), row_index: r.row_index }))
    .sort((a, b) => a.row_index - b.row_index), [semua, ov]);
  const tahunList = useMemo(() => [...new Set(baris.map(r => Number(r.Tahun) || Math.floor(r.row_index / 1000)))].filter(Boolean).sort((a, b) => b - a), [baris]);
  const [pilih, setPilih] = useState(null);
  const tahunIni = new Date().getFullYear();
  const tahun = pilih && tahunList.includes(pilih) ? pilih : (tahunList.includes(tahunIni) ? tahunIni : tahunList[0] || null);
  const rows = useMemo(() => baris.filter(r => (Number(r.Tahun) || Math.floor(r.row_index / 1000)) === tahun), [baris, tahun]);

  // Simpan per sel. Antrean per baris supaya Tab cepat antar-sel tidak saling menimpa; isi terbaru baris dibaca
  // dari server tepat sebelum menulis, supaya isian orang lain di bulan lain tidak tertimpa salinan lama.
  const antrean = useRef(new Map());
  const simpanSel = (row, kolom, nilai) => {
    const k = String(row.row_index);
    putOv({ ...ovRef.current, [k]: { ...(ovRef.current[k] || {}), [kolom]: nilai } });
    const batal = pesan => {
      // Hanya batalkan bila sel itu belum diisi ulang dengan nilai lain sementara simpanan ini berjalan.
      const sisa = { ...(ovRef.current[k] || {}) }; if (sisa[kolom] === nilai) delete sisa[kolom];
      const c = { ...ovRef.current }; if (Object.keys(sisa).length) c[k] = sisa; else delete c[k];
      putOv(c);
      onNotice?.(`Gagal menyimpan: ${pesan}`);
      return false;
    };
    const tugas = async () => {
      const { data: kini, error: e1 } = await supabase.from('app_data').select('data').eq('module', module).eq('row_index', row.row_index).maybeSingle();
      if (e1) return batal(e1.message);
      if (!kini) return batal('baris ini sudah tidak ada (mungkin baru diimpor ulang). Muat ulang halaman.');
      const nama = d => norm(d?.Aktivitas ?? d?.Uraian);
      if (nama(kini.data) !== nama(row)) return batal('isi baris ini sudah berubah (mungkin baru diimpor ulang). Muat ulang halaman.');
      const { data: hasil, error } = await supabase.from('app_data')
        .update({ data: { ...(kini.data || {}), [kolom]: nilai }, updated_at: new Date().toISOString() })
        .eq('module', module).eq('row_index', row.row_index).select('row_index');
      if (error) return batal(error.message);
      if (!hasil?.length) return batal('tidak ada izin mengubah data ini.');
      return true;
    };
    const sebelum = antrean.current.get(k) || Promise.resolve();
    const jalan = sebelum.then(tugas, tugas);
    antrean.current.set(k, jalan);
    return jalan;
  };

  /** Ganti data satu tahun dengan hasil impor (upsert per urutan, lalu hapus baris sisa tahun itu). */
  /** Isi tahun itu langsung dari server (bukan salinan di layar yang bisa belum termuat atau sudah lama). */
  const bacaTahun = async th => {
    const { data: ada, error } = await supabase.from('app_data').select('row_index,data').eq('module', module).gte('row_index', th * 1000).lt('row_index', th * 1000 + 1000).order('row_index');
    if (error) throw new Error(`gagal membaca data lama: ${error.message}`);
    return (ada || []).map(r => ({ ...(r.data || {}), row_index: r.row_index }));
  };
  const simpanTahun = async (th, list, alasan) => {
    const base = th * 1000;
    if (list.length > 999) throw new Error('Maksimal 999 baris per tahun.');
    const snap = await supabase.rpc('buat_snapshot', { p_modul: [module], p_alasan: alasan });
    if (snap.error) throw new Error(`gagal menyimpan snapshot data lama: ${snap.error.message}`);
    const records = list.map((d, i) => ({ module, row_index: base + i + 1, data: { ...d, Tahun: th } }));
    for (const part of chunk(records, 100)) {
      const { error } = await supabase.from('app_data').upsert(part, { onConflict: 'module,row_index' });
      if (error) throw new Error(error.message);
    }
    const { data: ada, error: e2 } = await supabase.from('app_data').select('row_index').eq('module', module).gte('row_index', base).lt('row_index', base + 1000);
    if (e2) throw new Error(e2.message);
    const valid = new Set(records.map(r => r.row_index));
    const sisa = (ada || []).map(r => r.row_index).filter(i => !valid.has(i));
    for (const part of chunk(sisa, 100)) {
      const { error } = await supabase.from('app_data').delete().eq('module', module).in('row_index', part);
      if (error) throw new Error(error.message);
    }
  };
  return { rows, tahun, tahunList, setTahun: setPilih, simpanSel, bacaTahun, simpanTahun, onRefresh, onNotice };
}

function PilihTahun({ P }) {
  if (P.tahunList.length < 2) return null;
  return <label>Tahun<select value={P.tahun || ''} onChange={e => P.setTahun(Number(e.target.value))}>{P.tahunList.map(y => <option key={y} value={y}>{y}</option>)}</select></label>;
}
const PilihBulan = ({ value, onChange }) => (
  <label>Bulan<select value={value} onChange={e => onChange(Number(e.target.value))}>{BLN.map(b => <option key={b} value={b}>{BULAN_PANJANG[b - 1]}</option>)}</select></label>
);

/** Tombol impor Excel bersama: baca file, gabungkan dengan data lama, konfirmasi, simpan. */
function TombolImpor({ P, parse, kunciFn, kolomAktual, nama, keterangan, loading }) {
  const ref = useRef(null);
  const [sibuk, setSibuk] = useState(false);
  const pilihFile = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSibuk(true);
    try {
      const hasil = parse(XLSX, XLSX.read(await file.arrayBuffer(), { type: 'array' }));
      let th = hasil.tahun;
      if (!th) {
        const isian = window.prompt(`Tahun ${nama} tidak terbaca dari file. Ketik tahunnya:`, String(new Date().getFullYear()));
        th = Number(isian);
        if (!th || th < 2000 || th > 2100) throw new Error('Tahun tidak valid.');
      }
      const lama = await P.bacaTahun(th);
      const g = gabungImpor(hasil.baris, lama, kunciFn, kolomAktual);
      const hilangIsi = g.hilang.filter(r => kolomAktual.some(k => angka(r[k]) !== ''));
      const pesan = [
        `Impor ${nama} ${th}: ${hasil.baris.length} baris dari file.`,
        lama.length ? `Data ${nama} ${th} yang ada (${lama.length} baris) akan diganti. Isian aktual di aplikasi tetap dipakai bila sel yang sama di file kosong (${g.dipertahankan} sel).` : '',
        hilangIsi.length ? `PERHATIAN: ${hilangIsi.length} baris lama yang sudah berisi aktual tidak ada di file dan akan terhapus:\n${hilangIsi.slice(0, 8).map(r => `- ${r.Kode || ''} ${r.Aktivitas || r.Uraian}`).join('\n')}${hilangIsi.length > 8 ? `\n- dan ${hilangIsi.length - 8} lainnya` : ''}` : '',
        'Data lama disimpan sebagai snapshot lebih dulu.',
        keterangan?.(hasil) || ''
      ].filter(Boolean).join('\n\n');
      if (!window.confirm(pesan)) return;
      // Baca ulang setelah konfirmasi: isian yang masuk selama dialog terbuka ikut dipertahankan.
      const g2 = gabungImpor(hasil.baris, await P.bacaTahun(th), kunciFn, kolomAktual);
      const hilang2 = g2.hilang.filter(r => kolomAktual.some(k => angka(r[k]) !== ''));
      if (hilang2.length > hilangIsi.length) throw new Error('ada isian aktual baru selama dialog terbuka yang akan ikut terhapus. Ulangi impor.');
      await P.simpanTahun(th, g2.hasil, `Sebelum impor ${nama} ${th} dari ${file.name}`);
      P.setTahun(th);
      P.onNotice?.(`${nama} ${th} berhasil diimpor (${hasil.baris.length} baris).`);
      await P.onRefresh?.();
    } catch (err) {
      P.onNotice?.(`Impor ${nama} gagal: ${err.message}`);
    } finally {
      setSibuk(false);
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <>
      <button type="button" className="btn light" disabled={sibuk || loading} onClick={() => ref.current?.click()}><Icon name="upload" size={15} /> {sibuk ? 'Mengimpor...' : 'Impor Excel'}</button>
      <input ref={ref} className="sm-hidden" type="file" accept=".xlsx,.xls" onChange={pilihFile} />
    </>
  );
}

/** Buat tahun baru tanpa impor: rencana disalin dari tahun yang dipilih, kolom aktual/realisasi dikosongkan. */
function TombolSalin({ P, kolomAktual, nama, loading }) {
  const [sibuk, setSibuk] = useState(false);
  const salin = async () => {
    const dari = P.tahun;
    const usul = Math.max(dari, ...P.tahunList) + 1;
    const isian = window.prompt(`Buat ${nama} tahun berapa?\n\nRencana disalin dari ${nama} ${dari}. Kolom ${nama === 'TSP' ? 'aktual' : 'realisasi'} dikosongkan.`, String(usul));
    if (isian === null) return;
    const ke = Number(String(isian).trim());
    if (!Number.isInteger(ke) || ke < 2000 || ke > 2100) { P.onNotice?.('Tahun tidak valid.'); return; }
    setSibuk(true);
    try {
      const [asal, tujuan] = await Promise.all([P.bacaTahun(dari), P.bacaTahun(ke)]);
      if (tujuan.length) throw new Error(`${nama} ${ke} sudah ada (${tujuan.length} baris). Pilih tahun ${ke} di pilihan Tahun.`);
      if (!asal.length) throw new Error(`${nama} ${dari} kosong.`);
      if (!window.confirm(`Buat ${nama} ${ke} dari ${nama} ${dari}: ${asal.length} baris.\n\nSetelah dibuat, centang "Ubah rencana" untuk menyesuaikan rencana ${ke}. ${nama} ${dari} tidak berubah. Lanjutkan?`)) return;
      const hapus = new Set(kolomAktual);
      const list = asal.map(({ row_index: _ri, ...d }) => Object.fromEntries(Object.entries(d).filter(([k]) => !hapus.has(k))));
      await P.simpanTahun(ke, list, `Sebelum membuat ${nama} ${ke} dari ${dari}`);
      P.setTahun(ke);
      P.onNotice?.(`${nama} ${ke} dibuat dari ${nama} ${dari} (${list.length} baris).`);
      await P.onRefresh?.();
    } catch (err) {
      P.onNotice?.(`Gagal membuat ${nama} baru: ${err.message}`);
    } finally {
      setSibuk(false);
    }
  };
  return <button type="button" className="btn light" disabled={sibuk || loading || !P.tahun} onClick={salin}><Icon name="plus" size={15} /> {sibuk ? 'Membuat...' : 'Buat tahun baru'}</button>;
}

function Kosong({ nama, bisaImpor, contoh }) {
  return (
    <section className="panel tr-panel">
      <div className="empty-state"><div className="empty-chart-mark"><Icon name="report" size={24} /></div>
        <strong>Belum ada data {nama}</strong>
        <span>{bisaImpor ? `Klik "Impor Excel" lalu pilih file ${contoh}.` : `Admin perlu mengimpor file ${nama} terlebih dahulu.`}</span></div>
    </section>
  );
}

const bulanAwal = tahun => Math.max(1, bulanBerjalan(tahun) || 1);
/**
 * Batas "s.d.": bulan terakhir yang sudah ada isian aktual, paling jauh bulan berjalan.
 * Supaya bulan yang belum dilaporkan tidak langsung menurunkan persentase capaian.
 */
function batasBulan(tahun, rows, kolomAktual) {
  const jalan = bulanBerjalan(tahun);
  let akhir = 0;
  rows.forEach(r => BLN.forEach(b => { if (b <= jalan && kolomAktual(b).some(k => angka(r[k]) !== '')) akhir = Math.max(akhir, b); }));
  return akhir || jalan;
}

// ======================================================================= TSP
export function ProgramTsp({ data, loading, canWrite, isAdmin, onRefresh, onNotice }) {
  const P = useProgram({ data, module: MOD_TSP, onNotice, onRefresh });
  const [ubahPlan, setUbahPlan] = useState(false);
  const sampai = P.tahun ? batasBulan(P.tahun, P.rows, b => [`Aktual ${b}`]) : 0;
  const [bln, setBln] = useState(null);
  const bulan = bln || bulanAwal(P.tahun);
  const [q, setQ] = useState(''); const [bag, setBag] = useState(''); const [telat, setTelat] = useState(false); const [matriks, setMatriks] = useState(false);
  const S = useMemo(() => ringkasTsp(P.rows, sampai), [P.rows, sampai]);
  const tertinggal = useMemo(() => new Set(S.tertinggal.map(x => x.r.row_index)), [S]);
  const tampil = useMemo(() => {
    const n = norm(q);
    return P.rows.filter(r => (!bag || r.Bagian === bag) && (!telat || tertinggal.has(r.row_index))
      && (!n || [r.Aktivitas, r.Program, r.PIC, r.Kode].some(v => norm(v).includes(n))));
  }, [P.rows, q, bag, telat, tertinggal]);
  const grup = useMemo(() => {
    const m = new Map();
    tampil.forEach(r => { const g = m.get(r.Bagian) || []; g.push(r); m.set(r.Bagian, g); });
    return [...m.entries()];
  }, [tampil]);

  const unduh = () => {
    const head = ['Bagian', 'No', 'Program', 'Kode', 'Aktivitas', 'Frekuensi', 'PIC', 'Target', ...BLN.flatMap(b => [`${BULAN[b - 1]} Plan`, `${BULAN[b - 1]} Aktual`]), 'Total Plan', 'Total Aktual', 'Capaian'];
    const aoa = [[`TUJUAN SASARAN PROGRAM ${P.tahun}`], head, ...P.rows.map(r => {
      const p = jml(r, tspPlan, 12), a = jml(r, tspAktual, 12);
      return [r.Bagian, r.No, r.Program, r.Kode, r.Aktivitas, r.Frekuensi, r.PIC, r.Target, ...BLN.flatMap(b => [r[`Plan ${b}`] ?? '', r[`Aktual ${b}`] ?? '']), p, a, p ? a / p : ''];
    })];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), `TSP ${P.tahun}`);
    XLSX.writeFile(wb, `TSP_${P.tahun}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const alat = (
    <div className="dash-filters pg-alat">
      <PilihTahun P={P} />
      {isAdmin && <TombolImpor P={P} loading={loading} parse={parseTsp} kunciFn={kunciTsp} kolomAktual={KOLOM_AKTUAL_TSP} nama="TSP"
        keterangan={h => (h.adaAktual ? 'File berisi sheet evaluasi: rencana (revisi) dan aktual diambil dari sheet itu.' : 'File hanya berisi rencana: aktual diisi di aplikasi.')} />}
      {isAdmin && P.tahun && <TombolSalin P={P} loading={loading} kolomAktual={KOLOM_AKTUAL_TSP} nama="TSP" />}
      {P.rows.length > 0 && <button type="button" className="btn light" onClick={unduh}><Icon name="download" size={15} /> Unduh Excel</button>}
    </div>
  );
  if (!P.tahun && loading) return <section className="panel tr-panel"><div className="loading-state"><div className="spinner" />Memuat data...</div></section>;
  if (!P.tahun) return <>{alat}<Kosong nama="TSP" bisaImpor={isAdmin} contoh="TSP.xlsx (sheet TSP dan/atau EVALUASI TSP)" /></>;

  const label = sampai ? `s.d. ${BULAN_PANJANG[sampai - 1]} ${P.tahun}` : `${P.tahun} (belum berjalan)`;
  return (
    <>
      {alat}
      <div className="dgrid">
        <Kartu v={pct(S.capaian)} label={`Capaian program ${label}`} t={tone(S.capaian)} />
        <Kartu v={`${fmt(S.aktual, 0)}/${fmt(S.plan, 0)}`} label={`Kegiatan terlaksana dari rencana ${label}`} t="blue" />
        <Kartu v={fmt(S.tertinggal.length, 0)} label="Aktivitas di bawah rencana" t={S.tertinggal.length ? 'amber' : 'green'} />
        <Kartu v={fmt(P.rows.length, 0)} label={`Aktivitas dalam TSP ${P.tahun} (rencana ${fmt(S.planTahun, 0)} kegiatan setahun)`} t="gray" />
      </div>

      <div className="sm-panels">
        <section className="panel tr-panel">
          <h3 className="sm-panel-title">Capaian per bagian</h3>
          <p className="sm-sub">Aktual dibanding rencana {label}. Klik nama bagian untuk menyaring tabel di bawah.</p>
          <div className="tr-scroll"><table className="ttable"><thead><tr><th>Bagian</th><th className="num">Aktivitas</th><th className="num">Rencana</th><th className="num">Aktual</th><th>Capaian</th></tr></thead>
            <tbody>{S.bagian.map(b => (
              <tr key={b.nama}><td><button type="button" className="pg-link" onClick={() => setBag(bag === b.nama ? '' : b.nama)} aria-pressed={bag === b.nama}>{b.nama || '—'}</button></td>
                <td className="num">{b.n}</td><td className="num">{fmt(b.plan, 0)}</td><td className="num">{fmt(b.aktual, 0)}</td><td><Bar v={rasio(b.aktual, b.plan)} /></td></tr>
            ))}</tbody></table></div>
        </section>
        <section className="panel tr-panel">
          <h3 className="sm-panel-title">Capaian per bulan</h3>
          <p className="sm-sub">Jumlah kegiatan seluruh aktivitas. Bulan yang belum berjalan diberi warna pudar.</p>
          <div className="tr-scroll"><table className="ttable"><thead><tr><th>Bulan</th><th className="num">Rencana</th><th className="num">Aktual</th><th>Capaian</th></tr></thead>
            <tbody>{S.perBulan.map(m => (
              <tr key={m.b} className={m.b > sampai ? 'pg-pudar' : undefined}><td>{BULAN_PANJANG[m.b - 1]}</td><td className="num">{fmt(m.plan, 0)}</td><td className="num">{fmt(m.aktual, 0)}</td><td><Bar v={rasio(m.aktual, m.plan)} /></td></tr>
            ))}</tbody></table></div>
        </section>
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <PilihBulan value={bulan} onChange={setBln} />
          <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari aktivitas, program, atau PIC" aria-label="Cari aktivitas" />
          <select className="dash-select" value={bag} onChange={e => setBag(e.target.value)} aria-label="Bagian"><option value="">Semua bagian</option>{S.bagian.map(b => <option key={b.nama} value={b.nama}>{b.nama}</option>)}</select>
          <label className="pg-cek"><input type="checkbox" checked={telat} onChange={e => setTelat(e.target.checked)} /> Hanya di bawah rencana</label>
          <label className="pg-cek"><input type="checkbox" checked={matriks} onChange={e => setMatriks(e.target.checked)} /> Tampilkan 12 bulan</label>
          {isAdmin && !matriks && <label className="pg-cek"><input type="checkbox" checked={ubahPlan} onChange={e => setUbahPlan(e.target.checked)} /> Ubah rencana</label>}
          <span className="count">{tampil.length} aktivitas</span>
        </div>
        {canWrite && !matriks && <p className="sm-sub">Isi kolom <b>Aktual {BULAN_PANJANG[bulan - 1]}</b>{isAdmin && ubahPlan ? <> dan <b>Plan {BULAN_PANJANG[bulan - 1]}</b></> : null}. Angka tersimpan otomatis saat pindah kolom atau menekan Enter.</p>}
        {isAdmin && ubahPlan && !matriks && <p className="sm-sub">Mode ubah rencana aktif. Rencana yang diubah di sini akan diganti lagi dengan isi file bila TSP diimpor ulang.</p>}
        <div className="tr-scroll">
          {matriks ? (
            <table className="ttable pg-matriks">
              <thead><tr><th>Aktivitas</th>{BLN.map(b => <th key={b} className="num">{BULAN[b - 1]}</th>)}<th className="num">Total</th></tr></thead>
              <tbody>{grup.map(([nama, rs]) => (
                <React.Fragment key={nama}>
                  <tr className="sm-group"><td colSpan={14}>{nama}</td></tr>
                  {rs.map(r => { const p = jml(r, tspPlan, 12), a = jml(r, tspAktual, 12); return (
                    <tr key={r.row_index}><td className="pg-nama"><span className="pg-kode">{r.Kode}</span> {r.Aktivitas}</td>
                      {BLN.map(b => { const pp = tspPlan(r, b), aa = tspAktual(r, b), kosong = r[`Plan ${b}`] === '' && r[`Aktual ${b}`] === ''; return (
                        <td key={b} className="num pg-ap" data-tone={kosong || b > sampai ? undefined : tone(rasio(aa, pp) ?? (aa > 0 ? 1 : null))}>{kosong ? '' : `${fmt(aa, 0)}/${fmt(pp, 0)}`}</td>
                      ); })}
                      <td className="num"><b>{fmt(a, 0)}/{fmt(p, 0)}</b></td></tr>
                  ); })}
                </React.Fragment>
              ))}</tbody>
            </table>
          ) : (
            <table className="ttable pg-tengah">
              <thead><tr><th>Aktivitas</th><th>Frekuensi</th><th>PIC</th><th>Plan {BULAN[bulan - 1]}</th><th>Aktual {BULAN[bulan - 1]}</th><th>Ach {BULAN[bulan - 1]}</th><th>Plan YTD</th><th>Aktual YTD</th><th>ACH YTD</th></tr></thead>
              <tbody>{grup.map(([nama, rs]) => (
                <React.Fragment key={nama}>
                  <tr className="sm-group"><td colSpan={9}>{nama}</td></tr>
                  {rs.map(r => { const p = jml(r, tspPlan, bulan), a = jml(r, tspAktual, bulan); return (
                    <tr key={r.row_index}>
                      <td className="pg-nama"><span className="pg-kode">{r.Kode}</span> {r.Aktivitas}<span className="sm-ref">{r.No}. {r.Program}</span></td>
                      <td className="pg-ket">{r.Frekuensi || '—'}</td><td className="pg-ket">{r.PIC || '—'}</td>
                      <td className="num">{isAdmin && ubahPlan
                        ? <SelAngka value={r[`Plan ${bulan}`]} label={`Rencana ${BULAN_PANJANG[bulan - 1]} ${r.Aktivitas}`} onSave={v => P.simpanSel(r, `Plan ${bulan}`, v)} />
                        : (r[`Plan ${bulan}`] === '' || r[`Plan ${bulan}`] === undefined ? '—' : fmt(tspPlan(r, bulan), 0))}</td>
                      <td className="num">{canWrite
                        ? <SelAngka value={r[`Aktual ${bulan}`]} label={`Aktual ${BULAN_PANJANG[bulan - 1]} ${r.Aktivitas}`} onSave={v => P.simpanSel(r, `Aktual ${bulan}`, v)} />
                        : (r[`Aktual ${bulan}`] === '' || r[`Aktual ${bulan}`] === undefined ? '—' : fmt(tspAktual(r, bulan), 0))}</td>
                      <td><Ach v={r[`Aktual ${bulan}`] === '' || r[`Aktual ${bulan}`] === undefined ? null : rasio(tspAktual(r, bulan), tspPlan(r, bulan))} /></td>
                      <td className="num">{fmt(p, 0)}</td><td className="num">{fmt(a, 0)}</td><td><Ach v={rasio(a, p)} /></td>
                    </tr>
                  ); })}
                </React.Fragment>
              ))}</tbody>
            </table>
          )}
          {!tampil.length && <div className="no-results">Tidak ada aktivitas yang cocok dengan filter ini.</div>}
        </div>
        <p className="sm-sub" style={{ marginTop: 10 }}>{matriks
          ? <>Angka di tiap bulan = Aktual/Plan. Warna dihitung sampai {sampai ? BULAN_PANJANG[sampai - 1] : '—'} {P.tahun}, bulan terakhir yang sudah diisi aktualnya.</>
          : <>YTD = dijumlah dari Januari sampai {BULAN_PANJANG[bulan - 1]} {P.tahun} (bulan yang dipilih). Ach = Aktual ÷ Plan. Kartu ringkasan di atas dihitung sampai {sampai ? BULAN_PANJANG[sampai - 1] : '—'}, bulan terakhir yang sudah diisi aktualnya.</>}</p>
      </section>
    </>
  );
}

// ======================================================================= RKAB
export function ProgramRkab({ data, loading, canWrite, isAdmin, onRefresh, onNotice }) {
  const P = useProgram({ data, module: MOD_RKAB, onNotice, onRefresh });
  const [ubahPlan, setUbahPlan] = useState(false);
  const sampai = P.tahun ? batasBulan(P.tahun, P.rows, b => [`Real Keg ${b}`, `Real IDR ${b}`]) : 0;
  const [bln, setBln] = useState(null);
  const bulan = bln || bulanAwal(P.tahun);
  const [q, setQ] = useState(''); const [bag, setBag] = useState('');
  const S = useMemo(() => ringkasRkab(P.rows, sampai), [P.rows, sampai]);
  const tampil = useMemo(() => {
    const n = norm(q);
    return P.rows.filter(r => (!bag || r.Bagian === bag) && (!n || [r.Uraian, r.Sub, r.Kode].some(v => norm(v).includes(n))));
  }, [P.rows, q, bag]);
  const grup = useMemo(() => {
    const m = new Map();
    tampil.forEach(r => { const k = `${r.Bagian}||${r.Sub || ''}`; const g = m.get(k) || []; g.push(r); m.set(k, g); });
    return [...m.entries()].map(([k, rs]) => { const [b, s] = k.split('||'); return { b, s, rs }; });
  }, [tampil]);

  const unduh = () => {
    const head = ['Kode', 'Bagian', 'Sub', 'Uraian', 'Satuan', ...BLN.flatMap(b => [`${BULAN[b - 1]} Rencana Keg`, `${BULAN[b - 1]} Rencana IDR`, `${BULAN[b - 1]} Realisasi Keg`, `${BULAN[b - 1]} Realisasi IDR`]),
      'Total Rencana Keg', 'Total Rencana IDR', 'Total Realisasi Keg', 'Total Realisasi IDR', 'Serapan'];
    const aoa = [[`RKAB KESELAMATAN PERTAMBANGAN ${P.tahun}`], head, ...P.rows.map(r => {
      const pi = jml(r, rkPlanIdr, 12), ri = jml(r, rkRealIdr, 12);
      return [r.Kode, r.Bagian, r.Sub, r.Uraian, r.Satuan, ...BLN.flatMap(b => [r[`Plan Keg ${b}`] ?? '', r[`Plan IDR ${b}`] ?? '', r[`Real Keg ${b}`] ?? '', r[`Real IDR ${b}`] ?? '']),
        jml(r, rkPlanKeg, 12), pi, jml(r, rkRealKeg, 12), ri, pi ? ri / pi : ''];
    })];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), `RKAB ${P.tahun}`);
    XLSX.writeFile(wb, `RKAB_${P.tahun}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const alat = (
    <div className="dash-filters pg-alat">
      <PilihTahun P={P} />
      {isAdmin && <TombolImpor P={P} loading={loading} parse={parseRkab} kunciFn={kunciRkab} kolomAktual={KOLOM_REAL_RKAB} nama="RKAB"
        keterangan={() => 'Yang dibaca: sheet rencana bulanan (PLAN RKAB). Realisasi diisi di aplikasi.'} />}
      {isAdmin && P.tahun && <TombolSalin P={P} loading={loading} kolomAktual={KOLOM_REAL_RKAB} nama="RKAB" />}
      {P.rows.length > 0 && <button type="button" className="btn light" onClick={unduh}><Icon name="download" size={15} /> Unduh Excel</button>}
    </div>
  );
  if (!P.tahun && loading) return <section className="panel tr-panel"><div className="loading-state"><div className="spinner" />Memuat data...</div></section>;
  if (!P.tahun) return <>{alat}<Kosong nama="RKAB" bisaImpor={isAdmin} contoh="RKAB (sheet PLAN RKAB berisi kolom Januari–Desember)" /></>;

  const label = sampai ? `s.d. ${BULAN_PANJANG[sampai - 1]} ${P.tahun}` : `${P.tahun} (belum berjalan)`;
  const sel = (r, kolom, ket, lebar) => (canWrite
    ? <SelAngka value={r[kolom]} lebar={lebar} label={`${ket} ${BULAN_PANJANG[bulan - 1]} ${r.Uraian}`} onSave={v => P.simpanSel(r, kolom, v)} />
    : (r[kolom] === '' || r[kolom] === undefined ? '—' : fmt(Number(r[kolom]), 0)));
  const selPlan = (r, kolom, ket, lebar) => <SelAngka value={r[kolom]} lebar={lebar} label={`${ket} ${BULAN_PANJANG[bulan - 1]} ${r.Uraian}`} onSave={v => P.simpanSel(r, kolom, v)} />;
  return (
    <>
      {alat}
      <div className="dgrid">
        <Kartu v={rpSingkat(S.planTahun)} label={`Anggaran keselamatan ${P.tahun} (setahun)`} t="blue" />
        <Kartu v={rpSingkat(S.plan)} label={`Rencana biaya ${label}`} t="gray" />
        <Kartu v={rpSingkat(S.real)} label={`Realisasi biaya ${label}`} t="violet" />
        <Kartu v={pct(S.serapan)} label={`Serapan anggaran ${label}${S.serapan > 1.0001 ? ' — melebihi rencana' : ''}`} t={toneSerapan(S.serapan)} />
        <Kartu v={`${fmt(S.realKeg, 0)}/${fmt(S.planKeg, 0)}`} label={`Kegiatan terealisasi dari rencana ${label}`} t="green" />
      </div>

      <div className="sm-panels">
        <section className="panel tr-panel">
          <h3 className="sm-panel-title">Per triwulan</h3>
          <p className="sm-sub">Rencana dan realisasi kegiatan serta biaya (Rupiah) per triwulan.</p>
          <div className="tr-scroll"><table className="ttable"><thead><tr><th>Triwulan</th><th className="num">Kegiatan</th><th className="num">Rencana biaya</th><th className="num">Realisasi biaya</th><th>Serapan</th></tr></thead>
            <tbody>{S.tw.map(t => (
              <tr key={t.q} className={(t.q - 1) * 3 + 1 > sampai ? 'pg-pudar' : undefined}><td>TW {['I', 'II', 'III', 'IV'][t.q - 1]}</td><td className="num">{fmt(t.realKeg, 0)}/{fmt(t.planKeg, 0)}</td>
                <td className="num">{rp(t.planIdr)}</td><td className="num">{rp(t.realIdr)}</td><td><Bar v={rasio(t.realIdr, t.planIdr)} t={toneSerapan(rasio(t.realIdr, t.planIdr))} /></td></tr>
            ))}</tbody></table></div>
        </section>
        <section className="panel tr-panel">
          <h3 className="sm-panel-title">Per bagian</h3>
          <p className="sm-sub">Serapan biaya {label}. Klik nama bagian untuk menyaring tabel di bawah.</p>
          <div className="tr-scroll"><table className="ttable"><thead><tr><th>Bagian</th><th className="num">Anggaran setahun</th><th className="num">Realisasi</th><th>Serapan s.d.</th></tr></thead>
            <tbody>{S.bagian.map(b => (
              <tr key={b.nama}><td><button type="button" className="pg-link" onClick={() => setBag(bag === b.nama ? '' : b.nama)} aria-pressed={bag === b.nama}>{b.nama}</button></td>
                <td className="num">{rpSingkat(b.planTahun)}</td><td className="num">{rpSingkat(b.real)}</td><td><Bar v={rasio(b.real, b.plan)} t={toneSerapan(rasio(b.real, b.plan))} /></td></tr>
            ))}</tbody></table></div>
        </section>
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <PilihBulan value={bulan} onChange={setBln} />
          <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari mata anggaran" aria-label="Cari mata anggaran" />
          <select className="dash-select" value={bag} onChange={e => setBag(e.target.value)} aria-label="Bagian"><option value="">Semua bagian</option>{S.bagian.map(b => <option key={b.nama} value={b.nama}>{b.nama}</option>)}</select>
          {isAdmin && <label className="pg-cek"><input type="checkbox" checked={ubahPlan} onChange={e => setUbahPlan(e.target.checked)} /> Ubah rencana</label>}
          <span className="count">{tampil.length} mata anggaran</span>
        </div>
        {canWrite && <p className="sm-sub">Isi realisasi{isAdmin && ubahPlan ? ' dan rencana' : ''} kegiatan dan biaya (Rupiah) untuk <b>{BULAN_PANJANG[bulan - 1]}</b>. Angka tersimpan otomatis saat pindah kolom atau menekan Enter.</p>}
        {isAdmin && ubahPlan && <p className="sm-sub">Mode ubah rencana aktif. Rencana yang diubah di sini akan diganti lagi dengan isi file bila RKAB diimpor ulang.</p>}
        <div className="tr-scroll">
          <table className="ttable">
            <thead><tr><th>Mata anggaran</th><th className="num">Rencana keg.</th><th className="num">Realisasi keg.</th><th className="num">Rencana biaya</th><th className="num">Realisasi biaya</th><th>Serapan s.d.</th><th className="num">Rencana s.d.</th><th className="num">Realisasi s.d.</th><th>Satuan</th></tr></thead>
            <tbody>{grup.map(({ b, s, rs }, gi) => (
              <React.Fragment key={`${b}-${s}`}>
                {(gi === 0 || grup[gi - 1].b !== b) && <tr className="sm-group"><td colSpan={9}>{b}</td></tr>}
                {s && <tr className="pg-sub"><td colSpan={9}>{s}</td></tr>}
                {rs.map(r => { const pi = jml(r, rkPlanIdr, sampai), ri = jml(r, rkRealIdr, sampai); return (
                  <tr key={r.row_index}>
                    <td className="pg-nama"><span className="pg-kode">{r.Kode}</span> {r.Uraian}</td>
                    <td className="num">{isAdmin && ubahPlan ? selPlan(r, `Plan Keg ${bulan}`, 'Rencana kegiatan', 56) : fmt(rkPlanKeg(r, bulan), 0)}</td>
                    <td className="num">{sel(r, `Real Keg ${bulan}`, 'Realisasi kegiatan', 56)}</td>
                    <td className="num">{isAdmin && ubahPlan ? selPlan(r, `Plan IDR ${bulan}`, 'Rencana biaya', 120) : rp(rkPlanIdr(r, bulan))}</td>
                    <td className="num">{sel(r, `Real IDR ${bulan}`, 'Realisasi biaya', 120)}</td>
                    <td><Bar v={rasio(ri, pi)} t={toneSerapan(rasio(ri, pi))} /></td><td className="num">{rp(pi)}</td><td className="num">{rp(ri)}</td><td>{r.Satuan || '—'}</td>
                  </tr>
                ); })}
              </React.Fragment>
            ))}</tbody>
          </table>
          {!tampil.length && <div className="no-results">Tidak ada mata anggaran yang cocok dengan filter ini.</div>}
        </div>
        <p className="sm-sub" style={{ marginTop: 10 }}>Biaya dalam Rupiah sesuai kolom IDR di file RKAB. "s.d." = dijumlah dari Januari sampai {sampai ? BULAN_PANJANG[sampai - 1] : '—'} {P.tahun}, yaitu bulan terakhir yang sudah diisi realisasinya.</p>
      </section>
    </>
  );
}
