import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { DEPT, isResigned, norm, val } from './utils.js';
import { MODULES } from './modules.js';

const teks = v => (v === undefined || v === null ? '' : String(v).trim());
const LABEL = Object.fromEntries(MODULES.map(([k, l]) => [k, l]));
const URUT = Object.fromEntries(MODULES.map(([k], i) => [k, i]));

// Tidak ikut dicari: matriks harian/penjadwalan dan tabel TNA (muncul lewat profil karyawan).
const LEWATI = new Set(['Data_Absensi', 'Data_Dokumen', 'Data_KondisiFisik', 'Data_SL', 'Data_SS', 'Data_SPIP', 'Data_SMKPDok', 'SMKP_TSP', 'SMKP_RKAB', 'Rooster', 'TNA_Plan', 'TNA_Realisasi']);
// Kolom data pribadi tidak diindeks, supaya tidak bisa dicari lewat kotak ini.
const PRIBADI = /(^|[^a-z])(nik|npwp|ktp|kk)([^a-z]|$)|alamat|telp|telepon|phone|no\.? ?hp|^hp$|whatsapp|\bwa\b|bpjs|rekening|bank|email|tempat lahir|tanggal lahir|tgl lahir|agama|ibu kandung|keluarga|gaji|salary|foto|link|url|tautan/i;
// Kolom yang paling pantas jadi judul hasil, berurutan.
const JUDUL = ['Nama', 'NAMA', 'No. Polisi', 'CN Unit', 'CN', 'Equipment', 'Model', 'Kegiatan', 'Permasalahan', 'Problem', 'Inspeksi', 'Kompetensi', 'Elemen', 'Butir', 'Catatan Temuan', 'Jabatan', 'Jabatan Dilamar', 'Departemen'];

const potong = (s, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function bangunIndeks(data) {
  const out = [];
  (data || []).forEach(x => {
    const m = x.module; const d = x.data || {};
    if (LEWATI.has(m) || !LABEL[m]) return;
    if (m === 'Data_Absensi' || d.Tipe === 'konfig') return;
    const pasang = [];
    Object.keys(d).forEach(k => {
      if (PRIBADI.test(k) || /^kolom_\d+$/i.test(k.trim())) return;
      const v = d[k];
      if (v === null || v === undefined || typeof v === 'object') return;
      const s = String(v).trim();
      if (!s || s.length > 300 || /^data:/i.test(s)) return;
      pasang.push([k, s]);
    });
    if (!pasang.length) return;
    let judul = '';
    for (const k of JUDUL) { const f = pasang.find(p => norm(p[0]) === norm(k)); if (f) { judul = f[1]; break; } }
    if (!judul) judul = pasang[0][1];
    const idn = teks(val(d, 'AMODI', 'Amodi', 'NRP'));
    out.push({ x, m, d, judul, idn, pasang, kunci: norm(pasang.map(p => p[1]).join(' ')), resign: m === 'Data_Karyawan' && isResigned(d) });
  });
  return out;
}

// Pencarian global: seluruh isi menu (karyawan, unit, kendaraan, kompetensi, kontrak, SP, SHE, SMKP, dll).
// Pintasan: Ctrl+K. Hasil Data Karyawan membuka profil lengkap, hasil lain membuka tabel menu itu yang sudah tersaring ke baris tersebut.
export default function CariGlobal({ data, onProfil, onBuka, aksi = [] }) {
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

  // Indeks hanya dibangun saat jendela dibuka, supaya tidak membebani halaman lain.
  const indeks = useMemo(() => (buka ? bangunIndeks(data) : []), [buka, data]);

  const hasil = useMemo(() => {
    const kata = norm(q).split(' ').filter(Boolean);
    if (!kata.length) return [];
    const cocok = indeks.filter(o => kata.every(k => o.kunci.includes(k)));
    const nilai = o => {
      const j = norm(o.judul);
      return (kata.every(k => j.includes(k)) ? 0 : 2) + (j.startsWith(kata[0]) ? 0 : 1) + (o.resign ? 3 : 0);
    };
    cocok.sort((a, b) => (nilai(a) - nilai(b)) || ((URUT[a.m] ?? 99) - (URUT[b.m] ?? 99)) || a.judul.localeCompare(b.judul));
    // Maksimal 8 per menu agar satu menu besar tidak menutupi yang lain.
    const hitung = {}; const tampil = []; const lebih = {};
    cocok.forEach(o => { hitung[o.m] = (hitung[o.m] || 0) + 1; if (hitung[o.m] <= 8) tampil.push(o); else lebih[o.m] = (lebih[o.m] || 0) + 1; });
    tampil.sort((a, b) => ((URUT[a.m] ?? 99) - (URUT[b.m] ?? 99)) || (nilai(a) - nilai(b)));
    return { tampil: tampil.slice(0, 60), lebih, total: cocok.length, kata };
  }, [indeks, q]);

  const daftar = hasil.tampil || [];
  // Aksi cepat: tanpa ketikan tampil beberapa yang utama; saat mengetik, yang cocok dengan kata kunci.
  const aksiTampil = useMemo(() => {
    const kata = norm(q).split(' ').filter(Boolean);
    const cocok = kata.length ? aksi.filter(a => kata.every(k => norm(`${a.label} ${a.kata || ''}`).includes(k))) : aksi.filter(a => a.utama);
    return cocok.slice(0, kata.length ? 6 : 8);
  }, [aksi, q]);
  const A = aksiTampil.length;
  const jalankan = a => { setBuka(false); a.run(); };
  const pilih = o => {
    setBuka(false);
    if (o.m === 'Data_Karyawan') { onProfil(o.x); return; }
    const sig = JSON.stringify(o.d);
    onBuka(o.m, { raw: true, label: `${LABEL[o.m]}: ${potong(o.judul, 40)}`, test: r => JSON.stringify(r) === sig });
  };
  const tekan = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktif(i => Math.min(i + 1, A + daftar.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktif(i => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { if (aktif < A) { e.preventDefault(); jalankan(aksiTampil[aktif]); } else if (daftar[aktif - A]) { e.preventDefault(); pilih(daftar[aktif - A]); } }
  };
  const cuplikan = o => {
    const kata = hasil.kata || [];
    const kena = o.pasang.filter(p => p[1] !== o.judul && kata.some(k => norm(p[1]).includes(k)));
    const lain = o.pasang.filter(p => p[1] !== o.judul && !kena.includes(p));
    return [...kena, ...lain].slice(0, 3).map(p => `${p[0]}: ${potong(p[1], 32)}`).join(' • ');
  };

  return (
    <>
      <button type="button" className="icon-btn" title="Cari di semua menu (Ctrl+K)" aria-label="Cari di semua menu" onClick={() => setBuka(true)}><Icon name="search" size={17} /></button>
      {buka && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setBuka(false); }}>
          <div className="record-modal" style={{ width: 'min(100%, 680px)' }} role="dialog" aria-modal="true" aria-label="Cari di semua menu">
            <div style={{ padding: '14px 18px 8px' }}>
              <input ref={input} className="dash-search" style={{ width: '100%' }} value={q} onChange={e => { setQ(e.target.value); setAktif(0); }} onKeyDown={tekan}
                placeholder="Cari nama, AMODI, nomor unit (CN), nopol, jabatan, kegiatan, temuan..." aria-label="Cari di semua menu" autoComplete="off" />
            </div>
            <div style={{ maxHeight: 440, overflowY: 'auto', padding: '0 10px 12px' }} role="listbox">
              {A > 0 && <div style={{ padding: '8px 10px 2px', fontSize: '.6875rem', fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '.04em' }}>Aksi cepat</div>}
              {aksiTampil.map((a, i) => (
                <button key={a.id} type="button" role="option" aria-selected={i === aktif} onClick={() => jalankan(a)} onMouseEnter={() => setAktif(i)}
                  style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', textAlign: 'left', padding: '7px 10px', border: 0, borderRadius: 8, cursor: 'pointer', color: 'var(--text)', background: i === aktif ? 'var(--surface-2)' : 'transparent' }}>
                  <span style={{ width: 22, textAlign: 'center' }}>{a.ikon || '›'}</span><span style={{ flex: 1 }}><strong>{a.label}</strong></span><small style={{ color: 'var(--text-2)' }}>Enter</small>
                </button>))}
              {!indeks.length && <div className="no-results">Data belum termuat, atau akun ini belum punya akses ke menu mana pun.</div>}
              {!!indeks.length && !q.trim() && <p className="subtle" style={{ padding: '6px 8px' }}>Ketik untuk mencari di semua menu yang bisa Anda akses: karyawan, unit, kendaraan, kompetensi, kontrak, pembinaan, SHE, SMKP, dan lainnya. Beberapa kata dicocokkan sekaligus, misalnya "dt 1234" atau "agus mechanic". Enter membuka hasil, Esc menutup.</p>}
              {!!indeks.length && !!q.trim() && !daftar.length && <div className="no-results">Tidak ada hasil.</div>}
              {daftar.map((o, i) => {
                const kepala = i === 0 || daftar[i - 1].m !== o.m;
                return (
                  <React.Fragment key={`${o.m}-${o.x.row_index ?? i}`}>
                    {kepala && <div style={{ padding: '8px 10px 2px', fontSize: '.6875rem', fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{LABEL[o.m]}{hasil.lebih[o.m] ? ` • +${hasil.lebih[o.m]} hasil lain, persempit pencarian` : ''}</div>}
                    <button type="button" role="option" aria-selected={i + A === aktif} onClick={() => pilih(o)} onMouseEnter={() => setAktif(i + A)}
                      style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', textAlign: 'left', padding: '7px 10px', border: 0, borderRadius: 8, cursor: 'pointer', color: 'var(--text)', background: i + A === aktif ? 'var(--surface-2)' : 'transparent' }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: 'block' }}>{potong(o.judul, 60)}{o.resign && <small style={{ color: 'var(--alert)', marginLeft: 8 }}>Resign</small>}</strong>
                        <small style={{ color: 'var(--text-2)' }}>{o.m === 'Data_Karyawan' ? [o.idn, teks(val(o.d, 'Jabatan')), teks(val(o.d, ...DEPT))].filter(Boolean).join(' • ') : cuplikan(o)}</small>
                      </span>
                      <small style={{ color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{o.m === 'Data_Karyawan' ? 'Profil ›' : 'Buka ›'}</small>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
