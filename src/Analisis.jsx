import React, { useMemo, useState } from 'react';
import { analisisTurnover, kepatuhanTraining, kumpulJatuhTempo } from './analisis.js';
import './dashboard.css';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const pct = v => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);
const tglPendek = d => `${String(d.getDate()).padStart(2, '0')} ${BULAN[d.getMonth()].slice(0, 3)}`;
const panas = v => (v === null || v === undefined ? 'transparent' : v >= 0.9 ? 'rgba(34,160,90,.22)' : v >= 0.6 ? 'rgba(235,160,30,.25)' : 'rgba(220,60,60,.25)');

function Kalender({ data, onGo }) {
  const semua = useMemo(() => kumpulJatuhTempo(data), [data]);
  const sekarang = new Date();
  const [bln, setBln] = useState({ y: sekarang.getFullYear(), m: sekarang.getMonth() });
  const jenisList = useMemo(() => [...new Set(semua.map(x => x.jenis))], [semua]);
  const [mati, setMati] = useState([]);
  const aktif = semua.filter(x => !mati.includes(x.jenis));
  const terlewat = aktif.filter(x => x.left < 0 && x.left >= -60);
  const bulanIni = aktif.filter(x => x.tgl.getFullYear() === bln.y && x.tgl.getMonth() === bln.m && !(x.left < 0 && x.left < -60));
  const pindah = k => setBln(b => { const d = new Date(b.y, b.m + k, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const per = {}; bulanIni.forEach(x => { const k = x.tgl.getDate(); (per[k] = per[k] || []).push(x); });
  const hari = Object.keys(per).map(Number).sort((a, b) => a - b);
  const baris = (x, i) => (
    <li key={i} style={{ display: 'flex', gap: 10, padding: '5px 0', alignItems: 'baseline' }}>
      <span style={{ width: 120, color: 'var(--text-2)', fontSize: '.75rem', flexShrink: 0 }}>{x.jenis}</span>
      <span style={{ flex: 1, minWidth: 0 }}><strong>{x.nama}</strong> <small style={{ color: 'var(--text-2)' }}>{x.detail}</small></span>
      <span style={{ fontSize: '.75rem', color: x.left < 0 ? 'var(--alert)' : 'var(--text-2)', whiteSpace: 'nowrap' }}>{x.left < 0 ? `Lewat ${-x.left} hari` : x.left === 0 ? 'Hari ini' : `${x.left} hari lagi`}</span>
      {onGo && <button type="button" className="btn light mini" onClick={() => onGo(x.menu)}>Buka</button>}
    </li>
  );
  return (
    <>
      <div className="dgrid">
        <div className="dcard" data-tone="red"><b>{semua.filter(x => x.left < 0 && x.left >= -60).length}</b><span>Terlewat (60 hari terakhir)</span></div>
        <div className="dcard" data-tone="amber"><b>{semua.filter(x => x.left >= 0 && x.left <= 7).length}</b><span>Jatuh tempo 7 hari ke depan</span></div>
        <div className="dcard" data-tone="blue"><b>{semua.filter(x => x.left >= 0 && x.left <= 30).length}</b><span>Jatuh tempo 30 hari ke depan</span></div>
      </div>
      <section className="panel" style={{ padding: 14 }}>
        <div className="lic-bar" style={{ margin: 0, flexWrap: 'wrap' }}>
          <button type="button" className="btn light" onClick={() => pindah(-1)}>‹</button>
          <strong>{BULAN[bln.m]} {bln.y}</strong>
          <button type="button" className="btn light" onClick={() => pindah(1)}>›</button>
          <button type="button" className="btn light" onClick={() => setBln({ y: sekarang.getFullYear(), m: sekarang.getMonth() })}>Bulan ini</button>
          <span className="count">{bulanIni.length} jatuh tempo</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '10px 0' }}>
          {jenisList.map(j => <button key={j} type="button" className="btn light mini" aria-pressed={!mati.includes(j)} style={mati.includes(j) ? { opacity: 0.45 } : undefined} onClick={() => setMati(m => (m.includes(j) ? m.filter(x => x !== j) : [...m, j]))}>{j}</button>)}
        </div>
        {!!terlewat.length && <><h3 style={{ margin: '8px 0 2px', fontSize: '.8125rem', color: 'var(--alert)' }}>Terlewat dan belum diperbarui ({terlewat.length})</h3><ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{terlewat.slice(0, 40).map(baris)}</ul>{terlewat.length > 40 && <p className="subtle">dan {terlewat.length - 40} lainnya, buka menu masing-masing.</p>}</>}
        {!hari.length && <div className="no-results">Tidak ada jatuh tempo pada bulan ini.</div>}
        {hari.map(h => <div key={h}><h3 style={{ margin: '12px 0 2px', fontSize: '.8125rem' }}>{tglPendek(new Date(bln.y, bln.m, h))}</h3><ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{per[h].map(baris)}</ul></div>)}
        <p className="subtle" style={{ marginTop: 12 }}>Termasuk lisensi, akhir kontrak, kompetensi, pajak/KIR/STNK/komisioning (unit OFFHIRE tidak ikut), serta PICA, MOM KKP, dan temuan SMKP yang belum ditutup. Karyawan resign tidak dihitung.</p>
      </section>
    </>
  );
}

function Turnover({ data }) {
  const tahunIni = new Date().getFullYear();
  const dasar = useMemo(() => analisisTurnover(data, tahunIni), [data, tahunIni]);
  const [tahun, setTahun] = useState(dasar.tahunList.includes(tahunIni) ? tahunIni : (dasar.tahunList[0] || tahunIni));
  const A = useMemo(() => analisisTurnover(data, tahun), [data, tahun]);
  const maks = Math.max(1, ...A.perBulan);
  const daftar = (judul, arr) => (
    <section className="panel" style={{ padding: 14 }}><h3 style={{ margin: '0 0 8px', fontSize: '.8125rem' }}>{judul}</h3>
      {!arr.length ? <p className="subtle">Tidak ada data.</p> : <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{arr.map(([k, n]) => <li key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}><span>{k}</span><b>{n}</b></li>)}</ul>}
    </section>
  );
  return (
    <>
      <div className="lic-bar" style={{ margin: '0 0 10px' }}>
        <select className="dash-select" value={tahun} onChange={e => setTahun(Number(e.target.value))} aria-label="Tahun">{(dasar.tahunList.length ? dasar.tahunList : [tahunIni]).map(y => <option key={y} value={y}>{y}</option>)}</select>
      </div>
      <div className="dgrid">
        <div className="dcard" data-tone="red"><b>{A.total}</b><span>Karyawan keluar {tahun}</span></div>
        <div className="dcard" data-tone="amber"><b>{pct(A.tingkat)}</b><span>Tingkat turnover (perkiraan)</span></div>
        <div className="dcard" data-tone="blue"><b>{A.masaRata === null ? '—' : `${(A.masaRata / 12).toFixed(1)} thn`}</b><span>Rata-rata masa kerja saat keluar</span></div>
        <div className="dcard" data-tone="gray"><b>{A.aktif}</b><span>Karyawan aktif sekarang</span></div>
      </div>
      <section className="panel" style={{ padding: 14 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '.8125rem' }}>Karyawan keluar per bulan, {tahun}</h3>
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 130 }}>
          {A.perBulan.map((n, i) => <div key={i} style={{ flex: 1, textAlign: 'center' }} title={`${BULAN[i]}: ${n}`}><div style={{ fontSize: '.6875rem' }}>{n || ''}</div><div style={{ height: Math.max(n ? 4 : 1, (n / maks) * 90), background: n ? 'var(--accent, #2563eb)' : 'var(--line)', borderRadius: 3 }} /><div style={{ fontSize: '.625rem', color: 'var(--text-2)' }}>{BULAN[i].slice(0, 3)}</div></div>)}
        </div>
        <p className="subtle" style={{ marginTop: 8 }}>Tingkat turnover = karyawan keluar ÷ perkiraan rata-rata jumlah karyawan (aktif sekarang + setengah dari yang keluar tahun ini). Ini perkiraan, bukan angka resmi HRIS.</p>
      </section>
      <div className="dgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>
        {daftar('Per jenis keluar', A.perJenis)}{daftar('Per departemen', A.perDept)}{daftar('Keterangan yang sering dicatat', A.alasan)}
      </div>
    </>
  );
}

function Training({ data }) {
  const K = useMemo(() => kepatuhanTraining(data), [data]);
  if (!K.baris.length) return <div className="no-results">Belum ada data TNA Plan yang bisa dibaca akun ini.</div>;
  return (
    <section className="panel tr-panel">
      <div className="tr-scroll">
        <table className="ttable">
          <thead><tr><th>Departemen</th><th className="num">Plan</th><th className="num">Aktual</th><th className="num">Kepatuhan</th>{K.kategori.map(k => <th key={k} className="num" title={k}>{k.length > 16 ? `${k.slice(0, 15)}…` : k}</th>)}</tr></thead>
          <tbody>
            {[...K.baris, { nama: 'TOTAL', ...K.total }].map(b => (
              <tr key={b.nama} style={b.nama === 'TOTAL' ? { fontWeight: 700 } : undefined}>
                <td>{b.nama}</td><td className="num">{b.plan}</td><td className="num">{b.aktual}</td>
                <td className="num" style={{ background: panas(b.rate) }}>{pct(b.rate)}</td>
                {K.kategori.map(k => { const e = b.perKat[k]; const r = e && e.plan ? e.aktual / e.plan : null; return <td key={k} className="num" style={{ background: panas(r) }} title={e ? `${e.aktual} dari ${e.plan}` : ''}>{r === null ? '—' : `${Math.round(r * 100)}%`}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="subtle" style={{ padding: '8px 14px 12px' }}>Kepatuhan = training yang sudah punya tanggal di TNA Realisasi dibagi yang dijadwalkan di TNA Plan. Hijau ≥ 90%, kuning 60–89%, merah di bawah 60%. Karyawan resign tidak dihitung.</p>
    </section>
  );
}

export default function Analisis({ data, loading, onGo }) {
  const [tab, setTab] = useState('kalender');
  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>Analisis</h1><p className="subtle">Kalender jatuh tempo, turnover, dan kepatuhan training, dihitung dari data yang sudah ada.</p></div></div>
      <div className="seg-tabs" role="group" aria-label="Tampilan" style={{ marginBottom: 12 }}>
        <button type="button" aria-pressed={tab === 'kalender'} onClick={() => setTab('kalender')}>Kalender jatuh tempo</button>
        <button type="button" aria-pressed={tab === 'turnover'} onClick={() => setTab('turnover')}>Turnover</button>
        <button type="button" aria-pressed={tab === 'training'} onClick={() => setTab('training')}>Kepatuhan training</button>
      </div>
      {loading && !(data || []).length ? <div className="loading-state"><div className="spinner" />Memuat data...</div>
        : tab === 'kalender' ? <Kalender data={data} onGo={onGo} /> : tab === 'turnover' ? <Turnover data={data} /> : <Training data={data} />}
    </div>
  );
}
