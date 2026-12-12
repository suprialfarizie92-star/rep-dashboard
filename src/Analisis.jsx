import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from './supabase.js';
import { analisisTurnover, buatIcs, cekKualitas, kepatuhanTraining, kumpulJatuhTempo, perluPerhatian, ringkasanBulanan, tindakLanjutPic, trenAtrGrup } from './analisis.js';
import './dashboard.css';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const pct = v => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);
const tglPendek = d => `${String(d.getDate()).padStart(2, '0')} ${BULAN[d.getMonth()].slice(0, 3)}`;
const panas = v => (v === null || v === undefined ? 'transparent' : v >= 0.9 ? 'rgba(34,160,90,.22)' : v >= 0.6 ? 'rgba(235,160,30,.25)' : 'rgba(220,60,60,.25)');

const hariIniIso = () => { const d = new Date(Date.now() - 12 * 3600 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const WARNA_JENIS = { Lisensi: '#2563eb', Kontrak: '#7c3aed', Kompetensi: '#0d9488', 'Kendaraan & unit': '#d97706', PICA: '#db2777', 'MOM KKP': '#64748b', 'Temuan SMKP': '#dc2626', 'SP berakhir': '#b45309' };
const warnaJenis = j => WARNA_JENIS[j] || '#64748b';
const NAMA_HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function Status({ left }) {
  const kelas = left < 0 ? 'bad' : left <= 7 ? 'warn' : 'ok';
  return <span className={`kal-pill ${kelas}`}>{left < 0 ? `Lewat ${-left} hari` : left === 0 ? 'Hari ini' : `${left} hari lagi`}</span>;
}

function Baris({ x, onGo }) {
  const c = warnaJenis(x.jenis);
  return (
    <li className="kal-row">
      <span className="kal-tag" style={{ color: c, background: `${c}22` }}>{x.jenis}</span>
      <span className="kal-main"><span className="kal-nama">{x.nama}</span>{x.detail && <span className="kal-detail">{x.detail}</span>}</span>
      <Status left={x.left} />
      {onGo && <button type="button" className="btn light mini" onClick={() => onGo(x.menu)}>Buka</button>}
    </li>
  );
}

function Kalender({ data, onGo }) {
  const semua = useMemo(() => kumpulJatuhTempo(data), [data]);
  const sekarang = new Date();
  const hariIni = new Date(sekarang.getFullYear(), sekarang.getMonth(), sekarang.getDate());
  const [bln, setBln] = useState({ y: sekarang.getFullYear(), m: sekarang.getMonth() });
  const [pilihHari, setPilihHari] = useState(null);
  const [pilihJenis, setPilihJenis] = useState(null); // null = semua jenis
  const [semuaLewat, setSemuaLewat] = useState(false);
  const jenisList = useMemo(() => [...new Set(semua.map(x => x.jenis))], [semua]);
  const aktif = pilihJenis ? semua.filter(x => x.jenis === pilihJenis) : semua;
  const terlewat = aktif.filter(x => x.left < 0 && x.left >= -60).sort((a, b) => b.left - a.left);
  const bulanIni = aktif.filter(x => x.tgl.getFullYear() === bln.y && x.tgl.getMonth() === bln.m && x.left >= -60);
  const pindah = k => { setPilihHari(null); setBln(b => { const d = new Date(b.y, b.m + k, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const perHari = {}; bulanIni.forEach(x => { const k = x.tgl.getDate(); (perHari[k] = perHari[k] || []).push(x); });
  const jmlHari = new Date(bln.y, bln.m + 1, 0).getDate();
  const awalKosong = (new Date(bln.y, bln.m, 1).getDay() + 6) % 7; // minggu mulai Senin
  const sel = [...Array(awalKosong).fill(null), ...Array.from({ length: jmlHari }, (_, i) => i + 1)];
  const daftar = (pilihHari ? (perHari[pilihHari] || []) : bulanIni).slice().sort((a, b) => a.tgl - b.tgl);
  const kelompok = []; daftar.forEach(x => { const k = x.tgl.getDate(); const g = kelompok[kelompok.length - 1]; if (g && g.k === k) g.items.push(x); else kelompok.push({ k, items: [x] }); });
  const unduhIcs = () => {
    const ke = aktif.filter(x => x.left >= 0);
    if (!ke.length) { window.alert('Tidak ada jatuh tempo ke depan untuk diunduh.'); return; }
    const url = URL.createObjectURL(new Blob([buatIcs(ke)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `jatuh-tempo-REP-${hariIniIso()}.ics`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const tampilLewat = semuaLewat ? terlewat : terlewat.slice(0, 8);
  const lama = aktif.filter(x => x.left < -60).sort((a, b) => b.left - a.left);
  const [semuaLama, setSemuaLama] = useState(false);

  return (
    <>
      <div className="dgrid kal-cards">
        <div className="dcard" data-tone="red"><b>{semua.filter(x => x.left < 0 && x.left >= -60).length}</b><span>Terlewat (60 hari terakhir)</span></div>
        <div className="dcard" data-tone="amber"><b>{semua.filter(x => x.left >= 0 && x.left <= 7).length}</b><span>Jatuh tempo 7 hari ke depan</span></div>
        <div className="dcard" data-tone="blue"><b>{semua.filter(x => x.left >= 0 && x.left <= 30).length}</b><span>Jatuh tempo 30 hari ke depan</span></div>
      </div>

      <div className="kal-unduh"><button type="button" className="btn light mini" onClick={unduhIcs} title="File kalender yang bisa diimpor ke Google Calendar atau kalender HP">Unduh ke kalender HP (.ics)</button><span className="subtle">{aktif.filter(x => x.left >= 0).length} jatuh tempo ke depan{pilihJenis ? `, jenis ${pilihJenis}` : ''}</span></div>
      <div className="kal-chips" role="group" aria-label="Jenis">
        <button type="button" aria-pressed={!pilihJenis} className="kal-chip" style={pilihJenis ? { opacity: 0.55 } : { borderColor: 'var(--text-2)' }} onClick={() => setPilihJenis(null)}>Semua <small>{semua.length}</small></button>
        {jenisList.map(j => { const on = pilihJenis === j; const c = warnaJenis(j); return (
          <button key={j} type="button" aria-pressed={on} className="kal-chip" style={on ? { borderColor: c, background: `${c}22` } : (pilihJenis ? { opacity: 0.55 } : undefined)} onClick={() => setPilihJenis(on ? null : j)}>
            <i style={{ background: c }} />{j} <small>{semua.filter(x => x.jenis === j).length}</small>
          </button>); })}
      </div>

      {!!terlewat.length && (
        <section className="panel kal-lewat">
          <h3>Terlewat dan belum diperbarui <span className="kal-pill bad">{terlewat.length}</span></h3>
          <ul className="kal-list">{tampilLewat.map((x, i) => <Baris key={i} x={x} onGo={onGo} />)}</ul>
          {terlewat.length > 8 && <button type="button" className="btn light mini" onClick={() => setSemuaLewat(v => !v)}>{semuaLewat ? 'Ringkas' : `Tampilkan semua (${terlewat.length})`}</button>}
        </section>
      )}

      {!!lama.length && (
        <details className="panel kal-lewat kal-lama">
          <summary><strong>Sudah lama terlewat (lebih dari 60 hari)</strong> <span className="kal-pill bad">{lama.length}</span></summary>
          <p className="subtle" style={{ margin: '6px 0' }}>Biasanya data yang statusnya belum diperbarui. Buka menu terkait, lalu tutup atau perbarui tanggalnya.</p>
          <ul className="kal-list">{(semuaLama ? lama : lama.slice(0, 15)).map((x, i) => <Baris key={i} x={x} onGo={onGo} />)}</ul>
          {lama.length > 15 && <button type="button" className="btn light mini" onClick={() => setSemuaLama(v => !v)}>{semuaLama ? 'Ringkas' : `Tampilkan semua (${lama.length})`}</button>}
        </details>
      )}

      <div className="kal-wrap">
        <section className="panel kal-grid">
          <div className="kal-nav">
            <button type="button" className="btn light mini" onClick={() => pindah(-1)} aria-label="Bulan sebelumnya">‹</button>
            <strong>{BULAN[bln.m]} {bln.y}</strong>
            <button type="button" className="btn light mini" onClick={() => pindah(1)} aria-label="Bulan berikutnya">›</button>
            <button type="button" className="btn light mini" onClick={() => { setPilihHari(null); setBln({ y: sekarang.getFullYear(), m: sekarang.getMonth() }); }}>Hari ini</button>
          </div>
          <div className="kal-cal" role="grid">
            {NAMA_HARI.map(h => <span key={h} className="kal-hdr">{h}</span>)}
            {sel.map((d, i) => {
              if (d === null) return <span key={`k${i}`} />;
              const items = perHari[d] || []; const tgl = new Date(bln.y, bln.m, d);
              const lewat = items.some(x => x.left < 0); const ini = +tgl === +hariIni; const dipilih = pilihHari === d;
              return (
                <button key={d} type="button" className={`kal-day${ini ? ' today' : ''}${dipilih ? ' sel' : ''}${items.length ? ' has' : ''}`} onClick={() => setPilihHari(dipilih ? null : d)} aria-pressed={dipilih} aria-label={`${d} ${BULAN[bln.m]}, ${items.length} jatuh tempo`}>
                  <span>{d}</span>
                  {!!items.length && <b className={lewat ? 'bad' : items.some(x => x.left <= 7) ? 'warn' : ''}>{items.length}</b>}
                </button>);
            })}
          </div>
          <p className="subtle" style={{ margin: '8px 0 0' }}>Klik tanggal untuk melihat isinya. Angka merah = sudah lewat, kuning = dalam 7 hari.</p>
        </section>

        <section className="panel kal-daftar">
          <div className="kal-judul"><h3>{pilihHari ? `${pilihHari} ${BULAN[bln.m]} ${bln.y}` : `Semua jatuh tempo ${BULAN[bln.m]}`}</h3><span className="count">{daftar.length} item</span>{pilihHari && <button type="button" className="btn light mini" onClick={() => setPilihHari(null)}>Tampilkan sebulan</button>}</div>
          {!kelompok.length && <div className="no-results">Tidak ada jatuh tempo{pilihHari ? ' pada tanggal ini' : ' pada bulan ini'}.</div>}
          {kelompok.map(g => (
            <div key={g.k} className="kal-hari"><h4>{tglPendek(new Date(bln.y, bln.m, g.k))}</h4><ul className="kal-list">{g.items.map((x, i) => <Baris key={i} x={x} onGo={onGo} />)}</ul></div>
          ))}
          <p className="subtle" style={{ marginTop: 12 }}>Termasuk lisensi, akhir kontrak, kompetensi, pajak/KIR/STNK/komisioning (unit OFFHIRE tidak ikut), serta PICA, MOM KKP, dan temuan SMKP yang belum ditutup. Karyawan resign tidak dihitung.</p>
        </section>
      </div>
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

function Tren({ data }) {
  const T = useMemo(() => trenAtrGrup(data), [data]);
  if (!T.periodes.length) return <div className="no-results">Belum ada data absensi yang bisa dibaca akun ini. Impor file ATR bulanan di menu Absensi Harian.</div>;
  const warna = v => (v === null || v === undefined ? 'transparent' : v >= T.target ? 'rgba(34,160,90,.22)' : v >= T.target - 0.03 ? 'rgba(235,160,30,.25)' : 'rgba(220,60,60,.25)');
  const bln = p => `${BULAN[Number(p.slice(5)) - 1].slice(0, 3)} ${p.slice(2, 4)}`;
  return (
    <section className="panel tr-panel">
      <div className="tr-scroll">
        <table className="ttable">
          <thead><tr><th>Grup</th>{T.periodes.map(p => <th key={p} className="num">{bln(p)}</th>)}<th className="num">Selisih bulan terakhir</th></tr></thead>
          <tbody>
            {[...T.grup.filter(g => g.nilai.some(v => v !== null)), { id: 'total', nama: 'TOTAL', nilai: T.total }].map(g => {
              const ada = g.nilai.filter(v => v !== null); const sel = ada.length >= 2 ? ada[ada.length - 1] - ada[ada.length - 2] : null;
              return (
                <tr key={g.id} style={g.id === 'total' ? { fontWeight: 700 } : undefined}>
                  <td>{g.nama}</td>
                  {g.nilai.map((v, i) => <td key={i} className="num" style={{ background: warna(v) }}>{pct(v)}</td>)}
                  <td className="num" style={{ color: sel === null ? undefined : sel < 0 ? 'var(--alert)' : '#15803d' }}>{sel === null ? '—' : `${sel >= 0 ? '+' : ''}${(sel * 100).toFixed(1)} poin`}</td>
                </tr>);
            })}
          </tbody>
        </table>
      </div>
      <p className="subtle" style={{ padding: '8px 14px 12px' }}>ATR bulanan (MTD) tiap grup KPI. Hijau = mencapai target {Math.round(T.target * 100)}%, kuning = kurang sampai 3 poin, merah = lebih rendah. Selisih membandingkan dua bulan terakhir yang ada datanya.</p>
    </section>
  );
}

function Kualitas({ data, onProfil }) {
  const isu = useMemo(() => cekKualitas(data), [data]);
  const [buka, setBuka] = useState('');
  if (!(data || []).some(x => x.module === 'Data_Karyawan')) return <div className="no-results">Data Karyawan belum termuat atau akun ini tidak punya akses.</div>;
  if (!isu.length) return <div className="lic-done" role="status">Tidak ada data janggal yang terdeteksi.</div>;
  return (
    <section className="panel" style={{ padding: 14 }}>
      <p className="subtle" style={{ marginTop: 0 }}>{isu.reduce((s, i) => s + i.items.length, 0)} temuan di {isu.length} jenis. Klik jenis temuan untuk melihat daftarnya, klik nama karyawan untuk membuka profil lengkap.</p>
      {isu.map(i => (
        <div key={i.kode} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
          <button type="button" onClick={() => setBuka(buka === i.kode ? '' : i.kode)} aria-expanded={buka === i.kode} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', background: 'none', border: 0, cursor: 'pointer', color: 'var(--text)', padding: 0, fontWeight: 700 }}>
            <span>{i.judul}</span><span style={{ color: 'var(--alert)' }}>{i.items.length}</span>
          </button>
          <p className="subtle" style={{ margin: '2px 0' }}>{i.saran}</p>
          {buka === i.kode && <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, maxHeight: 280, overflowY: 'auto' }}>
            {i.items.slice(0, 100).map((it, n) => <li key={n} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '3px 0' }}>
              {it.row && onProfil ? <button type="button" className="btn light mini" onClick={() => onProfil(it.row)}>{it.nama}</button> : <strong>{it.nama}</strong>}
              <small style={{ color: 'var(--text-2)' }}>{it.detail}</small></li>)}
            {i.items.length > 100 && <li className="subtle">dan {i.items.length - 100} lainnya</li>}
          </ul>}
        </div>
      ))}
    </section>
  );
}

function TindakLanjut({ data, onGo, bolehTulis, onRefresh }) {
  const hasil = useMemo(() => tindakLanjutPic(data), [data]);
  const [buka, setBuka] = useState('');
  const [sibuk, setSibuk] = useState('');
  const [pesan, setPesan] = useState('');
  const tutup = async it => {
    if (sibuk) return;
    if (!window.confirm(`Tandai selesai?\n\n${it.jenis}: ${it.judul}\n\nStatus berubah menjadi "${it.tutup}". Perubahan tercatat di riwayat.`)) return;
    setSibuk(it.id); setPesan('');
    const { data: res, error } = await supabase.from('app_data').update({ data: { ...it.rec, [it.kolomStatus]: it.tutup }, updated_at: new Date().toISOString() }).eq('module', it.modul).eq('row_index', it.row_index).select('row_index');
    setSibuk('');
    if (error) { setPesan(`Gagal menyimpan: ${error.message}`); return; }
    if (!res || !res.length) { setPesan('Tidak tersimpan. Akun Anda kemungkinan tidak punya hak ubah untuk menu ini.'); return; }
    setPesan(`Ditandai selesai: ${it.judul}`);
    if (onRefresh) await onRefresh();
  };
  if (!hasil.grup.length) return <section className="panel" style={{ padding: 14 }}><p className="subtle" style={{ margin: 0 }}>Tidak ada tindak lanjut yang masih terbuka (PICA, MOM KKP, temuan SMKP).</p></section>;
  return (
    <section className="panel" style={{ padding: 14 }}>
      <p className="subtle" style={{ marginTop: 0 }}>{hasil.totalItem} tindak lanjut terbuka, {hasil.totalTerlewat} di antaranya sudah lewat jatuh tempo. Dikelompokkan per penanggung jawab (PIC); item dengan beberapa PIC muncul di setiap PIC.</p>
      {pesan && <p role="status" className="subtle" style={{ margin: '4px 0' }}>{pesan}</p>}
      {hasil.grup.map(g => (
        <div key={g.pic} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
          <button type="button" onClick={() => setBuka(buka === g.pic ? '' : g.pic)} aria-expanded={buka === g.pic} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, background: 'none', border: 0, cursor: 'pointer', color: 'var(--text)', padding: 0, fontWeight: 700 }}>
            <span>{g.pic}</span>
            <span><span style={{ color: 'var(--text-2)', fontWeight: 500 }}>{g.total} terbuka</span>{g.terlewat > 0 && <span className="kal-pill bad" style={{ marginLeft: 8 }}>{g.terlewat} terlewat</span>}</span>
          </button>
          {buka === g.pic && <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, maxHeight: 420, overflowY: 'auto' }}>
            {g.items.map(it => {
              const c = warnaJenis(it.jenis);
              return <li key={it.id} className="kal-row">
                <span className="kal-tag" style={{ color: c, background: `${c}22` }}>{it.jenis}</span>
                <span className="kal-main"><span className="kal-nama">{it.judul}</span><span className="kal-detail">{it.tgl ? `Jatuh tempo ${tglPendek(it.tgl)} ${it.tgl.getFullYear()}` : 'Tanpa jatuh tempo'} · {it.status}</span></span>
                {it.left !== null ? <Status left={it.left} /> : <span className="kal-pill ok">—</span>}
                {onGo && <button type="button" className="btn light mini" onClick={() => onGo(it.menu)}>Buka</button>}
                {bolehTulis && bolehTulis(it.modul) && <button type="button" className="btn light mini" disabled={!!sibuk} onClick={() => tutup(it)}>{sibuk === it.id ? '...' : 'Selesai'}</button>}
              </li>;
            })}
          </ul>}
        </div>
      ))}
    </section>
  );
}

function Ringkasan({ data }) {
  const R = useMemo(() => ringkasanBulanan(data), [data]);
  const lbl = p => { const [y, m] = p.split('-').map(Number); return `${BULAN[m - 1]} ${y}`; };
  const tone = (v, target) => (v === null || v === undefined ? 'nil' : v >= target ? 'ok' : v >= target - 0.05 ? 'warn' : 'bad');
  const MIN = 0.8; // skala batang ATR dimulai dari 80% supaya selisih kecil tetap terlihat
  const lebar = v => `${Math.max(0, Math.min(1, (v - MIN) / (1 - MIN))) * 100}%`;
  const A = R.atr;
  const selisih = A ? A.aktual - A.plan : 0;
  const maksPic = Math.max(1, ...R.tindak.picTerlewat.map(p => p.terlewat));
  const unduhExcel = () => {
    const wb = XLSX.utils.book_new();
    const fmtT = d => d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    const ringkas = [
      ['Ringkasan REP INDO - PT. Ryan Eka Pratama, Site Bontang'], ['Dicetak', fmtT(R.tanggal)], R.periode ? ['Periode absensi', lbl(R.periode)] : [], [],
      ['Indikator', 'Nilai', 'Catatan'],
      ['Karyawan aktif', R.aktif, ''],
      ...(A ? [[`ATR ${lbl(A.periode)}`, A.mtd === null ? '' : Number((A.mtd * 100).toFixed(2)), `Target ${(A.target * 100).toFixed(0)}% (nilai dalam persen)`], ['Manpower aktual', A.aktual, ''], ['Manpower plan', A.plan, selisih > 0 ? `Lebih ${selisih}` : selisih < 0 ? `Kurang ${-selisih}` : 'Sesuai plan']] : []),
      [`Turnover ${R.turnover.tahun} (orang keluar)`, R.turnover.total, R.turnover.tingkat !== null ? `${(R.turnover.tingkat * 100).toFixed(1)}% setahun` : ''],
      ...(R.training ? [['Kepatuhan training', Number((R.training.rate * 100).toFixed(1)), `${R.training.aktual} dari ${R.training.plan} sesi (persen)`]] : []),
      ['Tindak lanjut terbuka', R.tindak.terbuka, `${R.tindak.terlewat} terlewat jatuh tempo`],
      ['Kontrak habis 30 hari ke depan', R.jatuhTempo.kontrak30.length, ''], ['Lisensi jatuh tempo 30 hari', R.jatuhTempo.lisensi30, ''], ['Kompetensi jatuh tempo 30 hari', R.jatuhTempo.kompetensi30, ''], ['Kendaraan dan unit jatuh tempo 30 hari', R.jatuhTempo.kendaraan30, ''],
      ['Terlewat dalam 60 hari terakhir', R.jatuhTempo.terlewat, '']
    ];
    const w1 = XLSX.utils.aoa_to_sheet(ringkas); w1['!cols'] = [{ wch: 42 }, { wch: 14 }, { wch: 44 }]; XLSX.utils.book_append_sheet(wb, w1, 'Ringkasan');
    if (A) {
      const w2 = XLSX.utils.aoa_to_sheet([['Grup', 'Plan', 'Aktual', 'ATR MTD (%)', 'Target (%)'], ...A.grup.map(g => [g.nama, g.plan, g.aktual, g.mtd === null ? '' : Number((g.mtd * 100).toFixed(2)), Number((A.target * 100).toFixed(0))])]);
      w2['!cols'] = [{ wch: 28 }, { wch: 8 }, { wch: 8 }, { wch: 14 }, { wch: 12 }]; XLSX.utils.book_append_sheet(wb, w2, 'ATR per grup');
    }
    const w3 = XLSX.utils.aoa_to_sheet([['Nama', 'Detail', 'Jatuh tempo', 'Sisa hari'], ...R.jatuhTempo.kontrak30.map(x => [x.nama, x.detail || '', fmtT(x.tgl), x.left])]);
    w3['!cols'] = [{ wch: 30 }, { wch: 40 }, { wch: 14 }, { wch: 10 }]; XLSX.utils.book_append_sheet(wb, w3, 'Kontrak 30 hari');
    if (R.tindak.picTerlewat.length) { const w4 = XLSX.utils.aoa_to_sheet([['PIC', 'Tindak lanjut terlewat'], ...R.tindak.picTerlewat.map(p => [p.pic, p.terlewat])]); w4['!cols'] = [{ wch: 28 }, { wch: 22 }]; XLSX.utils.book_append_sheet(wb, w4, 'PIC terlewat'); }
    XLSX.writeFile(wb, `Ringkasan_REP_INDO_${hariIniIso()}.xlsx`);
  };
  const Kartu = ({ judul, nilai, catatan, nada = 'nil', children }) => (
    <div className={`rk-kartu rk-${nada}`}><small>{judul}</small><strong>{nilai}</strong>{catatan && <span>{catatan}</span>}{children}</div>
  );
  return (
    <section className="rk">
      <div className="rk-top">
        <div>
          <span className="rk-eyebrow">PT. Ryan Eka Pratama · Site Bontang</span>
          <h2>Ringkasan REP INDO</h2>
          <p>{R.periode ? `Periode absensi ${lbl(R.periode)} · ` : ''}Dicetak {R.tanggal.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <span className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="btn light" onClick={unduhExcel}>Unduh Excel</button><button type="button" className="btn light" onClick={() => window.print()}>Cetak / simpan PDF</button></span>
      </div>

      <div className="rk-grid">
        <Kartu judul="Karyawan aktif" nilai={R.aktif} />
        <Kartu judul={`ATR ${A ? lbl(A.periode) : ''}`} nilai={A && A.mtd !== null ? pct(A.mtd) : '—'} catatan={A ? `Target ${pct(A.target)}` : 'Belum ada data absensi'} nada={A ? tone(A.mtd, A.target) : 'nil'}>
          {A && A.mtd !== null && <div className="rk-mini"><i style={{ width: lebar(A.mtd) }} /><b style={{ left: lebar(A.target) }} /></div>}
        </Kartu>
        <Kartu judul="Manpower aktual / plan" nilai={A ? `${A.aktual} / ${A.plan}` : '—'} catatan={A ? (selisih > 0 ? `Lebih ${selisih} orang` : selisih < 0 ? `Kurang ${-selisih} orang` : 'Sesuai plan') : ''} nada={A ? (selisih === 0 ? 'ok' : selisih < 0 ? 'warn' : 'nil') : 'nil'} />
        <Kartu judul={`Turnover ${R.turnover.tahun}`} nilai={R.turnover.total} catatan={R.turnover.tingkat !== null ? `${(R.turnover.tingkat * 100).toFixed(1)}% setahun` : ''} />
        <Kartu judul="Kepatuhan training" nilai={R.training ? pct(R.training.rate) : '—'} catatan={R.training ? `${R.training.aktual} dari ${R.training.plan} sesi` : ''} nada={R.training ? tone(R.training.rate, 0.9) : 'nil'} />
        <Kartu judul="Tindak lanjut terbuka" nilai={R.tindak.terbuka} catatan={`${R.tindak.terlewat} terlewat jatuh tempo`} nada={R.tindak.terlewat > 0 ? 'bad' : 'ok'} />
      </div>

      <div className="rk-cols">
        {A && <div className="rk-card">
          <h3>ATR per grup <small>{lbl(A.periode)}</small></h3>
          <div className="rk-legend"><span><i className="ok" />Mencapai target</span><span><i className="warn" />Selisih sampai 5 poin</span><span><i className="bad" />Di bawah itu</span></div>
          <ul className="rk-bars">
            {A.grup.map(g => {
              const n = tone(g.mtd, A.target);
              return (
                <li key={g.nama}>
                  <div className="rk-bar-head"><span className="rk-bar-nama">{g.nama}</span><span className="rk-bar-mp" title="Aktual / plan">{g.aktual}/{g.plan}</span><span className={`rk-bar-val ${n}`}>{pct(g.mtd)}</span></div>
                  <div className="rk-track">{g.mtd !== null && <i className={n} style={{ width: lebar(g.mtd) }} />}<b style={{ left: lebar(A.target) }} title={`Target ${pct(A.target)}`} /></div>
                </li>
              );
            })}
          </ul>
          <p className="rk-note">Batang dimulai dari 80%. Garis vertikal = target {pct(A.target)}. Angka kecil di kanan nama = aktual / plan manpower.</p>
        </div>}

        <div className="rk-side">
          <div className="rk-card">
            <h3>Jatuh tempo 30 hari ke depan</h3>
            <div className="rk-tiles">
              <div><strong>{R.jatuhTempo.kontrak30.length}</strong><span>Kontrak habis</span></div>
              <div><strong>{R.jatuhTempo.lisensi30}</strong><span>Lisensi</span></div>
              <div><strong>{R.jatuhTempo.kompetensi30}</strong><span>Kompetensi</span></div>
              <div><strong>{R.jatuhTempo.kendaraan30}</strong><span>Kendaraan dan unit</span></div>
            </div>
            {R.jatuhTempo.kontrak30.length > 0 && <div className="rk-chips">{R.jatuhTempo.kontrak30.slice(0, 8).map((x, i) => <span key={i}>{x.nama}</span>)}{R.jatuhTempo.kontrak30.length > 8 && <span className="more">+{R.jatuhTempo.kontrak30.length - 8} lainnya</span>}</div>}
            <p className="rk-note">Sudah terlewat dalam 60 hari terakhir: <b>{R.jatuhTempo.terlewat}</b> item.</p>
          </div>

          {R.tindak.picTerlewat.length > 0 && <div className="rk-card">
            <h3>Tindak lanjut terlewat per PIC</h3>
            <ul className="rk-pic">
              {R.tindak.picTerlewat.map(p => <li key={p.pic}><span>{p.pic}</span><div className="rk-track thin"><i className="bad" style={{ width: `${(p.terlewat / maksPic) * 100}%` }} /></div><b>{p.terlewat}</b></li>)}
            </ul>
          </div>}
        </div>
      </div>
    </section>
  );
}

function Perhatian({ data, onProfil, onGo }) {
  const H = useMemo(() => perluPerhatian(data), [data]);
  if (!H.periode) return <div className="no-results">Belum ada data absensi yang bisa dibaca akun ini.</div>;
  const [y, m] = H.periode.split('-').map(Number);
  return (
    <section className="panel" style={{ padding: 14 }}>
      <p className="subtle" style={{ marginTop: 0 }}>Absensi {BULAN[m - 1]} {y}: {H.items.length} orang perlu diperhatikan. Syarat: alpa {H.minAlpa} hari atau lebih, ATR pribadi di bawah {Math.round(H.batasAtr * 100)}%, alpa di 2 dari 3 bulan terakhir, atau izin dan sakit 6 hari atau lebih. Ini bahan pertimbangan, bukan keputusan; cek dulu alasan sebenarnya sebelum pembinaan.</p>
      {!H.items.length ? <p className="subtle">Tidak ada yang memenuhi syarat bulan ini.</p> :
        <div className="tr-scroll"><table className="ttable"><thead><tr><th>Nama</th><th>Jabatan</th><th className="num">Alpa</th><th className="num">Izin</th><th className="num">Sakit</th><th className="num">ATR</th><th>Catatan</th></tr></thead>
          <tbody>{H.items.map((i, n) => <tr key={`${i.nama}-${n}`}>
            <td>{i.row && onProfil ? <button type="button" className="btn light mini" onClick={() => onProfil(i.row)}>{i.nama}</button> : <strong>{i.nama}</strong>}</td>
            <td>{i.jabatan || '—'}</td>
            <td className="num" style={{ background: i.alpa >= H.minAlpa ? 'rgba(220,60,60,.2)' : undefined }}>{i.alpa}</td>
            <td className="num">{i.izin}</td><td className="num">{i.sakit}</td>
            <td className="num" style={{ background: panas(i.atr === null ? null : i.atr >= 0.9 ? 1 : i.atr >= 0.8 ? 0.7 : 0.3) }}>{pct(i.atr)}</td>
            <td style={{ whiteSpace: 'normal', minWidth: 200 }}>{i.flags.join('; ')}</td></tr>)}</tbody></table></div>}
      {onGo && <p style={{ margin: '10px 0 0' }}><button type="button" className="btn light mini" onClick={() => onGo('REKAP_SP')}>Buka Pembinaan Karyawan</button></p>}
    </section>
  );
}

export default function Analisis({ data, loading, onGo, onProfil, bolehTulis, onRefresh }) {
  const [tab, setTab] = useState('kalender');
  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>Analisis</h1><p className="subtle">Kalender jatuh tempo, turnover, dan kepatuhan training, dihitung dari data yang sudah ada.</p></div></div>
      <div className="seg-tabs" role="group" aria-label="Tampilan" style={{ marginBottom: 12 }}>
        <button type="button" aria-pressed={tab === 'ringkasan'} onClick={() => setTab('ringkasan')}>Ringkasan REP INDO</button>
        <button type="button" aria-pressed={tab === 'kalender'} onClick={() => setTab('kalender')}>Kalender jatuh tempo</button>
        <button type="button" aria-pressed={tab === 'pic'} onClick={() => setTab('pic')}>Tindak lanjut per PIC</button>
        <button type="button" aria-pressed={tab === 'perhatian'} onClick={() => setTab('perhatian')}>Perlu perhatian</button>
        <button type="button" aria-pressed={tab === 'turnover'} onClick={() => setTab('turnover')}>Turnover</button>
        <button type="button" aria-pressed={tab === 'training'} onClick={() => setTab('training')}>Kepatuhan training</button>
        <button type="button" aria-pressed={tab === 'tren'} onClick={() => setTab('tren')}>Tren ATR per grup</button>
        <button type="button" aria-pressed={tab === 'kualitas'} onClick={() => setTab('kualitas')}>Kualitas data</button>
      </div>
      {loading && !(data || []).length ? <div className="loading-state"><div className="spinner" />Memuat data...</div>
        : tab === 'ringkasan' ? <Ringkasan data={data} /> : tab === 'kalender' ? <Kalender data={data} onGo={onGo} /> : tab === 'pic' ? <TindakLanjut data={data} onGo={onGo} bolehTulis={bolehTulis} onRefresh={onRefresh} /> : tab === 'perhatian' ? <Perhatian data={data} onProfil={onProfil} onGo={onGo} /> : tab === 'turnover' ? <Turnover data={data} /> : tab === 'training' ? <Training data={data} /> : tab === 'tren' ? <Tren data={data} /> : <Kualitas data={data} onProfil={onProfil} />}
    </div>
  );
}
