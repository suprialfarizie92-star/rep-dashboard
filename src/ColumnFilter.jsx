import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Tombol filter di header kolom: daftar nilai (dengan jumlah), kotak cari, centang untuk menyaring.
// selected = daftar nilai yang dipilih; kosong berarti kolom ini tidak disaring.
const LEBAR = 270;

export default function ColumnFilter({ label, getOptions, selected = [], onChange }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState([]);
  const btn = useRef(null);
  const pop = useRef(null);
  const aktif = selected.length > 0;

  const toggle = e => {
    e.stopPropagation();
    if (open) { setOpen(false); return; }
    const r = btn.current.getBoundingClientRect();
    setPos({ top: Math.min(r.bottom + 4, window.innerHeight - 120), left: Math.min(Math.max(8, r.left), window.innerWidth - LEBAR - 8) });
    setOpts(getOptions());
    setQ('');
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return undefined;
    const down = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === 'Escape') setOpen(false); };
    const scroll = e => { if (!pop.current?.contains(e.target)) setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close); };
  }, [open]);

  const tampil = opts.filter(o => !q.trim() || o.value.toLowerCase().includes(q.trim().toLowerCase()));
  const set = new Set(selected);
  const ubah = v => onChange(set.has(v) ? selected.filter(x => x !== v) : [...selected, v]);
  const semuaTampil = () => onChange([...new Set([...selected, ...tampil.map(o => o.value)])]);

  return <>
    <button ref={btn} type="button" className={`cf-btn ${aktif ? 'on' : ''}`} onClick={toggle} title={aktif ? `Filter ${label}: ${selected.length} nilai dipilih` : `Filter ${label}`} aria-label={`Filter kolom ${label}`} aria-expanded={open}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" /></svg>
      {aktif && <b>{selected.length}</b>}
    </button>
    {open && createPortal(
      <div ref={pop} className="cf-pop" style={{ top: pos.top, left: pos.left, width: LEBAR }} role="dialog" aria-label={`Filter ${label}`}>
        <div className="cf-head"><strong>{label}</strong><button type="button" className="cf-x" onClick={() => setOpen(false)} aria-label="Tutup">×</button></div>
        <input className="cf-search" autoFocus placeholder="Cari nilai..." value={q} onChange={e => setQ(e.target.value)} />
        <div className="cf-quick">
          <button type="button" onClick={semuaTampil} disabled={!tampil.length}>Pilih semua yang tampak</button>
          <button type="button" onClick={() => onChange([])} disabled={!aktif}>Hapus filter</button>
        </div>
        <div className="cf-list">
          {!tampil.length ? <p className="cf-empty">Tidak ada nilai yang cocok.</p> : tampil.map(o => (
            <label key={o.value} className="cf-item">
              <input type="checkbox" checked={set.has(o.value)} onChange={() => ubah(o.value)} />
              <span className="cf-val">{o.value === '—' ? '(Kosong)' : o.value}</span>
              <em>{o.count}</em>
            </label>
          ))}
        </div>
        <p className="cf-foot">{aktif ? `${selected.length} nilai dipilih` : 'Centang nilai untuk menyaring'}</p>
      </div>, document.body)}
  </>;
}

/** Urutan nilai: kosong paling bawah, tanggal dd/mm/yyyy menurut tanggal, angka menurut angka, sisanya menurut abjad. */
export function urutNilai(a, b) {
  if (a.value === '—') return b.value === '—' ? 0 : 1;
  if (b.value === '—') return -1;
  const tgl = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); return m ? `${m[3]}${m[2]}${m[1]}` : null; };
  const ta = tgl(a.value); const tb = tgl(b.value);
  if (ta && tb) return ta < tb ? -1 : ta > tb ? 1 : 0;
  return a.value.localeCompare(b.value, 'id', { numeric: true, sensitivity: 'base' });
}
