import React, { useMemo, useState } from 'react';
import ColumnFilter, { urutNilai } from './ColumnFilter.jsx';

// Urutan dan filter ala Excel untuk tabel biasa: klik judul kolom untuk mengurutkan (naik, turun, kembali ke semula),
// tombol corong di judul untuk menyaring nilai. Dipakai oleh tabel-tabel yang barisnya sudah tersedia di memori.

/** Ambil teks yang tampil dari sebuah isi sel React (string, angka, elemen, atau susunan elemen). */
export function teksNode(n) {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(teksNode).filter(Boolean).join(' ');
  if (n.props) return teksNode(n.props.children);
  return '';
}

const angka = t => {
  const s = String(t).trim().replace(/%$/, '');
  return /^-?\d+([.,]\d+)?$/.test(s) ? parseFloat(s.replace(',', '.')) : null;
};

/** Perbandingan dua teks sel: kosong ('—') selalu terakhir, angka menurut angka, tanggal dd/mm/yyyy menurut tanggal, sisanya abjad. */
export function bandingTeks(a, b, dir = 1) {
  const ka = a === '—'; const kb = b === '—';
  if (ka || kb) return ka && kb ? 0 : ka ? 1 : -1; // kosong di bawah, apa pun arah urutannya
  const na = angka(a); const nb = angka(b);
  if (na !== null && nb !== null) return (na - nb) * dir;
  return urutNilai({ value: a }, { value: b }) * dir;
}

/** Inti penyaringan dan pengurutan (dipisah agar bisa diuji). cache[i][j] = teks sel baris i kolom j. */
export function susunTabel({ n, cache, urut, filter, nilai }) {
  const aktif = Object.keys(filter).filter(j => filter[j]?.length).map(j => [Number(j), new Set(filter[j])]);
  let idx = Array.from({ length: n }, (_, i) => i).filter(i => aktif.every(([j, st]) => st.has(cache[i][j])));
  if (urut) {
    const { j, dir } = urut;
    idx = [...idx].sort((x, y) => {
      const rx = nilai ? nilai(x, j) : undefined; const ry = nilai ? nilai(y, j) : undefined;
      if (rx !== undefined && ry !== undefined && rx !== null && ry !== null && rx !== '' && ry !== '') return (rx > ry ? 1 : rx < ry ? -1 : 0) * dir;
      return bandingTeks(cache[x][j], cache[y][j], dir);
    });
  }
  return idx;
}

export function pilihanKolom({ n, cache, filter, j }) {
  const lain = Object.keys(filter).filter(c => Number(c) !== j && filter[c]?.length).map(c => [Number(c), new Set(filter[c])]);
  const peta = new Map();
  for (let i = 0; i < n; i++) {
    if (!lain.every(([c, st]) => st.has(cache[i][c]))) continue;
    peta.set(cache[i][j], (peta.get(cache[i][j]) || 0) + 1);
  }
  return [...peta].map(([value, count]) => ({ value, count })).sort(urutNilai);
}

/**
 * head  : judul kolom (teks). Judul kosong = kolom aksi, tanpa urutan dan filter.
 * items : baris data (objek apa saja).
 * teks  : (item, j) => isi sel kolom j sebagai teks.
 * nilai : (item, j) => nilai mentah untuk mengurutkan (opsional; angka/tanggal yang lebih tepat dari teks).
 * tanpaFilter : indeks kolom yang tidak diberi filter (mis. nomor urut).
 */
export function useTabelPintar({ head, items, teks, nilai, tanpaFilter = [] }) {
  const [urut, setUrut] = useState(null);
  const [filter, setFilter] = useState({});
  const kunciHead = head.join('|');

  const cache = useMemo(
    () => items.map(it => head.map((_, j) => { const t = String(teks(it, j) ?? '').replace(/\s+/g, ' ').trim(); return t === '' ? '—' : t; })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, kunciHead]
  );

  const idx = useMemo(
    () => susunTabel({ n: items.length, cache, urut, filter, nilai: nilai ? (i, j) => nilai(items[i], j) : null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, cache, urut, filter]
  );
  const tampil = useMemo(() => idx.map(i => items[i]), [idx, items]);

  const klik = j => setUrut(cur => (!cur || cur.j !== j ? { j, dir: 1 } : cur.dir === 1 ? { j, dir: -1 } : null));
  const ubahFilter = (j, vals) => setFilter(cur => { const n = { ...cur }; if (vals.length) n[j] = vals; else delete n[j]; return n; });
  const aktifJ = Object.keys(filter);

  const th = (j, props = {}) => {
    const label = head[j];
    if (label === '' || label === null || label === undefined) return <th key={j} className={props.className} />;
    const dir = urut && urut.j === j ? urut.dir : 0;
    return (
      <th key={j} className={props.className} aria-sort={dir === 1 ? 'ascending' : dir === -1 ? 'descending' : undefined} style={props.style}>
        <span className="th-in">
          <button type="button" className="sortbtn" title="Klik untuk mengurutkan" onClick={() => klik(j)}>
            {label}<span className="sort-ic" aria-hidden="true">{dir === 1 ? ' ▲' : dir === -1 ? ' ▼' : <span style={{ opacity: .35 }}> ↕</span>}</span>
          </button>
          {!tanpaFilter.includes(j) && <ColumnFilter label={String(label)} getOptions={() => pilihanKolom({ n: items.length, cache, filter, j })} selected={filter[j] || []} onChange={vals => ubahFilter(j, vals)} />}
        </span>
      </th>
    );
  };

  const bar = aktifJ.length ? (
    <div className="cf-bar">
      <span>Filter aktif:</span>
      {aktifJ.map(j => (
        <span className="cf-chip" key={j}>
          <span>{head[j]}: {filter[j].map(v => (v === '—' ? '(Kosong)' : v)).join(', ')}</span>
          <button type="button" onClick={() => ubahFilter(Number(j), [])} aria-label={`Hapus filter ${head[j]}`}>×</button>
        </span>
      ))}
      <button type="button" className="cf-clear" onClick={() => setFilter({})}>Hapus semua filter</button>
    </div>
  ) : null;

  return { tampil, th, bar, adaFilter: aktifJ.length > 0, urut, setUrut, filter, setFilter };
}
