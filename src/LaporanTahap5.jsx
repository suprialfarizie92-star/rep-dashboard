import React, { useMemo, useRef, useState } from 'react';
import { useKolomTetap } from './kolomTetap.js';
import * as XLSX from 'xlsx';
import { teksNode, useTabelPintar } from './TabelPintar.jsx';
import Icon from './Icon.jsx';
import { supabase } from './supabase';
import { BUCKET } from './she4.js';
import { BULAN, fd } from './laporan.js';
import { FormModal, deleteRec, saveMany, saveRec } from './LaporanShe.jsx';
import { uploadFotos, useFotoUrls } from './LaporanTahap4.jsx';
import { M5, STATUS_PICA, bmiOf, bmiTone, buildBMI, buildKK, buildKkp, buildOrg, orgIdx, buildPenyakit, buildPica, buildStruktur, join, list, parseBmi, parseKk, parseMom, pctN, personKey, KK_ID, BMI_ID } from './she5.js';
import { toIso } from './smkp.js';

const SB = { Open: 'amber', Continue: 'blue', Closed: 'green', Belum: 'gray' };
const dt = v => (toIso(v) ? fd(new Date(`${toIso(v)}T00:00:00`)) : (v ? String(v) : '—'));

const Tbl = ({ head, rows, empty, groups }) => {
  const items = useMemo(() => rows.map((r, i) => ({ r, i })), [rows]);
  const T = useTabelPintar({ head, items, teks: (it, j) => teksNode(it.r[j]), tanpaFilter: head.map((h, j) => (/^no$/i.test(String(h)) ? j : -1)).filter(j => j >= 0) });
  const refTabel = useRef(null);
  useKolomTetap(refTabel);
  return (
    <>
      {T.bar}
      <div className="tr-scroll" ref={refTabel}><table className="ttable"><thead><tr>{head.map((h, j) => T.th(j))}</tr></thead>
        <tbody>{T.tampil.map(it => <tr key={it.i}>{it.r.map((c, j) => <td key={j} className={/Problem|Action|Kronologis|Akibat|Catatan|Agenda|Lokasi|Departemen|Hasil|Obat/i.test(head[j]) ? 'lap-wrap' : undefined}>{c}</td>)}</tr>)}</tbody></table>
        {!T.tampil.length && <div className="no-results">{rows.length && T.adaFilter ? 'Tidak ada data yang cocok dengan filter ini.' : empty}</div>}</div>
    </>
  );
};
const EditBtn = ({ on, label = 'Ubah' }) => <button type="button" className="btn light mini" onClick={on}><Icon name="edit" size={13} /> {label}</button>;

/** Penyimpanan umum: setiap aksi menyimpan lalu memuat ulang data. */
function useRunner(onRefresh, onNotice) {
  const [busy, setBusy] = useState('');
  const run = async (fn, ok, label = 'Menyimpan...') => { setBusy(label); try { await fn(); if (ok) onNotice?.(ok); await onRefresh?.(); return true; } catch (e) { onNotice?.(`Gagal: ${e.message}`); return false; } finally { setBusy(''); } };
  return [busy, run];
}

function FotoStrip({ paths, urls, canWrite, onDelete, alt }) {
  return (
    <div className="keg-fotos">
      {paths.map(p => (
        <figure key={p} className="keg-foto">
          {urls[p] ? <a href={urls[p]} target="_blank" rel="noreferrer"><img src={urls[p]} alt={alt} loading="lazy" /></a> : <div className="keg-ph">Memuat...</div>}
          {canWrite && <button type="button" aria-label="Hapus foto" onClick={() => onDelete(p)}>×</button>}
        </figure>
      ))}
      {!paths.length && <div className="keg-ph">Belum ada foto</div>}
    </div>
  );
}

// ---------- PICA kebutuhan manpower (otomatis dari menu Database Manpower) ----------
export function PicaPanel({ data }) {
  const L = useMemo(() => buildPica(data), [data]);
  return (
    <section className="panel tr-panel">
      <h3 className="lap-title">PICA Kebutuhan Manpower</h3>
      <p className="lap-hint">Diambil otomatis dari menu Database Manpower (bagian Tindak lanjut / PICA). Untuk menambah atau mengubah, buka menu Database Manpower; tampilan di sini dan PowerPoint ikut berubah.</p>
      <Tbl head={['No', 'Problems / permasalahan', 'Corrective action / tindakan perbaikan', 'PIC', 'Due date', 'Status']}
        rows={L.map(x => [x.No, x.Problem, x.Action || '—', x.PIC || '—', dt(x['Due Date']), <span key="s" className="badge" data-tone={SB[x.Status] || 'gray'}>{x.Status || 'Open'}</span>])}
        empty="Belum ada PICA di menu Database Manpower." />
    </section>
  );
}

// ---------- Rekap penyakit (PAK dan KAPTK) ----------
const penFields = [
  { key: 'Nomor', label: 'Nomor urut kejadian' }, { key: 'Tanggal', label: 'Tanggal', type: 'date', required: true }, { key: 'Waktu', label: 'Waktu' }, { key: 'Lokasi', label: 'Lokasi' },
  { key: 'Pekerja', label: 'Departemen, jabatan, lama bekerja', wide: true }, { key: 'Kronologis', label: 'Kronologis kejadian', type: 'textarea', wide: true },
  { key: 'Akibat', label: 'Akibat kejadian', type: 'textarea', wide: true }, { key: 'Dilaporkan', label: 'Dilaporkan kepada KaIT / Kadis' }, { key: 'Catatan', label: 'Catatan', type: 'textarea', wide: true }
];
export function PenyakitTab({ data, year, month, canWrite, onRefresh, onNotice }) {
  const [jenis, setJenis] = useState('PAK'); const [modal, setModal] = useState(null); const [busy, run] = useRunner(onRefresh, onNotice);
  const M = useMemo(() => buildPenyakit(data, year, jenis, month), [data, year, jenis, month]);
  const all = (data || []).filter(r => r.module === M5.penyakit && Number(r.data?.Tahun) === year).map(r => r.row_index);
  const save = (f, row) => run(async () => {
    const d = new Date(`${f.Tanggal}T00:00:00`);
    await saveRec(M5.penyakit, row ? row.row_index : Math.max(year * 10000, ...all) + 1, { Tahun: year, Bulan: d.getMonth() + 1, Jenis: jenis, ...f });
    setModal(null);
  }, 'Catatan disimpan.');
  const del = row => window.confirm('Hapus catatan ini?') && run(() => deleteRec(M5.penyakit, row.row_index), 'Catatan dihapus.');
  const rows = []; let no = 0;
  M.forEach(({ m, items }) => {
    if (!items.length) { no += 1; rows.push([no, BULAN[m].slice(0, 3).toUpperCase(), 'NIHIL', '', '', '', '', '', '', '']); return; }
    items.forEach(x => { no += 1; rows.push([no, BULAN[m].slice(0, 3).toUpperCase(), x.Nomor || '—', `${dt(x.Tanggal)}${x.Waktu ? ` ${x.Waktu}` : ''}`, x.Lokasi || '—', x.Pekerja || '—', x.Kronologis || '—', x.Akibat || '—', x.Dilaporkan || '—', x.Catatan || '—', ...(canWrite ? [<span key="a" style={{ display: 'flex', gap: 6 }}><EditBtn on={() => setModal({ row: x })} /><button type="button" className="btn light mini" style={{ color: 'var(--alert)' }} onClick={() => del(x)}>Hapus</button></span>] : [])]); });
  });
  const head = ['No', 'Bulan', 'Nomor urut kejadian', 'Waktu / hari / tanggal', 'Lokasi', 'Departemen, jabatan, lama bekerja', 'Kronologis kejadian', 'Akibat kejadian', 'Dilaporkan ke KaIT / Kadis', 'Catatan', ...(canWrite ? [''] : [])];
  return (
    <section className="panel tr-panel">
      <div className="lic-bar">
        <div className="seg-tabs" role="group" aria-label="Jenis rekap"><button type="button" aria-pressed={jenis === 'PAK'} onClick={() => setJenis('PAK')}>Penyakit akibat kerja (PAK)</button><button type="button" aria-pressed={jenis === 'KAPTK'} onClick={() => setJenis('KAPTK')}>Kejadian akibat penyakit tenaga kerja (KAPTK)</button></div>
        {canWrite && <button type="button" className="btn primary mini" disabled={Boolean(busy)} style={{ marginLeft: 'auto' }} onClick={() => setModal({})}>+ Catat kejadian</button>}
      </div>
      <h3 className="lap-title">{jenis === 'PAK' ? 'Rekapitulasi Penyakit Akibat Kerja' : 'Rekapitulasi Kejadian Akibat Penyakit Tenaga Kerja'} {year}</h3>
      <p className="lap-hint">Dari Januari sampai {BULAN[month]}. Bulan tanpa catatan tampil NIHIL, seperti di formulir rekapitulasi.</p>
      <Tbl head={head} rows={rows} empty="" />
      {modal && <FormModal eyebrow={jenis} title={modal.row ? 'Ubah catatan' : 'Catat kejadian'} fields={penFields}
        init={modal.row ? Object.fromEntries(penFields.map(f => [f.key, f.key === 'Tanggal' ? toIso(modal.row.Tanggal) : modal.row[f.key] ?? ''])) : { Tanggal: toIso(new Date(year, month, 1)) }}
        onClose={() => setModal(null)} onSave={f => save(f, modal.row)} />}
    </section>
  );
}

// ---------- Meeting KKP + MOM ----------
const kkpFields = [
  { key: 'Tanggal', label: 'Hari, tanggal rapat', type: 'date', required: true }, { key: 'Tempat', label: 'Tempat' }, { key: 'Pimpinan', label: 'Pimpinan rapat' }, { key: 'Notulen', label: 'Notulen' },
  { key: 'Agenda', label: 'Agenda', type: 'textarea', wide: true }, { key: 'Peserta', label: 'Peserta', type: 'textarea', wide: true }
];
const momFields = [
  { key: 'Seksi', label: 'Bagian', type: 'select', options: ['Bulan lalu', 'Bulan ini'] }, { key: 'Problem', label: 'Problem / pembahasan', type: 'textarea', wide: true, required: true },
  { key: 'Action', label: 'Action', type: 'textarea', wide: true }, { key: 'PIC', label: 'PIC' }, { key: 'Issue Date', label: 'Issue date', type: 'date' }, { key: 'Due Date', label: 'Due date', type: 'date' },
  { key: 'Remark', label: 'Remark', type: 'select', options: STATUS_PICA }
];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export function KkpTab({ data, year, month, canWrite, onRefresh, onNotice }) {
  const K = useMemo(() => buildKkp(data, year, month), [data, year, month]);
  const urlsM = useFotoUrls(useMemo(() => [...K.fotos, ...K.absen], [K]));
  const [modal, setModal] = useState(null); const [busy, run] = useRunner(onRefresh, onNotice);
  const fm = useRef(null); const fa = useRef(null);
  const base = year * 10000 + (month + 1) * 100; const headIdx = base + 1;
  const raw = K.head ? (({ row_index, ...d }) => d)(K.head) : { Tahun: year, Bulan: month + 1 };
  const saveHead = f => run(async () => { await saveRec(M5.kkp, headIdx, { ...raw, Tahun: year, Bulan: month + 1, ...f }); setModal(null); }, 'Data meeting disimpan.');
  const nextIdx = () => Math.max(base + 10, ...K.lalu.map(x => x.row_index), ...K.ini.map(x => x.row_index)) + 1;
  const saveMom = (f, row) => run(async () => {
    const sek = f.Seksi || 'Bulan ini'; const no = row && row.Seksi === sek ? row.No : Math.max(0, ...(sek === 'Bulan lalu' ? K.lalu : K.ini).map(x => Number(x.No) || 0)) + 1;
    await saveRec(M5.mom, row ? row.row_index : nextIdx(), { Tahun: year, Bulan: month + 1, Seksi: sek, No: no, Problem: f.Problem, Action: f.Action || '', PIC: f.PIC || '', 'Issue Date': f['Issue Date'] || '', 'Due Date': f['Due Date'] || '', Remark: f.Remark || 'Open' });
    setModal(null);
  }, 'MOM disimpan.');
  const momRef = useRef(null);
  const importMom = async file => {
    try {
      const p = parseMom(XLSX, XLSX.read(await file.arrayBuffer(), { type: 'array' }));
      if (!p.length) { onNotice?.('Tidak ada poin MOM yang terbaca. Pastikan ada kolom Problem dan Action.'); return; }
      if (p.length > 85) { onNotice?.('Terlalu banyak poin (maksimal 85 per bulan).'); return; }
      const nL = p.filter(x => x.Seksi === 'Bulan lalu').length;
      if (!window.confirm(`Impor MOM ${BULAN[month]} ${year}: ${p.length} poin (${nL} bulan lalu, ${p.length - nL} bulan ini).\nPoin MOM bulan ini yang sudah ada akan diganti.`)) return;
      const cnt = { 'Bulan lalu': 0, 'Bulan ini': 0 };
      const recs = p.map((d, i) => { cnt[d.Seksi] += 1; return { row_index: base + 11 + i, data: { Tahun: year, Bulan: month + 1, No: cnt[d.Seksi], ...d } }; });
      await run(async () => {
        await saveMany(M5.mom, recs);
        const keep = new Set(recs.map(r => r.row_index));
        for (const r of [...K.lalu, ...K.ini]) if (!keep.has(r.row_index)) await deleteRec(M5.mom, r.row_index);
      }, `${p.length} poin MOM diimpor.`, 'Mengimpor MOM...');
    } catch (e) { onNotice?.(`Impor MOM gagal: ${e.message}`); }
  };
  const delMom = row => window.confirm('Hapus baris MOM ini?') && run(() => deleteRec(M5.mom, row.row_index), 'MOM dihapus.');
  const bawa = async () => {
    const py = month === 0 ? year - 1 : year; const pm = month === 0 ? 11 : month - 1;
    const prev = buildKkp(data, py, pm).ini;
    if (!prev.length) { onNotice?.(`Tidak ada MOM "Bulan ini" di ${BULAN[pm]} ${py} untuk dibawa.`); return; }
    if (!window.confirm(`Bawa ${prev.length} poin MOM dari ${BULAN[pm]} ${py} menjadi bagian "Bulan lalu"? Remark tetap sama dan bisa Anda ubah.`)) return;
    let idx = nextIdx() - 1; let no = Math.max(0, ...K.lalu.map(x => Number(x.No) || 0));
    run(() => saveMany(M5.mom, prev.map(p => { idx += 1; no += 1; return { row_index: idx, data: { Tahun: year, Bulan: month + 1, Seksi: 'Bulan lalu', No: no, Problem: p.Problem, Action: p.Action, PIC: p.PIC, 'Issue Date': p['Issue Date'] || '', 'Due Date': p['Due Date'] || '', Remark: p.Remark || 'Open' } }; })), 'MOM bulan lalu dibawa.');
  };
  const upload = async (files, field, prefix) => {
    if (!files.length) return;
    await run(async () => {
      const paths = await uploadFotos(files, `kkp/${year}/${String(month + 1).padStart(2, '0')}/${prefix}`, (i, n) => { /* progres ditampilkan lewat label busy */ void i; void n; });
      await saveRec(M5.kkp, headIdx, { ...raw, Tahun: year, Bulan: month + 1, [field]: join([...list(raw[field]), ...paths]) });
    }, `${files.length} foto ditambahkan.`, 'Mengunggah foto...');
  };
  const delFoto = (field, p) => window.confirm('Hapus foto ini?') && run(async () => { await supabase.storage.from(BUCKET).remove([p]); await saveRec(M5.kkp, headIdx, { ...raw, [field]: join(list(raw[field]).filter(x => x !== p)) }); }, 'Foto dihapus.');
  const tgl = K.head?.Tanggal ? new Date(`${toIso(K.head.Tanggal)}T00:00:00`) : null;
  const momTable = (title, items) => (
    <>
      <h4 className="keg-h">{title}</h4>
      <Tbl head={['No', 'Problem', 'Action', 'PIC', 'Issue date', 'Due date', 'Remark', ...(canWrite ? [''] : [])]}
        rows={items.map(x => [x.No, x.Problem, x.Action || '—', x.PIC || '—', dt(x['Issue Date']), dt(x['Due Date']), <span key="r" className="badge" data-tone={SB[x.Remark] || 'gray'}>{x.Remark || 'Open'}</span>, ...(canWrite ? [<span key="a" style={{ display: 'flex', gap: 6 }}><EditBtn on={() => setModal({ type: 'mom', row: x })} /><button type="button" className="btn light mini" style={{ color: 'var(--alert)' }} onClick={() => delMom(x)}>Hapus</button></span>] : [])])}
        empty="Belum ada poin." />
    </>
  );
  return (
    <section className="panel tr-panel">
      <div className="lic-bar">
        <h3 className="lap-title" style={{ margin: 0 }}>KKP Meeting Level II • {BULAN[month]} {year}</h3>
        {canWrite && <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={() => momRef.current?.click()}><Icon name="upload" size={13} /> Upload MOM (Excel)</button>
          <button type="button" className="btn light mini" onClick={() => setModal({ type: 'head' })}><Icon name="edit" size={13} /> Edit data meeting</button>
          <button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={bawa}>Bawa MOM dari bulan lalu</button>
          <button type="button" className="btn primary mini" onClick={() => setModal({ type: 'mom' })}>+ Tambah poin MOM</button></span>}
      </div>
      <input ref={momRef} type="file" accept=".xlsx,.xls,.csv" className="sm-hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importMom(f); }} />
      {busy && <p className="lap-hint"><b>{busy}</b></p>}
      {canWrite && !K.head && !K.ini.length && !K.lalu.length && <div className="lap-note" style={{ margin: '10px 0' }}>
        <b>Mulai dari sini:</b> klik <b>Upload MOM (Excel)</b> untuk memasukkan seluruh poin sekaligus (kolom: Problem, Action, PIC, Issue date, Due date, Remark; judul "Bulan lalu" / "Bulan ini" memisahkan bagian). Lalu isi <b>Edit data meeting</b> dan unggah foto. Setiap poin bisa diubah lewat tombol Ubah di barisnya.</div>}
      <div className="lap-note" style={{ margin: '10px 0' }}>
        <b>Komite Keselamatan Pertambangan (KKP)</b>{K.head ? '' : ' • Data meeting belum diisi.'}
        {K.head && <div style={{ marginTop: 4 }}>{tgl ? `${HARI[tgl.getDay()]}, ${fd(tgl)}` : '—'} • Tempat: {K.head.Tempat || '—'} • Pimpinan: {K.head.Pimpinan || '—'} • Notulen: {K.head.Notulen || '—'}{K.head.Agenda ? <div>Agenda: {K.head.Agenda}</div> : null}{K.head.Peserta ? <div>Peserta: {K.head.Peserta}</div> : null}</div>}
      </div>
      {momTable('Problem dari bulan lalu', K.lalu)}
      {momTable('Problem bulan ini', K.ini)}
      <h4 className="keg-h">Foto meeting</h4>
      <FotoStrip paths={K.fotos} urls={urlsM} canWrite={canWrite} alt="Foto meeting KKP" onDelete={p => delFoto('Foto Meeting', p)} />
      {canWrite && <div className="keg-act" style={{ marginTop: 8 }}><button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={() => fm.current?.click()}><Icon name="upload" size={13} /> Tambah foto meeting</button></div>}
      <h4 className="keg-h">Absensi (daftar hadir)</h4>
      <FotoStrip paths={K.absen} urls={urlsM} canWrite={canWrite} alt="Absensi meeting KKP" onDelete={p => delFoto('Foto Absensi', p)} />
      {canWrite && <div className="keg-act" style={{ marginTop: 8 }}><button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={() => fa.current?.click()}><Icon name="upload" size={13} /> Tambah foto absensi</button></div>}
      <input ref={fm} type="file" accept="image/*" multiple className="sm-hidden" onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; upload(f, 'Foto Meeting', 'meeting'); }} />
      <input ref={fa} type="file" accept="image/*" multiple className="sm-hidden" onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; upload(f, 'Foto Absensi', 'absensi'); }} />
      {modal?.type === 'head' && <FormModal eyebrow={`KKP ${BULAN[month].toUpperCase()} ${year}`} title="Data meeting" fields={kkpFields} init={Object.fromEntries(kkpFields.map(f => [f.key, f.key === 'Tanggal' ? toIso(K.head?.Tanggal) : K.head?.[f.key] ?? '']))} onClose={() => setModal(null)} onSave={saveHead} />}
      {modal?.type === 'mom' && <FormModal eyebrow={`MOM ${BULAN[month].toUpperCase()} ${year}`} title={modal.row ? 'Ubah poin MOM' : 'Tambah poin MOM'} fields={momFields}
        init={modal.row ? { Seksi: modal.row.Seksi || 'Bulan ini', Problem: modal.row.Problem, Action: modal.row.Action || '', PIC: modal.row.PIC || '', 'Issue Date': toIso(modal.row['Issue Date']), 'Due Date': toIso(modal.row['Due Date']), Remark: modal.row.Remark || 'Open' } : { Seksi: 'Bulan ini', Problem: '', Action: '', PIC: '', 'Issue Date': toIso(K.head?.Tanggal), 'Due Date': '', Remark: 'Open' }}
        onClose={() => setModal(null)} onSave={f => saveMom(f, modal.row)} />}
    </section>
  );
}

// ---------- Struktur organisasi (bagan yang bisa diedit + gambar unggahan sebagai alternatif) ----------
const ORG_CSS = `.org{overflow-x:auto;padding:8px 0 16px}.org ul{display:flex;justify-content:center;list-style:none;margin:0;padding:20px 0 0;position:relative}
.org>ul{padding-top:0}.org li{position:relative;padding:20px 6px 0;display:flex;flex-direction:column;align-items:center}
.org>ul>li{padding-top:0}
.org li::before,.org li::after{content:'';position:absolute;top:0;right:50%;width:50%;height:20px;border-top:1px solid #94a3b8}
.org li::after{right:auto;left:50%;border-left:1px solid #94a3b8}
.org>ul>li::before,.org>ul>li::after,.org li:only-child::before,.org li:only-child::after{display:none}
.org li:only-child{padding-top:20px}.org>ul>li:only-child{padding-top:0}
.org li:first-child::before,.org li:last-child::after{border:0 none}
.org li:last-child::before{border-right:1px solid #94a3b8;border-radius:0 6px 0 0}.org li:first-child::after{border-radius:6px 0 0 0}
.org ul ul::before{content:'';position:absolute;top:0;left:50%;height:20px;border-left:1px solid #94a3b8}
.org-box{min-width:120px;max-width:190px;padding:7px 10px;border-radius:8px;border:1px solid #2F5597;background:#F3F6FB;color:#111827;font-size:12px;line-height:1.3;display:flex;flex-direction:column;gap:2px}
.org-box[data-l="0"]{background:#1F3864;color:#fff}.org-box[data-l="1"]{background:#2F5597;color:#fff}.org-box span{font-size:11px;opacity:.9}`;
function OrgLi({ n, nodes, level }) {
  const kids = nodes.filter(x => x.parent === n.id);
  return (
    <li>
      <div className="org-box" data-l={Math.min(level, 2)}><b>{n.jabatan}</b>{n.nama && <span>{n.nama}</span>}</div>
      {kids.length > 0 && level < 12 && <ul>{kids.map(k => <OrgLi key={k.id} n={k} nodes={nodes} level={level + 1} />)}</ul>}
    </li>
  );
}
const orgLabel = n => `${n.jabatan || '(tanpa jabatan)'}${n.nama ? ` • ${n.nama}` : ''}`;
const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ORG_SAMPLE = () => { const r = newId(); const mk = (parent, jabatan) => ({ id: newId(), parent, jabatan, nama: '' }); return [{ id: r, parent: '', jabatan: 'Site Manager', nama: '' }, ...['Production', 'Engineering', 'SHE', 'HR & GA'].map(j => mk(r, j))]; };

export function StrukturTab({ data, year, month, canWrite, onRefresh, onNotice }) {
  const S = useMemo(() => buildStruktur(data, year, month), [data, year, month]);
  const org = useMemo(() => buildOrg(data, year, month), [data, year, month]);
  const nodes = org.nodes;
  const ids = new Set(nodes.map(n => n.id));
  const roots = nodes.filter(n => !ids.has(n.parent) || !n.parent);
  const nodesN = nodes.map(n => (ids.has(n.parent) ? n : { ...n, parent: '' }));
  const urls = useFotoUrls(useMemo(() => (S?.path ? [S.path] : []), [S]));
  const [busy, run] = useRunner(onRefresh, onNotice); const ref = useRef(null);
  const [modal, setModal] = useState(null);
  const upload = files => run(async () => {
    const [p] = await uploadFotos(files.slice(0, 1), `struktur/${year}/${String(month + 1).padStart(2, '0')}`);
    await saveRec(M5.lamp, year * 10000 + (month + 1) * 100 + 1, { Tahun: year, Bulan: month + 1, Jenis: 'struktur', Foto: p });
  }, 'Gambar struktur organisasi diperbarui.', 'Mengunggah...');
  const saveNodes = (next, ok) => run(() => saveRec(M5.lamp, orgIdx(year, month), { Tahun: year, Bulan: month + 1, Jenis: 'orgchart', Nodes: next }), ok);
  const kidsOf = id => nodesN.filter(x => x.parent === id);
  const descOf = id => kidsOf(id).flatMap(k => [k.id, ...descOf(k.id)]);
  const flat = []; const walk = (list, depth) => list.forEach(n => { flat.push({ n, depth }); walk(kidsOf(n.id), depth + 1); }); walk(roots.map(r => nodesN.find(x => x.id === r.id)), 0);
  const sibs = n => nodesN.filter(x => x.parent === n.parent);
  const move = (n, dir) => {
    const sb = sibs(n); const i = sb.findIndex(x => x.id === n.id); const j = i + dir; if (j < 0 || j >= sb.length) return;
    const arr = [...nodesN]; const a = arr.findIndex(x => x.id === n.id); const b = arr.findIndex(x => x.id === sb[j].id); [arr[a], arr[b]] = [arr[b], arr[a]];
    saveNodes(arr, 'Urutan diperbarui.');
  };
  const del = n => { const d = descOf(n.id); if (!window.confirm(`Hapus ${n.jabatan}${d.length ? ` beserta ${d.length} bawahannya` : ''} dari bagan?`)) return; const rm = new Set([n.id, ...d]); saveNodes(nodesN.filter(x => !rm.has(x.id)), 'Posisi dihapus.'); };
  const saveForm = async f => {
    const jab = String(f.Jabatan || '').trim(); const nm = String(f.Nama || '').trim();
    if (modal.node) {
      let parent = modal.node.parent;
      if (f.Atasan !== undefined) { const hit = (modal.opts || []).find(o => o.label === f.Atasan); parent = hit ? hit.id : ''; }
      return saveNodes(nodesN.map(x => (x.id === modal.node.id ? { ...x, jabatan: jab, nama: nm, parent } : x)), 'Posisi diperbarui.');
    }
    return saveNodes([...nodesN, { id: newId(), parent: modal.parent || '', jabatan: jab, nama: nm }], 'Posisi ditambahkan.');
  };
  const openEdit = n => {
    const banned = new Set([n.id, ...descOf(n.id)]); const seen = {};
    const opts = nodesN.filter(x => !banned.has(x.id)).map(x => { let label = orgLabel(x); seen[label] = (seen[label] || 0) + 1; if (seen[label] > 1) label += ` #${seen[label]}`; return { id: x.id, label }; });
    setModal({ node: n, opts });
  };
  const orgFields = modal?.node
    ? [{ key: 'Jabatan', label: 'Jabatan / posisi', required: true, wide: true }, { key: 'Nama', label: 'Nama (boleh kosong)', wide: true }, { key: 'Atasan', label: 'Atasan', type: 'select', options: ['(Paling atas)', ...(modal.opts || []).map(o => o.label)] }]
    : [{ key: 'Jabatan', label: 'Jabatan / posisi', required: true, wide: true }, { key: 'Nama', label: 'Nama (boleh kosong)', wide: true }];
  const orgInit = modal?.node ? { Jabatan: modal.node.jabatan || '', Nama: modal.node.nama || '', Atasan: (modal.opts || []).find(o => o.id === modal.node.parent)?.label || '(Paling atas)' } : { Jabatan: '', Nama: '' };
  const parentLabel = modal && !modal.node && modal.parent ? orgLabel(nodesN.find(x => x.id === modal.parent) || {}) : '';
  return (
    <section className="panel tr-panel">
      <style>{ORG_CSS}</style>
      <div className="lic-bar">
        <h3 className="lap-title" style={{ margin: 0 }}>Struktur Organisasi REP Site PAMA IMM</h3>
        {canWrite && <button type="button" className="btn primary mini" style={{ marginLeft: 'auto' }} onClick={() => setModal({ parent: '' })}>+ Tambah posisi paling atas</button>}
      </div>
      <p className="lap-hint">{busy || (nodes.length ? (org.own ? 'Bagan bulan ini.' : `Bagan diteruskan dari ${BULAN[org.from.m]} ${org.from.y}. Perubahan pertama akan menyimpannya untuk bulan ini.`) : 'Belum ada bagan. Tambah posisi satu per satu, atau mulai dari kerangka contoh lalu ubah sesuai kebutuhan.')} Bagan ini yang dipakai di slide PowerPoint.</p>
      {canWrite && !nodes.length && <button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={() => saveNodes(ORG_SAMPLE(), 'Kerangka contoh dibuat.')}>Isi kerangka contoh</button>}
      {nodesN.length > 0 && <div className="org"><ul>{roots.map(r => <OrgLi key={r.id} n={nodesN.find(x => x.id === r.id)} nodes={nodesN} level={0} />)}</ul></div>}
      {nodesN.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <h4 className="keg-h">Daftar posisi</h4>
          <div className="tr-scroll"><table className="ttable"><thead><tr><th>Jabatan / posisi</th><th>Nama</th>{canWrite && <th />}</tr></thead>
            <tbody>{flat.map(({ n, depth }) => (
              <tr key={n.id}>
                <td style={{ paddingLeft: 10 + depth * 22 }}>{depth > 0 ? '↳ ' : ''}<strong>{n.jabatan}</strong></td><td>{n.nama || '—'}</td>
                {canWrite && <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn light mini" title="Naikkan" onClick={() => move(n, -1)}>▲</button>
                  <button type="button" className="btn light mini" title="Turunkan" onClick={() => move(n, 1)}>▼</button>
                  <button type="button" className="btn light mini" onClick={() => setModal({ parent: n.id })}>+ Bawahan</button>
                  <button type="button" className="btn light mini" onClick={() => openEdit(n)}><Icon name="edit" size={13} /> Ubah</button>
                  <button type="button" className="btn light mini" style={{ color: 'var(--alert)' }} onClick={() => del(n)}>Hapus</button></span></td>}
              </tr>))}</tbody></table></div>
        </div>
      )}
      <h4 className="keg-h" style={{ marginTop: 18 }}>Alternatif: unggah gambar</h4>
      <div className="lic-bar">
        <p className="lap-hint" style={{ margin: 0 }}>{S ? `Gambar unggahan ${BULAN[Number(S.Bulan) - 1]} ${S.Tahun}. Di PowerPoint, gambar hanya dipakai bila bagan di atas kosong.` : 'Belum ada gambar. Tidak wajib bila bagan di atas sudah diisi.'}</p>
        {canWrite && <button type="button" className="btn light mini" style={{ marginLeft: 'auto' }} disabled={Boolean(busy)} onClick={() => ref.current?.click()}><Icon name="upload" size={13} /> {S ? 'Ganti gambar' : 'Unggah gambar'}</button>}
        <input ref={ref} type="file" accept="image/*" className="sm-hidden" onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) upload(f); }} />
      </div>
      {S?.path && urls[S.path] && <img src={urls[S.path]} alt="Struktur organisasi" style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid var(--line)', marginTop: 8 }} />}
      {modal && <FormModal eyebrow="STRUKTUR ORGANISASI" title={modal.node ? `Ubah ${modal.node.jabatan}` : parentLabel ? `Tambah bawahan: ${parentLabel}` : 'Tambah posisi'} fields={orgFields} init={orgInit}
        onClose={() => setModal(null)} onSave={async f => { if (await saveForm(f)) setModal(null); }} />}
    </section>
  );
}

// ---------- KK dan BMI (data kesehatan, akses terbatas) ----------
const Ringkas = ({ A, label }) => (
  <div className="tr-scroll" style={{ marginTop: 14 }}><table className="ttable"><thead><tr><th rowSpan={2}>No</th><th rowSpan={2}>{label}</th><th colSpan={3} className="num">Periode I</th><th colSpan={3} className="num">Periode II</th><th colSpan={3} className="num">MTD</th></tr>
    <tr>{['Plan', 'Actual', 'Achiev', 'Plan', 'Actual', 'Achiev', 'Plan', 'Actual', 'Achiev'].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody><tr><td>1</td><td><strong>{A.n}</strong></td><td>{A.n}</td><td>{A.p1}</td><td>{pctN(A.a1)}</td><td>{A.n}</td><td>{A.p2}</td><td>{pctN(A.a2)}</td><td>{A.n * 2}</td><td>{A.p1 + A.p2}</td><td>{pctN(A.mtd)}</td></tr></tbody></table></div>
);
function ImportBar({ onFile, canWrite, onAdd, children }) {
  const r = useRef(null);
  return (
    <div className="lic-bar">{children}{canWrite && <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" className="btn light mini" onClick={() => r.current?.click()}><Icon name="upload" size={13} /> Impor dari Excel</button>
      <button type="button" className="btn primary mini" onClick={onAdd}>+ Tambah orang</button>
      <input ref={r} type="file" accept=".xlsx,.xls" className="sm-hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></span>}</div>
  );
}
async function importer({ file, parse, label, A, module, year, month, run }) {
  const p = parse(XLSX, XLSX.read(await file.arrayBuffer(), { type: 'array' }));
  if (!p.length) throw new Error('Tidak ada baris yang terbaca. Pastikan ini file KK dan BMI.');
  if (p.length > 95) throw new Error('Terlalu banyak baris (maksimal 95 orang per bulan).');
  if (!window.confirm(`Impor ${label} ${BULAN[month]} ${year}: ${p.length} orang.\nData ${label} bulan ini yang sudah ada akan diganti. Orang yang belum ada di daftar tetap akan ditambahkan, sehingga muncul di bulan-bulan berikutnya.`)) return;
  const base = year * 10000 + (month + 1) * 100;
  await run(async () => {
    await saveMany(module, p.map((d, i) => ({ row_index: base + i + 1, data: { Tahun: year, Bulan: month + 1, ...d } })));
    const keep = new Set(p.map((_, i) => base + i + 1));
    for (const r of A.stored) if (!keep.has(r.row_index)) await deleteRec(module, r.row_index);
    const idk = module === M5.kk ? KK_ID : BMI_ID;
    const have = new Set(A.roster.map(personKey)); let next = Math.max(0, ...A.roster.map(r => r.row_index));
    // Daftar tetap ikut diperbarui dengan identitas dari file impor (hanya nilai yang terisi), supaya kolom baru seperti Umur dan TB/BB awal tidak kosong.
    const imp = new Map(p.map(d => [personKey(d), d]));
    const pick = (r, f) => { const v = imp.get(personKey(r))?.[f]; return v !== undefined && v !== null && v !== '' ? v : (r[f] ?? ''); };
    const baru = A.roster.map(r => ({ row_index: r.row_index, data: { Roster: 1, ...Object.fromEntries(idk.map(f => [f, pick(r, f)])) } }));
    p.forEach(d => { const k = personKey(d); if (k && !have.has(k)) { have.add(k); next += 1; baru.push({ row_index: next, data: { Roster: 1, ...Object.fromEntries((module === M5.kk ? KK_ID : BMI_ID).map(f => [f, d[f] ?? ''])) } }); } });
    if (baru.length) await saveMany(module, baru);
  }, `${label} ${BULAN[month]} ${year} diimpor.`, 'Mengimpor...');
}

/** Tambah / ubah / hapus orang pada daftar tetap KK atau BMI. */
function usePeopleOps({ module, idKeys, A, year, month, run }) {
  const base = year * 10000 + (month + 1) * 100;
  const save = (f, row) => run(async () => {
    const ident = Object.fromEntries(idKeys.map(k => [k, String(f[k] ?? '').trim()])); ident.Nama = ident.Nama.toUpperCase();
    ['Umur', 'TBAwal', 'BBAwal', 'BMIAwal', 'LPAwal'].forEach(k => { if (k in ident) ident[k] = ident[k] === '' ? '' : Number(String(ident[k]).replace(',', '.')); });
    // BMI awal otomatis dari TB dan BB awal (1 desimal, seperti di Excel) bila keduanya diisi.
    if ('TBAwal' in ident) { const b0 = bmiOf(ident.TBAwal, ident.BBAwal); if (b0 !== null) ident.BMIAwal = Math.round(b0 * 10) / 10; }
    const meas = Object.fromEntries(Object.entries(f).filter(([k]) => !idKeys.includes(k)).map(([k, v]) => [k, /( TB| BB| LP)$/.test(k) && v !== '' ? Number(String(v).replace(',', '.')) : v]));
    const persist = () => (A.carried ? saveMany(module, A.roster.map(r => ({ row_index: r.row_index, data: { Roster: 1, ...Object.fromEntries(idKeys.map(k => [k, r[k] ?? ''])) } }))) : null);
    await persist();
    let pid = row?.pid;
    if (!row) { const dup = A.roster.find(r => personKey(r) === personKey(ident)); if (dup) throw new Error(`${ident.Nama} sudah ada di daftar.`); }
    if (!row || pid) {
      pid = pid || Math.max(0, ...A.roster.map(r => r.row_index)) + 1;
      const old = A.roster.find(r => r.row_index === pid) || {};
      const { row_index, ...oldData } = old;
      await saveRec(module, pid, { ...oldData, Roster: 1, ...ident });
    }
    let idx = row?.rowIdx;
    if (!idx) { idx = Math.max(base, ...A.stored.map(r => r.row_index)) + 1; if (idx > base + 99) throw new Error('Terlalu banyak baris bulan ini (maksimal 99).'); }
    const prev = A.stored.find(r => r.row_index === idx) || {};
    const { row_index: _r, ...prevData } = prev;
    await saveRec(module, idx, { ...prevData, Tahun: year, Bulan: month + 1, No: row?.No ?? A.rows.length + 1, ...ident, ...meas });
  }, 'Data disimpan.');
  const del = row => window.confirm(`Hapus ${row.Nama} dari daftar?\n\nOrang ini tidak akan muncul lagi di bulan ini dan bulan-bulan berikutnya. Data bulan-bulan lalu tetap tersimpan.`)
    && run(async () => {
      if (A.carried) await saveMany(module, A.roster.filter(r => r.row_index !== row.pid).map(r => ({ row_index: r.row_index, data: { Roster: 1, ...Object.fromEntries(idKeys.map(k => [k, r[k] ?? ''])) } })));
      else if (row.pid) await deleteRec(module, row.pid);
      if (row.rowIdx) await deleteRec(module, row.rowIdx);
    }, `${row.Nama} dihapus dari daftar.`);
  const promote = () => {
    if (!A.only.length) return;
    if (!window.confirm(`Jadikan ${A.only.length} orang di bulan ini sebagai daftar tetap?\nMereka akan muncul setiap bulan sampai Anda hapus.`)) return;
    let next = Math.max(0, ...A.roster.map(r => r.row_index));
    run(() => saveMany(module, A.only.map(r => { next += 1; return { row_index: next, data: { Roster: 1, ...Object.fromEntries(idKeys.map(k => [k, r[k] ?? ''])) } }; })), 'Daftar tetap diperbarui.');
  };
  return { save, del, promote };
}
const PromoteBar = ({ A, canWrite, onPromote }) => (canWrite && A.only.length > 0 ? <div className="lap-note" style={{ margin: '10px 0' }}>{A.only.length} orang di bulan ini belum masuk daftar tetap, jadi tidak akan muncul di bulan berikutnya. <button type="button" className="btn light mini" style={{ marginLeft: 8 }} onClick={onPromote}>Jadikan daftar tetap</button></div> : null);
const RowBtns = ({ onEdit, onDel }) => <span style={{ display: 'flex', gap: 6 }}><EditBtn on={onEdit} /><button type="button" className="btn light mini" style={{ color: 'var(--alert)' }} onClick={onDel}>Hapus</button></span>;
const initOf = (fields, row, dateKeys) => Object.fromEntries(fields.map(f => [f.key, dateKeys.includes(f.key) ? toIso(row?.[f.key]) : row?.[f.key] ?? '']));
const stTone = v => (v === 'Rutin' ? 'green' : /^periode/i.test(v || '') ? 'blue' : v ? 'green' : 'gray');
const tbm = (a, b) => (a || b ? `${a || ''}${a && b ? ' / ' : ''}${b || ''}` : '—');

const kkFields = [
  { key: 'Nama', label: 'Nama karyawan', required: true }, { key: 'NRP', label: 'NRP' }, { key: 'NRPSAP', label: 'NRP SAP' }, { key: 'Usia', label: 'Usia', type: 'number' },
  { key: 'Jabatan', label: 'Jabatan' }, { key: 'Perusahaan', label: 'Perusahaan' },
  { key: 'P1 Tanggal', label: 'P1: tanggal kunjungan', type: 'date' }, { key: 'P1 Tempat', label: 'P1: tempat' }, { key: 'P1 Hasil', label: 'P1: hasil kunjungan', type: 'textarea', wide: true },
  { key: 'P1 Catatan', label: 'P1: catatan pengobatan', type: 'textarea', wide: true }, { key: 'P1 Obat', label: 'P1: konsumsi obat' },
  { key: 'P2 Tanggal', label: 'P2: tanggal kunjungan', type: 'date' }, { key: 'P2 Tempat', label: 'P2: tempat' }, { key: 'P2 Hasil', label: 'P2: hasil kunjungan', type: 'textarea', wide: true },
  { key: 'P2 Catatan', label: 'P2: catatan pengobatan', type: 'textarea', wide: true }, { key: 'P2 Obat', label: 'P2: konsumsi obat' }
];
const bmiFields = [
  { key: 'Nama', label: 'Nama karyawan', required: true }, { key: 'NRP', label: 'NRP' }, { key: 'Umur', label: 'Umur', type: 'number' }, { key: 'Jabatan', label: 'Jabatan' }, { key: 'Perusahaan', label: 'Perusahaan' },
  { key: 'TBAwal', label: 'TB awal (cm)', type: 'number' }, { key: 'BBAwal', label: 'BB awal (kg)', type: 'number' }, { key: 'LPAwal', label: 'LP awal (cm)', type: 'number' }, { key: 'BMIAwal', label: 'BMI awal (otomatis bila TB dan BB awal diisi)', type: 'number' },
  { key: 'W12 Tanggal', label: 'W1&2: tgl kontrol', type: 'date' }, { key: 'W12 Tempat', label: 'W1&2: tempat' }, { key: 'W12 TB', label: 'W1&2: TB (cm)', type: 'number' }, { key: 'W12 BB', label: 'W1&2: BB (kg)', type: 'number' }, { key: 'W12 LP', label: 'W1&2: LP (cm)', type: 'number' },
  { key: 'W34 Tanggal', label: 'W3&4: tgl kontrol', type: 'date' }, { key: 'W34 Tempat', label: 'W3&4: tempat' }, { key: 'W34 TB', label: 'W3&4: TB (cm)', type: 'number' }, { key: 'W34 BB', label: 'W3&4: BB (kg)', type: 'number' }, { key: 'W34 LP', label: 'W3&4: LP (cm)', type: 'number' }
];

export function KkTab({ emps, data, year, month, canWrite, onRefresh, onNotice }) {
  const A = useMemo(() => buildKK(data, year, month, emps), [data, year, month, emps]); const [busy, run] = useRunner(onRefresh, onNotice);
  const [modal, setModal] = useState(null);
  const ops = usePeopleOps({ module: M5.kk, idKeys: KK_ID, A, year, month, run });
  const onFile = f => importer({ file: f, parse: parseKk, label: 'KK', A, module: M5.kk, year, month, run }).catch(e => onNotice?.(`Impor gagal: ${e.message}`));
  return (
    <section className="panel tr-panel">
      <ImportBar onFile={onFile} canWrite={canWrite} onAdd={() => setModal({})}><h3 className="lap-title" style={{ margin: 0 }}>Monitoring Kontrol Kritis Kronis • {BULAN[month]} {year}</h3></ImportBar>
      <div className="lap-note" style={{ margin: '10px 0' }}>Data kesehatan karyawan: hanya untuk yang berwenang. Status otomatis: Periode 1 bila tanggal dan tempat P1 terisi, Periode 2 bila hanya P2 terisi, Rutin bila keduanya terisi. Orang yang ditambahkan muncul setiap bulan sampai dihapus. {busy}</div>
      <PromoteBar A={A} canWrite={canWrite} onPromote={ops.promote} />
      {A.carried && A.from && <div className="lap-note" style={{ margin: '10px 0' }}>Nama diteruskan dari {BULAN[A.from.m]} {A.from.y}. Isi hasil kontrol lewat tombol Ubah; daftar tetap tersimpan begitu Anda mengubah atau menambah orang.</div>}
      <Tbl head={['No', 'AMODI', 'NRP', 'Nama karyawan', 'Jabatan', 'Usia', 'P1: tanggal', 'P1: tempat', 'P1: hasil kunjungan', 'P1: catatan pengobatan', 'P1: konsumsi obat', 'P2: tanggal', 'P2: tempat', 'P2: hasil kunjungan', 'P2: catatan pengobatan', 'P2: konsumsi obat', 'Status', ...(canWrite ? [''] : [])]}
        rows={A.rows.map(x => [x.No, x.Amodi || '—', x.Nrp || '—', x.Nama, x.Jabatan, x.Usia, dt(x['P1 Tanggal']), x['P1 Tempat'] || '—', x['P1 Hasil'] || '—', x['P1 Catatan'] || '—', x['P1 Obat'] || '—', dt(x['P2 Tanggal']), x['P2 Tempat'] || '—', x['P2 Hasil'] || '—', x['P2 Catatan'] || '—', x['P2 Obat'] || '—', <span key="s" className="badge" data-tone={stTone(x.Status)}>{x.Status || '—'}</span>, ...(canWrite ? [<RowBtns key="a" onEdit={() => setModal({ row: x })} onDel={() => ops.del(x)} />] : [])])}
        empty={canWrite ? 'Belum ada orang. Klik "+ Tambah orang" atau "Impor dari Excel".' : 'Belum ada data KK.'} />
      {A.n > 0 && <Ringkas A={A} label="Jumlah karyawan kontrol KK" />}
      {modal && <FormModal eyebrow={`KK ${BULAN[month].toUpperCase()} ${year}`} title={modal.row ? `Ubah ${modal.row.Nama}` : 'Tambah orang'} fields={kkFields} init={initOf(kkFields, modal.row, ['P1 Tanggal', 'P2 Tanggal'])}
        onClose={() => setModal(null)} onSave={async f => { if (await ops.save(f, modal.row)) setModal(null); }} onDelete={modal.row ? () => { const r = modal.row; setModal(null); ops.del(r); } : undefined} />}
    </section>
  );
}
export function BmiTab({ emps, data, year, month, canWrite, onRefresh, onNotice }) {
  const A = useMemo(() => buildBMI(data, year, month, emps), [data, year, month, emps]); const [busy, run] = useRunner(onRefresh, onNotice);
  const [modal, setModal] = useState(null);
  const ops = usePeopleOps({ module: M5.bmi, idKeys: BMI_ID, A, year, month, run });
  const onFile = f => importer({ file: f, parse: parseBmi, label: 'BMI', A, module: M5.bmi, year, month, run }).catch(e => onNotice?.(`Impor gagal: ${e.message}`));
  const nm = v => { const x = Number(String(v ?? '').replace(',', '.')); return x > 0 ? x.toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '—'; };
  // Sel BMI diwarnai seperti di Excel: merah untuk BMI 30 ke atas, kuning untuk 25 sampai 29,9, tanpa warna bila di bawah 25.
  const bc = (v, d) => <td key={`b${d}`} data-tone={v !== null && bmiTone(v) !== 'green' ? bmiTone(v) : undefined}>{v === null ? '—' : v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })}</td>;
  const pr = (x, k) => [<td key="a">{dt(x[`${k} Tanggal`])}</td>, <td key="b">{x[`${k} Tempat`] || '—'}</td>, <td key="c">{nm(x[`${k} TB`])}</td>, <td key="d">{nm(x[`${k} BB`])}</td>, <td key="e">{nm(x[`${k} LP`])}</td>, bc(k === 'W12' ? x.bmi1 : x.bmi2, 2)];
  const idHead = ['No', 'NRP', 'Nama Karyawan', 'Umur', 'Jabatan', 'Perusahaan', 'TB (cm)', 'BB (Kg)', 'BMI', 'LP'];
  const subHead = ['Tgl Kontrol', 'Tempat', 'TB', 'BB', 'LP', 'BMI'];
  return (
    <section className="panel tr-panel">
      <ImportBar onFile={onFile} canWrite={canWrite} onAdd={() => setModal({})}><h3 className="lap-title" style={{ margin: 0 }}>Monitoring Kontrol BMI • {BULAN[month]} {year}</h3></ImportBar>
      <div className="lap-note" style={{ margin: '10px 0' }}>Data kesehatan karyawan: hanya untuk yang berwenang. BMI dihitung dari BB dibagi TB kuadrat (merah ≥ 30, kuning 25 sampai 29,9). Reduction = (BMI terakhir − BMI awal) ÷ BMI awal; merah bila BMI naik, hijau bila turun. Status otomatis: Periode 1 bila tanggal dan tempat W1&2 terisi, Periode 2 bila hanya W3&4 terisi, Rutin bila keduanya terisi. Orang yang ditambahkan muncul setiap bulan sampai dihapus. {busy}</div>
      <PromoteBar A={A} canWrite={canWrite} onPromote={ops.promote} />
      {A.carried && A.from && <div className="lap-note" style={{ margin: '10px 0' }}>Nama diteruskan dari {BULAN[A.from.m]} {A.from.y}. Isi hasil kontrol lewat tombol Ubah; daftar tetap tersimpan begitu Anda mengubah atau menambah orang.</div>}
      <div className="tr-scroll"><table className="ttable bmi-table">
        <thead>
          <tr>{idHead.map(h => <th key={h} rowSpan={3}>{h}</th>)}<th colSpan={14}>PERIODE {BULAN[month].toUpperCase()} {year}</th>{canWrite && <th rowSpan={3} />}</tr>
          <tr><th colSpan={6}>W 1 &amp; 2</th><th colSpan={6}>W 3 &amp; 4</th><th rowSpan={2}>Reduction</th><th rowSpan={2}>Status</th></tr>
          <tr>{[...subHead, ...subHead].map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>{A.rows.map(x => (
          <tr key={x.No}>
            <td>{x.No}</td><td>{x.Nrp || '—'}</td><td className="bmi-l">{x.Nama}</td><td>{nm(x.Umur)}</td><td className="bmi-l">{x.Jabatan || '—'}</td><td className="bmi-l">{x.Perusahaan || '—'}</td>
            <td>{nm(x.TBAwal)}</td><td>{nm(x.BBAwal)}</td>{bc(x.bmi0, 1)}<td>{nm(x.LPAwal)}</td>
            {pr(x, 'W12')}{pr(x, 'W34')}
            <td data-tone={x.reduction === null ? undefined : x.reduction > 0 ? 'red' : 'green'}>{x.reduction === null ? '—' : pctN(x.reduction)}</td>
            <td data-tone={stTone(x.Status) === 'gray' ? undefined : stTone(x.Status)}>{x.Status ? x.Status.toUpperCase() : '—'}</td>
            {canWrite && <td><RowBtns onEdit={() => setModal({ row: x })} onDel={() => ops.del(x)} /></td>}
          </tr>))}
        </tbody></table>
        {!A.rows.length && <div className="no-results">{canWrite ? 'Belum ada orang. Klik "+ Tambah orang" atau "Impor dari Excel".' : 'Belum ada data BMI.'}</div>}
      </div>
      {A.n > 0 && <Ringkas A={A} label="Jumlah karyawan kontrol BMI" />}
      {modal && <FormModal eyebrow={`BMI ${BULAN[month].toUpperCase()} ${year}`} title={modal.row ? `Ubah ${modal.row.Nama}` : 'Tambah orang'} fields={bmiFields} init={initOf(bmiFields, modal.row, ['W12 Tanggal', 'W34 Tanggal'])}
        onClose={() => setModal(null)} onSave={async f => { if (await ops.save(f, modal.row)) setModal(null); }} onDelete={modal.row ? () => { const r = modal.row; setModal(null); ops.del(r); } : undefined} />}
    </section>
  );
}
