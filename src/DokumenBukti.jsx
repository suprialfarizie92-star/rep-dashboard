import React, { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { saveRec, deleteRec } from './LaporanShe.jsx';
import { DOK_KATALOG, DOK_SUB, DOK_FOLDER, DOK_ELEMEN, DOK_ROOT } from './smkpDokKatalog.js';

export const MOD_DOK = 'Data_SMKPDok';
const ROMAWI = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const kunciOf = (e, s, g, n) => [e, s, g, n].join('|');
const ukuran = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const ekst = n => (n.split('.').pop() || '').toLowerCase();
const urlCari = n => `https://drive.google.com/drive/search?q=${encodeURIComponent(n)}`;
const urlRoot = `https://drive.google.com/drive/folders/${DOK_ROOT}`;
const urlFolder = e => `https://drive.google.com/drive/folders/${DOK_FOLDER[e]}`;
const urlAman = u => /^https:\/\/(drive|docs)\.google\.com\//i.test(String(u || '').trim());
const kodeSub = s => (s.match(/^[IVX]+(\.\d+)+/) || [''])[0];

export default function DokumenBukti({ data, canWrite, onRefresh, onNotice }) {
  const [el, setEl] = useState(0);
  const [q, setQ] = useState('');
  const [buka, setBuka] = useState({});
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => (data || []).filter(r => r.module === MOD_DOK), [data]);
  const ov = useMemo(() => new Map(rows.filter(r => r.data?.kunci).map(r => [r.data.kunci, r])), [rows]);
  const tambahan = useMemo(() => rows.filter(r => r.data?.tambah), [rows]);

  const semua = useMemo(() => {
    const a = DOK_KATALOG.map(([e, s, g, n, z]) => { const k = kunciOf(e, s, g, n); const o = ov.get(k); return { k, e, s, g, n, z, tautan: o?.data?.tautan || '', catatan: o?.data?.catatan || '', ov: o }; });
    tambahan.forEach(r => a.push({ k: `tambah:${r.row_index}`, e: Number(r.data.e), s: r.data.s || '', g: '', n: r.data.n || '(tanpa nama)', z: 0, tautan: r.data.tautan || '', catatan: r.data.catatan || '', baru: true, ov: r }));
    return a;
  }, [ov, tambahan]);

  const ringkas = useMemo(() => {
    const m = {};
    for (let e = 1; e <= 7; e++) {
      const subs = DOK_SUB[e] || [];
      const f = semua.filter(x => x.e === e);
      const terisi = new Set(f.map(x => x.s));
      m[e] = { file: f.length, sub: subs.length, subIsi: subs.filter(s => terisi.has(s)).length };
    }
    return m;
  }, [semua]);

  const ql = q.trim().toLowerCase();
  const tampil = semua.filter(x => (!el || x.e === el) && (!ql || `${x.n} ${x.s} ${x.g} ${x.catatan}`.toLowerCase().includes(ql)));
  const total = semua.length;

  const simpan = async f => {
    setBusy(true);
    try {
      const t = String(f.tautan || '').trim();
      if (t && !urlAman(t)) throw new Error('Tautan harus alamat Google Drive atau Google Docs (https://drive.google.com/...).');
      const x = edit;
      if (x.baru) await saveRec(MOD_DOK, x.ov.row_index, { ...x.ov.data, tautan: t, catatan: f.catatan.trim() });
      else {
        const ri = x.ov?.row_index ?? (Math.max(0, ...rows.map(r => r.row_index)) + 1);
        if (!t && !f.catatan.trim() && x.ov) await deleteRec(MOD_DOK, ri);
        else await saveRec(MOD_DOK, ri, { kunci: x.k, tautan: t, catatan: f.catatan.trim() });
      }
      setEdit(null); onNotice?.('Tautan dokumen disimpan.'); await onRefresh?.();
    } catch (e) { onNotice?.(`Gagal menyimpan: ${e.message}`); } finally { setBusy(false); }
  };
  const tambah = async f => {
    setBusy(true);
    try {
      const t = String(f.tautan || '').trim();
      if (!f.n.trim()) throw new Error('Nama dokumen wajib diisi.');
      if (t && !urlAman(t)) throw new Error('Tautan harus alamat Google Drive atau Google Docs.');
      const ri = Math.max(0, ...rows.map(r => r.row_index)) + 1;
      await saveRec(MOD_DOK, ri, { tambah: true, e: Number(f.e), s: f.s, n: f.n.trim(), tautan: t, catatan: f.catatan.trim() });
      setEdit(null); onNotice?.('Dokumen ditambahkan.'); await onRefresh?.();
    } catch (e) { onNotice?.(`Gagal menyimpan: ${e.message}`); } finally { setBusy(false); }
  };
  const hapusBaru = async x => {
    if (!window.confirm(`Hapus "${x.n}" dari daftar? (File di Drive tidak ikut terhapus)`)) return;
    try { await deleteRec(MOD_DOK, x.ov.row_index); onNotice?.('Dokumen dihapus dari daftar.'); await onRefresh?.(); } catch (e) { onNotice?.(`Gagal menghapus: ${e.message}`); }
  };

  const grup = useMemo(() => {
    const m = new Map();
    tampil.forEach(x => { const key = `${x.e}|${x.s}`; if (!m.has(key)) m.set(key, { e: x.e, s: x.s, f: [] }); m.get(key).f.push(x); });
    return [...m.values()].sort((a, b) => a.e - b.e || a.s.localeCompare(b.s, 'id', { numeric: true }));
  }, [tampil]);

  return (
    <section className="panel tr-panel dkb">
      <div className="dkb-head">
        <div>
          <h2 className="sm-panel-title">Perpustakaan Dokumen Bukti</h2>
          <p className="sm-sub">{total} dokumen di {Object.values(ringkas).reduce((a, b) => a + b.sub, 0)} sub-elemen. File asli tetap di Google Drive, di sini hanya daftar dan tautannya. Siapa yang bisa membuka file mengikuti pembagian akses folder Drive.</p>
        </div>
        {canWrite && <button type="button" className="btn light" onClick={() => setEdit({ tambahBaru: true, e: el || 1 })}><Icon name="plus" size={15} /> Tambah dokumen</button>}
      </div>

      <div className="dkb-el">
        <button type="button" aria-pressed={!el} onClick={() => setEl(0)}><b>Semua</b><span>{total} dok</span></button>
        {[1, 2, 3, 4, 5, 6, 7].map(e => { const r = ringkas[e]; const pen = r.sub ? Math.round(r.subIsi / r.sub * 100) : 0; return (
          <button type="button" key={e} aria-pressed={el === e} onClick={() => setEl(e)} title={DOK_ELEMEN[e]}>
            <b>Elemen {ROMAWI[e]}</b><span>{r.file} dok · {r.subIsi}/{r.sub} sub</span>
            <i className="dkb-bar"><u style={{ width: `${pen}%` }} /></i>
          </button>); })}
      </div>

      <div className="dkb-tools">
        <input type="search" placeholder="Cari nama dokumen, sub-elemen atau catatan..." value={q} onChange={e => setQ(e.target.value)} />
        <a className="btn light" href={urlRoot} target="_blank" rel="noopener noreferrer"><Icon name="folder" size={15} /> Folder SMKP di Drive</a>
        {el > 0 && <a className="btn light" href={urlFolder(el)} target="_blank" rel="noopener noreferrer"><Icon name="folder" size={15} /> Buka folder Elemen {ROMAWI[el]} di Drive</a>}
      </div>

      {!grup.length && <div className="no-results">Tidak ada dokumen yang cocok.</div>}
      {grup.map(g => { const key = `${g.e}|${g.s}`; const terbuka = ql ? true : !!buka[key]; return (
        <div className="dkb-grup" key={key}>
          <button type="button" className="dkb-gh" aria-expanded={terbuka} onClick={() => setBuka(b => ({ ...b, [key]: !terbuka }))}>
            <Icon name="chevron" size={14} /><span className="dkb-kode">{kodeSub(g.s) || `Elemen ${ROMAWI[g.e]}`}</span>
            <span className="dkb-nama">{g.s.replace(kodeSub(g.s), '').trim() || 'Dokumen elemen'}</span>
            <span className="dkb-n">{g.f.length}</span>
          </button>
          {terbuka && <ul className="dkb-list">{g.f.map(x => (
            <li key={x.k}>
              <span className={`dkb-ext e-${ekst(x.n)}`}>{ekst(x.n).slice(0, 4) || 'file'}</span>
              <div className="dkb-info">
                <strong title={x.n}>{x.n}</strong>
                <small>{x.g ? `${x.g} · ` : ''}{x.z ? ukuran(x.z) : 'tambahan'}{x.catatan ? ` · ${x.catatan}` : ''}</small>
              </div>
              <div className="dkb-aksi">
                {x.tautan && urlAman(x.tautan)
                  ? <a className="btn primary mini" href={x.tautan} target="_blank" rel="noopener noreferrer">Buka</a>
                  : <a className="btn light mini" href={urlCari(x.n)} target="_blank" rel="noopener noreferrer" title="Cari file ini di Google Drive">Cari di Drive</a>}
                {canWrite && <button type="button" className="icon-btn" title="Atur tautan" aria-label="Atur tautan" onClick={() => setEdit(x)}><Icon name="edit" size={15} /></button>}
                {canWrite && x.baru && <button type="button" className="icon-btn" title="Hapus dari daftar" aria-label="Hapus" onClick={() => hapusBaru(x)}><Icon name="trash" size={15} /></button>}
              </div>
            </li>))}</ul>}
        </div>); })}

      {edit && <Form x={edit} busy={busy} onClose={() => setEdit(null)} onSave={edit.tambahBaru ? tambah : simpan} />}
    </section>
  );
}

function Form({ x, busy, onClose, onSave }) {
  const baru = !!x.tambahBaru;
  const [f, setF] = useState({ e: x.e || 1, s: baru ? '' : x.s, n: baru ? '' : x.n, tautan: x.tautan || '', catatan: x.catatan || '' });
  const set = k => ev => setF(p => ({ ...p, [k]: ev.target.value }));
  return (
    <div className="modal-backdrop" onMouseDown={ev => { if (ev.target === ev.currentTarget) onClose(); }}>
      <form className="modal dkb-form" onSubmit={ev => { ev.preventDefault(); onSave(f); }}>
        <h3>{baru ? 'Tambah dokumen bukti' : 'Atur tautan dokumen'}</h3>
        {baru ? (
          <>
            <label>Elemen<select value={f.e} onChange={set('e')}>{[1, 2, 3, 4, 5, 6, 7].map(e => <option key={e} value={e}>Elemen {ROMAWI[e]}</option>)}</select></label>
            <label>Sub-elemen<select value={f.s} onChange={set('s')}><option value="">(tanpa sub-elemen)</option>{(DOK_SUB[f.e] || []).map(s => <option key={s} value={s}>{s}</option>)}</select></label>
            <label>Nama dokumen<input value={f.n} onChange={set('n')} required /></label>
          </>
        ) : <p className="sm-sub"><strong>{x.n}</strong><br />{x.s}</p>}
        <label>Tautan Google Drive<input value={f.tautan} onChange={set('tautan')} placeholder="https://drive.google.com/file/d/..." /></label>
        <small className="sm-sub">Di Drive: klik kanan file, Bagikan, Salin tautan. Pastikan file hanya dibagikan ke orang yang berwenang, bukan "siapa saja yang memiliki tautan".</small>
        <label>Catatan<input value={f.catatan} onChange={set('catatan')} placeholder="Mis. revisi, periode, tanggal terbit" /></label>
        <div className="modal-actions"><button type="button" className="btn light" onClick={onClose}>Batal</button><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button></div>
      </form>
    </div>
  );
}
