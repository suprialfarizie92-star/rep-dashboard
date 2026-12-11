import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import Icon from './Icon.jsx';
import { FormModal, saveMany, saveRec } from './LaporanShe.jsx';
import { useTabelPintar } from './TabelPintar.jsx';
import { licenseDocs, norm } from './utils.js';
import { JENIS, MOD_DOKUMEN, bacaImpor, barisBerikut, karyawanAktif, kekuranganDokumen, kunciDokumen, petaDokumen, tahunMcu, tautanAman, terapkanTautan } from './dokumen.js';
import './dashboard.css';

const HEAD = ['Nama', 'Jabatan', 'Departemen', 'Status', 'Berkas'];
const HEAD_KEL = ['Nama', 'Jabatan', 'Departemen', 'Kurang', 'Dokumen yang belum ada'];
const HEAD_LISENSI = ['Nama', 'Jabatan', 'Departemen', 'Berlaku s.d.', 'Status', 'Berkas'];
const LISENSI = ['Authority', 'HighRisk', 'Simper', 'Simpol', 'Escorting', 'PowerTools'];
const tgl = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const hariIni = () => { const d = new Date(Date.now() - 12 * 3600 * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function DokumenKaryawan({ data, loading, canWrite, onRefresh }) {
  const [jenis, setJenis] = useState('MCU');
  const now = new Date().getFullYear();
  const [tahun, setTahun] = useState(now);
  const [tahunBaru, setTahunBaru] = useState([]);
  const [q, setQ] = useState('');
  const [pilih, setPilih] = useState(null); // karyawan yang tautannya sedang diubah
  const [pesan, setPesan] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const berkas = useRef(null);

  const aktif = useMemo(() => karyawanAktif(data), [data]);
  const peta = useMemo(() => petaDokumen(data), [data]);
  const daftarTahun = useMemo(() => [...new Set([...tahunMcu(peta, now), ...tahunBaru])].sort((a, b) => a - b), [peta, tahunBaru, now]);
  const kunci = kunciDokumen(jenis, tahun);
  const linkOf = e => tautanAman((peta.get(e.k)?.data || {})[kunci]);

  // Untuk jenis lisensi, hanya karyawan yang kolomnya di Data Karyawan berisi tanggal masa berlaku.
  const lisensi = LISENSI.includes(jenis);
  const masaBerlaku = useMemo(() => {
    const m = new Map();
    licenseDocs(data).forEach(d => { if (d.type === jenis) m.set(norm(d.id || d.nama), d.exp); });
    return m;
  }, [data, jenis]);

  const items = useMemo(() => {
    const n = q.trim().toLowerCase();
    return aktif.filter(e => (!lisensi || masaBerlaku.has(e.k)) && (!n || [e.nama, e.id, e.jabatan, e.dept].some(v => String(v).toLowerCase().includes(n))))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktif, q, lisensi, masaBerlaku]);

  const T = useTabelPintar({
    head: lisensi ? HEAD_LISENSI : HEAD, items,
    teks: (e, j) => (lisensi
      ? [e.nama, e.jabatan, e.dept, masaBerlaku.has(e.k) ? tgl(masaBerlaku.get(e.k)) : '', linkOf(e) ? 'Ada' : 'Belum ada', linkOf(e) ? 'Ada berkas' : '']
      : [e.nama, e.jabatan, e.dept, linkOf(e) ? 'Ada' : 'Belum ada', linkOf(e) ? 'Ada berkas' : ''])[j],
    nilai: lisensi ? (e, j) => (j === 3 ? masaBerlaku.get(e.k).getTime() : undefined) : undefined
  });
  const tampil = T.tampil;

  const dasar = lisensi ? aktif.filter(e => masaBerlaku.has(e.k)) : aktif;
  // Tab Kelengkapan: siapa saja yang masih kurang dokumen wajib (MCU tahun berjalan, Foto Badge, KTP, dan lisensi yang bertanggal).
  const kel = useMemo(() => kekuranganDokumen(data, now), [data, now]);
  const kelItems = useMemo(() => { const n = q.trim().toLowerCase(); return kel.orang.filter(o => o.kurang.length && (!n || [o.emp.nama, o.emp.id, o.emp.jabatan, o.emp.dept].some(v => String(v).toLowerCase().includes(n)))).sort((a, b) => b.kurang.length - a.kurang.length || a.emp.nama.localeCompare(b.emp.nama, 'id')); }, [kel, q]);
  const TK = useTabelPintar({
    head: HEAD_KEL, items: kelItems,
    teks: (o, j) => [o.emp.nama, o.emp.jabatan, o.emp.dept, String(o.kurang.length), o.kurang.join(', ')][j],
    nilai: (o, j) => (j === 3 ? o.kurang.length : undefined)
  });
  const bukaJenis = k => { const m = /^MCU (\d{4})$/.exec(k); if (m) { setJenis('MCU'); setTahun(Number(m[1])); } else setJenis(k); };
  const kelTab = jenis === 'Kelengkapan';

  const jumlahAda = dasar.filter(e => linkOf(e)).length;
  const persen = dasar.length ? Math.round((jumlahAda / dasar.length) * 100) : 0;

  const simpan = async (emp, url) => {
    const r = terapkanTautan(peta, emp, kunci, url, barisBerikut(data));
    await saveRec(MOD_DOKUMEN, r.row_index, r.data);
    setPesan(url ? `Tautan ${kunci} untuk ${emp.nama} disimpan.` : `Tautan ${kunci} untuk ${emp.nama} dihapus.`);
    if (onRefresh) await onRefresh();
  };

  const unduhTampilan = () => {
    const rows = tampil.map(e => ({ AMODI: e.id, Nama: e.nama, Jabatan: e.jabatan, Departemen: e.dept, Dokumen: kunci, Tautan: linkOf(e) }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, kunci.slice(0, 31));
    XLSX.writeFile(wb, `Dokumen_${kunci.replace(/\s+/g, '_')}_${hariIni()}.xlsx`);
  };

  // Templat: semua karyawan aktif x semua jenis dokumen (tautan yang sudah ada ikut terisi), siap diisi lalu diimpor lagi.
  const unduhTemplat = () => {
    const kolom = [...new Set([...daftarTahun.map(y => `MCU ${y}`), ...JENIS.filter(j => j !== 'MCU')])];
    const rows = aktif.slice().sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(e => {
      const d = peta.get(e.k)?.data || {};
      return { AMODI: e.id, Nama: e.nama, Jabatan: e.jabatan, ...Object.fromEntries(kolom.map(k => [k, tautanAman(d[k])])) };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dokumen');
    XLSX.writeFile(wb, `Templat_Dokumen_Karyawan_${hariIni()}.xlsx`);
  };

  const impor = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setSibuk(true); setPesan('');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const h = bacaImpor(rows, aktif, peta, barisBerikut(data));
      if (!h.baris.length) { setPesan(`Tidak ada tautan http/https yang bisa diimpor. ${h.dilewati} baris tidak dikenali (AMODI tidak cocok).`); return; }
      await saveMany(MOD_DOKUMEN, h.baris);
      setPesan(`${h.tautan} tautan untuk ${h.baris.length} karyawan diimpor.${h.dilewati ? ` ${h.dilewati} baris dilewati (AMODI tidak cocok).` : ''}`);
      if (onRefresh) await onRefresh();
    } catch (err) { setPesan(`Gagal impor: ${err.message}`); } finally { setSibuk(false); }
  };

  const tambahTahun = () => {
    const v = window.prompt('Tahun MCU yang ditambahkan (mis. 2027):');
    const y = Number(String(v || '').trim());
    if (!Number.isInteger(y) || y < 2000 || y > 2100) { if (v) setPesan('Tahun tidak valid.'); return; }
    setTahunBaru(c => (c.includes(y) ? c : [...c, y])); setTahun(y); setJenis('MCU');
  };

  return (
    <div className="page-content dash">
      <div className="dash-top">
        <div>
          <h1>Dokumen Karyawan</h1>
          <p className="subtle">Tautan Google Drive untuk MCU, Authority, HighRisk, Simper, dan dokumen lain. Berkasnya tetap di Drive; dashboard hanya menyimpan tautannya.</p>
        </div>
        <div className="dash-filters">
          <button type="button" className="btn light" onClick={onRefresh}><Icon name="refresh" size={15} /> Perbarui</button>
        </div>
      </div>

      {pesan && <div className="lic-done" role="status">{pesan}</div>}
      {pilih && (
        <FormModal title={`${kunci} • ${pilih.nama}`} eyebrow="Tautan Google Drive" init={{ url: linkOf(pilih) }}
          fields={[{ key: 'url', label: 'Tautan berkas atau folder (https://drive.google.com/...)', type: 'url', wide: true }]}
          onClose={() => setPilih(null)}
          onSave={async f => {
            const v = String(f.url || '').trim();
            if (v && !tautanAman(v)) { window.alert('Tautan harus diawali http:// atau https://'); return; }
            try { await simpan(pilih, v); setPilih(null); } catch (err) { window.alert(`Gagal menyimpan: ${err.message}`); }
          }} />
      )}

      {kelTab ? (
        <div className="dgrid">
          <div className="dcard" data-tone="gray"><b>{kel.aktif}</b><span>Karyawan aktif</span></div>
          <div className="dcard" data-tone="green"><b>{kel.lengkap}</b><span>Dokumen lengkap</span></div>
          <div className="dcard" data-tone="red"><b>{kel.aktif - kel.lengkap}</b><span>Belum lengkap</span></div>
          {kel.kunci.map(k => <button type="button" key={k} className="dcard" data-tone={kel.perJenis[k].ada >= kel.perJenis[k].perlu ? 'green' : 'amber'} onClick={() => bukaJenis(k)}><b>{kel.perJenis[k].ada}/{kel.perJenis[k].perlu}</b><span>{k}</span></button>)}
        </div>
      ) : (
      <div className="dgrid">
        <div className="dcard" data-tone="gray"><b>{dasar.length}</b><span>{lisensi ? `Punya ${jenis} (ada tanggal)` : 'Karyawan aktif'}</span></div>
        <div className="dcard" data-tone="green"><b>{jumlahAda}</b><span>Sudah ada tautan</span></div>
        <div className="dcard" data-tone="red"><b>{dasar.length - jumlahAda}</b><span>Belum ada tautan</span></div>
        <div className="dcard" data-tone="amber"><b>{persen}%</b><span>Kelengkapan {kunci}</span></div>
      </div>
      )}

      <section className="panel tr-panel">
        <div className="lic-bar">
          <div className="seg-tabs" role="group" aria-label="Jenis dokumen">
            <button type="button" aria-pressed={kelTab} onClick={() => setJenis('Kelengkapan')}>Kelengkapan</button>
            {JENIS.map(j => <button type="button" key={j} aria-pressed={jenis === j} onClick={() => setJenis(j)}>{j}</button>)}
          </div>
        </div>
        {jenis === 'MCU' && !kelTab && (
          <div className="lic-bar">
            <div className="seg-tabs" role="group" aria-label="Tahun MCU">
              {daftarTahun.map(y => <button type="button" key={y} aria-pressed={tahun === y} onClick={() => setTahun(y)}>MCU {y}</button>)}
            </div>
            {canWrite && <button type="button" className="btn light" onClick={tambahTahun}><Icon name="plus" size={15} /> Tahun</button>}
          </div>
        )}
        <div className="lic-bar">
          <input className="dash-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama, AMODI, atau jabatan" aria-label="Cari karyawan" />
          <span className="count">{kelTab ? kelItems.length : tampil.length} karyawan</span>
          {!kelTab && <button type="button" className="btn light" onClick={unduhTampilan}><Icon name="download" size={15} /> Unduh Excel</button>}
          {!kelTab && <button type="button" className="btn light" onClick={unduhTemplat}><Icon name="download" size={15} /> Templat semua dokumen</button>}
          {canWrite && !kelTab && <button type="button" className="btn light" disabled={sibuk} onClick={() => berkas.current && berkas.current.click()}><Icon name="upload" size={15} /> {sibuk ? 'Mengimpor...' : 'Impor tautan dari Excel'}</button>}
          <input ref={berkas} type="file" accept=".xlsx,.xls" hidden onChange={impor} />
        </div>
        {loading && !data.length ? (
          <div className="loading-state"><div className="spinner" />Memuat data...</div>
        ) : kelTab ? (
          <>
            {TK.bar}
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr>{HEAD_KEL.map((h, j) => TK.th(j))}</tr></thead>
                <tbody>
                  {TK.tampil.map(o => (
                    <tr key={o.emp.k}>
                      <td className="lic-name"><strong>{o.emp.nama || '—'}</strong><small>{o.emp.id || '—'}</small></td>
                      <td>{o.emp.jabatan || '—'}</td>
                      <td>{o.emp.dept || '—'}</td>
                      <td><span className="badge" data-tone={o.kurang.length >= 3 ? 'red' : 'amber'}>{o.kurang.length} dari {o.jumlah}</span></td>
                      <td>{o.kurang.map(k => <button type="button" key={k} className="btn light mini" style={{ margin: '2px 4px 2px 0' }} title={`Buka tab ${k}`} onClick={() => bukaJenis(k)}>{k}</button>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!TK.tampil.length && <div className="no-results">{kel.aktif ? 'Semua dokumen wajib sudah lengkap.' : 'Belum ada data karyawan aktif.'}</div>}
            </div>
            <p className="subtle" style={{ padding: '8px 2px' }}>Dokumen wajib: MCU {kel.tahun}, Foto Badge, KTP, dan lisensi yang tanggalnya terisi di Data Karyawan (Authority, Escorting, HighRisk, PowerTools, Simper, Simpol). Klik nama dokumen untuk membuka tab dan mengisinya.</p>
          </>
        ) : (
          <>
            {T.bar}
            <div className="tr-scroll">
              <table className="ttable">
                <thead><tr>{(lisensi ? HEAD_LISENSI : HEAD).map((h, j) => T.th(j))}{canWrite && <th>Aksi</th>}</tr></thead>
                <tbody>
                  {tampil.map(e => {
                    const u = linkOf(e);
                    return (
                      <tr key={e.k}>
                        <td className="lic-name"><strong>{e.nama || '—'}</strong><small>{e.id || '—'}</small></td>
                        <td>{e.jabatan || '—'}</td>
                        <td>{e.dept || '—'}</td>
                        {lisensi && <td>{tgl(masaBerlaku.get(e.k))}</td>}
                        <td><span className="badge" data-tone={u ? 'green' : 'gray'}>{u ? 'Ada' : 'Belum ada'}</span></td>
                        <td>{u ? <a className="foto-badge" href={u} target="_blank" rel="noopener noreferrer" title="Buka di Google Drive">Buka {kunci}</a> : '—'}</td>
                        {canWrite && <td><button type="button" className="btn amber mini" onClick={() => setPilih(e)}>{u ? 'Ubah' : 'Isi'}</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!tampil.length && <div className="no-results">{(lisensi ? dasar.length : aktif.length) ? 'Tidak ada karyawan yang cocok dengan filter ini.' : lisensi ? `Belum ada karyawan dengan tanggal ${jenis} di Data Karyawan.` : 'Belum ada data karyawan aktif.'}</div>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
