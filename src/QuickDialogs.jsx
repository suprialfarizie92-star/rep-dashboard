import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { DAY, DEPT, norm, resignedChecker, toDate, today, val } from './utils.js';
import { groupsOf, idOf, isPlanned } from './training.js';

// Dialog cepat untuk halaman Kompetensi, Kontrak, Database Manpower (kebutuhan dan PICA), Training, dan Pembinaan.
// Nama kolom dicari dari data yang sudah ada; hanya kolom yang diubah yang ditulis ke database.

const pad = n => String(n).padStart(2, '0');
export const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toIso = v => { const d = toDate(v); return d ? isoOf(d) : ''; };
const serial = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY) + 25569; };
const wr = (old, iso) => (!iso ? '' : typeof old === 'number' ? serial(iso) : iso); // simpan dengan jenis yang sama seperti isi lama
const fd = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const saatIni = iso => {
  const d = toDate(iso);
  if (!d) return 'Belum ada tanggal';
  const left = Math.round((d - today()) / DAY);
  return `Saat ini: ${fd(d)} (${left < 0 ? `Lewat ${-left} hari` : left === 0 ? 'Hari ini' : `${left} hari lagi`})`;
};
export const addMonths = (iso, n) => {
  const d = toDate(iso); if (!d) return '';
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return isoOf(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
};
export const addDays = (iso, n) => { const d = toDate(iso); return d ? isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)) : ''; };

const keysOf = (data, module) => { const s = new Set(); data.filter(x => x.module === module).forEach(x => Object.keys(x.data || {}).forEach(k => s.add(k))); return [...s]; };
const colsOf = (data, module, spec) => { const keys = keysOf(data, module); return Object.fromEntries(Object.entries(spec).map(([id, [re, def]]) => [id, keys.find(k => re.test(k)) || def])); };
const recOf = (data, module, ri) => data.find(x => x.module === module && x.row_index === ri);

async function patchRow(module, ri, changes) {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const q = await supabase.from('app_data').select('id,data').eq('module', module).eq('row_index', ri).limit(1);
  if (q.error) throw q.error;
  if (!q.data?.length) throw new Error('Baris data tidak ditemukan.');
  const cur = q.data[0].data || {};
  const out = { ...cur };
  Object.entries(changes).forEach(([k, fn]) => { out[k] = typeof fn === 'function' ? fn(cur[k]) : fn; });
  const r = await supabase.from('app_data').update({ data: out, updated_at: new Date().toISOString() }).eq('id', q.data[0].id).select('id');
  if (r.error) throw r.error;
  if (!r.data?.length) throw new Error('Perubahan tidak tersimpan. Akun ini mungkin tidak punya izin mengubah data ini.');
}
async function insertRow(module, row) {
  const m = await supabase.from('app_data').select('row_index').eq('module', module).order('row_index', { ascending: false }).limit(1);
  if (m.error) throw m.error;
  const r = await supabase.from('app_data').insert({ module, row_index: (Number(m.data?.[0]?.row_index) || 0) + 1, data: row });
  if (r.error) throw r.error;
}

/** Pesan hijau singkat di atas halaman. */
export function useFlash() {
  const [msg, setMsg] = useState('');
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(''), 5000); return () => clearTimeout(t); }, [msg]);
  return [msg ? <div className="lic-done" role="status">{msg}</div> : null, setMsg];
}

export function Shell({ title, sub, onClose, onSubmit, busy, err, saveLabel = 'Simpan perubahan', wide, lebar, left, children, noSave }) {
  useEffect(() => { const h = e => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [busy, onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="ud-modal" style={wide || lebar ? { width: `min(100%, ${lebar || 880}px)` } : undefined} onSubmit={e => { e.preventDefault(); onSubmit && onSubmit(); }} role="dialog" aria-modal="true">
        <h2>{title}</h2>
        {sub && <p className="ud-sub">{sub}</p>}
        {children}
        {err && <div className="ud-err" role="alert">{err}</div>}
        <div className="ud-actions">
          {left}
          <span style={{ flex: 1 }} />
          <button type="button" className="ud-cancel" onClick={onClose} disabled={busy}>{noSave ? 'Tutup' : 'Batal'}</button>
          {!noSave && <button type="submit" className="ud-save" disabled={busy}>{busy ? 'Menyimpan...' : saveLabel}</button>}
        </div>
      </form>
    </div>
  );
}
export const Fld = ({ label, hint, wide, children }) => <label className={`ud-field${wide ? ' ud-wide' : ''}`}>{label}{children}{hint && <small>{hint}</small>}</label>;

/* ---------- Kompetensi ---------- */
export function KompetensiDialog({ it, data, kategori, onClose, onSaved }) {
  const C = useMemo(() => colsOf(data, 'Data_Kompetensi', { kat: [/^kategori/i, 'Kategori'], kom: [/^kompetensi/i, 'Kompetensi'], reg: [/registrasi/i, 'No. Registrasi'], exp: [/^expired/i, 'Expired'], ket: [/^keterangan/i, 'Keterangan'] }), [data]);
  const rec = recOf(data, 'Data_Kompetensi', it.ri);
  const init = useMemo(() => ({ kat: String(rec?.data?.[C.kat] ?? ''), kom: String(rec?.data?.[C.kom] ?? ''), reg: String(rec?.data?.[C.reg] ?? ''), exp: toIso(rec?.data?.[C.exp]), ket: String(rec?.data?.[C.ket] ?? '') }), [rec, C]);
  const [f, setF] = useState(init); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(c => ({ ...c, [k]: v }));
  const cats = [...new Set([...(kategori || []), init.kat].filter(Boolean))];
  const save = async () => {
    const ch = {}; Object.keys(f).forEach(k => { if (f[k] !== init[k]) ch[C[k]] = k === 'exp' ? old => wr(old, f.exp) : f[k].trim(); });
    if (!Object.keys(ch).length) { onClose(); return; }
    setBusy(true); setErr('');
    try { await patchRow('Data_Kompetensi', it.ri, ch); onSaved(`${it.kom || 'Kompetensi'} ${it.nama || ''} diperbarui.`); } catch (e) { setErr(`Gagal menyimpan: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Shell title={[it.kom, it.nama].filter(Boolean).join(' - ') || 'Kompetensi'} sub="Perbarui setelah sertifikat diperpanjang atau terbit. Status ikut berubah otomatis." onClose={onClose} onSubmit={save} busy={busy} err={err}>
      <div className="ud-grid">
        <Fld label="Kategori"><select value={f.kat} onChange={e => set('kat', e.target.value)} disabled={busy}>{!f.kat && <option value="" />}{cats.map(c => <option key={c}>{c}</option>)}</select></Fld>
        <Fld label="Kompetensi"><input value={f.kom} onChange={e => set('kom', e.target.value)} disabled={busy} /></Fld>
        <Fld label="No. registrasi" wide><input value={f.reg} onChange={e => set('reg', e.target.value)} disabled={busy} /></Fld>
        <Fld label="Expired" hint={saatIni(f.exp)}><input type="date" value={f.exp} onChange={e => set('exp', e.target.value)} autoFocus disabled={busy} /></Fld>
        <Fld label="Keterangan"><input value={f.ket} placeholder="Contoh: Plan POP Maret 2027" onChange={e => set('ket', e.target.value)} disabled={busy} /></Fld>
      </div>
    </Shell>
  );
}

/* ---------- Kontrak ---------- */
export const DURASI = [1, 2, 3, 6, 12, 24];
export function KontrakDialog({ x, data, onClose, onSaved }) {
  const C = useMemo(() => colsOf(data, 'Data_Karyawan', { awal: [/^awal\s*kontrak/i, 'Awal Kontrak'], akhir: [/^akhir\s*kontrak/i, 'Akhir Kontrak'] }), [data]);
  const rec = recOf(data, 'Data_Karyawan', x.ri);
  const akhirNow = x.akhir ? isoOf(x.akhir) : '';
  const awal0 = addDays(akhirNow, 1);
  const [jenis, setJenis] = useState('PKWT'); const [dur, setDur] = useState(3);
  const [awal, setAwal] = useState(awal0); const [akhir, setAkhir] = useState(addDays(addMonths(awal0, 3), -1));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const hitung = (a, d) => addDays(addMonths(a, d), -1);
  const save = async () => {
    if (jenis === 'PKWT') {
      if (!awal || !akhir) { setErr('Isi awal dan akhir kontrak baru.'); return; }
      if (toDate(akhir) <= toDate(awal)) { setErr('Akhir kontrak harus setelah awal kontrak.'); return; }
    }
    setBusy(true); setErr('');
    try {
      const cur = rec?.data || {};
      if (jenis === 'PKWT') await patchRow('Data_Karyawan', x.ri, { [C.awal]: old => wr(old, awal), [C.akhir]: old => wr(old, akhir) });
      else await patchRow('Data_Karyawan', x.ri, { [C.akhir]: 'PKWTT', [C.awal]: old => (old === undefined || old === null || old === '' ? 'PKWTT' : old) });
      // Catat juga di rekap kontrak (Data_Kontrak) bila sheet itu sudah punya data, supaya hitungan per bulan ikut.
      const KR = data.filter(r => r.module === 'Data_Kontrak');
      if (KR.length) {
        const kk = keysOf(data, 'Data_Kontrak'); const sample = KR[0].data || {};
        const put = (re, v) => { const k = kk.find(q => re.test(q)); return k ? [[k, v]] : []; };
        const awalK = kk.find(q => /awal\s*kontrak/i.test(q));
        const row = Object.fromEntries([
          ...put(/^(amodi)$/i, val(cur, 'AMODI') ?? ''), ...put(/^nrp$/i, val(cur, 'NRP') ?? ''), ...put(/^nama/i, x.nama ?? ''), ...put(/^jabatan/i, x.jab ?? ''), ...put(/^departemen|^department/i, x.dept ?? ''),
          ...(awalK ? [[awalK, jenis === 'PKWT' ? wr(sample[awalK], awal) : wr(sample[awalK], akhirNow)]] : []),
          ...put(/akhir\s*kontrak/i, jenis === 'PKWT' ? wr(sample[kk.find(q => /akhir\s*kontrak/i.test(q))], akhir) : 'PKWTT'),
          ...put(/^keterangan/i, jenis === 'PKWT' ? 'Perpanjangan' : 'PKWTT')
        ]);
        await insertRow('Data_Kontrak', row);
      }
      onSaved(jenis === 'PKWT' ? `Kontrak ${x.nama || x.id} diperpanjang sampai ${fd(toDate(akhir))}.` : `${x.nama || x.id} dijadikan karyawan tetap (PKWTT).`);
    } catch (e) { setErr(`Gagal menyimpan: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Shell title="Perpanjang kontrak" sub={<>{[x.nama, x.id, x.jab].filter(Boolean).join(' | ')}<br />Kontrak sekarang berakhir {x.akhir ? fd(x.akhir) : '—'}</>} onClose={onClose} onSubmit={save} busy={busy} err={err} saveLabel="Simpan">
      <fieldset className="ud-radios"><legend>Jenis perubahan</legend>
        <label><input type="radio" checked={jenis === 'PKWT'} onChange={() => setJenis('PKWT')} /> Perpanjang kontrak (PKWT)</label>
        <label><input type="radio" checked={jenis === 'PKWTT'} onChange={() => setJenis('PKWTT')} /> Jadikan tetap (PKWTT)</label>
      </fieldset>
      {jenis === 'PKWT' && (
        <div className="ud-grid">
          <Fld label="Awal kontrak baru"><input type="date" value={awal} onChange={e => { setAwal(e.target.value); setAkhir(hitung(e.target.value, dur)); }} disabled={busy} /></Fld>
          <Fld label="Durasi"><select value={dur} onChange={e => { const d = Number(e.target.value); setDur(d); setAkhir(hitung(awal, d)); }} disabled={busy}>{DURASI.map(d => <option key={d} value={d}>{d} bulan</option>)}</select></Fld>
          <Fld label="Akhir kontrak baru"><input type="date" value={akhir} onChange={e => setAkhir(e.target.value)} disabled={busy} /></Fld>
        </div>
      )}
      {jenis === 'PKWTT' && <p className="ud-sub" style={{ marginTop: 14 }}>Kolom Akhir Kontrak akan diisi "PKWTT" dan karyawan ini tidak muncul lagi di daftar kontrak segera berakhir.</p>}
    </Shell>
  );
}

/* ---------- Kontrak: perpanjang beberapa karyawan sekaligus ---------- */
export function KontrakMassalDialog({ daftar, data, onClose, onSaved }) {
  const C = useMemo(() => colsOf(data, 'Data_Karyawan', { awal: [/^awal\s*kontrak/i, 'Awal Kontrak'], akhir: [/^akhir\s*kontrak/i, 'Akhir Kontrak'] }), [data]);
  const [dur, setDur] = useState(6);
  const [pilih, setPilih] = useState(() => new Set(daftar.filter(x => x.ri !== undefined && x.akhir).map(x => x.ri)));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [maju, setMaju] = useState('');
  const calon = daftar.filter(x => x.ri !== undefined && x.akhir);
  const rencana = x => { const awal = addDays(isoOf(x.akhir), 1); return { awal, akhir: addDays(addMonths(awal, dur), -1) }; };
  const toggle = ri => setPilih(s => { const n = new Set(s); if (n.has(ri)) n.delete(ri); else n.add(ri); return n; });
  const save = async () => {
    const dipilih = calon.filter(x => pilih.has(x.ri));
    if (!dipilih.length) { setErr('Pilih minimal satu karyawan.'); return; }
    setBusy(true); setErr('');
    const KR = data.filter(r => r.module === 'Data_Kontrak');
    const kk = keysOf(data, 'Data_Kontrak'); const sample = KR[0]?.data || {};
    const awalK = kk.find(q => /awal\s*kontrak/i.test(q)); const akhirK = kk.find(q => /akhir\s*kontrak/i.test(q));
    let ok = 0;
    try {
      for (const x of dipilih) {
        setMaju(`${ok + 1} dari ${dipilih.length}: ${x.nama || x.id}`);
        const { awal, akhir } = rencana(x);
        const cur = recOf(data, 'Data_Karyawan', x.ri)?.data || {};
        await patchRow('Data_Karyawan', x.ri, { [C.awal]: old => wr(old, awal), [C.akhir]: old => wr(old, akhir) });
        if (KR.length) {
          const put = (re, v) => { const k = kk.find(q => re.test(q)); return k ? [[k, v]] : []; };
          const row = Object.fromEntries([
            ...put(/^(amodi)$/i, val(cur, 'AMODI') ?? ''), ...put(/^nrp$/i, val(cur, 'NRP') ?? ''), ...put(/^nama/i, x.nama ?? ''), ...put(/^jabatan/i, x.jab ?? ''), ...put(/^departemen|^department/i, x.dept ?? ''),
            ...(awalK ? [[awalK, wr(sample[awalK], awal)]] : []), ...(akhirK ? [[akhirK, wr(sample[akhirK], akhir)]] : []),
            ...put(/^keterangan/i, 'Perpanjangan')
          ]);
          await insertRow('Data_Kontrak', row);
        }
        ok += 1;
      }
      onSaved(`${ok} kontrak diperpanjang ${dur} bulan.`);
    } catch (e) {
      setErr(`Berhenti setelah ${ok} dari ${dipilih.length} karyawan: ${e.message || e}. Yang sudah tersimpan tidak dibatalkan, tutup lalu muat ulang data untuk melihat sisanya.`); setBusy(false);
    }
  };
  return (
    <Shell title="Perpanjang kontrak sekaligus" wide sub="Kontrak baru dimulai sehari setelah kontrak lama berakhir. Hilangkan centang untuk karyawan yang tidak diperpanjang." onClose={onClose} onSubmit={save} busy={busy} err={err} saveLabel={`Perpanjang ${pilih.size} orang`}>
      <div className="ud-grid">
        <Fld label="Durasi kontrak baru"><select value={dur} onChange={e => setDur(Number(e.target.value))} disabled={busy}>{DURASI.map(d => <option key={d} value={d}>{d} bulan</option>)}</select></Fld>
        <Fld label="Dipilih"><span>{pilih.size} dari {calon.length}</span></Fld>
        <span><button type="button" className="btn light mini" disabled={busy} onClick={() => setPilih(new Set(calon.map(x => x.ri)))}>Pilih semua</button> <button type="button" className="btn light mini" disabled={busy} onClick={() => setPilih(new Set())}>Kosongkan</button></span>
      </div>
      <div style={{ maxHeight: 320, overflow: 'auto', marginTop: 10 }}>
        <table className="ttable"><thead><tr><th /><th>Nama</th><th>Jabatan</th><th>Berakhir</th><th>Kontrak baru</th></tr></thead>
          <tbody>{calon.map(x => { const r = rencana(x); const on = pilih.has(x.ri); return (
            <tr key={x.ri} style={on ? undefined : { opacity: 0.5 }}>
              <td><input type="checkbox" checked={on} onChange={() => toggle(x.ri)} disabled={busy} aria-label={`Pilih ${x.nama || x.id}`} /></td>
              <td>{x.nama || '—'}<br /><small>{x.id}</small></td><td>{x.jab || '—'}</td><td>{fd(x.akhir)}</td><td>{fd(toDate(r.awal))} – {fd(toDate(r.akhir))}</td>
            </tr>); })}</tbody></table>
      </div>
      {busy && <p className="ud-sub">Menyimpan {maju}...</p>}
    </Shell>
  );
}

/* ---------- Database Manpower: kebutuhan per jabatan ---------- */
export function KebutuhanDialog({ jab, data, onClose, onSaved }) {
  const C = useMemo(() => colsOf(data, 'Data_Kebutuhan', { jab: [/jabatan|position|posisi/i, 'Jabatan'], plan: [/kebutuhan|plan|target|formasi/i, 'Plan'], akt: [/aktual|actual|eksisting|existing|terisi/i, 'Aktual'], dept: [/departemen|department|departement/i, 'Departemen'], shift: [/shift/i, 'Shift'] }), [data]);
  const recs = useMemo(() => data.filter(r => r.module === 'Data_Kebutuhan' && String(r.data?.[C.jab] ?? '') === String(jab)), [data, C, jab]);
  const init = useMemo(() => Object.fromEntries(recs.map(r => [r.row_index, { plan: String(r.data?.[C.plan] ?? ''), akt: String(r.data?.[C.akt] ?? '') }])), [recs, C]);
  const [f, setF] = useState(init); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (ri, k, v) => setF(c => ({ ...c, [ri]: { ...c[ri], [k]: v.replace(/[^\d.,]/g, '') } }));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      for (const r of recs) {
        const a = f[r.row_index]; const o = init[r.row_index]; const ch = {};
        if (a.plan !== o.plan) ch[C.plan] = a.plan === '' ? '' : Number(a.plan.replace(',', '.'));
        if (a.akt !== o.akt) ch[C.akt] = a.akt === '' ? '' : Number(a.akt.replace(',', '.'));
        if (Object.keys(ch).length) await patchRow('Data_Kebutuhan', r.row_index, ch);
      }
      onSaved(`Kebutuhan ${jab} diperbarui.`);
    } catch (e) { setErr(`Gagal menyimpan: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Shell title={String(jab)} sub="Perbarui plan atau aktual setelah ada pemenuhan. Kekurangan dihitung otomatis." onClose={onClose} onSubmit={save} busy={busy} err={err}>
      {recs.map(r => {
        const a = f[r.row_index] || {}; const p = Number(String(a.plan).replace(',', '.')) || 0; const k = Number(String(a.akt).replace(',', '.')) || 0;
        const lbl = [r.data?.[C.dept], r.data?.[C.shift] !== undefined && r.data?.[C.shift] !== '' ? `Shift ${r.data[C.shift]}` : ''].filter(Boolean).join(' · ');
        return (
          <div key={r.row_index} className="ud-grid" style={{ marginBottom: 12 }}>
            <Fld label={`Plan kebutuhan${lbl ? ` (${lbl})` : ''}`}><input inputMode="decimal" value={a.plan ?? ''} onChange={e => set(r.row_index, 'plan', e.target.value)} disabled={busy} /></Fld>
            <Fld label="Aktual" hint={p > k ? `Kurang ${p - k}` : 'Penuh'}><input inputMode="decimal" value={a.akt ?? ''} onChange={e => set(r.row_index, 'akt', e.target.value)} disabled={busy} /></Fld>
          </div>
        );
      })}
      {!recs.length && <p className="ud-sub">Baris kebutuhan untuk jabatan ini tidak ditemukan.</p>}
    </Shell>
  );
}

/* ---------- PICA ---------- */
const PICA_STATUS = ['Open', 'In Progress', 'Closed'];
export function PicaDialog({ p, data, onClose, onSaved }) {
  const C = useMemo(() => colsOf(data, 'Data_PICA', { title: [/temuan|masalah|isu|issue|gap|uraian|jabatan|posisi|item/i, 'Masalah'], desc: [/tindak|action|rencana|progress|keterangan|deskripsi/i, 'Tindakan'], pic: [/^pic/i, 'PIC'], target: [/target|due|deadline|selesai/i, 'Target Selesai'], status: [/^status$/i, 'Status'] }), [data]);
  const rec = recOf(data, 'Data_PICA', p.ri);
  const init = useMemo(() => ({ title: String(rec?.data?.[C.title] ?? ''), desc: String(rec?.data?.[C.desc] ?? ''), pic: String(rec?.data?.[C.pic] ?? ''), target: toIso(rec?.data?.[C.target]), status: String(rec?.data?.[C.status] ?? 'Open') }), [rec, C]);
  const [f, setF] = useState(init); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k, v) => setF(c => ({ ...c, [k]: v }));
  const opts = [...new Set([...PICA_STATUS, init.status].filter(Boolean))];
  const save = async () => {
    const ch = {}; Object.keys(f).forEach(k => { if (f[k] !== init[k]) ch[C[k]] = k === 'target' ? old => (!f.target ? '' : (typeof old === 'number' ? serial(f.target) : f.target)) : f[k].trim(); });
    if (!Object.keys(ch).length) { onClose(); return; }
    setBusy(true); setErr('');
    try { await patchRow('Data_PICA', p.ri, ch); onSaved('Tindak lanjut (PICA) diperbarui.'); } catch (e) { setErr(`Gagal menyimpan: ${e.message || e}`); setBusy(false); }
  };
  const hapus = async () => {
    if (!window.confirm('Hapus tindak lanjut ini? Data yang dihapus tidak bisa dikembalikan.')) return;
    setBusy(true); setErr('');
    try {
      const r = await supabase.from('app_data').delete().eq('module', 'Data_PICA').eq('row_index', p.ri).select('id');
      if (r.error) throw r.error;
      if (!r.data?.length) throw new Error('Tidak terhapus. Akun ini mungkin tidak punya izin.');
      onSaved('Tindak lanjut (PICA) dihapus.');
    } catch (e) { setErr(`Gagal menghapus: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Shell title="Ubah tindak lanjut (PICA)" sub="Perbarui tindakan, tanggal, atau ubah status ke Closed bila sudah selesai." onClose={onClose} onSubmit={save} busy={busy} err={err}
      left={<button type="button" className="ud-del" onClick={hapus} disabled={busy}>Hapus</button>}>
      <div className="ud-grid">
        <Fld label="Masalah" wide><textarea rows={3} value={f.title} onChange={e => set('title', e.target.value)} disabled={busy} /></Fld>
        <Fld label="Tindakan" wide><textarea rows={3} value={f.desc} onChange={e => set('desc', e.target.value)} disabled={busy} /></Fld>
        <Fld label="PIC"><input value={f.pic} onChange={e => set('pic', e.target.value)} disabled={busy} /></Fld>
        <Fld label="Target selesai"><input type="date" value={f.target} onChange={e => set('target', e.target.value)} disabled={busy} /></Fld>
        <Fld label="Status"><select value={f.status} onChange={e => set('status', e.target.value)} disabled={busy} autoFocus>{opts.map(o => <option key={o}>{o}</option>)}</select></Fld>
      </div>
    </Shell>
  );
}

/* ---------- Training baru ---------- */
export function TrainingBaruDialog({ data, onClose, onSaved }) {
  const gone = useMemo(() => resignedChecker(data), [data]);
  const people = useMemo(() => data.filter(x => x.module === 'TNA_Plan' && !gone(x.data || {})).map(x => ({ ri: x.row_index, id: String(val(x.data, 'AMODI', 'NRP') ?? ''), nama: String(val(x.data, 'NAMA', 'Nama') ?? ''), jab: String(val(x.data, 'Jabatan', 'JABATAN') ?? ''), dept: String(val(x.data, ...DEPT) ?? '') })).sort((a, b) => a.nama.localeCompare(b.nama)), [data, gone]);
  const kategori = useMemo(() => groupsOf(data).map(g => g[0]), [data]);
  const [nama, setNama] = useState(''); const [kat, setKat] = useState(''); const [q, setQ] = useState('');
  const [pick, setPick] = useState(() => new Set()); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const shown = people.filter(p => !q || norm([p.nama, p.id, p.jab, p.dept].join(' ')).includes(norm(q)));
  const flip = ri => setPick(s => { const n = new Set(s); if (n.has(ri)) n.delete(ri); else n.add(ri); return n; });
  const mass = on => setPick(s => { const n = new Set(s); shown.forEach(p => (on ? n.add(p.ri) : n.delete(p.ri))); return n; });
  // Tanda "dijadwalkan" mengikuti isi yang paling sering dipakai di TNA_Plan (selain tanggal); bawaan "1".
  const tanda = useMemo(() => {
    const c = new Map();
    data.filter(x => x.module === 'TNA_Plan').forEach(x => Object.entries(x.data || {}).forEach(([k, v]) => { if (isPlanned(v) && !toDate(v) && typeof v !== 'object' && String(v).length <= 3) c.set(v, (c.get(v) || 0) + 1); }));
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
  }, [data]);
  const save = async () => {
    const n = nama.trim(); const k = kat.trim();
    if (!n) { setErr('Nama training wajib diisi.'); return; }
    if (!k) { setErr('Kategori wajib diisi.'); return; }
    if (groupsOf(data).some(([, names]) => names.some(x => norm(x) === norm(n))) || keysOf(data, 'TNA_Plan').some(x => norm(x) === norm(n))) { setErr('Training dengan nama itu sudah ada.'); return; }
    if (!pick.size) { setErr('Centang minimal satu karyawan.'); return; }
    setBusy(true); setErr('');
    try {
      // Daftar training baru disimpan di TNA_Katalog supaya tampil di halaman Training.
      await insertRow('TNA_Katalog', { Nama: n, Kategori: k });
      const recs = [];
      data.filter(x => x.module === 'TNA_Plan').forEach(x => recs.push({ module: 'TNA_Plan', row_index: x.row_index, data: { ...(x.data || {}), [n]: pick.has(x.row_index) ? tanda : '' } }));
      data.filter(x => x.module === 'TNA_Realisasi').forEach(x => recs.push({ module: 'TNA_Realisasi', row_index: x.row_index, data: { ...(x.data || {}), [n]: '' } }));
      for (let i = 0; i < recs.length; i += 100) {
        const r = await supabase.from('app_data').upsert(recs.slice(i, i + 100), { onConflict: 'module,row_index' });
        if (r.error) throw r.error;
      }
      onSaved(`Training ${n} ditambahkan untuk ${pick.size} karyawan.`);
    } catch (e) { setErr(`Gagal menyimpan: ${e.message || e}`); setBusy(false); }
  };
  return (
    <Shell wide title="Tambah training baru" sub="Isi nama dan kategori, lalu centang karyawan yang harus mengikuti training ini. Training baru menjadi kolom baru di sheet TNA_Plan dan TNA_Realisasi." onClose={onClose} onSubmit={save} busy={busy} err={err} saveLabel="Simpan">
      <div className="ud-grid">
        <Fld label={<>Nama training <b className="ud-req">*</b></>}><input value={nama} onChange={e => setNama(e.target.value)} autoFocus disabled={busy} /></Fld>
        <Fld label={<>Kategori <b className="ud-req">*</b></>}><input list="ud-kat" value={kat} placeholder="Pilih atau ketik kategori" onChange={e => setKat(e.target.value)} disabled={busy} /><datalist id="ud-kat">{kategori.map(c => <option key={c} value={c} />)}</datalist></Fld>
      </div>
      <div className="ud-tools">
        <input className="ud-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama, AMODI, atau jabatan" />
        <button type="button" className="ud-mini" onClick={() => mass(true)} disabled={busy}>Centang yang tampil</button>
        <button type="button" className="ud-mini" onClick={() => mass(false)} disabled={busy}>Kosongkan yang tampil</button>
        <span className="ud-count">{pick.size} karyawan dipilih</span>
      </div>
      <div className="ud-list" role="group" aria-label="Karyawan">
        {shown.map(p => (
          <label key={p.ri} className="ud-person"><input type="checkbox" checked={pick.has(p.ri)} onChange={() => flip(p.ri)} disabled={busy} /><span><b>{p.nama || '—'}</b><small>{[p.id, p.jab, p.dept].filter(Boolean).join(' | ')}</small></span></label>
        ))}
        {!shown.length && <div className="no-results">{people.length ? 'Tidak ada karyawan yang cocok.' : 'Belum ada data TNA_Plan.'}</div>}
      </div>
    </Shell>
  );
}

/* ---------- Pembinaan: riwayat karyawan ---------- */
export function RiwayatDialog({ who, cases, onClose, fmtN }) {
  return (
    <Shell wide noSave title={who.nama || who.id || 'Karyawan'} sub={`${[who.id, who.jab, who.dept].filter(Boolean).join(' | ')} | ${cases.length} kasus tercatat`} onClose={onClose}>
      <div className="tr-scroll" style={{ maxHeight: '55vh' }}>
        <table className="ttable">
          <thead><tr><th>Tanggal</th><th>Jenis</th><th>Pelanggaran</th><th>Status</th></tr></thead>
          <tbody>{cases.map(c => (
            <tr key={c.k}>
              <td>{c.d ? fd(c.d) : '—'}</td>
              <td><span className="badge" data-tone={c.sp ? 'amber' : 'gray'}>{c.jenis}</span></td>
              <td style={{ whiteSpace: 'normal', minWidth: 240 }}>{c.desk || '—'}</td>
              <td><span className="badge" data-tone={c.aktif ? 'amber' : 'gray'}>{c.aktif ? `Aktif${c.sisa !== null ? `, sisa ${fmtN(c.sisa)} hari` : ''}` : String(c.stText || 'Selesai')}</span></td>
            </tr>))}</tbody>
        </table>
      </div>
    </Shell>
  );
}
