import React, { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase';

// Unggah foto karyawan massal. Nama file dicocokkan ke AMODI, NRP, NRPP, atau nama karyawan.
// Aturan simpan sama dengan form Input Data: bucket privat 'foto-karyawan', kolom Foto berisi nama file hasil unggahan.
const BUCKET = 'foto-karyawan';
const POLA = /^[A-Za-z0-9_-]+\.jpg$/;
const MAKS_FILE = 300;
const norm = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const dasar = nama => String(nama).replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)\s*$/, '');
const ambil = (d, ...ks) => { for (const k of ks) { const f = Object.keys(d || {}).find(x => String(x).trim().toLowerCase() === k.toLowerCase()); if (f !== undefined && String(d[f] ?? '').trim()) return String(d[f]).trim(); } return ''; };

const kecilkan = (file, maks = 800) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    const skala = Math.min(1, maks / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * skala)); c.height = Math.max(1, Math.round(img.height * skala));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => (b ? resolve(b) : reject(new Error('Gagal memproses foto.'))), 'image/jpeg', 0.85);
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Format foto tidak didukung')); };
  img.src = url;
});

export default function FotoMassal({ rows, onClose, onDone }) {
  const [items, setItems] = useState([]); // { file, url, status, row, info }
  const [ganti, setGanti] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [hasil, setHasil] = useState(null);
  const fileRef = useRef(null);

  const index = useMemo(() => {
    const ids = new Map(); const names = new Map();
    const tambah = (m, k, row) => { if (!k) return; const a = m.get(k) || []; if (!a.includes(row)) a.push(row); m.set(k, a); };
    rows.forEach(row => {
      const d = row.data || {};
      ['AMODI', 'NRP AMODI', 'NRP', 'NRPP'].forEach(k => tambah(ids, norm(ambil(d, k)), row));
      tambah(names, norm(ambil(d, 'Nama', 'Nama Karyawan')), row);
    });
    return { ids, names };
  }, [rows]);

  const cocokkan = (file, dipakai) => {
    if (!String(file.type || '').startsWith('image/')) return { status: 'bukan', info: 'Bukan file gambar' };
    if (file.size > 15 * 1024 * 1024) return { status: 'besar', info: 'Lebih dari 15 MB' };
    const k = norm(dasar(file.name));
    const kandidat = index.ids.get(k) || index.names.get(k) || [];
    if (!kandidat.length) return { status: 'tidak', info: 'Tidak ada karyawan yang cocok' };
    if (kandidat.length > 1) return { status: 'ambigu', info: `Cocok dengan ${kandidat.length} karyawan` };
    const row = kandidat[0];
    if (dipakai.has(row.id)) return { status: 'ganda', info: 'Karyawan ini sudah dipilih oleh file lain' };
    dipakai.add(row.id);
    const punya = ambil(row.data, 'Foto');
    return { status: punya ? 'ada' : 'ok', row, info: punya ? 'Sudah punya foto' : 'Siap diunggah' };
  };

  const pilih = e => {
    const files = [...(e.target.files || [])].slice(0, MAKS_FILE);
    e.target.value = '';
    items.forEach(i => URL.revokeObjectURL(i.url));
    const dipakai = new Set();
    setHasil(null);
    setItems(files.map(file => ({ file, url: URL.createObjectURL(file), ...cocokkan(file, dipakai) })));
  };
  useEffect(() => () => items.forEach(i => URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const akanDiunggah = items.filter(i => i.status === 'ok' || (ganti && i.status === 'ada'));
  const hitung = s => items.filter(i => i.status === s).length;
  const gagalCocok = items.filter(i => ['tidak', 'ambigu', 'ganda', 'bukan', 'besar'].includes(i.status)).length;

  const unggah = async () => {
    if (busy || !akanDiunggah.length) return;
    setBusy(true); setProg(0); setHasil(null);
    const berhasil = []; const gagal = [];
    let selesai = 0;
    const kerja = async it => {
      try {
        const blob = await kecilkan(it.file);
        const amodi = ambil(it.row.data, 'AMODI', 'NRP AMODI', 'NRP') || 'karyawan';
        const path = `${amodi.replace(/[^A-Za-z0-9_-]/g, '_')}-${Date.now()}${Math.floor(Math.random() * 1000)}.jpg`;
        const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
        if (up.error) throw up.error;
        // Ambil data terbaru lalu isi kolom Foto saja, supaya perubahan lain tidak tertimpa.
        const cur = await supabase.from('app_data').select('id,data').eq('id', it.row.id).limit(1);
        if (cur.error || !cur.data?.length) { await supabase.storage.from(BUCKET).remove([path]); throw new Error(cur.error?.message || 'Data karyawan tidak ditemukan'); }
        const lama = String(cur.data[0].data?.Foto ?? '').trim();
        const fotoKey = Object.keys(cur.data[0].data || {}).find(k => k.trim().toLowerCase() === 'foto') || 'Foto';
        const upd = await supabase.from('app_data').update({ data: { ...cur.data[0].data, [fotoKey]: path } }).eq('id', it.row.id).select('id');
        if (upd.error || !upd.data?.length) { await supabase.storage.from(BUCKET).remove([path]); throw new Error(upd.error?.message || 'Tidak punya izin mengubah data karyawan'); }
        if (lama && POLA.test(lama)) supabase.storage.from(BUCKET).remove([lama]).catch(() => {});
        berhasil.push(it.file.name);
      } catch (err) { gagal.push(`${it.file.name}: ${err.message || err}`); }
      selesai += 1; setProg(selesai);
    };
    const antre = [...akanDiunggah];
    await Promise.all(Array.from({ length: 3 }, async () => { while (antre.length) await kerja(antre.shift()); }));
    setBusy(false);
    setHasil({ berhasil: berhasil.length, gagal });
    setItems([]);
    onDone && onDone(berhasil.length);
  };

  const label = { ok: 'Siap', ada: 'Sudah ada foto', tidak: 'Tidak cocok', ambigu: 'Ambigu', ganda: 'Ganda', bukan: 'Bukan gambar', besar: 'Terlalu besar' };
  const warna = { ok: 'fm-ok', ada: 'fm-warn', tidak: 'fm-bad', ambigu: 'fm-bad', ganda: 'fm-bad', bukan: 'fm-bad', besar: 'fm-bad' };

  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <div className="record-modal fm-modal" role="dialog" aria-label="Unggah foto massal">
      <div className="modal-head"><div><div className="eyebrow muted">DATA KARYAWAN</div><h2>Unggah foto massal</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Tutup">×</button></div>
      <div className="fm-body">
        <p className="subtle">Pilih banyak foto sekaligus. Nama file harus berisi <strong>AMODI</strong>, <strong>NRP</strong>, <strong>NRPP</strong>, atau <strong>nama karyawan</strong>, misalnya <code>RYEP0048.jpg</code> atau <code>Catur Aprianto.jpg</code>. Foto otomatis dikecilkan. Maksimal {MAKS_FILE} file sekali unggah.</p>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pilih} />
        <div className="fm-actions">
          <button type="button" className="btn light" onClick={() => fileRef.current?.click()} disabled={busy}>{items.length ? 'Pilih ulang foto' : 'Pilih foto...'}</button>
          {items.length > 0 && <label className="fm-check"><input type="checkbox" checked={ganti} onChange={e => setGanti(e.target.checked)} disabled={busy} /> Ganti foto yang sudah ada ({hitung('ada')})</label>}
        </div>

        {hasil && <div className="fm-hasil" role="status">
          <strong>{hasil.berhasil} foto berhasil diunggah.</strong>
          {hasil.gagal.length > 0 && <><p>{hasil.gagal.length} gagal:</p><ul>{hasil.gagal.slice(0, 8).map(g => <li key={g}>{g}</li>)}{hasil.gagal.length > 8 && <li>dan {hasil.gagal.length - 8} lainnya</li>}</ul></>}
          <p className="subtle">Jika tabel belum berubah, tekan tombol muat ulang di pojok kanan atas.</p>
        </div>}

        {items.length > 0 && <>
          <p className="subtle"><strong>{hitung('ok')}</strong> siap{hitung('ada') ? `, ${hitung('ada')} sudah punya foto` : ''}{gagalCocok ? `, ${gagalCocok} tidak bisa dicocokkan` : ''}.</p>
          <div className="tr-scroll" style={{ maxHeight: 320 }}>
            <table className="ttable"><thead><tr><th>Foto</th><th>Nama file</th><th>Karyawan</th><th>Status</th></tr></thead>
              <tbody>{items.map((i, n) => <tr key={`${i.file.name}-${n}`}>
                <td><img src={i.url} alt="" width="34" height="34" style={{ objectFit: 'cover', borderRadius: 6 }} /></td>
                <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.file.name}</td>
                <td>{i.row ? `${ambil(i.row.data, 'Nama', 'Nama Karyawan')} (${ambil(i.row.data, 'AMODI', 'NRP AMODI', 'NRP')})` : '—'}</td>
                <td><span className={`fm-tag ${warna[i.status]}`} title={i.info}>{label[i.status]}</span></td></tr>)}</tbody></table>
          </div>
        </>}
      </div>
      <div className="modal-actions">
        {busy && <span className="subtle" style={{ marginRight: 'auto' }}>Mengunggah {prog} dari {akanDiunggah.length}...</span>}
        <button type="button" className="btn light" onClick={onClose} disabled={busy}>Tutup</button>
        <button type="button" className="btn primary" onClick={unggah} disabled={busy || !akanDiunggah.length}>{busy ? 'Mengunggah...' : `Unggah ${akanDiunggah.length} foto`}</button>
      </div>
    </div>
  </div>;
}
