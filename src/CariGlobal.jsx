import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { DEPT, isResigned, norm, val } from './utils.js';

const teks = v => (v === undefined || v === null ? '' : String(v).trim());

// Pencarian global: ketik nama, AMODI, NRP, atau jabatan, lalu buka profil lengkap karyawan.
// Pintasan: Ctrl+K (atau Cmd+K). Hanya mencari di Data Karyawan yang boleh dibaca akun ini.
export default function CariGlobal({ data, onPilih }) {
  const [buka, setBuka] = useState(false);
  const [q, setQ] = useState('');
  const [aktif, setAktif] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') { e.preventDefault(); setBuka(b => !b); }
      else if (e.key === 'Escape') setBuka(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (buka) { setQ(''); setAktif(0); setTimeout(() => input.current && input.current.focus(), 30); } }, [buka]);

  const orang = useMemo(() => (data || []).filter(x => x.module === 'Data_Karyawan').map(x => {
    const d = x.data || {};
    const resign = isResigned(d);
    const amodi = teks(val(d, 'AMODI', 'Amodi')); const nrp = teks(val(d, 'NRP'));
    const nama = teks(val(d, 'Nama', 'NAMA')); const jabatan = teks(val(d, 'Jabatan'));
    const dept = teks(val(d, ...DEPT));
    return { row: x, nama, amodi, nrp, jabatan, dept, resign, kunci: norm([nama, amodi, nrp, jabatan, dept].join(' ')) };
  }), [data]);

  const hasil = useMemo(() => {
    const kata = norm(q).split(' ').filter(Boolean);
    if (!kata.length) return [];
    return orang.filter(o => kata.every(k => o.kunci.includes(k)))
      .sort((a, b) => (a.resign - b.resign) || (norm(a.nama).startsWith(kata[0]) ? 0 : 1) - (norm(b.nama).startsWith(kata[0]) ? 0 : 1) || a.nama.localeCompare(b.nama))
      .slice(0, 40);
  }, [orang, q]);

  const pilih = o => { setBuka(false); onPilih(o.row); };
  const tekan = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktif(i => Math.min(i + 1, hasil.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktif(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && hasil[aktif]) { e.preventDefault(); pilih(hasil[aktif]); }
  };

  return (
    <>
      <button type="button" className="icon-btn" title="Cari karyawan (Ctrl+K)" aria-label="Cari karyawan" onClick={() => setBuka(true)}><Icon name="search" size={17} /></button>
      {buka && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setBuka(false); }}>
          <div className="record-modal" style={{ width: 'min(100%, 620px)' }} role="dialog" aria-modal="true" aria-label="Cari karyawan">
            <div style={{ padding: '14px 18px 8px' }}>
              <input ref={input} className="dash-search" style={{ width: '100%' }} value={q} onChange={e => { setQ(e.target.value); setAktif(0); }} onKeyDown={tekan}
                placeholder="Cari nama, AMODI, NRP, atau jabatan" aria-label="Cari karyawan" autoComplete="off" />
            </div>
            <div style={{ maxHeight: 400, overflowY: 'auto', padding: '0 10px 12px' }} role="listbox">
              {!orang.length && <div className="no-results">Data Karyawan belum termuat, atau akun ini tidak punya akses ke Data Karyawan.</div>}
              {!!orang.length && !q.trim() && <p className="subtle" style={{ padding: '6px 8px' }}>Ketik untuk mencari. Beberapa kata dicocokkan sekaligus, misalnya "agus dt". Tekan Enter untuk membuka profil lengkap, Esc untuk menutup.</p>}
              {!!orang.length && !!q.trim() && !hasil.length && <div className="no-results">Tidak ada karyawan yang cocok.</div>}
              {hasil.map((o, i) => (
                <button type="button" key={o.row.row_index ?? i} role="option" aria-selected={i === aktif} onClick={() => pilih(o)} onMouseEnter={() => setAktif(i)}
                  style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', textAlign: 'left', padding: '8px 10px', border: 0, borderRadius: 8, cursor: 'pointer', color: 'var(--text)', background: i === aktif ? 'var(--surface-2)' : 'transparent' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ display: 'block' }}>{o.nama || '—'}{o.resign && <small style={{ color: 'var(--alert)', marginLeft: 8 }}>Resign</small>}</strong>
                    <small style={{ color: 'var(--text-2)' }}>{[o.amodi || o.nrp, o.jabatan, o.dept].filter(Boolean).join(' • ')}</small>
                  </span>
                  <small style={{ color: 'var(--text-2)' }}>Profil ›</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
