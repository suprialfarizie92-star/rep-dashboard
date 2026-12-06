// Logika murni bagian laporan SHE lanjutan: PICA manpower, rekap penyakit, Meeting KKP (MOM), KK, BMI, struktur organisasi.
import { toIso } from './smkp.js';

export const M5 = { pica: 'SHE_PICA', penyakit: 'SHE_Penyakit', kkp: 'SHE_KKP', mom: 'SHE_MOM', kk: 'SHE_KK', bmi: 'SHE_BMI', lamp: 'SHE_Lampiran' };
export const STATUS_PICA = ['Open', 'Continue', 'Closed'];
const rowsOf = (data, m) => (data || []).filter(x => x.module === m).map(x => ({ row_index: x.row_index, ...(x.data || {}) }));
const inMonth = (r, y, m) => Number(r.Tahun) === y && Number(r.Bulan) === m + 1;
export const list = v => String(v ?? '').split('|').map(s => s.trim()).filter(Boolean);
export const join = a => a.join('|');
const n0 = v => { const x = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();
export const pctN = v => (v === null || v === undefined ? '—' : `${(v * 100).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

/** PICA kebutuhan manpower: diambil langsung dari menu Database Manpower (modul Data_PICA), tanpa input ganda. */
const pickKey = (r, re) => { const k = Object.keys(r).find(x => re.test(x) && r[x] !== '' && r[x] !== null && r[x] !== undefined); return k === undefined ? undefined : r[k]; };
const isClosed = v => /(closed|close|selesai|complete|completed)/i.test(String(v ?? ''));
export const buildPica = (data) => (data || []).filter(x => x.module === 'Data_PICA').map(x => x.data || {}).map((r, i) => {
  const vals = Object.values(r).filter(v => v !== '' && v !== null && v !== undefined).map(String);
  const due = pickKey(r, /target|due|deadline|selesai/i);
  const st = pickKey(r, /^status$/i);
  return {
    No: i + 1,
    Problem: String(pickKey(r, /temuan|masalah|isu|issue|gap|uraian|jabatan|posisi|item/i) ?? vals[0] ?? ''),
    Action: String(pickKey(r, /tindak|action|rencana|progress|keterangan|deskripsi/i) ?? ''),
    PIC: String(pickKey(r, /^pic/i) ?? ''),
    'Due Date': due === undefined ? '' : (toIso(due) || String(due)),
    Status: st === undefined ? 'Open' : (isClosed(st) ? 'Closed' : String(st))
  };
});

/** MOM dari Excel/CSV: baris judul dicari otomatis, bagian "bulan lalu" / "bulan ini" dikenali dari baris pemisah. */
export function parseMom(XLSX, wb) {
  const out = [];
  const remark = v => { const t = String(v ?? '').trim(); return /clos|selesai|done/i.test(t) ? 'Closed' : /continue|lanjut|progress|proses/i.test(t) ? 'Continue' : 'Open'; };
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
    let cols = null; let sek = 'Bulan ini';
    for (const row of grid) {
      const cells = row.map(c => clean(c));
      const filled = cells.filter(Boolean);
      if (!filled.length) continue;
      const hi = cells.findIndex(c => /problem|permasalahan|pembahasan|topik/i.test(c));
      if (hi >= 0 && cells.some(c => /action|tindak/i.test(c))) {
        const f = re => cells.findIndex(c => re.test(c));
        cols = { problem: hi, action: f(/action|tindak/i), pic: f(/^pic/i), issue: f(/issue|terbit|tgl.*mulai/i), due: f(/due|target/i), remark: f(/remark|status|ket/i) };
        continue;
      }
      if (filled.length <= 2 && /bulan\s*lalu|previous|last\s*month/i.test(filled.join(' '))) { sek = 'Bulan lalu'; continue; }
      if (filled.length <= 2 && /bulan\s*ini|current|this\s*month/i.test(filled.join(' '))) { sek = 'Bulan ini'; continue; }
      if (!cols) continue;
      const problem = cells[cols.problem];
      if (!problem) continue;
      const g = i => (i >= 0 ? row[i] : '');
      out.push({ Seksi: sek, Problem: problem, Action: clean(g(cols.action)), PIC: clean(g(cols.pic)), 'Issue Date': toIso(g(cols.issue)), 'Due Date': toIso(g(cols.due)), Remark: remark(g(cols.remark)) });
    }
    if (out.length) break;
  }
  return out;
}

/** Rekap penyakit tahunan (PAK atau KAPTK): per bulan sampai bulan terpilih; bulan tanpa kejadian tampil NIHIL. */
export function buildPenyakit(data, y, jenis, upTo) {
  const all = rowsOf(data, M5.penyakit).filter(r => Number(r.Tahun) === y && r.Jenis === jenis);
  return Array.from({ length: upTo + 1 }, (_, m) => ({ m, items: all.filter(r => Number(r.Bulan) === m + 1).sort((a, b) => String(a.Tanggal).localeCompare(String(b.Tanggal)) || a.row_index - b.row_index) }));
}

export function buildKkp(data, y, m) {
  const head = rowsOf(data, M5.kkp).find(r => inMonth(r, y, m)) || null;
  const items = rowsOf(data, M5.mom).filter(r => inMonth(r, y, m)).sort((a, b) => Number(a.No) - Number(b.No));
  return { head, lalu: items.filter(r => r.Seksi === 'Bulan lalu'), ini: items.filter(r => r.Seksi !== 'Bulan lalu'), fotos: list(head?.['Foto Meeting']), absen: list(head?.['Foto Absensi']) };
}

/** Struktur organisasi: gambar terbaru pada bulan terpilih atau sebelumnya. */
export function buildStruktur(data, y, m) {
  const rows = rowsOf(data, M5.lamp).filter(r => r.Jenis === 'struktur' && (Number(r.Tahun) < y || (Number(r.Tahun) === y && Number(r.Bulan) <= m + 1)))
    .sort((a, b) => Number(b.Tahun) * 100 + Number(b.Bulan) - (Number(a.Tahun) * 100 + Number(a.Bulan)));
  return rows[0] ? { ...rows[0], path: list(rows[0].Foto)[0] || '' } : null;
}

/** Bagan struktur organisasi yang bisa diedit: satu catatan per bulan berisi daftar posisi {id, parent, jabatan, nama}.
 *  Bulan tanpa catatan memakai bagan bulan terakhir sebelumnya. */
export const orgIdx = (y, m) => 1000000000 + (y - 2000) * 100 + (m + 1);
export function buildOrg(data, y, m) {
  const rows = rowsOf(data, M5.lamp).filter(r => r.Jenis === 'orgchart' && (Number(r.Tahun) < y || (Number(r.Tahun) === y && Number(r.Bulan) <= m + 1)))
    .sort((a, b) => Number(b.Tahun) * 100 + Number(b.Bulan) - (Number(a.Tahun) * 100 + Number(a.Bulan)));
  const r = rows[0];
  if (!r) return { nodes: [], from: null, own: false };
  let nodes = r.Nodes;
  if (typeof nodes === 'string') { try { nodes = JSON.parse(nodes); } catch { nodes = []; } }
  if (!Array.isArray(nodes)) nodes = [];
  return { nodes, from: { y: Number(r.Tahun), m: Number(r.Bulan) - 1 }, own: Number(r.Tahun) === y && Number(r.Bulan) === m + 1 };
}

const ach = (a, p) => (p > 0 ? a / p : null);

/** Daftar orang tetap (roster) disimpan di modul yang sama dengan data bulanan, dengan penanda Roster = 1.
 *  Orang di roster muncul setiap bulan (kosong bila belum ada data) sampai dihapus. */
export const personKey = r => String(r?.NRP || '').trim().toUpperCase() || String(r?.Nama || '').trim().toUpperCase();
export const KK_ID = ['NRP', 'NRPSAP', 'Nama', 'Usia', 'Jabatan', 'Perusahaan'];
export const BMI_ID = ['NRP', 'Nama', 'Umur', 'Jabatan', 'Perusahaan', 'TBAwal', 'BBAwal', 'BMIAwal', 'LPAwal'];
function peopleOf(data, module, idKeys, y, m) {
  const all = rowsOf(data, module);
  const stored = all.filter(r => !r.Roster && inMonth(r, y, m)).sort((a, b) => Number(a.No) - Number(b.No) || a.row_index - b.row_index);
  const idOf = r => Object.fromEntries(idKeys.map(k => [k, r[k] ?? '']));
  let roster = all.filter(r => r.Roster).sort((a, b) => a.row_index - b.row_index);
  // Belum ada daftar tetap: nama diteruskan dari bulan terakhir yang punya data (tersimpan jadi daftar tetap saat ada perubahan pertama).
  let carried = false; let from = null;
  if (!roster.length) {
    const hist = all.filter(r => !r.Roster); const cur = y * 12 + m; let best = -1;
    hist.forEach(r => { const k = Number(r.Tahun) * 12 + Number(r.Bulan) - 1; if (Number.isFinite(k) && k <= cur && k > best) best = k; });
    if (best >= 0) {
      roster = hist.filter(r => Number(r.Tahun) * 12 + Number(r.Bulan) - 1 === best).sort((a, b) => Number(a.No) - Number(b.No) || a.row_index - b.row_index).map((r, i) => ({ ...idOf(r), row_index: i + 1 }));
      carried = roster.length > 0; from = { y: Math.floor(best / 12), m: best % 12 };
    }
  }
  const byKey = new Map(stored.map(r => [personKey(r), r]));
  const used = new Set();
  const fromRoster = roster.map(p => {
    const k = personKey(p); used.add(k); const mr = byKey.get(k);
    // Identitas: nilai bulan ini dipakai bila terisi, kalau kosong baru memakai daftar tetap (sebelumnya daftar tetap yang kosong menimpa data hasil impor).
    const idMerge = mr ? Object.fromEntries(idKeys.map(f => [f, mr[f] !== undefined && mr[f] !== null && mr[f] !== '' ? mr[f] : (p[f] ?? '')])) : null;
    return mr ? { ...mr, ...idMerge, pid: p.row_index, rowIdx: mr.row_index } : { Tahun: y, Bulan: m + 1, ...idOf(p), pid: p.row_index, rowIdx: null };
  });
  const only = stored.filter(r => !used.has(personKey(r))).map(r => ({ ...r, pid: null, rowIdx: r.row_index }));
  const rows = [...fromRoster, ...only].map((r, i) => ({ ...r, No: i + 1 }));
  return { rows, stored, roster, only, carried, from };
}

/** Status otomatis: periode 1 (tanggal dan tempat P1 terisi), periode 2 (hanya P2 terisi), rutin (keduanya terisi). Bila belum ada yang terisi, dipakai status tersimpan. */
const terisi = (a, b) => Boolean(String(a ?? '').trim() && String(b ?? '').trim());
export const statusKontrol = (r, k1, k2) => {
  const p1 = terisi(r[`${k1} Tanggal`], r[`${k1} Tempat`]); const p2 = terisi(r[`${k2} Tanggal`], r[`${k2} Tempat`]);
  return p1 && p2 ? 'Rutin' : p1 ? 'Periode 1' : p2 ? 'Periode 2' : (r.Status || '');
};
const idn = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** AMODI dan NRP dipisah: AMODI diambil dari data karyawan (kolom AMODI) dengan mencocokkan NRP, NRP SAP, atau nama; NRP dari data KK/BMI, atau dari data karyawan bila kosong. */
export function idsOf(r, emps = []) {
  const ids = [r.NRP, r.NRPSAP].map(idn).filter(Boolean);
  const e = emps.find(x => [x.amodi, x.nrp].map(idn).some(i => i && ids.includes(i))) || emps.find(x => idn(x.nama) && idn(x.nama) === idn(r.Nama));
  return { Amodi: (e && e.amodi) || '', Nrp: r.NRP || (e && e.nrp) || r.NRPSAP || '' };
}
export function buildKK(data, y, m, emps = []) {
  const P0 = peopleOf(data, M5.kk, KK_ID, y, m); const { stored, roster, only } = P0; const rows = P0.rows.map(r => ({ ...r, ...idsOf(r, emps), Status: statusKontrol(r, 'P1', 'P2') }));
  const p1 = rows.filter(r => r['P1 Tanggal'] || r['P1 Hasil']).length; const p2 = rows.filter(r => r['P2 Tanggal'] || r['P2 Hasil']).length;
  return { rows, stored, roster, only, carried: P0.carried, from: P0.from, n: rows.length, p1, p2, a1: ach(p1, rows.length), a2: ach(p2, rows.length), mtd: ach(p1 + p2, rows.length * 2) };
}

/** TB boleh dalam cm (160) atau meter (1,6). Nilai kosong atau 0 dianggap belum diisi. */
export const bmiOf = (tb, bb) => { const t = n0(tb); const w = n0(bb); const h = t > 3 ? t / 100 : t; return h && w ? w / (h * h) : null; };
export const bmiTone = v => (v === null ? undefined : v >= 30 ? 'red' : v >= 25 ? 'amber' : 'green');
export function buildBMI(data, y, m, emps = []) {
  const P = peopleOf(data, M5.bmi, BMI_ID, y, m);
  const pos = v => { const x = n0(v); return x > 0 ? x : null; };
  const rows = P.rows.map(r => {
    // BMI awal: nilai dari Excel bila ada (sama dengan laporan), kalau tidak dihitung dari TB dan BB awal. Kosong tidak lagi dibaca sebagai 0.
    const bmi0 = pos(r.BMIAwal) ?? bmiOf(r.TBAwal, r.BBAwal);
    const bmi1 = bmiOf(r['W12 TB'], r['W12 BB']); const bmi2 = bmiOf(r['W34 TB'], r['W34 BB']);
    const last = bmi2 ?? bmi1;
    // Reduction = (BMI terakhir - BMI awal) / BMI awal. Positif berarti BMI naik, negatif berarti turun.
    return { ...r, ...idsOf(r, emps), Status: statusKontrol(r, 'W12', 'W34'), bmi0, bmi1, bmi2, reduction: bmi0 && last ? (last - bmi0) / bmi0 : null };
  });
  const p1 = rows.filter(r => r.bmi1 !== null).length; const p2 = rows.filter(r => r.bmi2 !== null).length;
  return { rows, stored: P.stored, roster: P.roster, only: P.only, carried: P.carried, from: P.from, n: rows.length, p1, p2, a1: ach(p1, rows.length), a2: ach(p2, rows.length), mtd: ach(p1 + p2, rows.length * 2) };
}

/** Pengawas & tenaga teknis: penyesuaian khusus laporan (hapus atau ubah baris) disimpan di SHE_Lampiran, Jenis = 'pengawas'. */
export const pengawasKey = k => [k.nrp, k.nama, k.kompetensi, k.reg].map(x => String(x || '').trim().toLowerCase()).join('|');
export const buildPengOv = data => new Map(rowsOf(data, M5.lamp).filter(r => r.Jenis === 'pengawas' && r.Key).map(r => [r.Key, r]));

function sheetRows(XLSX, ws) {
  const ref = XLSX.utils.decode_range(ws['!ref']); ref.s.r = 0; ref.s.c = 0; ws['!ref'] = XLSX.utils.encode_range(ref);
  return XLSX.utils.sheet_to_json(ws, { header: 'A', raw: true, defval: null, blankrows: false });
}
const sheetBy = (wb, re, test) => { const n = wb.SheetNames.find(s => re.test(s)) || wb.SheetNames.find(s => test(sheetRows(wb.XLSX || null, wb.Sheets[s]))); return n; };

/** KK: hanya kolom yang tampil di laporan (tanpa kategori penyakit dan catatan pengobatan awal). */
export function parseKk(XLSX, wb) {
  const name = wb.SheetNames.find(s => /^kk$/i.test(s.trim())) || wb.SheetNames[0];
  const rows = [];
  sheetRows(XLSX, wb.Sheets[name]).forEach(r => {
    if (typeof r.B !== 'number' || !clean(r.E)) return;
    rows.push({
      No: r.B, NRP: clean(r.C), NRPSAP: clean(r.D), Nama: clean(r.E).toUpperCase(), Usia: n0(r.F) ?? '', Jabatan: clean(r.G), Perusahaan: clean(r.H),
      'P1 Tanggal': toIso(r.K) || clean(r.K), 'P1 Tempat': clean(r.L), 'P1 Hasil': clean(r.M), 'P1 Catatan': clean(r.N), 'P1 Obat': clean(r.O),
      'P2 Tanggal': toIso(r.P) || clean(r.P), 'P2 Tempat': clean(r.Q), 'P2 Hasil': clean(r.R), 'P2 Catatan': clean(r.S), 'P2 Obat': clean(r.T), Status: clean(r.U)
    });
  });
  return rows;
}
/** BMI: kolom dibaca dari judul header (format laporan: No, NRP, Nama, Umur, Jabatan, Perusahaan, TB, BB, BMI, LP, lalu W1&2 dan W3&4).
 *  Bila header tidak dikenali, dipakai posisi kolom lama. Nilai BMI selalu dihitung ulang dari TB dan BB. */
export function parseBmi(XLSX, wb) {
  const name = wb.SheetNames.find(s => /^bmi$/i.test(s.trim())) || wb.SheetNames[wb.SheetNames.length - 1];
  const all = sheetRows(XLSX, wb.Sheets[name]);
  const nv = v => { const x = n0(v); return x ? x : ''; };
  const colN = k => XLSX.utils.decode_col(k);
  const lab = v => clean(v);
  const hi = all.findIndex(r => Object.values(r).some(v => /^nrp$/i.test(lab(v))) && Object.values(r).some(v => /^nama/i.test(lab(v))));
  let si = -1;
  if (hi >= 0) for (let i = hi; i < Math.min(all.length, hi + 4); i += 1) { if (Object.values(all[i]).filter(v => /tgl.*kontrol|tanggal.*kontrol/i.test(lab(v))).length >= 1) { si = i; break; } }
  const rows = [];
  if (hi < 0 || si < 0) {
    all.forEach(r => {
      if (typeof r.B !== 'number' || !clean(r.E)) return;
      rows.push({
        No: r.B, NRP: clean(r.C), Nama: clean(r.E).toUpperCase(), Jabatan: clean(r.G), Perusahaan: clean(r.H),
        'W12 Tanggal': toIso(r.N) || clean(r.N), 'W12 Tempat': clean(r.O), 'W12 TB': n0(r.P) ?? '', 'W12 BB': n0(r.Q) ?? '',
        'W34 Tanggal': toIso(r.S) || clean(r.S), 'W34 Tempat': clean(r.T), 'W34 TB': n0(r.U) ?? '', 'W34 BB': n0(r.V) ?? '', Status: clean(r.X)
      });
    });
    return rows;
  }
  const H = all[hi]; const S = all[si];
  const tk = Object.keys(S).filter(k => /tgl.*kontrol|tanggal.*kontrol/i.test(lab(S[k]))).sort((a, b) => colN(a) - colN(b));
  const HS = all.slice(hi, si + 1); // judul Reduction dan Status bisa berada di baris kedua header (sel gabungan)
  const endKeys = HS.flatMap(r => Object.keys(r).filter(k => colN(k) >= colN(tk[0]) && /reduc|reduksi|^status/i.test(lab(r[k]))).map(colN));
  const endAll = endKeys.length ? Math.min(...endKeys) : Infinity;
  const ranges = [[colN(tk[0]), tk[1] ? colN(tk[1]) - 1 : endAll - 1]];
  if (tk[1]) ranges.push([colN(tk[1]), endAll - 1]);
  const idKeys = Object.keys(H).filter(k => colN(k) < colN(tk[0])).sort((a, b) => colN(a) - colN(b));
  const idc = re => idKeys.find(k => re.test(lab(H[k])));
  const C = { no: idc(/^no\.?$/i), nrp: idc(/^nrp$/i), nama: idc(/^nama/i), umur: idc(/^(umur|usia)/i), jab: idc(/^jabatan/i), per: idc(/^perusahaan/i), tb: idc(/^tb/i), bb: idc(/^bb/i), bmi: idc(/^bmi/i), lp: idc(/^lp/i) };
  const statusK = HS.map(r => Object.keys(r).find(k => colN(k) >= colN(tk[0]) && /^status/i.test(lab(r[k])))).find(Boolean);
  const per = ranges.map(([a, b]) => {
    const ks = Object.keys(S).filter(k => colN(k) >= a && colN(k) <= b).sort((x, y) => colN(x) - colN(y));
    const f = re => ks.find(k => re.test(lab(S[k])));
    const tb = f(/^tb/i); const bb = f(/^bb/i); const bmi = f(/^bmi/i);
    // Kolom tanpa judul di antara BB dan BMI dianggap LP periode tersebut.
    const lp = f(/^lp/i) || (bb && bmi ? ks.find(k => colN(k) > colN(bb) && colN(k) < colN(bmi)) : undefined);
    return { tgl: ks[0], tempat: f(/tempat|lokasi/i), tb, bb, lp };
  });
  const g = (r, k) => (k ? r[k] : null);
  all.slice(si + 1).forEach(r => {
    const nama = clean(g(r, C.nama));
    if (!nama || (C.no && typeof r[C.no] !== 'number')) return;
    const row = {
      No: C.no ? r[C.no] : rows.length + 1, NRP: clean(g(r, C.nrp)), Nama: nama.toUpperCase(), Umur: nv(g(r, C.umur)), Jabatan: clean(g(r, C.jab)), Perusahaan: clean(g(r, C.per)),
      TBAwal: nv(g(r, C.tb)), BBAwal: nv(g(r, C.bb)), BMIAwal: nv(g(r, C.bmi)), LPAwal: nv(g(r, C.lp)), Status: clean(g(r, statusK))
    };
    [['W12', per[0]], ['W34', per[1]]].forEach(([pre, q]) => {
      row[`${pre} Tanggal`] = q ? (toIso(g(r, q.tgl)) || clean(g(r, q.tgl))) : ''; row[`${pre} Tempat`] = q ? clean(g(r, q.tempat)) : '';
      row[`${pre} TB`] = q ? nv(g(r, q.tb)) : ''; row[`${pre} BB`] = q ? nv(g(r, q.bb)) : ''; row[`${pre} LP`] = q ? nv(g(r, q.lp)) : '';
    });
    rows.push(row);
  });
  return rows;
}
