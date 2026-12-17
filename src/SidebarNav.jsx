import React, { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import './sidebar.css';

// Pengelompokan menu sidebar. Menu yang tidak terdaftar di sini masuk "Lainnya".
export const GRUP_MENU = [
  { id: 'umum', judul: '', warna: '#b6c2d1', ids: ['dashboard'] },
  { id: 'sdm', judul: 'SDM', warna: '#8fb8f5', ids: ['karyawan', 'lisensi', 'kompetensi', 'kontrak', 'turnover', 'pembinaan', 'dokumen', 'persetujuan'] },
  { id: 'rekrut', judul: 'Rekrutmen & Pelatihan', warna: '#b8a9f0', ids: ['rekrutmen', 'pendaftaran', 'tes', 'training', 'manpower'] },
  { id: 'hadir', judul: 'Kehadiran', warna: '#86d9b6', ids: ['rooster', 'absensi'] },
  { id: 'ops', judul: 'Operasional & SHE', warna: '#f2b88a', ids: ['unit', 'spip', 'laporan', 'smkp'] },
  { id: 'mobile', judul: 'Aplikasi HP', warna: '#60a5fa', ids: ['myrep'] },
  { id: 'analisis', judul: 'Analisis', warna: '#f0a9c8', ids: ['analisis'] },
];

const baca = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch { return def; } };
const tulis = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan tidak tersedia */ } };

/**
 * items   : menu yang boleh dilihat pengguna ini
 * badges  : { idMenu: { n, title } }
 * compact : sidebar ringkas (ikon saja)
 */
export default function SidebarNav({ items, activeNav, settingsAktif, onOpen, badges = {}, compact }) {
  const [tutup, setTutup] = useState(() => baca('rep.nav.tutup', []));
  const [pin, setPin] = useState(() => baca('rep.nav.pin', []));
  const [terakhir, setTerakhir] = useState(() => baca('rep.nav.terakhir', []));

  const grup = useMemo(() => {
    const dipakai = new Set();
    const hasil = GRUP_MENU.map(g => ({ ...g, menu: g.ids.map(id => items.find(i => i.id === id)).filter(Boolean) }));
    hasil.forEach(g => g.menu.forEach(m => dipakai.add(m.id)));
    const sisa = items.filter(i => !dipakai.has(i.id));
    if (sisa.length) hasil.push({ id: 'lain', judul: 'Lainnya', warna: '#b6c2d1', menu: sisa });
    return hasil.filter(g => g.menu.length);
  }, [items]);
  const grupDari = id => grup.find(g => g.menu.some(m => m.id === id));

  // Catat menu yang terakhir dibuka dan buka kelompoknya otomatis.
  useEffect(() => {
    if (!activeNav || settingsAktif) return;
    const g = grupDari(activeNav);
    if (g && tutup.includes(g.id)) { const n = tutup.filter(x => x !== g.id); setTutup(n); tulis('rep.nav.tutup', n); }
    if (activeNav !== 'dashboard') setTerakhir(cur => { const n = [activeNav, ...cur.filter(x => x !== activeNav)].slice(0, 6); tulis('rep.nav.terakhir', n); return n; });
  }, [activeNav, settingsAktif]); // eslint-disable-line react-hooks/exhaustive-deps

  const lipat = id => setTutup(cur => { const n = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]; tulis('rep.nav.tutup', n); return n; });
  const sematkan = (e, id) => { e.stopPropagation(); setPin(cur => { const n = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id].slice(-5); tulis('rep.nav.pin', n); return n; }); };

  const butir = (item, warna, boleh = true) => {
    const on = !settingsAktif && activeNav === item.id;
    const b = badges[item.id];
    const disematkan = pin.includes(item.id);
    return (
      <div className={`nv-row ${on ? 'on' : ''}`} key={item.id} style={{ '--g': warna }}>
        <button type="button" className={`nav-item ${on ? 'active' : ''}`} title={compact ? item.label : undefined} onClick={() => onOpen(item)}>
          <Icon name={item.icon} /><span>{item.label}</span>
          {b && b.n > 0 && <em className="nav-badge" title={b.title}>{b.n > 99 ? '99+' : b.n}</em>}
        </button>
        {boleh && !compact && item.id !== 'dashboard' && <span role="button" tabIndex={0} className={`nv-pin ${disematkan ? 'aktif' : ''}`} title={disematkan ? 'Lepas dari favorit' : 'Sematkan ke favorit'} aria-label={disematkan ? 'Lepas dari favorit' : 'Sematkan ke favorit'}
          onClick={e => sematkan(e, item.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sematkan(e, item.id); } }}><Icon name="star" size={13} /></span>}
      </div>
    );
  };

  const dataMenu = id => items.find(i => i.id === id);
  const warnaDari = id => grupDari(id)?.warna;
  const favorit = pin.map(dataMenu).filter(Boolean);
  const recent = terakhir.map(dataMenu).filter(i => i && !pin.includes(i.id)).slice(0, 3);
  const tampilFav = favorit.length ? favorit : recent;

  return (
    <nav className={`main-nav nv ${compact ? 'compact' : ''}`}>
      {tampilFav.length > 0 && !compact && (
        <div className="nv-grup">
          <div className="nv-judul static"><i style={{ background: '#f3d27a' }} />{favorit.length ? 'Favorit' : 'Terakhir dibuka'}</div>
          {tampilFav.map(i => butir(i, warnaDari(i.id), false))}
        </div>
      )}
      {grup.map(g => {
        const terbuka = !g.judul || compact || !tutup.includes(g.id);
        return (
          <div className="nv-grup" key={g.id}>
            {g.judul && (compact
              ? <div className="nv-garis" />
              : <button type="button" className="nv-judul" aria-expanded={terbuka} onClick={() => lipat(g.id)}>
                <i style={{ background: g.warna }} />{g.judul}
                {!terbuka && g.menu.some(m => badges[m.id]?.n > 0) && <em className="nv-titik" />}
                <span className={`nv-chev ${terbuka ? '' : 'tutup'}`}><Icon name="chevron" size={13} /></span>
              </button>)}
            {terbuka && g.menu.map(m => butir(m, g.warna))}
          </div>
        );
      })}
    </nav>
  );
}
