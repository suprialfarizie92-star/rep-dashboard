import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

// Filter kolom untuk tampilan kartu di HP: satu tombol "Filter" membuka lembar dari bawah.
// Pilih kolom di bagian atas, lalu centang nilainya. Cara kerjanya sama dengan filter di header tabel.
export default function FilterHp({ kolom, getOptions, filters, onChange }) {
  const [open, setOpen] = useState(false);
  const [col, setCol] = useState(null);
  const [q, setQ] = useState('');

  const aktifTotal = Object.keys(filters).filter(c => filters[c]?.length).length;
  const kolomAktif = col && kolom.some(k => k.key === col) ? col : kolom[0]?.key;
  const terpilih = (kolomAktif && filters[kolomAktif]) || [];

  const opts = useMemo(() => (open && kolomAktif ? getOptions(kolomAktif) : []), [open, kolomAktif, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const tampil = opts.filter(o => !q.trim() || o.value.toLowerCase().includes(q.trim().toLowerCase()));
  const set = new Set(terpilih);

  useEffect(() => {
    if (!open) return undefined;
    const key = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', key);
    const lama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = lama; };
  }, [open]);

  const pilihKolom = k => { setCol(k); setQ(''); };
  const ubah = v => onChange(kolomAktif, set.has(v) ? terpilih.filter(x => x !== v) : [...terpilih, v]);
  const semuaTampil = () => onChange(kolomAktif, [...new Set([...terpilih, ...tampil.map(o => o.value)])]);

  return <>
    <button type="button" className={`btn light mini mc-filter-btn ${aktifTotal ? 'on' : ''}`} onClick={() => setOpen(true)}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" /></svg>
      Filter{aktifTotal ? ` (${aktifTotal})` : ''}
    </button>
    {open && createPortal(
      <div className="fh-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
        <div className="fh-sheet" role="dialog" aria-label="Filter data">
          <div className="fh-head">
            <strong>Filter data</strong>
            <button type="button" className="cf-x" onClick={() => setOpen(false)} aria-label="Tutup">×</button>
          </div>
          <div className="fh-cols" role="tablist" aria-label="Pilih kolom">
            {kolom.map(k => {
              const n = filters[k.key]?.length || 0;
              return <button key={k.key} type="button" role="tab" aria-selected={k.key === kolomAktif} className={`fh-col ${k.key === kolomAktif ? 'cur' : ''} ${n ? 'on' : ''}`} onClick={() => pilihKolom(k.key)}>{k.label}{n ? <b>{n}</b> : null}</button>;
            })}
          </div>
          <input className="cf-search" placeholder="Cari nilai..." value={q} onChange={e => setQ(e.target.value)} />
          <div className="cf-quick">
            <button type="button" onClick={semuaTampil} disabled={!tampil.length}>Pilih semua yang tampak</button>
            <button type="button" onClick={() => onChange(kolomAktif, [])} disabled={!terpilih.length}>Hapus filter kolom ini</button>
          </div>
          <div className="cf-list fh-list">
            {!tampil.length ? <p className="cf-empty">Tidak ada nilai yang cocok.</p> : tampil.map(o => (
              <label key={o.value} className="cf-item">
                <input type="checkbox" checked={set.has(o.value)} onChange={() => ubah(o.value)} />
                <span className="cf-val">{o.value === '—' ? '(Kosong)' : o.value}</span>
                <em>{o.count}</em>
              </label>
            ))}
          </div>
          <div className="fh-foot">
            <button type="button" className="btn light" disabled={!aktifTotal} onClick={() => Object.keys(filters).forEach(c => onChange(c, []))}>Hapus semua filter</button>
            <button type="button" className="btn primary" onClick={() => setOpen(false)}>Selesai</button>
          </div>
        </div>
      </div>, document.body)}
  </>;
}
