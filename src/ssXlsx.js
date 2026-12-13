// Ekspor Suggestion System ke Excel dengan tata letak yang sama persis dengan file asli (Form MSD/F-024 Revisi 2).
// Cetakan (public/template-ss.xlsx) berisi sheet, gaya, logo, dan lebar kolom dari file asli; di sini hanya isinya yang diganti.
// Satu ide = satu sheet. Foto sebelum/sesudah (foto pertama) ditanam di kotak foto form.
import { listFoto } from './ss.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colNo = c => c.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const serial = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : null; };

// Ganti isi satu sel (gaya sel tetap). Bila sel belum ada di baris, disisipkan sesuai urutan kolom.
function setCell(xml, ref, val, jenis) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(/>|>[\\s\\S]*?</c>)`);
  const m = re.exec(xml);
  const gaya = m ? (/ s="(\d+)"/.exec(m[1]) || [])[1] : null;
  const s = gaya ? ` s="${gaya}"` : '';
  let baru;
  if (val === '' || val == null) baru = `<c r="${ref}"${s}/>`;
  else if (jenis === 'n') baru = `<c r="${ref}"${s} t="n"><v>${val}</v></c>`;
  else baru = `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(val)}</t></is></c>`;
  if (m) return xml.replace(re, () => baru);
  const [, huruf, baris] = /^([A-Z]+)(\d+)$/.exec(ref);
  const rr = new RegExp(`(<row r="${baris}"[^>]*?)(/>|>([\\s\\S]*?)</row>)`);
  const rm = rr.exec(xml);
  if (!rm) return xml;
  const isi = rm[3] || '';
  const sel = [...isi.matchAll(/<c r="([A-Z]+)\d+"/g)];
  let pos = isi.length;
  for (const x of sel) if (colNo(x[1]) > colNo(huruf)) { pos = isi.indexOf(x[0]); break; }
  const hasil = `${rm[1]}>${isi.slice(0, pos)}${baru}${isi.slice(pos)}</row>`;
  return xml.replace(rr, () => hasil);
}

function bungkus(teks, lebar) {
  const out = []; let b = '';
  String(teks || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).forEach(k => { if ((b + ' ' + k).trim().length > lebar && b) { out.push(b); b = k; } else b = (b + ' ' + k).trim(); });
  if (b) out.push(b);
  return out;
}

function ukuranGambar(u8) {
  if (u8[0] === 0x89 && u8[1] === 0x50) { const dv = new DataView(u8.buffer, u8.byteOffset); return { ext: 'png', w: dv.getUint32(16), h: dv.getUint32(20) }; }
  let i = 2; const dv = new DataView(u8.buffer, u8.byteOffset);
  while (i < u8.length) {
    if (u8[i] !== 0xff) { i += 1; continue; }
    const t = u8[i + 1];
    if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) return { ext: 'jpeg', h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
    i += 2 + dv.getUint16(i + 2);
  }
  return { ext: 'jpeg', w: 3, h: 4 };
}

// Kotak foto di form (EMU, posisi mutlak dari file asli): sebelum dan sesudah.
const KOTAK = { FotoSebelum: { x: 7183440, y: 866520, w: 1636560, h: 2289240 }, FotoSesudah: { x: 10245240, y: 822240, w: 1483200, h: 2346480 } };
const jangkar = (id, rid, k, g) => {
  // Isi penuh kotak foto (dipangkas di tepi seperti file asli), tanpa gepeng.
  const b = KOTAK[k]; const rb = b.w / b.h; const ri = g.w / g.h;
  let l = 0, t = 0;
  if (ri > rb) l = Math.round(((1 - rb / ri) / 2) * 100000); else t = Math.round(((1 - ri / rb) / 2) * 100000);
  return `<xdr:absoluteAnchor><xdr:pos x="${b.x}" y="${b.y}"/><xdr:ext cx="${b.w}" cy="${b.h}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Foto ${id}" descr=""/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:srcRect l="${l}" t="${t}" r="${l}" b="${t}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.w}" cy="${b.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:absoluteAnchor>`;
};

// Kolom Section Head dan Dept Head di cetakan asli tidak digabung seperti kolom Group Leader; disamakan supaya tanggal dan nama muat.
function siapkan(x) {
  [['Y', 'AC'], ['AD', 'AH']].forEach(([a, b]) => { [51, 52, 53].forEach(r => { const st = r === 51 ? '64' : '63'; x = x.replace(new RegExp(`<c r="${a}${r}" s="\\d+"`), `<c r="${a}${r}" s="${st}"`); }); });
  const mg = ['Y51:AC51', 'Y52:AC52', 'Y53:AC53', 'AD51:AH51', 'AD52:AH52', 'AD53:AH53'];
  x = x.replace(/<mergeCells count="(\d+)">/, (m, n) => `<mergeCells count="${+n + mg.length}">`);
  return x.replace('</mergeCells>', `${mg.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
}

/** Isi satu sheet dari cetakan. */
export function isiSheet(tpl, r, pertama) {
  let x = siapkan(tpl);
  const S = (ref, v) => { x = setCell(x, ref, v, 's'); };
  const N = (ref, v) => { x = setCell(x, ref, v, 'n'); };
  const T = (ref, tgl) => { const n = serial(tgl); if (n == null) x = setCell(x, ref, '', 's'); else N(ref, n); };
  const A = r.Atasan || {}; const V = b => (b ? 'V' : '');
  T('BK2', r.TglLaporan); T('AC5', r.TglUsulan); S('AC6', r.NoIde); S('AC7', r.Distrik);
  [['C9', 'Quality'], ['I9', 'Cost'], ['P9', 'Delivery'], ['V9', 'Safety'], ['AB9', 'Morale']].forEach(([c, k]) => S(c, V((r.Kategori || []).includes(k))));
  S('I11', r.Judul); S('I13', r.Pembuat); S('V13', r.NRP); S('AD13', r.Dept); T('I14', r.TglTemu); S('I15', r.Lokasi);
  S('AH14', V(r.Hubungan !== 'Bukan Pekerjaannya')); S('AH15', V(r.Hubungan === 'Bukan Pekerjaannya'));
  S('I16', r.Masalah);
  for (let i = 0; i < 11; i += 1) { S(`C${21 + i}`, ''); S(`D${21 + i}`, ''); }
  const baris = bungkus(r.UraianMasalah, 92).slice(0, 11);
  baris.forEach((t, i) => { if (i === 0) S('C21', '-'); S(`D${21 + i}`, t); });
  S('C35', r.Ide); S('AL22', r.Proses); S('AL29', r.Manfaat);
  S('C47', V((r.Perbaikan || []).includes('Menciptakan'))); S('C49', V((r.Perbaikan || []).includes('Meningkatkan Standar'))); S('C51', V((r.Perbaikan || []).includes('Mencontoh')));
  [['T', 'gl'], ['Y', 'sh'], ['AD', 'dh']].forEach(([c, a]) => {
    const v = A[a] || {};
    S(`${c}50`, v.nama || ''); T(`${c}51`, v.tgl); S(`${c}52`, V(v.status === 'Dilaksanakan')); S(`${c}53`, V(v.status === 'Ditolak'));
  });
  const kunci = ['ide', 'rencana', 'libat', 'proses', 'sumber', 'quality', 'cost', 'delivery', 'she', 'morale'];
  const tot = { dh: 0, pm: 0, ho: 0 }; const kol = { dh: 'AV', pm: 'AZ', ho: 'BD' };
  kunci.forEach((k, i) => {
    Object.entries(kol).forEach(([p, c]) => { const v = ((r.Nilai || {})[k] || {})[p]; const n = Number(String(v ?? '').replace(',', '.')); if (v === '' || v == null || !Number.isFinite(n)) S(`${c}${41 + i}`, ''); else { N(`${c}${41 + i}`, n); tot[p] += n; } });
    S(`BH${41 + i}`, (r.Komentar || {})[k] || '');
  });
  Object.entries(kol).forEach(([p, c]) => { if (Object.values(r.Nilai || {}).some(o => o && o[p] !== '' && o[p] != null)) N(`${c}51`, tot[p]); else S(`${c}51`, ''); });
  S('BL51', r.TotalNilai); S('BL52', r.Klas); S('BL53', r.Hadiah);
  if (!pertama) x = x.replace('tabSelected="true"', 'tabSelected="false"');
  return x;
}

const namaSheet = (r, i, pakai) => {
  let n = String(r.Judul || `Ide ${i + 1}`).replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || `Ide ${i + 1}`;
  let u = n, k = 2; while (pakai.has(u.toLowerCase())) { u = `${n.slice(0, 26)} ${k}`; k += 1; }
  pakai.add(u.toLowerCase()); return u;
};

/**
 * ide: daftar ide SS. tpl: { sheet, drawing, styles, theme, sharedStrings } (teks).
 * ambilFoto(url) -> Promise<Uint8Array|null>. JSZip: kelas JSZip. Hasil: Uint8Array berkas xlsx.
 */
export async function buatExcelSS(JSZip, ide, tpl, ambilFoto) {
  const z = new JSZip();
  const pakai = new Set(); const nama = [];
  const tipe = ['<Default Extension="xml" ContentType="application/xml"/>', '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="png" ContentType="image/png"/>', '<Default Extension="jpeg" ContentType="image/jpeg"/>'];
  const over = ['<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>', '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>', '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>', '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'];
  let medNo = 0;
  for (let i = 0; i < ide.length; i += 1) {
    const r = ide[i]; const n = i + 1;
    nama.push(namaSheet(r, i, pakai));
    const foto = [];
    for (const k of ['FotoSebelum', 'FotoSesudah']) {
      const u = listFoto(r[k])[0]; if (!u) continue;
      try { const b = await ambilFoto(u); if (b && b.length) foto.push({ k, b, ...ukuranGambar(b) }); } catch (e) { /* foto dilewati */ }
    }
    let sheet = isiSheet(tpl.sheet, r, i === 0);
    let draw = tpl.drawing; const rels = [];
    foto.forEach((f, j) => {
      medNo += 1; const rid = `rId${j + 1}`;
      z.file(`xl/media/foto${medNo}.${f.ext}`, f.b);
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/foto${medNo}.${f.ext}"/>`);
      draw = draw.replace('</xdr:wsDr>', `${jangkar(100 + j, rid, f.k, f)}</xdr:wsDr>`);
    });
    sheet = sheet.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>');
    z.file(`xl/worksheets/sheet${n}.xml`, sheet);
    z.file(`xl/worksheets/_rels/sheet${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`);
    z.file(`xl/drawings/drawing${n}.xml`, draw);
    z.file(`xl/drawings/_rels/drawing${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`);
    over.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`, `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
  }
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${tipe.join('')}${over.join('')}</Types>`);
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${nama.map((s, i) => `<sheet name="${esc(s)}" sheetId="${i + 1}" r:id="rId${i + 10}"/>`).join('')}</sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>${nama.map((s, i) => `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
  z.file('xl/styles.xml', tpl.styles); z.file('xl/theme/theme1.xml', tpl.theme); z.file('xl/sharedStrings.xml', tpl.sharedStrings);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** Muat cetakan dari public/template-ss.xlsx (di browser). */
export async function muatCetakan(JSZip, url = '/template-ss.xlsx') {
  const buf = await (await fetch(url)).arrayBuffer();
  const z = await JSZip.loadAsync(buf);
  const t = async n => z.file(n).async('string');
  return { sheet: await t('sheet.xml'), drawing: await t('drawing.xml'), styles: await t('styles.xml'), theme: await t('theme1.xml'), sharedStrings: await t('sharedStrings.xml') };
}
