import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { virtualValue } from './employeeColumns.js';

// Kartu karyawan: foto dimuat hanya untuk satu orang saat namanya diklik (bucket privat, tautan sementara 1 jam).
const BUCKET = 'foto-karyawan';
const POLA = /^[A-Za-z0-9_-]+\.jpg$/;
const N = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export const ambil = (d, ...names) => { const k = Object.keys(d || {}).find(x => names.some(n => N(n) === N(x))); const v = k === undefined ? '' : d[k]; return v === null || v === undefined ? '' : String(v).trim(); };
export const adaFoto = d => ambil(d, 'Foto') !== '';
const kosong = v => v === '' || v === '-' || v === '—';
const WARNA = ['#0f766e', '#b45309', '#6d28d9', '#be123c', '#1d4ed8', '#047857', '#9a3412'];

export default function FotoKartu({ row, canWrite, onEdit, onClose, onProfil }) {
  const d = row.data || {};
  const nama = ambil(d, 'Nama', 'Nama Karyawan') || 'Karyawan';
  const foto = ambil(d, 'Foto');
  const [url, setUrl] = useState('');
  const [state, setState] = useState(POLA.test(foto) ? 'load' : 'none');
  useEffect(() => {
    let on = true;
    if (!POLA.test(foto)) { setUrl(''); setState('none'); return undefined; }
    setState('load');
    supabase.storage.from(BUCKET).createSignedUrl(foto, 3600)
      .then(({ data }) => { if (!on) return; if (data?.signedUrl) { setUrl(data.signedUrl); setState('ok'); } else setState('none'); })
      .catch(() => { if (on) setState('none'); });
    return () => { on = false; };
  }, [foto]);
  useEffect(() => { const h = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const mcuRaw = ambil(d, 'Link MCU', 'MCU');
  const mcu = /^https?:\/\//i.test(mcuRaw) ? mcuRaw : '';
  const ini = nama.split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const warna = WARNA[[...nama].reduce((s, c) => s + c.charCodeAt(0), 0) % WARNA.length];
  const umur = ambil(d, 'Umur', 'Usia') || String(virtualValue('#umur', d, 0) ?? '');
  const baris = [
    ['AMODI', ambil(d, 'AMODI')], ['NRP', ambil(d, 'NRP')], ['Jabatan', ambil(d, 'Jabatan')], ['Departemen', ambil(d, 'Departemen', 'Department')],
    ['Masa kerja', String(virtualValue('#masa', d, 0) || '')], ['Usia', umur && !/tahun/i.test(umur) ? `${umur} Tahun` : umur],
    ['Contact person', ambil(d, 'Contact Person', 'CP')], ['Contact darurat', ambil(d, 'HP Istri', 'Contact Darurat', 'Kontak Darurat')]
  ].filter(([, v]) => !kosong(v));

  return <div className="fk-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="fk-card" role="dialog" aria-label={`Kartu ${nama}`}>
      <div className="fk-top">
        <div className="fk-foto" style={{ background: state === 'ok' ? 'var(--surface-2)' : warna }}>
          {state === 'ok' ? <img src={url} alt={`Foto ${nama}`} onError={() => setState('none')} /> : state === 'load' ? <span className="fk-spin" /> : <span>{ini}</span>}
        </div>
        <div><h2>{nama}</h2>
          {state === 'none' && <small className="fk-nofoto">Belum ada foto</small>}</div>
      </div>
      <div className="fk-rows">{baris.map(([k, v]) => <div key={k}><em>{k}</em><span>{v}</span></div>)}</div>
      {mcu && <div className="fk-act" style={{ paddingTop: 0 }}><a className="btn light" style={{ flex: 1, justifyContent: 'center' }} href={mcu} target="_blank" rel="noopener noreferrer">Buka berkas MCU (Google Drive)</a></div>}
      <div className="fk-act">
        <button type="button" className="btn light" onClick={onClose}>Tutup</button>
        {onProfil && <button type="button" className="btn light" onClick={() => { onClose(); onProfil(row); }}>Profil lengkap</button>}
        {canWrite && <button type="button" className="btn primary" onClick={() => { onClose(); onEdit(row); }}>Edit</button>}
      </div>
    </div>
  </div>;
}
