import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';
import { toDate, today, val } from './utils.js';
import { DURASI, Fld, Shell, addDays, addMonths, isoOf } from './QuickDialogs.jsx';
import { ROSTER, buatSurat, deptSurat, isianSurat, jabatanSurat, namaBerkas, penerimaanBawaan, periksaTemplate, rosterBawaan, terbilang, tglPanjang, yangKurang } from './suratKontrak.js';

// Surat PKWT/PKWTT (Word) terisi otomatis dari data karyawan. Data kontrak di dashboard tidak diubah dari sini.
const iso = v => { const d = toDate(v); return d ? isoOf(d) : ''; };
const keBase64 = file => new Promise((ok, gagal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => gagal(new Error('Berkas tidak bisa dibaca.')); r.readAsDataURL(file); });
const unduh = (blob, nama) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };

const JENIS = [['PKWT', 'PKWT'], ['PKWTT', 'PKWTT'], ['TIDAK', 'Tidak dibuat']]; // tanpa pilihan = belum dipilih
let pilihanTerakhir = {}; // { id: 'PKWT' | 'PKWTT' | 'TIDAK' }; tetap ada bila jendela tertutup, hilang saat halaman dimuat ulang

/** karyawan: baris Data_Karyawan aktif. segera: id yang kontraknya segera berakhir.
 *  Langkah 1: pilih per orang; yang sudah dipilih pindah ke tab pilihannya. Langkah 2: periksa isian lalu unduh. */
export default function SuratKontrak({ karyawan, segera, onClose }) {
  const [tpl, setTpl] = useState(null); const [gagal, setGagal] = useState(''); // tpl: { PKWT: {nama_berkas, diubah_at}, ... }
  const [atur, setAtur] = useState({});
  const [langkah, setLangkah] = useState(1); const [tab, setTab] = useState(''); const [jenis, setJenis] = useState('PKWT'); const [tglSurat, setTglSurat] = useState(isoOf(today())); const [lama, setLama] = useState(6);
  const [nomor, setNomor] = useState(''); const [gaji, setGaji] = useState('');
  const [pilih, setPilih] = useState(pilihanTerakhir); const [tambahan, setTambahan] = useState(() => Object.keys(pilihanTerakhir).filter(id => !segera.includes(id))); const [ubah, setUbah] = useState({}); // isian yang diganti sendiri, per karyawan
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState('');

  const muat = async () => {
    setGagal('');
    const { data, error } = await supabase.from('surat_template').select('kode, nama_berkas, diubah_at, isi');
    if (error) { setGagal(error.message || 'tidak ada jawaban dari server'); return; }
    setTpl(Object.fromEntries(data.filter(r => r.kode !== 'PENGATURAN').map(r => [r.kode, r])));
    const a = data.find(r => r.kode === 'PENGATURAN')?.isi || {};
    setAtur(a); setGaji(g => g || String(a.gaji || ''));
  };
  useEffect(() => { muat(); }, []);
  useEffect(() => { pilihanTerakhir = pilih; }, [pilih]);
  const tahun = tglSurat.slice(0, 4);
  useEffect(() => { setNomor(atur.nomor ? String(atur.tahun === tahun ? atur.nomor + 1 : 1) : ''); }, [atur, tahun]);

  const orang = useMemo(() => karyawan.map(r => {
    const id = String(val(r, 'AMODI', 'NRP') ?? ''), akhirLama = iso(val(r, 'Akhir Kontrak'));
    return { id, nama: val(r, 'Nama', 'NAMA') || '', jab: val(r, 'Jabatan'), deptAsli: String(val(r, 'Departemen') ?? '').trim(), tempatLahir: val(r, 'Tempat Lahir'), tglLahir: iso(val(r, 'Tanggal Lahir')),
      alamat: val(r, 'Alamat Rumah', 'Alamat'), status: val(r, 'Status Karyawan'), masuk: val(r, 'Tanggal Masuk'), akhirLama };
  }).filter(o => o.id).sort((a, b) => (a.akhirLama || '9').localeCompare(b.akhirLama || '9') || String(a.nama).localeCompare(String(b.nama), 'id')), [karyawan]);

  const daftar = orang.filter(o => segera.includes(o.id) || tambahan.includes(o.id));
  // Nomor surat satu urutan: PKWT dulu, lalu PKWTT.
  const surat = ['PKWT', 'PKWTT'].flatMap(j => daftar.filter(o => pilih[o.id] === j)).map((o, i) => {
    const jenis = pilih[o.id];
    const u = ubah[o.id] || {}, awal = u.awal ?? (o.akhirLama ? addDays(o.akhirLama, 1) : tglSurat);
    const x = { ...o, jenis, tglSurat, gaji: gaji.replace(/\D/g, ''), lama, nomor: /^\d+$/.test(nomor) ? Number(nomor) + i : '', awal, akhir: jenis === 'PKWT' && awal ? addDays(addMonths(awal, lama), -1) : '',
      jabatan: u.jabatan ?? jabatanSurat(o.jab), dept: u.dept ?? deptSurat(o.deptAsli, jenis), atasan: u.atasan ?? (atur.atasan?.[o.deptAsli] || ''), roster: u.roster ?? rosterBawaan(o.jab), penerimaan: u.penerimaan ?? penerimaanBawaan(o.status), alamat: u.alamat ?? o.alamat };
    const isian = isianSurat(x);
    return { ...x, isian, kurang: yangKurang(isian) };
  });
  const set = (id, k) => e => { const v = e.target.value; setUbah(s => ({ ...s, [id]: { ...s[id], [k]: v } })); };
  const jumlah = j => surat.filter(x => x.jenis === j).length;
  const tentukan = (ids, j) => { setErr(''); setPilih(p => { const n = { ...p }; ids.forEach(id => { if (j) n[id] = j; else delete n[id]; }); return n; }); };
  const isiTab = k => daftar.filter(o => (pilih[o.id] || '') === k), terlihat = isiTab(tab);
  const belumAda = ['PKWT', 'PKWTT'].filter(j => jumlah(j) && tpl && !tpl[j]);
  const lanjut = () => {
    setErr(''); setInfo('');
    if (!surat.length) { setErr('Pilih PKWT atau PKWTT untuk minimal satu karyawan.'); return; }
    setJenis(jumlah('PKWT') ? 'PKWT' : 'PKWTT'); setLangkah(2);
  };

  const ganti = kode => async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setErr(''); setInfo(''); setBusy('Memeriksa template...');
    try {
      if (file.size > 2.5e6) throw new Error('Ukuran berkas lebih dari 2,5 MB.');
      const berkas = await keBase64(file), p = await periksaTemplate(berkas, kode).catch(() => { throw new Error('Berkas ini bukan dokumen Word (.docx) yang benar.'); });
      if (p.hilang.length || p.asing.length) throw new Error([p.hilang.length && `kode yang belum ada: ${p.hilang.map(k => `{{${k}}}`).join(', ')}`, p.asing.length && `kode yang tidak dikenal: ${p.asing.map(k => `{{${k}}}`).join(', ')}`].filter(Boolean).join('; '));
      const { error } = await supabase.from('surat_template').upsert({ kode, nama_berkas: file.name, berkas, diubah_at: new Date().toISOString() });
      if (error) throw error;
      await muat(); setInfo(`Template ${kode} tersimpan.`);
    } catch (x) { setErr(`Template ${kode} tidak disimpan. ${x.message || x}`); } finally { setBusy(''); }
  };

  const buat = async () => {
    setErr(''); setInfo('');
    if (!surat.length) { setErr('Pilih minimal satu karyawan.'); return; }
    const kurang = surat.filter(x => x.kurang.length);
    if (kurang.length) { setErr(`Masih ada yang kosong. ${kurang.slice(0, 5).map(x => `${x.nama}: ${x.kurang.join(', ')}`).join('; ')}${kurang.length > 5 ? `; dan ${kurang.length - 5} orang lainnya` : ''}.`); return; }
    setBusy('Membuat surat...');
    try {
      const perlu = ['PKWT', 'PKWTT'].filter(jumlah);
      const { data, error } = await supabase.from('surat_template').select('kode, berkas').in('kode', perlu);
      if (error) throw error;
      const berkas = Object.fromEntries(data.map(r => [r.kode, r.berkas])), kosong = perlu.filter(j => !berkas[j]);
      if (kosong.length) throw new Error(`Template ${kosong.join(' dan ')} belum diunggah.`);
      if (surat.length === 1) unduh(await buatSurat(berkas[surat[0].jenis], surat[0].isian, 'blob'), namaBerkas(surat[0]));
      else {
        const { default: JSZip } = await import('jszip'); const zip = new JSZip(), dipakai = new Set();
        for (const x of surat) { const n = namaBerkas(x); zip.file(dipakai.has(n) ? n.replace(/\.docx$/, ` (${x.id}).docx`) : n, await buatSurat(berkas[x.jenis], x.isian)); dipakai.add(n); }
        unduh(await zip.generateAsync({ type: 'blob' }), `${perlu.join(' dan ')} PT REP ${tglSurat} (${surat.length} surat).zip`);
      }
      // Ingat isian terakhir supaya berikutnya tinggal melanjutkan.
      const akhir = surat[surat.length - 1].nomor, isi = { ...atur, gaji: Number(surat[0].gaji), atasan: { ...atur.atasan, ...Object.fromEntries(surat.filter(x => x.deptAsli).map(x => [x.deptAsli, x.atasan])) }, ...(atur.tahun === tahun && atur.nomor > akhir ? {} : { nomor: akhir, tahun }) };
      const s = await supabase.from('surat_template').upsert({ kode: 'PENGATURAN', isi, diubah_at: new Date().toISOString() });
      setInfo(`${surat.length} surat terunduh (${['PKWT', 'PKWTT'].filter(jumlah).map(j => `${jumlah(j)} ${j}`).join(', ')}), nomor ${surat[0].nomor}${surat.length > 1 ? ` sampai ${akhir}` : ''}.${s.error ? ' Nomor terakhir gagal disimpan, jadi periksa nomornya saat membuat surat berikutnya.' : ''}`);
      if (!s.error) setAtur(isi);
    } catch (x) { setErr(`Surat gagal dibuat: ${x.message || x}`); } finally { setBusy(''); }
  };

  const teks = (x, k, lebar) => <input className="sk-in" style={{ width: lebar }} value={x[k] ?? ''} onChange={set(x.id, k)} aria-label={`${k} ${x.nama}`} />;
  const satu = langkah === 1, tampil = surat.filter(x => x.jenis === jenis);
  return <Shell title={satu ? 'Buat surat kontrak: pilih jenis surat' : 'Buat surat kontrak: periksa isian'} sub={satu ? 'Tentukan untuk setiap karyawan: PKWT (diperpanjang), PKWTT (menjadi karyawan tetap), atau tidak dibuatkan surat. Nama yang sudah dipilih pindah ke tabnya masing-masing.' : 'Surat Word terisi otomatis dari data karyawan. Tanggal kontrak di dashboard tidak berubah dari sini; setelah ditandatangani, catat lewat Perpanjang.'}
    onClose={onClose} onSubmit={satu ? lanjut : buat} busy={Boolean(busy)} err={err} lebar={1180} saveLabel={busy || (satu ? `Lanjut (${surat.length} surat)` : `Unduh ${surat.length} surat`)} noSave={!satu && (!tpl || belumAda.length > 0)}
    left={!satu && <button type="button" className="ud-cancel" disabled={Boolean(busy)} onClick={() => { setErr(''); setInfo(''); setLangkah(1); }}>Kembali ke pilihan</button>}>
    {gagal && <div className="ud-err" role="alert">Template, nomor terakhir, dan gaji gagal dimuat ({gagal}). Periksa internet, lalu <button type="button" className="linkbtn" style={{ textDecoration: 'underline' }} onClick={muat}>coba lagi</button>.</div>}
    {satu ? <>
      <div className="ud-tools">
        <select className="dash-select" value="" aria-label="Tambah karyawan" onChange={e => { const id = e.target.value; if (id) { setTambahan(t => [...t, id]); setTab(''); } }}><option value="">Tambah karyawan lain...</option>{orang.filter(o => !daftar.includes(o)).map(o => <option key={o.id} value={o.id}>{o.nama} ({o.jab || o.id})</option>)}</select>
        <div className="seg-tabs" role="group" aria-label="Tampilkan karyawan">{[['', 'Belum dipilih'], ...JENIS].map(([k, l]) => <button type="button" key={l} aria-pressed={tab === k} onClick={() => setTab(k)}>{l} ({isiTab(k).length})</button>)}</div>
        {terlihat.length > 1 && (tab ? <button type="button" className="btn light mini" onClick={() => tentukan(terlihat.map(o => o.id), '')}>Kembalikan semua</button>
          : JENIS.slice(0, 2).map(([k]) => <button type="button" key={k} className="btn light mini" onClick={() => tentukan(terlihat.map(o => o.id), k)}>Semua sisanya jadi {k}</button>))}
      </div>
      <div className="tr-scroll">
        <table className="ttable"><thead><tr><th>Nama</th><th>Jabatan</th><th>Mulai kerja</th><th>Kontrak berakhir</th><th>Surat yang dibuat</th></tr></thead>
          <tbody>{terlihat.map(o => <tr key={o.id}>
            <td><div className="lic-name"><strong>{o.nama}</strong><small>{o.id}</small></div></td><td>{o.jab || '—'}</td><td>{tglPanjang(o.masuk) || '—'}</td><td>{tglPanjang(o.akhirLama) || '—'}</td>
            <td><div className="seg-tabs" role="group" aria-label={`Surat untuk ${o.nama}`}>{JENIS.map(([k, l]) => <button type="button" key={l} aria-pressed={tab === k} onClick={() => tentukan([o.id], k)}>{l}</button>)}{tab && <button type="button" onClick={() => tentukan([o.id], '')}>Kembalikan</button>}</div></td>
          </tr>)}</tbody></table>
        {!terlihat.length && <div className="no-results">{tab ? 'Belum ada nama di sini.' : daftar.length ? 'Semua karyawan sudah dipilih. Klik Lanjut.' : 'Tidak ada kontrak yang segera berakhir. Tambahkan karyawan lewat pilihan di atas.'}</div>}
      </div>
    </> : <>
      {belumAda.length > 0 && <p className="ud-note"><b>Template {belumAda.join(' dan ')} belum diunggah.</b> Pilih berkasnya di bagian Template surat di bawah.</p>}
      <div className="ud-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <Fld label="Tanggal surat"><input type="date" value={tglSurat} onChange={e => e.target.value && setTglSurat(e.target.value)} /></Fld>
        {jumlah('PKWT') > 0 && <Fld label="Lama kontrak PKWT"><select value={lama} onChange={e => setLama(Number(e.target.value))}>{DURASI.map(d => <option key={d} value={d}>{d} bulan</option>)}</select></Fld>}
        <Fld label="Nomor surat pertama" hint={atur.nomor ? `Terakhir dipakai: ${atur.nomor} (${atur.tahun})` : 'Surat berikutnya naik satu per satu.'}><input inputMode="numeric" value={nomor} onChange={e => setNomor(e.target.value.replace(/\D/g, ''))} /></Fld>
        <Fld label="Gaji pokok per bulan" hint={terbilang(Number(gaji.replace(/\D/g, ''))) || 'Isi angka saja.'}><input inputMode="numeric" value={gaji.replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, '.')} onChange={e => setGaji(e.target.value.replace(/\D/g, ''))} /></Fld>
      </div>
      <div className="ud-tools">
        <div className="seg-tabs" role="group" aria-label="Tampilkan surat">{['PKWT', 'PKWTT'].filter(jumlah).map(k => <button type="button" key={k} aria-pressed={jenis === k} onClick={() => setJenis(k)}>{k} ({jumlah(k)})</button>)}</div>
        <span className="count">Semua kolom di bawah bisa diubah.</span>
      </div>
      <div className="tr-scroll">
        <table className="ttable"><thead><tr><th>No.</th><th>Nama</th><th>Awal kontrak</th>{jenis === 'PKWT' && <th>Akhir</th>}<th>Jabatan di surat</th><th>Departemen</th><th>Atasan langsung</th><th>Pola kerja</th><th>Penerimaan</th><th>Alamat</th></tr></thead>
          <tbody>{tampil.map(x => <tr key={x.id}>
            <td>{x.nomor || '—'}</td><td><div className="lic-name"><strong>{x.nama}</strong><small>{x.isian.TEMPAT_LAHIR || '(tempat lahir kosong)'}, {x.isian.TANGGAL_LAHIR || '(tanggal lahir kosong)'}</small>{x.kurang.length > 0 && <small className="ud-req">Kosong: {x.kurang.join(', ')}</small>}</div></td>
            <td><input type="date" className="sk-in" value={x.awal} onChange={set(x.id, 'awal')} aria-label={`Awal kontrak ${x.nama}`} /></td>{jenis === 'PKWT' && <td style={{ whiteSpace: 'nowrap' }}>{x.isian.AKHIR || '—'}</td>}
            <td>{teks(x, 'jabatan', 210)}</td><td>{teks(x, 'dept', 110)}</td><td>{teks(x, 'atasan', 150)}</td>
            <td><select className="sk-in" value={x.roster} onChange={set(x.id, 'roster')} aria-label={`Pola kerja ${x.nama}`}><option value="">Pilih...</option>{Object.entries(ROSTER).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></td>
            <td>{teks(x, 'penerimaan', 140)}</td><td>{teks(x, 'alamat', 280)}</td>
          </tr>)}</tbody></table>
      </div>
      {info && <p className="ud-note" role="status"><b>{info}</b></p>}
    </>}
    {tpl && <details className="ud-note" open={!satu && belumAda.length > 0}><summary>Template surat</summary>
      <p className="subtle">Untuk mengubah pasal, sunting berkas template di Word lalu unggah lagi. Jangan hapus tulisan dalam kurung kurawal seperti {'{{NAMA}}'}, karena di situlah data diisi.</p>
      {satu && info && <p role="status"><b>{info}</b></p>}
      {['PKWT', 'PKWTT'].map(k => <p key={k}><b>{k}:</b> {tpl[k] ? `${tpl[k].nama_berkas}, diunggah ${new Date(tpl[k].diubah_at).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : 'belum ada'} <label className="btn light mini" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>{tpl[k] ? 'Ganti' : 'Unggah'}<input type="file" accept=".docx" hidden onChange={ganti(k)} disabled={Boolean(busy)} /></label></p>)}
    </details>}
  </Shell>;
}
