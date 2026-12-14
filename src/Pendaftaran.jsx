import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { supabase } from './supabase';
import { buatKode, digits, keRekrutmen, keKaryawanPrefill, labelDari, urlTautan, ITEM_ONBOARDING, karyawanBaru } from './pendaftaran.js';
import './dashboard.css';

// Menu Pendaftaran (HR dan Admin): kotak masuk pendaftar dari formulir online + pengelolaan tautan formulir.
// Aturan keamanan database membatasi tabel ini untuk Admin, HR, dan Editor yang diberi izin tulis Data_Rekrutmen.

const JENIS = { kandidat: 'Calon karyawan', karyawan: 'Karyawan baru' };
const STATUS = { baru: 'Baru', diterima: 'Diterima', ditolak: 'Ditolak' };
const fmtTgl = s => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const tambahHari = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(23, 59, 0, 0); return d; };
const tglInput = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lamaKadaluarsa = t => !t.aktif || (t.berlaku_sampai && new Date(t.berlaku_sampai) < new Date());

export default function Pendaftaran({ data = [], onTerimaKaryawan, onNotice, onRefreshData, refreshKey = 0, tabAwal }) {
  const [tab, setTab] = useState(tabAwal?.tab || 'pendaftar');
  useEffect(() => { if (tabAwal?.tab) setTab(tabAwal.tab); }, [tabAwal?.k]); // eslint-disable-line react-hooks/exhaustive-deps
  const [daftar, setDaftar] = useState([]);
  const [tautan, setTautan] = useState([]);
  const [muat, setMuat] = useState(true);
  const [err, setErr] = useState('');
  const [fStatus, setFStatus] = useState('baru');
  const [fJenis, setFJenis] = useState('');
  const [buka, setBuka] = useState('');
  const [busy, setBusy] = useState('');

  const lapor = useCallback(m => { if (onNotice) onNotice(m); }, [onNotice]);

  const muatSemua = useCallback(async () => {
    setMuat(true); setErr('');
    const [a, b] = await Promise.all([
      supabase.from('pendaftaran').select('*').order('dibuat_at', { ascending: false }).limit(500),
      supabase.from('pendaftaran_tautan').select('*').order('dibuat_at', { ascending: false }).limit(200)
    ]);
    if (a.error || b.error) setErr(`Gagal memuat: ${(a.error || b.error).message}. Menu ini hanya untuk akun yang diberi izin (Admin, HR, atau Editor dengan izin tulis Data_Rekrutmen).`);
    else { setDaftar(a.data || []); setTautan(b.data || []); }
    setMuat(false);
  }, []);
  useEffect(() => { muatSemua(); }, [muatSemua, refreshKey]);

  // NIK yang sudah ada di data karyawan / rekrutmen (dibandingkan sebagai angka saja).
  const nikAda = useMemo(() => {
    const kar = new Set(); const rek = new Set();
    data.forEach(x => {
      const n = digits(x.data?.NIK);
      if (n.length < 10) return;
      if (x.module === 'Data_Karyawan') kar.add(n); else if (x.module === 'Data_Rekrutmen') rek.add(n);
    });
    return { kar, rek };
  }, [data]);

  const hitung = useMemo(() => ({ baru: daftar.filter(p => p.status === 'baru').length }), [daftar]);
  const tampil = useMemo(() => daftar.filter(p => (!fStatus || p.status === fStatus) && (!fJenis || p.jenis === fJenis)), [daftar, fStatus, fJenis]);
  const hitungPer = useMemo(() => { const m = {}; daftar.forEach(p => { m[p.kode] = (m[p.kode] || 0) + 1; }); return m; }, [daftar]);

  const tinjau = async (p, status, catatan = '') => {
    const { data: u } = await supabase.auth.getUser();
    const r = await supabase.from('pendaftaran').update({ status, ditinjau_at: new Date().toISOString(), ditinjau_oleh: u?.user?.id || null, catatan: catatan || null }).eq('id', p.id);
    if (r.error) throw r.error;
  };

  const terimaKandidat = async p => {
    setBusy(p.id);
    try {
      const nik = digits(p.data?.NIK);
      if (nik && nikAda.rek.has(nik) && !window.confirm('NIK ini sudah ada di data Rekrutmen. Tetap tambahkan sebagai lamaran baru?')) return;
      const q = await supabase.from('app_data').select('row_index').eq('module', 'Data_Rekrutmen').order('row_index', { ascending: false }).limit(1);
      if (q.error) throw q.error;
      const next = (Number(q.data?.[0]?.row_index) || 0) + 1;
      const ins = await supabase.from('app_data').insert({ module: 'Data_Rekrutmen', row_index: next, data: keRekrutmen(p) });
      if (ins.error) throw ins.error;
      await tinjau(p, 'diterima');
      lapor(`${p.data?.['Nama Kandidat'] || 'Pendaftar'} dimasukkan ke menu Rekrutmen (tahap Lamaran Masuk).`);
      await Promise.all([muatSemua(), onRefreshData?.()]);
    } catch (e) { lapor(`Gagal memproses: ${e.message || e}`); } finally { setBusy(''); }
  };

  const terimaKaryawan = p => {
    const nik = digits(p.data?.NIK);
    if (nik && nikAda.kar.has(nik) && !window.confirm('NIK ini sudah ada di Data Karyawan. Tetap buka form karyawan baru?')) return;
    onTerimaKaryawan?.({ data: keKaryawanPrefill(p), pendaftaranId: p.id });
  };

  const tolak = async p => {
    const alasan = window.prompt('Alasan menolak (boleh dikosongkan). Data pendaftar tetap tersimpan sampai Anda menghapusnya.', '');
    if (alasan === null) return;
    setBusy(p.id);
    try { await tinjau(p, 'ditolak', alasan.trim()); await muatSemua(); lapor('Pendaftar ditandai ditolak.'); }
    catch (e) { lapor(`Gagal memproses: ${e.message || e}`); } finally { setBusy(''); }
  };

  const hapus = async p => {
    if (!window.confirm(`Hapus data pendaftar ${p.data?.Nama || p.data?.['Nama Kandidat'] || ''} secara permanen? Data pribadinya tidak bisa dikembalikan.`)) return;
    setBusy(p.id);
    try {
      const r = await supabase.from('pendaftaran').delete().eq('id', p.id);
      if (r.error) throw r.error;
      await muatSemua(); lapor('Data pendaftar dihapus.');
    } catch (e) { lapor(`Gagal menghapus: ${e.message || e}`); } finally { setBusy(''); }
  };

  return <div className="pdf-page">
    <section className="panel">
      <div className="panel-heading"><div><h3>Pendaftaran online</h3><p className="subtle">Calon karyawan dan karyawan baru mengisi data lewat tautan formulir. Tidak ada dokumen yang diunggah. Data hanya terlihat oleh akun yang diberi izin (Admin, HR, dan Editor tepercaya).</p></div>
        <button type="button" className="btn light mini" onClick={muatSemua}>Perbarui</button></div>
      <div className="module-tabs" role="tablist" style={{ marginBottom: 12 }}>
        <button type="button" role="tab" aria-selected={tab === 'pendaftar'} className={`module-tab ${tab === 'pendaftar' ? 'active' : ''}`} onClick={() => setTab('pendaftar')}>Pendaftar{hitung.baru ? ` (${hitung.baru} baru)` : ''}</button>
        <button type="button" role="tab" aria-selected={tab === 'tautan'} className={`module-tab ${tab === 'tautan' ? 'active' : ''}`} onClick={() => setTab('tautan')}>Tautan formulir</button>
        <button type="button" role="tab" aria-selected={tab === 'onboarding'} className={`module-tab ${tab === 'onboarding' ? 'active' : ''}`} onClick={() => setTab('onboarding')}>Checklist karyawan baru</button>
      </div>
      {err && <p className="pdf-galat">{err}</p>}
      {muat && !daftar.length && !tautan.length && !err && <p className="subtle">Memuat...</p>}

      {tab === 'pendaftar' && !err && <>
        <div className="pdf-filter">
          <select value={fStatus} onChange={e => setFStatus(e.target.value)} aria-label="Filter status"><option value="">Semua status</option><option value="baru">Baru</option><option value="diterima">Diterima</option><option value="ditolak">Ditolak</option></select>
          <select value={fJenis} onChange={e => setFJenis(e.target.value)} aria-label="Filter jenis"><option value="">Semua jenis</option><option value="kandidat">Calon karyawan</option><option value="karyawan">Karyawan baru</option></select>
        </div>
        {!tampil.length && !muat && <p className="subtle">Belum ada pendaftar{fStatus ? ` berstatus ${STATUS[fStatus].toLowerCase()}` : ''}. Buat tautan di tab Tautan formulir, lalu bagikan.</p>}
        <div className="pdf-list">
          {tampil.map(p => {
            const nama = p.data?.Nama || p.data?.['Nama Kandidat'] || '(tanpa nama)';
            const jab = p.data?.Jabatan || p.data?.['Jabatan Dilamar'] || '';
            const nik = digits(p.nik || p.data?.NIK);
            const adaKar = nik && nikAda.kar.has(nik); const adaRek = p.jenis === 'kandidat' && nik && nikAda.rek.has(nik);
            const terbuka = buka === p.id;
            return <article key={p.id} className={`pdf-item st-${p.status}`}>
              <button type="button" className="pdf-bar" onClick={() => setBuka(terbuka ? '' : p.id)} aria-expanded={terbuka}>
                <strong>{nama}</strong>
                <span>{JENIS[p.jenis]}{jab ? ` · ${jab}` : ''}</span>
                <small>{fmtTgl(p.dibuat_at)}</small>
                <em className={`pdf-badge st-${p.status}`}>{STATUS[p.status]}</em>
                {adaKar && <em className="pdf-badge peringatan">NIK sudah di Data Karyawan</em>}
                {adaRek && <em className="pdf-badge peringatan">NIK sudah di Rekrutmen</em>}
              </button>
              {terbuka && <div className="pdf-detail">
                <dl>{Object.entries(p.data || {}).map(([k, v]) => <div key={k}><dt>{labelDari(p.jenis, k)}</dt><dd>{String(v)}</dd></div>)}</dl>
                {p.catatan && <p className="subtle">Catatan: {p.catatan}</p>}
                {p.ditinjau_at && <p className="subtle">Ditinjau {fmtTgl(p.ditinjau_at)}</p>}
                <div className="pdf-aksi">
                  {p.status === 'baru' && (p.jenis === 'kandidat'
                    ? <button type="button" className="btn primary" disabled={busy === p.id} onClick={() => terimaKandidat(p)}>Masukkan ke Rekrutmen</button>
                    : <button type="button" className="btn primary" disabled={busy === p.id} onClick={() => terimaKaryawan(p)}>Buka di form Karyawan baru</button>)}
                  {p.status === 'baru' && <button type="button" className="btn light" disabled={busy === p.id} onClick={() => tolak(p)}>Tolak</button>}
                  <button type="button" className="btn light" disabled={busy === p.id} onClick={() => hapus(p)} style={{ color: '#b42318' }}>Hapus</button>
                </div>
              </div>}
            </article>;
          })}
        </div>
      </>}

      {tab === 'onboarding' && <TabOnboarding data={data} lapor={lapor} />}
      {tab === 'tautan' && !err && <TabTautan tautan={tautan} hitungPer={hitungPer} onChanged={muatSemua} lapor={lapor} />}
    </section>
  </div>;
}

function TabTautan({ tautan, hitungPer, onChanged, lapor }) {
  const [jenis, setJenis] = useState('kandidat');
  const [judul, setJudul] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [sampai, setSampai] = useState(tglInput(tambahHari(30)));
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState({});

  const buat = async e => {
    e.preventDefault();
    if (!sampai) { lapor('Isi tanggal berlaku sampai.'); return; }
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      let terakhir = null;
      for (let i = 0; i < 5; i += 1) {
        const kode = buatKode();
        const r = await supabase.from('pendaftaran_tautan').insert({
          kode, jenis, judul: judul.trim() || (jenis === 'kandidat' ? 'Formulir Lamaran' : 'Formulir Data Karyawan Baru'), jabatan: jabatan.trim() || null,
          berlaku_sampai: new Date(`${sampai}T23:59:00`).toISOString(), aktif: true, dibuat_oleh: u?.user?.id || null
        });
        if (!r.error) { terakhir = null; break; }
        terakhir = r.error; if (r.error.code !== '23505') break; // 23505 = kode kebetulan sama, coba kode lain
      }
      if (terakhir) throw terakhir;
      setJudul(''); setJabatan(''); lapor('Tautan dibuat. Salin atau bagikan ke WhatsApp.');
      await onChanged();
    } catch (er) { lapor(`Gagal membuat tautan: ${er.message || er}`); } finally { setBusy(false); }
  };

  const salin = async t => {
    const u = urlTautan(t.kode);
    try { await navigator.clipboard.writeText(u); lapor('Tautan disalin.'); } catch { window.prompt('Salin tautan ini:', u); }
  };
  const wa = t => {
    const teks = `${t.jenis === 'kandidat' ? 'Silakan isi formulir lamaran' : 'Silakan lengkapi data karyawan baru'} PT. Ryan Eka Pratama${t.jabatan ? ` (posisi ${t.jabatan})` : ''}:\n${urlTautan(t.kode)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(teks)}`, '_blank', 'noopener');
  };
  const toggle = async t => {
    const r = await supabase.from('pendaftaran_tautan').update({ aktif: !t.aktif }).eq('kode', t.kode);
    if (r.error) lapor(`Gagal mengubah: ${r.error.message}`); else await onChanged();
  };
  const perpanjang = async t => {
    const r = await supabase.from('pendaftaran_tautan').update({ aktif: true, berlaku_sampai: tambahHari(30).toISOString() }).eq('kode', t.kode);
    if (r.error) lapor(`Gagal memperpanjang: ${r.error.message}`); else { lapor('Tautan diperpanjang 30 hari.'); await onChanged(); }
  };
  const tampilQr = async t => {
    if (qr[t.kode]) { setQr(q => ({ ...q, [t.kode]: '' })); return; }
    try { const url = await QRCode.toDataURL(urlTautan(t.kode), { width: 260, margin: 1 }); setQr(q => ({ ...q, [t.kode]: url })); } catch { lapor('Gagal membuat QR.'); }
  };

  return <>
    <form className="pdf-buat" onSubmit={buat}>
      <h4>Buat tautan baru</h4>
      <div className="pdf-baris">
        <label>Untuk<select value={jenis} onChange={e => setJenis(e.target.value)}><option value="kandidat">Calon karyawan (lamaran)</option><option value="karyawan">Karyawan baru (data kepegawaian)</option></select></label>
        <label>Judul (opsional)<input value={judul} maxLength={80} onChange={e => setJudul(e.target.value)} placeholder="Contoh: Lowongan Operator DT" /></label>
        <label>Jabatan tetap (opsional)<input value={jabatan} maxLength={80} onChange={e => setJabatan(e.target.value)} placeholder="Kosong = pengisi mengetik sendiri" /></label>
        <label>Berlaku sampai<input type="date" value={sampai} min={tglInput(new Date())} onChange={e => setSampai(e.target.value)} /></label>
      </div>
      <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Membuat...' : 'Buat tautan'}</button>
    </form>
    {!tautan.length && <p className="subtle">Belum ada tautan.</p>}
    <div className="pdf-list">
      {tautan.map(t => {
        const mati = lamaKadaluarsa(t);
        return <article key={t.kode} className={`pdf-item${mati ? ' mati' : ''}`}>
          <div className="pdf-bar static">
            <strong>{t.judul}</strong>
            <span>{JENIS[t.jenis]}{t.jabatan ? ` · ${t.jabatan}` : ''}</span>
            <small>Kode {t.kode} · berlaku s.d. {t.berlaku_sampai ? fmtTgl(t.berlaku_sampai).split(',')[0] : '-'} · {hitungPer[t.kode] || 0} pengisi</small>
            <em className={`pdf-badge ${mati ? 'st-ditolak' : 'st-diterima'}`}>{!t.aktif ? 'Dinonaktifkan' : mati ? 'Kedaluwarsa' : 'Aktif'}</em>
          </div>
          <div className="pdf-detail">
            <code className="pdf-url">{urlTautan(t.kode)}</code>
            <div className="pdf-aksi">
              <button type="button" className="btn light" onClick={() => salin(t)}>Salin tautan</button>
              <button type="button" className="btn light" onClick={() => wa(t)}>Bagikan WhatsApp</button>
              <button type="button" className="btn light" onClick={() => tampilQr(t)}>{qr[t.kode] ? 'Sembunyikan QR' : 'Tampilkan QR'}</button>
              {mati && t.aktif !== false && <button type="button" className="btn light" onClick={() => perpanjang(t)}>Perpanjang 30 hari</button>}
              <button type="button" className="btn light" onClick={() => (mati && !t.aktif ? perpanjang(t) : toggle(t))}>{t.aktif ? 'Nonaktifkan' : 'Aktifkan lagi'}</button>
            </div>
            {qr[t.kode] && <img className="pdf-qr" src={qr[t.kode]} alt={`QR tautan ${t.kode}`} width="200" height="200" />}
          </div>
        </article>;
      })}
    </div>
  </>;
}

function TabOnboarding({ data, lapor }) {
  const [hari, setHari] = useState(90);
  const [hanyaKurang, setHanyaKurang] = useState(true);
  const [selesai, setSelesai] = useState({}); // `${amodi}|${item}` -> true
  const [muat, setMuat] = useState(true);
  const [err, setErr] = useState('');
  const orang = useMemo(() => karyawanBaru(data, hari), [data, hari]);

  useEffect(() => {
    let on = true;
    (async () => {
      const r = await supabase.from('onboarding_item').select('amodi,item,selesai').limit(5000);
      if (!on) return;
      if (r.error) setErr(`Gagal memuat checklist: ${r.error.message}. Menu ini hanya untuk akun yang diberi izin (Admin, HR, atau Editor dengan izin tulis Data_Rekrutmen).`);
      else setSelesai(Object.fromEntries((r.data || []).filter(x => x.selesai).map(x => [`${x.amodi}|${x.item}`, true])));
      setMuat(false);
    })();
    return () => { on = false; };
  }, []);

  const ubah = async (amodi, item, nilai) => {
    const kunci = `${amodi}|${item}`;
    setSelesai(s => { const n = { ...s }; if (nilai) n[kunci] = true; else delete n[kunci]; return n; }); // tampil dulu, simpan menyusul
    const r = nilai
      ? await supabase.from('onboarding_item').upsert({ amodi, item, selesai: true, tanggal: new Date().toISOString().slice(0, 10) }, { onConflict: 'amodi,item' })
      : await supabase.from('onboarding_item').delete().eq('amodi', amodi).eq('item', item);
    if (r.error) {
      setSelesai(s => { const n = { ...s }; if (nilai) delete n[kunci]; else n[kunci] = true; return n; });
      lapor(`Gagal menyimpan: ${r.error.message}`);
    }
  };

  const hitung = o => ITEM_ONBOARDING.filter(i => selesai[`${o.amodi}|${i}`]).length;
  const tampil = orang.filter(o => !hanyaKurang || hitung(o) < ITEM_ONBOARDING.length);
  const fmt = d => d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

  return <>
    <div className="pdf-filter">
      <select value={hari} onChange={e => setHari(Number(e.target.value))} aria-label="Masuk dalam"><option value={30}>Masuk 30 hari terakhir</option><option value={90}>Masuk 90 hari terakhir</option><option value={180}>Masuk 180 hari terakhir</option></select>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={hanyaKurang} onChange={e => setHanyaKurang(e.target.checked)} /> Hanya yang belum lengkap</label>
    </div>
    {err && <p className="pdf-galat">{err}</p>}
    {muat && !err && <p className="subtle">Memuat...</p>}
    {!muat && !err && !tampil.length && <p className="subtle">{orang.length ? 'Semua karyawan baru sudah lengkap.' : 'Tidak ada karyawan yang masuk pada rentang ini.'}</p>}
    <div className="pdf-list">
      {tampil.map(o => {
        const n = hitung(o);
        return <article key={o.amodi} className={`pdf-item ${n === ITEM_ONBOARDING.length ? 'st-diterima' : 'st-baru'}`}>
          <div className="pdf-bar static">
            <strong>{o.nama}</strong>
            <span>{o.jabatan} · {o.amodi}</span>
            <small>Masuk {fmt(o.masuk)}</small>
            <em className={`pdf-badge ${n === ITEM_ONBOARDING.length ? 'st-diterima' : 'st-baru'}`}>{n}/{ITEM_ONBOARDING.length}</em>
          </div>
          <div className="pdf-detail pdf-cek">
            {ITEM_ONBOARDING.map(i => <label key={i}><input type="checkbox" checked={!!selesai[`${o.amodi}|${i}`]} onChange={e => ubah(o.amodi, i, e.target.checked)} /> {i}</label>)}
          </div>
        </article>;
      })}
    </div>
  </>;
}
