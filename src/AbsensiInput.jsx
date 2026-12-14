import React, { useEffect, useMemo, useState } from 'react';
import { saveMany } from './LaporanShe.jsx';
import { KODE, KETERANGAN, WARNA, MOD_ABSENSI, hariDalam } from './absensi.js';
import { galatJaringan, hapusDariAntrean, kirimAntrean, ringkasGagal, tambahAntrean, useAntrean } from './offlineAbsensi.js';
import { supabase } from './supabase';

// Id akun yang sedang login (dibaca dari sesi tersimpan, jadi tetap bisa tanpa sinyal).
const idAkun = async () => { try { const { data } = await supabase.auth.getSession(); return data?.session?.user?.id || ''; } catch { return ''; } };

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
  const antrean = useAntrean();
  const tertunda = useMemo(() => new Map(antrean.map(p => [`${p.row_index}:${p.hari}`, p.kode])), [antrean]);
  const [kirimBusy, setKirimBusy] = useState(false);
  useEffect(() => { setTgl(awal()); setDraft({}); }, [periode]); // eslint-disable-line react-hooks/exhaustive-deps

  const pindah = d => {
    if (Object.keys(draft).length && !window.confirm('Ada perubahan yang belum disimpan. Pindah tanggal dan buang perubahan itu?')) return;
    setDraft({}); setTgl(Math.min(n, Math.max(1, d)));
  };
  // Kode yang tersimpan di HP (belum terkirim) ditampilkan lebih dulu daripada data server.
  const awalKode = o => { const k = `${o.id}:${tgl}`; return tertunda.has(k) ? tertunda.get(k) : (o.hari[tgl - 1] || ''); };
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
    const simpanDiHp = async () => {
      const uid = await idAkun();
      const peta = new Map(orang.map(o => [String(o.id), o]));
      tambahAntrean(Object.entries(draft).map(([id, kode]) => { const o = peta.get(id) || {}; return { row_index: Number(id), hari: tgl, kode, periode: o.d?.Periode || periode, nama: o.d?.Nama || o.nama, amodi: o.d?.AMODI || '', user_id: uid }; }));
      setDraft({});
      onPesan?.(`Tidak ada sinyal: absensi ${tgl} ${BULAN[m - 1]} untuk ${rows.length} orang disimpan di perangkat ini dan akan dikirim otomatis saat online.`);
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { await simpanDiHp(); return; }
    setBusy(true);
    try { await saveMany(MOD_ABSENSI, rows); hapusDariAntrean(Object.keys(draft).map(id => ({ row_index: Number(id), hari: String(tgl) }))); setDraft({}); onPesan?.(`Absensi ${tgl} ${BULAN[m - 1]} ${y} tersimpan untuk ${rows.length} orang.`); if (onRefresh) await onRefresh(); }
    catch (e) { if (galatJaringan(e)) await simpanDiHp(); else window.alert(`Gagal menyimpan: ${e.message}`); } finally { setBusy(false); }
  };
  const kirimSekarang = async () => {
    setKirimBusy(true);
    try { const h = await kirimAntrean(await idAkun()); onPesan?.(`${h.terkirim} isian absensi dari perangkat ini terkirim.${ringkasGagal(h.gagal)}`); if (onRefresh) await onRefresh(); }
    catch (e) { onPesan?.(galatJaringan(e) ? 'Masih belum ada sinyal. Isian tetap tersimpan di perangkat.' : `Gagal mengirim: ${e.message}`); }
    finally { setKirimBusy(false); }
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
      {antrean.length > 0 && <div role="status" style={{ margin: '0 14px 8px', padding: '8px 12px', borderRadius: 8, background: 'var(--warn-bg, #fef3c7)', color: 'var(--warn-text, #92400e)', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span>{antrean.length} isian absensi tersimpan di perangkat ini dan belum terkirim.</span>
        <button type="button" className="btn light mini" onClick={kirimSekarang} disabled={kirimBusy}>{kirimBusy ? 'Mengirim...' : 'Kirim sekarang'}</button>
      </div>}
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
