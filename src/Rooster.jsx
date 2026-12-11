import React, { useMemo, useRef, useState } from 'react';
import { useKolomTetap } from './kolomTetap.js';
import * as XLSX from 'xlsx';
import Icon from './Icon.jsx';
import { BULAN, buildLaporan } from './laporan.js';
import { FormModal, deleteRec, saveMany, saveRec } from './LaporanShe.jsx';
import { DEFAULT_CFG, KETERANGAN, cutiRanges, groupFrom, isoToUtc, simulate, utcToIso } from './rooster.js';
import { downloadRosterXlsx } from './roosterXlsx.js';
import './dashboard.css';

const MOD = 'Rooster';
const HARI = ['Mgg', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const BG = { S1: '#FFFF00', S1L: '#FFF59D', S2: '#A6A6A6', S2L: '#D9D9D9', S3: '#00B0F0', C: '#00FF00', IND: '#FFC7CE', OFF: '#FFC000' };
const GRUP_JABATAN = [['DT', 'Operator DT', /\bdt\b|dump ?truck/i], ['A2B', 'Operator A2B (Excavator, Dozer)', /a2b|excavator|dozer|doser/i], ['CHK', 'Checker', /checker/i], ['LAIN', 'Operator lain', /operator/i]];
const grupOf = j => (GRUP_JABATAN.find(([, , re]) => re.test(String(j || ''))) || [null])[0];
const nk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const utc = d => (d instanceof Date && !Number.isNaN(d.getTime()) ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : null);
const natural = (a, b) => String(a).localeCompare(String(b), 'id', { numeric: true });
const isoFromSerial = n => utcToIso(Math.round((n - 25569) * 86400000));
const anyIso = v => { if (typeof v === 'number') return isoFromSerial(v); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); if (m) return `${m[1]}-${m[2]}-${m[3]}`; const d = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(String(v || '')); return d ? `${d[3]}-${String(d[2]).padStart(2, '0')}-${String(d[1]).padStart(2, '0')}` : ''; };
const NAMA_BLN = BULAN;

/** Baca file rooster Excel (lembar roster per unit dan lembar CUTI) menjadi setting unit, shift acuan, dan rencana cuti. */
export function parseRoosterFile(wb) {
  const people = []; const plans = {}; let refIso = '';
  wb.SheetNames.forEach(name => {
    const grid = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
    const text = grid.slice(0, 12).flat().filter(x => typeof x === 'string').join(' ');
    const hCuti = grid.findIndex(r => r.some(c => /plan\s*awal\s*cuti/i.test(String(c || ''))));
    if (hCuti >= 0) {
      const hr = grid[hCuti]; const cN = hr.findIndex(c => /^nama/i.test(String(c || ''))); const cA = hr.findIndex(c => /awal/i.test(String(c || ''))); const cB = hr.findIndex(c => /akhir/i.test(String(c || ''))); const cI = hr.findIndex(c => /induksi/i.test(String(c || '')));
      grid.slice(hCuti + 1).forEach(r => { const n = r[cN]; const a = anyIso(r[cA]); const b = anyIso(r[cB]); if (n && a && b) (plans[nk(n)] ??= []).push({ a, b, i: anyIso(r[cI]) || utcToIso(isoToUtc(b) + 86400000) }); });
      return;
    }
    const hRow = grid.findIndex(r => r.some(c => /^nama$/i.test(String(c || '').trim())) && r.some(c => /^unit$/i.test(String(c || '').trim())));
    if (hRow < 0) return;
    const hr = grid[hRow]; const cN = hr.findIndex(c => /^nama$/i.test(String(c || '').trim())); const cU = hr.findIndex(c => /^unit$/i.test(String(c || '').trim()));
    const mt = /BULAN\s+([A-Z]+)\s+(\d{4})/i.exec(text);
    if (mt) { const mi = NAMA_BLN.findIndex(b => b.toUpperCase() === mt[1].toUpperCase()); if (mi >= 0) refIso = `${mt[2]}-${String(mi + 1).padStart(2, '0')}-01`; }
    let unit = '';
    for (let i = hRow + 1; i < grid.length; i += 1) {
      const r = grid[i]; const n = String(r[cN] || '').trim();
      if (!n) continue;
      if (/^(cuti lapangan|shift|total|date|off|keterangan|dibuat)/i.test(n)) break;
      if (r[cU]) unit = String(r[cU]).trim();
      const code = String(r[cU + 1] || '').trim().toUpperCase();
      people.push({ nama: n, unit, code });
    }
  });
  // kode C atau OFF pada hari pertama: shift diambil dari shift yang kosong di unit yang sama
  const byUnit = {}; people.forEach(p => { (byUnit[p.unit] ??= []).push(p); });
  people.forEach(p => {
    let s = ['S1', 'S2', 'S3'].indexOf(p.code.replace(/L$/, ''));
    if (s < 0 && !/spare/i.test(p.unit)) { const have = new Set(byUnit[p.unit].map(x => x.code)); const miss = ['S1', 'S2', 'S3'].filter(x => !have.has(x)); if (miss.length === 1) s = ['S1', 'S2', 'S3'].indexOf(miss[0]); }
    p.shift = s >= 0 ? `S${s + 1}` : '';
  });
  return { people, plans, refIso };
}

export default function Rooster({ data, loading, canWrite, onRefresh, onNotice }) {
  const refTabel = useRef(null);
  useKolomTetap(refTabel);
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [grp, setGrp] = useState('DT');
  const [unitF, setUnitF] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);

  const rows = useMemo(() => data.filter(x => x.module === MOD).map(x => ({ row_index: x.row_index, ...(x.data || {}) })), [data]);
  const cfg = useMemo(() => { const r = rows.find(x => x.Jenis === 'config') || {}; const n = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : d); return { min: n(r.Min, DEFAULT_CFG.min), kerja: n(r.Kerja, DEFAULT_CFG.kerja), cuti: n(r.Cuti, DEFAULT_CFG.cuti), ind: n(r.Ind, DEFAULT_CFG.ind), s1: n(r.S1, DEFAULT_CFG.s1), start: r.Start || DEFAULT_CFG.start, ref: r.Ref || '2026-12-01' }; }, [rows]);
  const recs = useMemo(() => new Map(rows.filter(x => x.Jenis === 'orang').map(x => [x.Key, x])), [rows]);

  const emps = useMemo(() => buildLaporan(data, year, month).aktif.filter(e => grupOf(e.jabatan)), [data, year, month]);
  const persons = useMemo(() => emps.map(e => {
    const key = nk(e.nama); const r = recs.get(key) || {};
    return { key, nama: e.nama, jabatan: e.jabatan, grp: grupOf(e.jabatan), unit: r.Unit || '', shift: r.Shift || '', ref: r.Ref || cfg.ref, skip: r.Skip === 'Tidak', plans: Array.isArray(r.Plans) ? r.Plans : [], rec: r, from: utc(e.masuk) };
  }), [emps, recs, cfg.ref]);
  const counts = useMemo(() => Object.fromEntries(GRUP_JABATAN.map(([k]) => [k, persons.filter(p => p.grp === k && !p.skip).length])), [persons]);
  const groups = GRUP_JABATAN.filter(([k]) => counts[k] > 0);
  const gActive = counts[grp] > 0 ? grp : (groups[0] || [])[0];
  const label = (GRUP_JABATAN.find(([k]) => k === gActive) || [0, 'Operator'])[1];

  const fromT = Date.UTC(year, month, 1); const toT = Date.UTC(year, month + 1, 0);
  const sim = useMemo(() => {
    const list = persons.filter(p => p.grp === gActive && !p.skip).sort((a, b) => (a.unit === 'SPARE') - (b.unit === 'SPARE') || natural(a.unit || '~', b.unit || '~') || a.nama.localeCompare(b.nama));
    const ppl = list.map((p, i) => ({
      key: p.key, g: p.shift ? groupFrom(['S1', 'S2', 'S3'].indexOf(p.shift), isoToUtc(p.ref) ?? fromT) : i % 3, from: p.from && p.from > fromT ? p.from : null, to: null,
      plans: p.plans.map(x => ({ a: isoToUtc(x.a), b: isoToUtc(x.b), i: isoToUtc(x.i) })).filter(x => Number.isFinite(x.a) && Number.isFinite(x.b))
    }));
    const res = simulate(ppl, cfg, fromT, toT, 120);
    return { list, res };
  }, [persons, gActive, cfg, fromT, toT]);

  const units = useMemo(() => {
    const m = new Map();
    sim.list.filter(p => (!unitF || (p.unit || 'Tanpa unit') === unitF) && (!q || nk(p.nama).includes(nk(q)))).forEach(p => { const u = p.unit || 'Tanpa unit'; if (!m.has(u)) m.set(u, []); m.get(u).push(p); });
    return [...m.entries()].sort(([a], [b]) => (a === 'Tanpa unit') - (b === 'Tanpa unit') || (a === 'SPARE') - (b === 'SPARE') || natural(a, b));
  }, [sim, unitF, q]);
  const unitNames = useMemo(() => [...new Set(sim.list.map(p => p.unit || 'Tanpa unit'))].sort(natural), [sim]);
  const nUnit = unitNames.filter(u => u !== 'SPARE' && u !== 'Tanpa unit').length;
  const { res } = sim;
  const belowDays = res.below.filter(Boolean).length;

  const run = async (fn, ok, label2 = 'Menyimpan...') => { setBusy(label2); try { await fn(); if (ok) onNotice?.(ok); await onRefresh?.(); return true; } catch (e) { onNotice?.(`Gagal: ${e.message}`); return false; } finally { setBusy(''); } };
  const nextIdx = () => Math.max(1000, ...rows.map(r => r.row_index)) + 1;
  const strip = r => { const { row_index, ...d } = r || {}; return d; };
  const savePerson = (p, f) => run(() => {
    const plans = p.plans.length ? [...p.plans] : [];
    if (f.A && f.B) { const np = { a: f.A, b: f.B, i: f.I || utcToIso(isoToUtc(f.B) + 86400000) }; if (plans.length) plans[plans.length - 1] = np; else plans.push(np); } else if (!f.A && !f.B && plans.length) plans.pop();
    return saveRec(MOD, p.rec.row_index || nextIdx(), { ...strip(p.rec), Jenis: 'orang', Key: p.key, Nama: p.nama, Unit: String(f.Unit || '').trim().toUpperCase(), Shift: f.Shift === 'Otomatis' ? '' : f.Shift, Ref: f.Ref || cfg.ref, Skip: f.Ikut === 'Tidak' ? 'Tidak' : '', Plans: plans });
  }, 'Pengaturan orang disimpan.');
  const saveCfg = f => run(() => saveRec(MOD, 1, { Jenis: 'config', Min: Number(f.Min), Kerja: Number(f.Kerja), Cuti: Number(f.Cuti), Ind: Number(f.Ind), S1: Number(f.S1), Start: f.Start, Ref: f.Ref }), 'Pengaturan rooster disimpan.');

  const importFile = async file => {
    try {
      const p = parseRoosterFile(XLSX.read(await file.arrayBuffer(), { type: 'array' }));
      if (!p.people.length && !Object.keys(p.plans).length) { onNotice?.('Tidak ada data rooster yang terbaca dari file ini.'); return; }
      const byKey = new Map(persons.map(x => [x.key, x])); const ref = p.refIso || cfg.ref;
      const out = []; const miss = []; let next = nextIdx(); const touched = new Set();
      const upsert = (key, patch) => { const pr = byKey.get(key); if (!pr) return false; const cur = out.find(o => o.data.Key === key); if (cur) { Object.assign(cur.data, patch); return true; } const row_index = pr.rec.row_index || next++; out.push({ row_index, data: { ...strip(pr.rec), Jenis: 'orang', Key: key, Nama: pr.nama, ...patch } }); return true; };
      p.people.forEach(x => { const key = nk(x.nama); touched.add(key); if (!upsert(key, { Unit: x.unit.toUpperCase(), Shift: x.shift, Ref: ref })) miss.push(x.nama); });
      Object.entries(p.plans).forEach(([key, list]) => { if (!upsert(key, { Plans: list })) { if (!touched.has(key)) miss.push(key); } });
      if (!window.confirm(`Impor setting rooster: ${p.people.length} orang (unit dan shift), ${Object.keys(p.plans).length} rencana cuti.\n${miss.length ? `${miss.length} nama tidak ditemukan di data karyawan aktif dan dilewati.\n` : ''}Lanjutkan?`)) return;
      await run(() => saveMany(MOD, out), `Setting rooster diimpor (${out.length} orang).${miss.length ? ` Tidak cocok: ${miss.slice(0, 6).join(', ')}${miss.length > 6 ? ', ...' : ''}` : ''}`, 'Mengimpor...');
    } catch (e) { onNotice?.(`Impor gagal: ${e.message}`); }
  };

  const unduh = async () => {
    setBusy('Membuat Excel...');
    try {
      const all = sim.list;
      const blocksAll = [...new Set(all.map(p => p.unit || 'Tanpa unit'))].sort((a, b) => (a === 'Tanpa unit') - (b === 'Tanpa unit') || (a === 'SPARE') - (b === 'SPARE') || natural(a, b))
        .map(u => ({ unit: u, rows: all.filter(p => (p.unit || 'Tanpa unit') === u).map(p => ({ nama: p.nama, codes: res.codes[p.key] })) }));
      const cuti = Object.entries(res.next).map(([key, v]) => ({ nama: (sim.list.find(p => p.key === key) || {}).nama || key, ...v })).sort((a, b) => a.a - b.a || a.nama.localeCompare(b.nama));
      await downloadRosterXlsx({ label, month, year, days: res.days, blocks: blocksAll, counts: res.counts, min: cfg.min, cuti, pembuat: 'SUPRIADI', jabatanPembuat: 'SHE Officer' });
    } catch (e) { onNotice?.(`Gagal membuat Excel: ${e.message}`); } finally { setBusy(''); }
  };

  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);
  const cellBox = { minWidth: 27, width: 27, height: 22, textAlign: 'center', fontSize: 10, padding: 0, border: '1px solid rgba(128,128,128,.35)', color: '#111' };
  const hd = (t, i) => { const d = new Date(res.days[i]).getUTCDay(); return <th key={i} style={{ ...cellBox, background: d === 5 ? 'rgba(255,192,0,.25)' : undefined, color: 'inherit', fontWeight: 600 }}><div style={{ fontSize: 9, opacity: .75 }}>{HARI[d]}</div>{new Date(t).getUTCDate()}</th>; };
  const dtxt = t => { const d = new Date(t); return `${d.getUTCDate()} ${NAMA_BLN[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
  let no = 0;

  return (
    <div className="page-content dash">
      <div className="dash-top">
        <div>
          <h1>Rooster</h1>
          <p className="subtle">Jadwal kerja operator dan checker per unit: S1, S2, S3 bergilir tiap minggu (Sabtu sampai Jumat), cuti per {cfg.kerja} hari kerja, minimal {cfg.min} orang per shift.</p>
        </div>
        <div className="dash-filters">
          <label>Bulan<select value={month} onChange={e => setMonth(Number(e.target.value))}>{NAMA_BLN.map((n, i) => <option key={n} value={i}>{n}</option>)}</select></label>
          <label>Tahun<select value={year} onChange={e => setYear(Number(e.target.value))}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
          <button type="button" className="btn primary" disabled={Boolean(busy) || !sim.list.length} onClick={unduh}><Icon name="download" size={15} /> Unduh Excel</button>
        </div>
      </div>

      <section className="panel tr-panel">
        <div className="lic-bar">
          <div className="seg-tabs" role="group" aria-label="Kelompok jabatan">
            {groups.map(([k, l]) => <button type="button" key={k} aria-pressed={gActive === k} onClick={() => { setGrp(k); setUnitF(''); }}>{l} ({counts[k]})</button>)}
          </div>
          <select className="dash-select" value={unitF} onChange={e => setUnitF(e.target.value)} aria-label="Unit"><option value="">Semua unit</option>{unitNames.map(u => <option key={u}>{u}</option>)}</select>
          <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama" aria-label="Cari nama" />
          {canWrite && <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn light mini" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}><Icon name="upload" size={13} /> Impor setting (Excel)</button>
            <button type="button" className="btn light mini" onClick={() => setModal({ type: 'cfg' })}>Pengaturan</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="sm-hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
          </span>}
        </div>
        <p className="lap-hint">{busy || (gActive ? `${label}: ${sim.list.length} orang, ${nUnit} unit. ${belowDays ? `Ada ${belowDays} hari dengan shift di bawah ${cfg.min} orang (ditandai merah).` : `Semua shift terpenuhi minimal ${cfg.min} orang.`}` : 'Belum ada operator atau checker aktif di data karyawan.')}</p>
        {canWrite && gActive && !unitNames.some(u => u !== 'Tanpa unit') && <div className="lap-note" style={{ margin: '8px 0' }}>Unit dan shift belum diatur. Klik <b>Impor setting (Excel)</b> dengan file rooster-mu (lembar roster per unit dan lembar CUTI), atau klik <b>Atur</b> pada tiap orang.</div>}

        {loading && !data.length ? <div className="loading-state"><div className="spinner" />Memuat data...</div> : !gActive ? null : (
          <div className="tr-scroll" ref={refTabel}>
            <table className="ttable" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr><th style={{ width: 30 }}>No</th><th style={{ minWidth: 170 }}>Nama</th><th>Unit</th>{res.days.map(hd)}<th>Cuti bulan ini</th>{canWrite && <th />}</tr>
              </thead>
              <tbody>
                {units.map(([unit, list]) => (
                  <React.Fragment key={unit}>
                    {list.map((p, pi) => {
                      no += 1; const cd = res.codes[p.key]; const nx = res.next[p.key];
                      return (
                        <tr key={p.key}>
                          <td>{no}</td><td><strong>{p.nama}</strong>{!p.shift && <small style={{ display: 'block', opacity: .6 }}>shift otomatis</small>}</td><td>{pi === 0 ? unit : ''}</td>
                          {cd.map((c, i) => <td key={i} style={{ ...cellBox, background: BG[c] || 'transparent' }} title={KETERANGAN[c] || ''}>{c}</td>)}
                          <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{cutiRanges(cd, res.days) || '—'}{nx && !cd.includes('C') ? <small style={{ display: 'block', opacity: .65 }}>berikutnya {dtxt(nx.a)}</small> : null}</td>
                          {canWrite && <td><button type="button" className="btn light mini" onClick={() => setModal({ type: 'orang', p })}><Icon name="edit" size={13} /> Atur</button></td>}
                        </tr>
                      );
                    })}
                    <tr><td colSpan={res.days.length + (canWrite ? 5 : 4)} style={{ height: 6, padding: 0 }} /></tr>
                  </React.Fragment>
                ))}
              </tbody>
              <tfoot>
                {[['Shift 1', 0], ['Shift 2', 1], ['Shift 3', 2]].map(([l, sh]) => (
                  <tr key={l}><th colSpan={3} style={{ textAlign: 'left' }}>{l} (minimal {cfg.min})</th>
                    {res.days.map((t, i) => { const v = res.counts[i][sh]; const fri3 = sh === 2 && new Date(t).getUTCDay() === 5; const low = !fri3 && v < cfg.min; return <td key={i} style={{ ...cellBox, background: low ? '#ffb3b3' : 'transparent', color: low ? '#7a0000' : 'inherit', fontWeight: low ? 700 : 400 }}>{v}</td>; })}<td /></tr>
                ))}
                <tr><th colSpan={3} style={{ textAlign: 'left' }}>Total hadir per hari</th>{res.days.map((_, i) => <td key={i} style={{ ...cellBox, color: 'inherit' }}>{res.counts[i].reduce((a, b) => a + b, 0)}</td>)}<td /></tr>
              </tfoot>
            </table>
          </div>
        )}
        {canWrite && persons.some(p => p.grp === gActive && p.skip) && (
          <div className="lap-note" style={{ marginTop: 10 }}><b>Tidak diikutkan di rooster:</b>
            {persons.filter(p => p.grp === gActive && p.skip).map(p => <span key={p.key} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', marginLeft: 10 }}>{p.nama}<button type="button" className="btn light mini" onClick={() => run(() => saveRec(MOD, p.rec.row_index, { ...strip(p.rec), Skip: '' }), `${p.nama} diikutkan kembali.`)}>Ikutkan</button></span>)}
          </div>
        )}
        <div className="lic-bar" style={{ flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {Object.keys(BG).map(k => <span key={k} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12 }}><i style={{ width: 16, height: 14, background: BG[k], border: '1px solid rgba(128,128,128,.5)', display: 'inline-block' }} />{k} = {KETERANGAN[k]}</span>)}
        </div>
        <p className="lap-hint">Pola: minggu pertama S1 (Sabtu sampai Kamis) dan S1L (Jumat), minggu kedua S2 dan S2L, minggu ketiga S3 dan OFF (Jumat), lalu ulang. Cuti {cfg.cuti} hari (C), lalu induksi (IND) {cfg.ind} hari, lanjut S1 {cfg.s1} hari, lalu kembali ke pola grupnya. Cuti otomatis dimulai hari Sabtu setelah {cfg.kerja} hari kerja dan ditunda bila shift akan kurang dari {cfg.min} orang (paling lama 2 minggu). Rencana cuti dari Excel diutamakan.</p>
      </section>

      {modal?.type === 'orang' && (() => {
        const p = modal.p; const last = p.plans[p.plans.length - 1] || {};
        return (
          <FormModal eyebrow="ROOSTER" title={`Atur ${p.nama}`} onClose={() => setModal(null)}
            fields={[{ key: 'Unit', label: 'Unit (isi SPARE bila cadangan)', wide: true }, { key: 'Shift', label: 'Shift pada tanggal acuan', type: 'select', options: ['Otomatis', 'S1', 'S2', 'S3'] }, { key: 'Ref', label: 'Tanggal acuan shift', type: 'date' },
              { key: 'A', label: 'Rencana cuti: awal', type: 'date' }, { key: 'B', label: 'Rencana cuti: akhir', type: 'date' }, { key: 'I', label: 'Rencana induksi', type: 'date' }, { key: 'Ikut', label: 'Ikut di rooster', type: 'select', options: ['Ya', 'Tidak'] }]}
            init={{ Unit: p.unit, Shift: p.shift || 'Otomatis', Ref: p.ref || cfg.ref, A: last.a || '', B: last.b || '', I: last.i || '', Ikut: 'Ya' }}
            onSave={async f => { if (await savePerson(p, f)) setModal(null); }}
            onDelete={p.rec.row_index ? async () => { if (window.confirm(`Hapus semua pengaturan rooster ${p.nama} (unit, shift, rencana cuti)?`)) { await run(() => deleteRec(MOD, p.rec.row_index), 'Pengaturan dihapus.'); setModal(null); } } : undefined} />
        );
      })()}
      {modal?.type === 'cfg' && (
        <FormModal eyebrow="ROOSTER" title="Pengaturan rooster" onClose={() => setModal(null)}
          fields={[{ key: 'Min', label: 'Minimal orang per shift', type: 'number' }, { key: 'Kerja', label: 'Hari kerja sebelum cuti', type: 'number' }, { key: 'Cuti', label: 'Lama cuti (hari)', type: 'number' }, { key: 'Ind', label: 'Hari induksi (IND)', type: 'number' }, { key: 'S1', label: 'Hari S1 setelah induksi', type: 'number' }, { key: 'Start', label: 'Mulai perhitungan', type: 'date' }, { key: 'Ref', label: 'Tanggal acuan shift (bawaan)', type: 'date' }]}
          init={{ Min: cfg.min, Kerja: cfg.kerja, Cuti: cfg.cuti, Ind: cfg.ind, S1: cfg.s1, Start: cfg.start, Ref: cfg.ref }}
          onSave={async f => { if (await saveCfg(f)) setModal(null); }} />
      )}
    </div>
  );
}
