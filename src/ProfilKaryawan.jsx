import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { DAY, DEPT, isLicense, licenseDocs, norm, today, toDate, val } from './utils.js';
import { virtualValue } from './employeeColumns.js';
import { groupsOf, isPlanned } from './training.js';
import { tautanAman } from './dokumen.js';
import { MOD_ABSENSI, adalahMagang, bacaKonfig, hariDalam, hariList, kosongAgg, pencocokAmodi, rekapAgg, tambahAgg } from './absensi.js';
import './dashboard.css';

// Profil lengkap satu karyawan: data kerja, lisensi, kompetensi, training, pembinaan, kontrak, absensi, dan dokumen.
// Semua diambil dari data yang sudah dimuat (hanya modul yang boleh dibaca akun ini yang ada isinya).
const POLA = /^[A-Za-z0-9_-]+\.jpg$/;
const BULAN3 = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];
const NAMA_BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl = v => { const d = toDate(v); return d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : (v === undefined || v === null || v === '' ? '—' : String(v)); };
const pct = v => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);
const teks = v => (v === undefined || v === null || String(v).trim() === '' ? '—' : String(v));

const ident = r => ({ ids: [val(r, 'AMODI', 'Amodi', 'NRP AMODI'), val(r, 'NRP')].filter(v => v !== undefined && v !== '').map(norm), nama: norm(val(r, 'Nama', 'NAMA', 'Nama Karyawan')) });

function Bagian({ judul, sub, children }) {
  return <section className="pf-sec"><h3>{judul}{sub && <small>{sub}</small>}</h3>{children}</section>;
}
const Kosong = ({ t }) => <p className="subtle" style={{ margin: 0 }}>{t}</p>;

const AKSI = { INSERT: 'Tambah', UPDATE: 'Ubah', DELETE: 'Hapus' };
const waktuLog = t => new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const nilaiLog = v => (v === null || v === undefined || v === '' ? '(kosong)' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const PRIBADI_LOG = /nik|npwp|ktp|alamat|telp|phone|bpjs|rekening|email|lahir|agama|keluarga|gaji/i;

// Riwayat perubahan baris Data Karyawan orang ini. Log audit hanya bisa dibaca admin, dan kolom data pribadi disamarkan.
function RiwayatPerubahan({ row }) {
  const [buka, setBuka] = useState(false);
  const [log, setLog] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!buka || log) return undefined;
    let on = true;
    (async () => {
      const [l, p] = await Promise.all([
        supabase.from('audit_log').select('id,waktu,user_id,aksi,data_lama,data_baru').eq('module', row.module || 'Data_Karyawan').eq('row_index', row.row_index).order('id', { ascending: false }).limit(50),
        supabase.from('profiles').select('user_id,display_name,username')
      ]);
      if (!on) return;
      if (l.error) { setErr(l.error.message); return; }
      const user = Object.fromEntries((p.data || []).map(x => [x.user_id, x.display_name || x.username || 'Pengguna']));
      setLog((l.data || []).map(x => ({ ...x, oleh: user[x.user_id] || '—' })));
    })();
    return () => { on = false; };
  }, [buka, log, row]);
  if (!buka) return <button type="button" className="btn light mini" onClick={() => setBuka(true)}>Tampilkan riwayat perubahan</button>;
  if (err) return <Kosong t={`Gagal memuat: ${err}`} />;
  if (!log) return <Kosong t="Memuat..." />;
  if (!log.length) return <Kosong t="Belum ada perubahan tercatat untuk karyawan ini." />;
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 260, overflowY: 'auto' }}>
      {log.map(x => {
        const kunci = x.aksi === 'UPDATE' ? Object.keys(x.data_baru || {}).filter(k => !PRIBADI_LOG.test(k)) : [];
        return (
          <li key={x.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
            <div><strong>{AKSI[x.aksi] || x.aksi}</strong> <small style={{ color: 'var(--text-2)' }}>{waktuLog(x.waktu)} • {x.oleh}</small></div>
            {x.aksi === 'UPDATE' && (kunci.length ? kunci.map(k => <div key={k} style={{ fontSize: '.75rem' }}>{k}: <span style={{ color: 'var(--text-2)' }}>{nilaiLog(x.data_lama?.[k])}</span> → <b>{nilaiLog(x.data_baru?.[k])}</b></div>) : <div style={{ fontSize: '.75rem', color: 'var(--text-2)' }}>Hanya kolom data pribadi yang berubah (tidak ditampilkan).</div>)}
          </li>);
      })}
    </ul>
  );
}

// Kartu QR: dipindai pengawas di lapangan untuk langsung membuka profil ini (tetap harus login).
// Isi QR hanya alamat aplikasi + AMODI/NRP, tanpa data pribadi.
export const tautanProfil = id => `${window.location.origin}/?profil=${encodeURIComponent(id)}`;

function KartuQr({ id, nama, jabatan }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let on = true;
    import('qrcode').then(m => m.default.toDataURL(tautanProfil(id), { margin: 1, width: 220, errorCorrectionLevel: 'M' })).then(u => { if (on) setSrc(u); }).catch(() => {});
    return () => { on = false; };
  }, [id]);
  const cetak = () => {
    const w = window.open('', '_blank', 'width=420,height=560');
    if (!w) return;
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    w.document.write(`<!doctype html><html><head><title>Kartu QR ${esc(nama)}</title><style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;margin:0;padding:24px}.k{border:1px solid #999;border-radius:12px;padding:16px 20px;text-align:center;width:240px}img{width:200px;height:200px}h3{margin:8px 0 2px;font-size:15px}p{margin:0;font-size:12px;color:#444}small{display:block;margin-top:8px;font-size:10px;color:#666}</style></head><body><div class="k"><strong style="font-size:12px">PT. RYAN EKA PRATAMA</strong><br><img src="${src}" alt="QR"><h3>${esc(nama)}</h3><p>${esc(jabatan)}</p><p>AMODI/NRP: ${esc(id)}</p><small>Pindai untuk melihat status lisensi &amp; kompetensi (perlu login)</small></div><script>onload=()=>{print()}<\/script></body></html>`);
    w.document.close();
  };
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      {src ? <img src={src} alt={`QR profil ${nama}`} width={160} height={160} style={{ background: '#fff', borderRadius: 8, padding: 4 }} /> : <div className="spinner" />}
      <div style={{ display: 'grid', gap: 8, maxWidth: 320 }}>
        <span className="subtle">Tempel di helm, ID card, atau kendaraan. Saat dipindai, profil ini terbuka setelah pengawas login.</span>
        <div><button type="button" className="btn light mini" onClick={cetak} disabled={!src}>Cetak kartu QR</button></div>
      </div>
    </div>
  );
}

export default function ProfilKaryawan({ row, data, onClose, isAdmin = false }) {
  const d = row.data || {};
  const nama = teks(val(d, 'Nama', 'Nama Karyawan'));
  const target = useMemo(() => ident(d), [d]);
  const milik = useMemo(() => r => { const i = ident(r); if (target.ids.length && i.ids.length) return i.ids.some(x => target.ids.includes(x)); return !!i.nama && i.nama === target.nama; }, [target]);
  const modul = m => data.filter(x => x.module === m).map(x => x.data || {}).filter(milik);
  const ada = m => data.some(x => x.module === m);

  // Foto (bucket privat, tautan sementara)
  const foto = String(val(d, 'Foto') ?? '');
  const [url, setUrl] = useState('');
  useEffect(() => {
    let on = true; setUrl('');
    if (!POLA.test(foto)) return undefined;
    supabase.storage.from('foto-karyawan').createSignedUrl(foto, 3600).then(({ data: s }) => { if (on && s?.signedUrl) setUrl(s.signedUrl); }).catch(() => {});
    return () => { on = false; };
  }, [foto]);
  useEffect(() => { const h = e => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);

  const t0 = today();
  const TARGET_ATR = useMemo(() => bacaKonfig(data).target, [data]);
  const lisensi = useMemo(() => licenseDocs(data).filter(x => milik(x.row)).sort((a, b) => a.exp - b.exp), [data, milik]);
  const kompetensi = useMemo(() => modul('Data_Kompetensi').filter(r => !isLicense(r)), [data, milik]); // eslint-disable-line react-hooks/exhaustive-deps
  const sp = useMemo(() => modul('REKAP_SP').sort((a, b) => (toDate(val(b, 'TANGGAL')) || 0) - (toDate(val(a, 'TANGGAL')) || 0)), [data, milik]); // eslint-disable-line react-hooks/exhaustive-deps
  const kontrak = useMemo(() => modul('Data_Kontrak').sort((a, b) => (toDate(val(b, 'Awal Kontrak')) || 0) - (toDate(val(a, 'Awal Kontrak')) || 0)), [data, milik]); // eslint-disable-line react-hooks/exhaustive-deps
  const atr = useMemo(() => modul('Data_ATR')[0] || null, [data, milik]); // eslint-disable-line react-hooks/exhaustive-deps

  // Training: plan dari TNA_Plan, selesai bila ada tanggal di TNA_Realisasi.
  const training = useMemo(() => {
    const plan = modul('TNA_Plan')[0]; const real = modul('TNA_Realisasi')[0];
    if (!plan) return null;
    const out = [];
    groupsOf(data).forEach(([cat, names]) => names.forEach(n => { if (isPlanned(val(plan, n))) out.push({ cat, n, tgl: real ? toDate(val(real, n)) : null }); }));
    return out;
  }, [data, milik]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dokumen (tautan Drive) dan absensi
  const dok = useMemo(() => {
    const key = norm(String(val(d, 'AMODI', 'Amodi', 'NRP') ?? '') || nama);
    const x = data.find(r => r.module === 'Data_Dokumen' && norm(r.data?.AMODI || r.data?.Nama || '') === key);
    return x ? x.data : null;
  }, [data, d, nama]);
  const absensi = useMemo(() => {
    const kary = data.filter(x => x.module === 'Data_Karyawan').map(x => ({ nama: val(x.data || {}, 'Nama', 'NAMA'), jabatan: String(val(x.data || {}, 'Jabatan') ?? ''), amodi: String(val(x.data || {}, 'AMODI', 'Amodi') ?? '').trim() }));
    const cocok = pencocokAmodi(kary);
    const amodi = String(val(d, 'AMODI', 'Amodi') ?? '').trim().toLowerCase();
    return data.filter(x => x.module === MOD_ABSENSI && x.data?.Periode && !adalahMagang(x.data.Jabatan)).filter(x => {
      const manual = String(x.data.AMODI || '').trim().toLowerCase();
      if (manual) return !!amodi && manual === amodi;
      const m = cocok(String(x.data.Nama || ''), String(x.data.Jabatan || ''));
      return m ? (!!amodi && m.amodi.toLowerCase() === amodi) : norm(x.data.Nama) === target.nama;
    }).map(x => { const p = x.data.Periode; const a = kosongAgg(); hariList(x.data, hariDalam(p)).forEach(k => { if (k) a[k] += 1; }); return { p, a, r: rekapAgg(a) }; }).sort((u, v) => (u.p < v.p ? -1 : 1));
  }, [data, d, target]);
  const ytdAbs = useMemo(() => {
    const th = absensi.length ? absensi[absensi.length - 1].p.slice(0, 4) : '';
    const a = absensi.filter(x => x.p.startsWith(th)).reduce((s, x) => tambahAgg(s, x.a), kosongAgg());
    return absensi.length ? { th, r: rekapAgg(a) } : null;
  }, [absensi]);

  const baris = [
    ['AMODI', val(d, 'AMODI', 'Amodi', 'NRP AMODI')], ['NRP', val(d, 'NRP')], ['Jabatan', val(d, 'Jabatan')], ['Departemen', val(d, ...DEPT)],
    ['Status karyawan', val(d, 'Status Karyawan')], ['Tanggal masuk', tgl(val(d, 'Tanggal Masuk'))], ['Masa kerja', String(virtualValue('#masa', d, 0) || '')],
    ['Umur', String(virtualValue('#umur', d, 0) || '')], ['Contact person', val(d, 'Contact Person', 'CP')], ['Contact darurat', val(d, 'HP Istri', 'Contact Darurat', 'Kontak Darurat')]
  ].filter(([, v]) => v !== undefined && v !== '' && v !== '—' && v !== '-');
  const sisa = x => Math.round((x - t0) / DAY);
  const idQr = String(val(d, 'AMODI', 'Amodi', 'NRP AMODI', 'NRP') ?? '').trim();
  const ini = nama.split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const dokKunci = dok ? Object.keys(dok).filter(k => k !== 'AMODI' && k !== 'Nama' && tautanAman(dok[k])).sort() : [];
  const doneT = training ? training.filter(x => x.tgl).length : 0;

  return (
    <div className="fk-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pf-modal" role="dialog" aria-label={`Profil ${nama}`}>
        <div className="pf-head">
          <div className="fk-foto" style={{ background: url ? 'var(--surface-2)' : 'var(--accent)' }}>{url ? <img src={url} alt={`Foto ${nama}`} onError={() => setUrl('')} /> : <span>{ini}</span>}</div>
          <div style={{ flex: 1, minWidth: 0 }}><h2>{nama}</h2><small>{teks(val(d, 'Jabatan'))} • {teks(val(d, ...DEPT))}</small></div>
          <button type="button" className="btn light" onClick={onClose}>Tutup</button>
        </div>
        <div className="pf-body">
          <Bagian judul="Data kerja"><div className="pf-kv">{baris.map(([k, v]) => <div key={k}><em>{k}</em><span>{String(v)}</span></div>)}</div></Bagian>

          {idQr && <Bagian judul="Kartu QR" sub="untuk pengecekan di lapangan"><KartuQr id={idQr} nama={nama} jabatan={teks(val(d, 'Jabatan'))} /></Bagian>}

          <Bagian judul="Lisensi" sub={`${lisensi.length} dokumen`}>
            {lisensi.length ? <table className="ttable"><thead><tr><th>Jenis</th><th>Berlaku s.d.</th><th>Sisa</th><th>Status</th><th>Berkas</th></tr></thead><tbody>
              {lisensi.map(l => { const s = sisa(l.exp); const u = dok ? tautanAman(dok[l.type]) : ''; return <tr key={l.k}><td>{l.type}</td><td>{tgl(l.exp)}</td><td>{s < 0 ? `lewat ${-s} hari` : `${s} hari`}</td><td><span className="badge" data-tone={s < 0 ? 'red' : s <= 30 ? 'amber' : 'green'}>{s < 0 ? 'Lewat' : s <= 30 ? 'Segera' : 'Aktif'}</span></td><td>{u ? <a className="foto-badge" href={u} target="_blank" rel="noopener noreferrer">Buka</a> : '—'}</td></tr>; })}
            </tbody></table> : <Kosong t="Belum ada tanggal lisensi." />}
          </Bagian>

          <Bagian judul="Kompetensi" sub={ada('Data_Kompetensi') ? `${kompetensi.length} catatan` : 'tidak ada akses'}>
            {kompetensi.length ? <table className="ttable"><thead><tr><th>Kompetensi</th><th>Kategori</th><th>No. Registrasi</th><th>Tgl sertifikat</th><th>Expired</th></tr></thead><tbody>
              {kompetensi.map((r, i) => <tr key={i}><td>{teks(val(r, 'Kompetensi'))}</td><td>{teks(val(r, 'Kategori'))}</td><td>{teks(val(r, 'No. Registrasi'))}</td><td>{tgl(val(r, 'Tgl Sertifikat'))}</td><td>{tgl(val(r, 'Expired'))}</td></tr>)}
            </tbody></table> : <Kosong t="Tidak ada catatan kompetensi." />}
          </Bagian>

          <Bagian judul="Training" sub={training ? `${doneT} dari ${training.length} selesai` : ''}>
            {training && training.length ? <table className="ttable"><thead><tr><th>Training</th><th>Kategori</th><th>Realisasi</th></tr></thead><tbody>
              {training.map(x => <tr key={x.n}><td>{x.n}</td><td>{x.cat}</td><td>{x.tgl ? tgl(x.tgl) : <span className="badge" data-tone="amber">Belum</span>}</td></tr>)}
            </tbody></table> : <Kosong t="Tidak ada training yang direncanakan." />}
          </Bagian>

          <Bagian judul="Pembinaan / SP" sub={`${sp.length} catatan`}>
            {sp.length ? <table className="ttable"><thead><tr><th>Tanggal</th><th>Jenis</th><th>Pelanggaran</th><th>Status</th><th>Berlaku</th></tr></thead><tbody>
              {sp.map((r, i) => <tr key={i}><td>{tgl(val(r, 'TANGGAL'))}</td><td>{teks(val(r, 'JENIS PEMBINAAN'))}</td><td style={{ whiteSpace: 'normal', minWidth: 200 }}>{teks(val(r, 'DESKRIPSI PELANGGARAN'))}</td><td>{teks(val(r, 'STATUS'))}</td><td>{teks(val(r, 'MASA BERLAKU'))}</td></tr>)}
            </tbody></table> : <Kosong t="Tidak ada catatan pembinaan." />}
          </Bagian>

          <Bagian judul="Kontrak" sub={`${kontrak.length} catatan`}>
            {kontrak.length ? <table className="ttable"><thead><tr><th>Awal</th><th>Akhir</th><th>Keterangan</th></tr></thead><tbody>
              {kontrak.map((r, i) => <tr key={i}><td>{tgl(val(r, 'Awal Kontrak'))}</td><td>{tgl(val(r, 'Akhir Kontrak'))}</td><td>{teks(val(r, 'Keterangan'))}</td></tr>)}
            </tbody></table> : <Kosong t="Tidak ada catatan kontrak." />}
          </Bagian>

          <Bagian judul="Absensi" sub={ytdAbs ? `ATR year to date ${ytdAbs.th}: ${pct(ytdAbs.r.atr)}` : ''}>
            {absensi.length ? <table className="ttable"><thead><tr><th>Bulan</th><th>Kerja</th><th>Off</th><th>P1</th><th>P2</th><th>S</th><th>A</th><th>C</th><th>L</th><th>SC</th><th>ATR</th></tr></thead><tbody>
              {absensi.map(x => <tr key={x.p}><td>{NAMA_BLN[Number(x.p.slice(5)) - 1]} {x.p.slice(0, 4)}</td><td>{x.r.kerja}</td><td>{x.r.Off}</td><td>{x.r.P1}</td><td>{x.r.P2}</td><td>{x.r.S}</td><td>{x.r.A}</td><td>{x.r.C}</td><td>{x.r.L}</td><td>{x.r.SC}</td><td><b style={x.r.atr !== null && x.r.atr < TARGET_ATR ? { color: 'var(--alert)' } : undefined}>{pct(x.r.atr)}</b></td></tr>)}
              {ytdAbs && <tr style={{ fontWeight: 800 }}><td>YTD {ytdAbs.th}</td><td>{ytdAbs.r.kerja}</td><td>{ytdAbs.r.Off}</td><td>{ytdAbs.r.P1}</td><td>{ytdAbs.r.P2}</td><td>{ytdAbs.r.S}</td><td>{ytdAbs.r.A}</td><td>{ytdAbs.r.C}</td><td>{ytdAbs.r.L}</td><td>{ytdAbs.r.SC}</td><td>{pct(ytdAbs.r.atr)}</td></tr>}
            </tbody></table> : <Kosong t="Belum ada data absensi untuk karyawan ini." />}
            {atr && <p className="subtle" style={{ margin: '8px 0 0' }}>ATR di menu ATR: {BULAN3.filter(m => val(atr, m) !== undefined).map(m => `${m} ${teks(val(atr, m))}`).join(' • ') || '—'}{val(atr, 'YTD') !== undefined ? ` • YTD ${teks(val(atr, 'YTD'))}` : ''}</p>}
          </Bagian>

          {isAdmin && <Bagian judul="Riwayat perubahan" sub="khusus admin"><RiwayatPerubahan row={row} /></Bagian>}

          <Bagian judul="Dokumen" sub={ada('Data_Dokumen') ? '' : 'tidak ada akses'}>
            {dokKunci.length ? <div className="pf-dok">{dokKunci.map(k => <a key={k} className="foto-badge" href={tautanAman(dok[k])} target="_blank" rel="noopener noreferrer">{k}</a>)}</div> : <Kosong t="Belum ada tautan dokumen." />}
          </Bagian>
        </div>
      </div>
    </div>
  );
}
