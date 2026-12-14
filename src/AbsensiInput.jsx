import React, { useEffect, useMemo, useState } from 'react';
import { saveMany } from './LaporanShe.jsx';
import { KODE, KETERANGAN, WARNA, MOD_ABSENSI, hariDalam } from './absensi.js';

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// Input absensi satu hari penuh: pilih tanggal, atur kode tiap orang, simpan sekaligus.
const useHP = () => {
  const q = '(max-width: 760px)';
  const [hp, setHp] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false));
  useEffect(() => { if (!window.matchMedia) return undefined; const m = window.matchMedia(q); const f = e => setHp(e.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return hp;
};

export default function AbsensiInput({ orang, periode, onRefresh, onPesan }) {
  const n = hariDalam(periode);
  const [y, m] = periode.split('-').map(Number);
  const awal = () => { const t = new Date(); return t.getFullYear() === y && t.getMonth() + 1 === m ? t.getDate() : 1; };
  const [tgl, setTgl] = useState(awal);
  const [draft, setDraft] = useState({}); // id -> kode (hanya yang diubah)
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const hp = useHP();
  useEffect(() => { setTgl(awal()); setDraft({}); }, [periode]); // eslint-disable-line react-hooks/exhaustive-deps

  const pindah = d => {
    if (Object.keys(draft).length && !window.confirm('Ada perubahan yang belum disimpan. Pindah tanggal dan buang perubahan itu?')) return;
    setDraft({}); setTgl(Math.min(n, Math.max(1, d)));
  };
  const awalKode = o => o.hari[tgl - 1] || '';
  const kodeNow = o => (o.id in draft ? draft[o.id] : awalKode(o));
  const daftar = useMemo(() => { const k = q.trim().toLowerCase(); return orang.filter(o => !k || [o.nama, o.amodi, o.jabatan].some(x => String(x || '').toLowerCase().includes(k))); }, [orang, q]);
  const ubah = (o, kode) => setDraft(d => { const c = { ...d }; if (kode === awalKode(o)) delete c[o.id]; else c[o.id] = kode; return c; });
  const isiMassal = (hanyaKosong) => setDraft(d => {
    const c = { ...d };
    daftar.forEach(o => { const cur = o.id in c ? c[o.id] : awalKode(o); if (hanyaKosong && cur) return; if (cur === 'W') return; if (awalKode(o) === 'W') delete c[o.id]; else c[o.id] = 'W'; });
    return c;
  });
  const kosong = orang.filter(o => !kodeNow(o)).length;
  const jmlUbah = Object.keys(draft).length;
  const hr = new Date(y, m - 1, tgl).getDay();

  const simpan = async () => {
    const rows = orang.filter(o => o.id in draft).map(o => { const data = { ...o.d }; if (draft[o.id]) data[String(tgl)] = draft[o.id]; else delete data[String(tgl)]; return { row_index: o.id, data }; });
    if (!rows.length) return;
    setBusy(true);
    try { await saveMany(MOD_ABSENSI, rows); setDraft({}); onPesan?.(`Absensi ${tgl} ${BULAN[m - 1]} ${y} tersimpan untuk ${rows.length} orang.`); if (onRefresh) await onRefresh(); }
    catch (e) { window.alert(`Gagal menyimpan: ${e.message}`); } finally { setBusy(false); }
  };

  return (
    <div className="ab-input">
      <div className="lic-bar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn light" onClick={() => pindah(tgl - 1)} disabled={tgl <= 1}>‹</button>
        <label className="sl-f" style={{ minWidth: 120 }}>Tanggal
          <select value={tgl} onChange={e => pindah(Number(e.target.value))}>{Array.from({ length: n }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d} {BULAN[m - 1]}</option>)}</select>
        </label>
        <button type="button" className="btn light" onClick={() => pindah(tgl + 1)} disabled={tgl >= n}>›</button>
        <strong>{NAMA_HARI[hr]}, {tgl} {BULAN[m - 1]} {y}</strong>
        <input className="search-input" style={{ maxWidth: 260 }} placeholder="Cari nama, AMODI, atau jabatan" value={q} onChange={e => setQ(e.target.value)} />
        <button type="button" className="btn light" onClick={() => isiMassal(true)} title="Isi W untuk yang masih kosong">Kosong → W</button>
        <button type="button" className="btn light" onClick={() => isiMassal(false)} title="Setel semua yang tampil menjadi W">Semua W</button>
        <button type="button" className="btn primary" disabled={busy || !jmlUbah} onClick={simpan}>{busy ? 'Menyimpan...' : `Simpan${jmlUbah ? ` (${jmlUbah})` : ''}`}</button>
      </div>
      <p className="subtle" style={{ padding: '0 14px 8px' }}>{orang.length} orang · {kosong} belum terisi pada tanggal ini{jmlUbah ? ` · ${jmlUbah} perubahan belum disimpan` : ''}. Baris yang diubah ditandai kuning.</p>
      {hp ? (
        <div className="abi-cards">
          {daftar.map(o => {
            const k = kodeNow(o); const ubahnya = o.id in draft;
            return (
              <div key={o.id} className={`abi-card ${ubahnya ? 'ubah' : ''}`}>
                <div className="abi-nama"><strong>{o.nama}</strong><small>{[o.amodi, o.jabatan].filter(Boolean).join(' · ')}</small></div>
                <div className="abi-kode" role="radiogroup" aria-label={`Kode untuk ${o.nama}`}>
                  {KODE.map(c => <button key={c} type="button" role="radio" aria-checked={k === c} className={k === c ? 'on' : ''} style={k === c ? { background: WARNA[c], borderColor: 'var(--text)' } : undefined} onClick={() => ubah(o, k === c ? '' : c)}>{c}</button>)}
                </div>
                <small className="abi-ket">{k ? KETERANGAN[k] : 'Belum diisi'}</small>
              </div>
            );
          })}
          {!daftar.length && <div className="no-results">Tidak ada yang cocok.</div>}
        </div>
      ) : (
      <div className="tr-scroll">
          <table className="ttable">
            <thead><tr><th>AMODI</th><th>Nama</th><th>Jabatan</th><th>Kode</th><th>Keterangan</th></tr></thead>
            <tbody>
              {daftar.map(o => {
                const k = kodeNow(o); const ubahnya = o.id in draft;
                return (
                  <tr key={o.id} style={ubahnya ? { outline: '2px solid #f59e0b', outlineOffset: -2 } : undefined}>
                    <td>{o.amodi || '—'}</td><td><strong>{o.nama}</strong></td><td>{o.jabatan || '—'}</td>
                    <td><select value={k} onChange={e => ubah(o, e.target.value)} style={{ background: k ? WARNA[k] : undefined, fontWeight: 700, minWidth: 74 }}><option value="">—</option>{KODE.map(c => <option key={c} value={c}>{c}</option>)}</select></td>
                    <td>{k ? KETERANGAN[k] : <span className="muted-cell">Belum diisi</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!daftar.length && <div className="no-results">Tidak ada yang cocok.</div>}
        </div>
        )}
    </div>
  );
}
