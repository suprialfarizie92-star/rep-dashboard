import React, { useMemo } from 'react';
import { hitungPengingat, terapkanAck, useAck } from './pengingat.js';

// Kartu "Hari ini": hal yang perlu ditindak sekarang, tiap baris langsung membuka menunya.
export default function HariIni({ data, onOpen, pendaftarBaru = 0, absensiBelum = 0 }) {
  const { ack } = useAck();
  const hasil = useMemo(() => terapkanAck(hitungPengingat(data || [], 30), ack), [data, ack]);
  const baris = [];
  hasil.grup.forEach(g => { if (g.segera + g.lewat > 0) baris.push({ id: g.key, judul: g.judul, bad: g.lewat, warn: g.segera, ket: [g.lewat ? `${g.lewat} sudah lewat` : '', g.segera ? `${g.segera} habis ≤ 30 hari` : ''].filter(Boolean).join(' · '), menu: g.menu }); });
  if (pendaftarBaru > 0) baris.push({ id: 'pend', judul: 'Pendaftar baru', warn: pendaftarBaru, ket: `${pendaftarBaru} belum diproses`, menu: 'Pendaftaran' });
  if (absensiBelum > 0) baris.push({ id: 'abs', judul: 'Absensi kemarin', warn: absensiBelum, ket: `${absensiBelum} orang belum diisi`, menu: 'Absensi' });
  const tgl = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section className="panel hi-card" aria-label="Hari ini">
      <div className="hi-head"><strong>Hari ini</strong><span>{tgl}</span></div>
      {!baris.length
        ? <p className="hi-ok">✓ Tidak ada yang perlu ditindak hari ini.</p>
        : <ul className="hi-list">{baris.map(b => (
          <li key={b.id}><button type="button" onClick={() => onOpen(b.menu, null)}>
            <i className={b.bad ? 'bad' : 'warn'} /><span className="hi-t">{b.judul}</span><span className="hi-k">{b.ket}</span><span className="hi-go">Buka ›</span>
          </button></li>))}</ul>}
      <p className="hi-foot">Butir yang sudah ditandai ditangani lewat lonceng tidak dihitung di sini.</p>
    </section>
  );
}
