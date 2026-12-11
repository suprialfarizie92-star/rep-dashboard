import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { hitungPengingat, sisaHari } from './pengingat.js';

// Lonceng pengingat di bilah atas: lisensi, kontrak, dan kompetensi yang akan atau sudah habis.
const LEBAR = 340;
const WINDOWS = [30, 60, 90];

export default function Pengingat({ data, onGo }) {
  const [open, setOpen] = useState(false);
  const [hari, setHari] = useState(30);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef(null); const pop = useRef(null);
  const hasil = useMemo(() => hitungPengingat(data || [], hari), [data, hari]);
  const badge = hasil.segera;

  const toggle = () => {
    if (!open) {
      const r = btn.current.getBoundingClientRect();
      setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.right - LEBAR, window.innerWidth - LEBAR - 8)) });
    }
    setOpen(!open);
  };
  useEffect(() => {
    if (!open) return undefined;
    const down = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === 'Escape') setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key); window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('resize', close); };
  }, [open]);

  return <>
    <button ref={btn} type="button" className="icon-btn pg-bell" title="Pengingat masa berlaku" aria-label={`Pengingat masa berlaku${badge ? `, ${badge} segera habis` : ''}`} aria-expanded={open} onClick={toggle}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" /></svg>
      {badge > 0 && <b className="pg-badge">{badge > 99 ? '99+' : badge}</b>}
    </button>
    {open && createPortal(
      <div ref={pop} className="pg-pop" style={{ top: pos.top, left: pos.left, width: LEBAR }} role="dialog" aria-label="Pengingat masa berlaku">
        <div className="pg-head"><strong>Pengingat masa berlaku</strong>
          <span className="pg-win" role="group" aria-label="Rentang waktu">{WINDOWS.map(w => <button key={w} type="button" className={w === hari ? 'on' : ''} onClick={() => setHari(w)}>{w} hari</button>)}</span></div>
        <p className="pg-sum">{hasil.segera} segera habis (≤ {hari} hari){hasil.lewat ? `, ${hasil.lewat} sudah lewat` : ''}. Karyawan resign dan unit OFFHIRE tidak dihitung.</p>
        <div className="pg-body">
          {hasil.grup.map(g => <section key={g.key}>
            <div className="pg-gh"><strong>{g.judul}</strong><span><b className={g.segera ? 'warn' : ''}>{g.segera}</b> segera{g.lewat ? ` · ${g.lewat} lewat` : ''}</span></div>
            {!g.items.length ? <p className="pg-none">Tidak ada.</p> : <ul>{g.items.slice(0, 5).map(i => <li key={i.id}><span className="pg-n">{i.nama}<em>{i.detail}</em></span><span className={`pg-s ${i.left < 0 ? 'bad' : i.left <= 7 ? 'warn' : ''}`}>{sisaHari(i.left)}</span></li>)}</ul>}
            {g.items.length > 5 && <p className="pg-more">dan {g.items.length - 5} lainnya</p>}
            <button type="button" className="pg-go" onClick={() => { setOpen(false); onGo && onGo(g.menu); }}>Buka menu {g.judul}</button>
          </section>)}
        </div>
      </div>, document.body)}
  </>;
}
