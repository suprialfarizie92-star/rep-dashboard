import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { FORM, cekIsian, semuaField } from './pendaftaran.js';
import './daftar.css';

// Halaman formulir pendaftaran publik (alamat /daftar?kode=XXXXXX). Tanpa login.
// Semua lewat fungsi database (RPC). Tidak ada dokumen yang diunggah, hanya data teks.

const sebelum = (n = 0) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function rpc(name, args) {
  if (!supabase) throw new Error('Aplikasi belum terhubung ke database.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error('Koneksi bermasalah. Periksa sinyal Anda lalu coba lagi.');
  return data;
}

export default function Daftar() {
  const kode = useMemo(() => {
    const q = new URLSearchParams(window.location.search).get('kode');
    const p = window.location.pathname.split('/').filter(Boolean)[1];
    return String(q || p || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }, []);
  const [info, setInfo] = useState(null);
  const [fase, setFase] = useState('memuat'); // memuat | tutup | isi | selesai
  const [nilai, setNilai] = useState({});
  const [galat, setGalat] = useState({});
  const [setuju, setSetuju] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pesan, setPesan] = useState('');

  useEffect(() => {
    let on = true;
    (async () => {
      if (!kode) { setFase('tutup'); return; }
      try {
        const r = await rpc('pendaftaran_info', { p_kode: kode });
        if (!on) return;
        if (r?.ok) { setInfo(r); setFase('isi'); } else setFase('tutup');
      } catch (e) { if (on) { setPesan(e.message); setFase('galatKoneksi'); } }
    })();
    return () => { on = false; };
  }, [kode]);

  const jenis = info?.jenis;
  const kunciJabatan = jenis === 'kandidat' ? 'Jabatan Dilamar' : 'Jabatan';
  const nilaiAkhir = useMemo(() => (info?.jabatan ? { ...nilai, [kunciJabatan]: info.jabatan } : nilai), [nilai, info, kunciJabatan]);
  const daftarJabatan = useMemo(() => (Array.isArray(info?.daftar_jabatan) ? info.daftar_jabatan : []), [info]);
  const ubah = (k, v) => { setNilai(n => ({ ...n, [k]: v })); setGalat(g => (g[k] ? { ...g, [k]: undefined } : g)); };

  const kirim = async e => {
    e.preventDefault(); setPesan('');
    const g = cekIsian(jenis, nilaiAkhir);
    // Karyawan baru: jabatan harus dipilih dari daftar jabatan yang ada (huruf besar/kecil diabaikan). Calon karyawan boleh mengetik bebas.
    let nilaiKirim = nilaiAkhir;
    const j = String(nilaiAkhir[kunciJabatan] ?? '').trim();
    if (j && daftarJabatan.length) {
      const cocok = daftarJabatan.find(x => x.toLowerCase() === j.toLowerCase());
      if (cocok) nilaiKirim = { ...nilaiAkhir, [kunciJabatan]: cocok };
      else if (jenis === 'karyawan' && !info?.jabatan) g[kunciJabatan] = 'Pilih jabatan dari daftar yang muncul saat Anda mengetik.';
    }
    if (Object.keys(g).length) {
      setGalat(g);
      const pertama = semuaField(jenis).find(f => g[f.key]);
      setPesan('Ada isian yang perlu diperbaiki. Periksa kolom yang bertanda merah.');
      if (pertama) document.getElementById(`f-${pertama.key}`)?.focus();
      return;
    }
    if (!setuju) { setPesan('Centang pernyataan persetujuan terlebih dahulu.'); return; }
    setBusy(true);
    try {
      const bersih = Object.fromEntries(Object.entries(nilaiKirim).filter(([, v]) => String(v ?? '').trim() !== '').map(([k, v]) => [k, String(v).trim()]));
      bersih.website = nilai.website || '';
      const r = await rpc('pendaftaran_kirim', { p_kode: kode, p_data: bersih });
      if (r?.ok) { setFase('selesai'); window.scrollTo?.(0, 0); }
      else {
        if (r?.field) setGalat({ [r.field]: r.pesan || 'Isian tidak valid.' });
        setPesan(r?.pesan || 'Pengiriman gagal. Coba lagi.');
      }
    } catch (err) { setPesan(err.message); } finally { setBusy(false); }
  };

  const batasLahir = ymd(sebelum(0));

  return <div className="dft-wrap">
    <div className="dft-card">
      <header className="dft-head">
        <b>PT. RYAN EKA PRATAMA</b>
        <small>Site Bontang</small>
      </header>

      {fase === 'memuat' && <p className="dft-info">Memuat formulir...</p>}
      {fase === 'galatKoneksi' && <p className="dft-info dft-err">{pesan}</p>}
      {fase === 'tutup' && <div className="dft-info">
        <h1>Formulir tidak tersedia</h1>
        <p>Tautan ini tidak ditemukan, sudah ditutup, atau sudah melewati batas waktu. Hubungi HR PT. Ryan Eka Pratama untuk mendapatkan tautan yang baru.</p>
      </div>}

      {fase === 'selesai' && <div className="dft-info dft-ok">
        <div className="dft-centang" aria-hidden="true">✓</div>
        <h1>Data berhasil dikirim</h1>
        <p>Terima kasih. Data Anda sudah diterima oleh HR. {jenis === 'kandidat' ? 'Bila lamaran Anda sesuai, tim HR akan menghubungi Anda melalui nomor HP yang Anda isi.' : 'HR akan memeriksa dan melengkapi data kepegawaian Anda.'}</p>
        <p className="dft-kecil">Anda dapat menutup halaman ini.</p>
      </div>}

      {fase === 'isi' && <form onSubmit={kirim} noValidate>
        <h1>{info.judul || (jenis === 'kandidat' ? 'Formulir Lamaran' : 'Formulir Data Karyawan Baru')}</h1>
        <p className="dft-sub">{jenis === 'kandidat' ? 'Isi data diri Anda dengan benar. Tidak perlu mengunggah dokumen.' : 'Isi data diri Anda sesuai KTP. Tidak perlu mengunggah dokumen.'}{info.jabatan ? <> Posisi: <b>{info.jabatan}</b>.</> : null}</p>
        <p className="dft-kecil">Kolom bertanda * wajib diisi.</p>

        {FORM[jenis].map(([judul, fields]) => <fieldset key={judul} className="dft-seksi">
          <legend>{judul}</legend>
          <div className="dft-grid">
            {fields.filter(f => !(f.jabatan && info.jabatan)).map(f => {
              const id = `f-${f.key}`; const v = nilai[f.key] ?? ''; const e = galat[f.key];
              const umum = { id, name: f.key, value: v, 'aria-invalid': !!e, 'aria-describedby': e ? `${id}-e` : undefined, onChange: ev => ubah(f.key, ev.target.value) };
              return <label key={f.key} htmlFor={id} className={`dft-f${f.wide ? ' lebar' : ''}${e ? ' salah' : ''}`}>
                <span>{f.label}{f.req ? ' *' : ''}</span>
                {f.type === 'select' ? <select {...umum}><option value="">Pilih...</option>{f.opsi.map(o => <option key={o} value={o}>{o}</option>)}</select>
                  : f.type === 'textarea' ? <textarea {...umum} rows={3} maxLength={f.max || 600} />
                    : <input {...umum} list={f.jabatan && daftarJabatan.length ? 'dl-jabatan' : undefined} type={f.type === 'tel' ? 'text' : f.type} inputMode={f.type === 'tel' ? 'numeric' : undefined} autoComplete={f.auto || 'off'} placeholder={f.ph || ''} maxLength={f.max || 200} max={f.type === 'date' ? batasLahir : undefined} />}
                {e && <em id={`${id}-e`} role="alert">{e}</em>}
              </label>;
            })}
          </div>
        </fieldset>)}

        {daftarJabatan.length > 0 && <datalist id="dl-jabatan">{daftarJabatan.map(x => <option key={x} value={x} />)}</datalist>}

        {/* Kolom jebakan untuk bot: disembunyikan dari manusia */}
        <div className="dft-jebakan" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={nilai.website || ''} onChange={e => ubah('website', e.target.value)} /></label></div>

        <label className="dft-setuju"><input type="checkbox" checked={setuju} onChange={e => setSetuju(e.target.checked)} /><span>Saya menyatakan data di atas benar dan menyetujui data pribadi saya digunakan oleh PT. Ryan Eka Pratama untuk keperluan {jenis === 'kandidat' ? 'seleksi' : 'administrasi kepegawaian'}.</span></label>

        {pesan && <p className="dft-pesan" role="alert">{pesan}</p>}
        <button type="submit" className="dft-kirim" disabled={busy}>{busy ? 'Mengirim...' : 'Kirim data'}</button>
      </form>}
    </div>
    <p className="dft-kaki">Data Anda hanya dapat dilihat oleh HR.</p>
  </div>;
}
