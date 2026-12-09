import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { DAY, toDate, today } from './utils.js';

// Dialog cepat ubah tanggal unit (DT, A2B/excavator, bulldozer) dan kendaraan (LV dan Bus).
// Nama kolom dicari dari data yang sudah ada, dan hanya kolom yang diubah yang ditulis ke database.

const CFG = {
  Data_Unit: {
    sub: 'Ubah tanggal komisioning. Masa berlaku otomatis 1 tahun setelahnya, tetap bisa diubah.',
    dates: [
      { id: 'kom', label: 'Komisioning', re: /komisioning|commissioning/i, def: 'Komisioning' },
      { id: 'ber', label: 'Masa berlaku', re: /masa\s*berlaku|berlaku|expired|habis/i, def: 'Masa Berlaku' }
    ],
    note: { label: 'Keterangan', re: /^(keterangan|ket)/i, def: 'Keterangan', ph: '' }
  },
  'Data_LV & Bus': {
    sub: 'Isi tanggal baru setelah perpanjangan. Status ikut berubah otomatis.',
    dates: [
      { id: 'pajak', label: 'Pajak', re: /pajak/i, def: 'Pajak' },
      { id: 'stnk', label: 'STNK', re: /stnk/i, def: 'STNK' },
      { id: 'kir', label: 'KIR', re: /kir/i, def: 'KIR' },
      { id: 'kom', label: 'Komisioning', re: /komisioning|commissioning/i, def: 'Komisioning (Masa Berlaku)' }
    ],
    note: { label: 'Catatan', re: /keterangan|catatan|^ket/i, def: 'Keterangan', ph: 'Contoh: sudah diperpanjang tgl ...' }
  }
};

const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plusYear = iso => { const d = toDate(iso); if (!d) return ''; const t = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()); return t.getMonth() !== d.getMonth() ? isoOf(new Date(d.getFullYear() + 1, d.getMonth() + 1, 0)) : isoOf(t); };
const toSerial = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY) + 25569; };
const fmt = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const saatIni = iso => {
  const d = toDate(iso);
  if (!d) return 'Belum ada tanggal';
  const left = Math.round((d - today()) / DAY);
  return `Saat ini: ${fmt(d)} (${left < 0 ? `Lewat ${-left} hari` : left === 0 ? 'Hari ini' : `${left} hari lagi`})`;
};

export default function UnitDates({ module, rowIndex, title, data, focus, onClose, onSaved }) {
  const cfg = CFG[module];
  const rec = useMemo(() => data.find(x => x.module === module && x.row_index === rowIndex), [data, module, rowIndex]);
  const keys = useMemo(() => {
    const s = new Set();
    data.filter(x => x.module === module).forEach(x => Object.keys(x.data || {}).forEach(k => s.add(k)));
    return [...s];
  }, [data, module]);
  const cols = useMemo(() => [...cfg.dates, { ...cfg.note, id: 'note' }].map(f => ({ ...f, key: keys.find(k => f.re.test(k)) || f.def })), [cfg, keys]);

  const init = useMemo(() => {
    const v = {};
    cols.forEach(f => {
      const raw = rec?.data?.[f.key];
      v[f.id] = f.id === 'note' ? String(raw ?? '') : (toDate(raw) ? isoOf(toDate(raw)) : '');
    });
    // Masa berlaku unit yang kosong di database dianggap 1 tahun dari komisioning (sama seperti tampilan tabel).
    if (module === 'Data_Unit' && !v.ber && v.kom) v.ber = plusYear(v.kom);
    return v;
  }, [cols, rec, module]);
  const [form, setForm] = useState(init);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const h = e => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [busy, onClose]);

  const set = (id, v) => setForm(cur => {
    const next = { ...cur, [id]: v };
    // Komisioning diubah: masa berlaku ikut 1 tahun, selama belum diubah manual.
    if (module === 'Data_Unit' && id === 'kom' && (!cur.ber || cur.ber === plusYear(cur.kom))) next.ber = plusYear(v);
    return next;
  });

  const save = async e => {
    e.preventDefault(); setErr('');
    const changed = cols.filter(f => form[f.id] !== init[f.id]);
    if (!changed.length) { onClose(); return; }
    setBusy(true);
    try {
      if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
      const q = await supabase.from('app_data').select('id,data').eq('module', module).eq('row_index', rowIndex).limit(1);
      if (q.error) throw q.error;
      if (!q.data?.length) throw new Error('Baris data tidak ditemukan.');
      const cur = q.data[0].data || {};
      const out = { ...cur };
      changed.forEach(f => {
        const v = form[f.id];
        if (f.id === 'note') out[f.key] = v.trim();
        else out[f.key] = !v ? '' : typeof cur[f.key] === 'number' ? toSerial(v) : v;
      });
      const r = await supabase.from('app_data').update({ data: out, updated_at: new Date().toISOString() }).eq('id', q.data[0].id).select('id');
      if (r.error) throw r.error;
      if (!r.data?.length) throw new Error('Perubahan tidak tersimpan. Akun ini mungkin tidak punya izin mengubah data ini.');
      onSaved(`${title} diperbarui.`);
    } catch (ex) { setErr(`Gagal menyimpan: ${ex.message || ex}`); setBusy(false); }
  };

  const dateFields = cols.filter(f => f.id !== 'note');
  const note = cols.find(f => f.id === 'note');
  return (
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="ud-modal" onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="ud-title">
        <h2 id="ud-title">{title}</h2>
        <p className="ud-sub">{cfg.sub}</p>
        <div className="ud-grid">
          {dateFields.map(f => (
            <label key={f.id} className="ud-field">{f.label}
              <input type="date" value={form[f.id] || ''} onChange={ev => set(f.id, ev.target.value)} autoFocus={f.id === focus || (!focus && f === dateFields[0])} disabled={busy} />
              <small>{saatIni(form[f.id])}</small>
            </label>
          ))}
        </div>
        <label className="ud-field ud-note">{note.label}
          <input type="text" value={form.note} placeholder={cfg.note.ph} onChange={ev => set('note', ev.target.value)} disabled={busy} />
        </label>
        {err && <div className="ud-err" role="alert">{err}</div>}
        <div className="ud-actions">
          <button type="button" className="ud-cancel" onClick={onClose} disabled={busy}>Batal</button>
          <button type="submit" className="ud-save" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan perubahan'}</button>
        </div>
      </form>
    </div>
  );
}
