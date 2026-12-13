// Ekspor SL Report ke Excel dengan format dan rumus yang sama dengan file asli (REKAPAN SL): sheet Report + satu sheet per GL.
// Cetakan di public/template-sl.xlsx. Angka mingguan diisi di baris total tiap minggu; semua rumus asli tetap hidup.
import { HARI_MINGGU, MINGGU_SL, hariDalamBulan } from './sl.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

function ganti(xml, ref, isi) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(/>|>[\\s\\S]*?</c>)`);
  const m = re.exec(xml); if (!m) return xml;
  const s = (/ s="(\d+)"/.exec(m[1]) || [])[1]; const a = s ? ` s="${s}"` : '';
  let baru;
  if (isi === '' || isi == null) baru = `<c r="${ref}"${a}/>`;
  else if (typeof isi === 'number') baru = `<c r="${ref}"${a}><v>${isi}</v></c>`;
  else baru = `<c r="${ref}"${a} t="inlineStr"><is><t xml:space="preserve">${esc(isi)}</t></is></c>`;
  return xml.replace(re, () => baru);
}

// Buang nilai tersimpan pada sel berumus supaya Excel menghitung ulang saat dibuka.
const tanpaCache = x => x.replace(/(<c [^>]*>)(<f[^>]*?(?:\/>|>[\s\S]*?<\/f>))<v>[\s\S]*?<\/v>/g, '$1$2');

function sheetGL(tpl, r) {
  let x = tpl;
  const MG = [[10, 3], [18, 11], [26, 19], [37, 27]];
  if (r.Harian) {
    // Per tanggal: kehadiran (0/1), inspeksi, SAP, C&C. Rumus jumlah mingguan di Excel tetap hidup.
    const n = hariDalamBulan(r.Periode);
    HARI_MINGGU.forEach(([a, b], i) => {
      const awal = MG[i][1];
      for (let d = a; d <= b; d += 1) {
        const row = awal + (d - a); const e = r.Harian[d] || {}; const ada = d <= n;
        x = ganti(x, `C${row}`, ada && e.h != null ? num(e.h) : '');
        x = ganti(x, `G${row}`, ada && num(e.i) ? num(e.i) : '');
        x = ganti(x, `H${row}`, ada && num(e.s) ? num(e.s) : '');
        x = ganti(x, `I${row}`, ada && num(e.c) ? num(e.c) : '');
      }
    });
    return tanpaCache(x);
  }
  MINGGU_SL.forEach((w, i) => {
    const m = (r.Minggu || [])[i] || {}; const [tot, awal] = MG[i];
    const akhir = tot === 37 ? 36 : tot - 1;
    for (let b = awal; b <= akhir; b += 1) ['C', 'G', 'H', 'I'].forEach(k => { x = ganti(x, `${k}${b}`, ''); });
    x = ganti(x, `C${tot}`, num(m.hadir)); x = ganti(x, `G${tot}`, num(m.insp)); x = ganti(x, `H${tot}`, num(m.sap)); x = ganti(x, `I${tot}`, num(m.cc));
  });
  return tanpaCache(x);
}

const namaSheet = (n, i, pakai) => {
  const dasar = String(n || `GL ${i + 1}`).replace(/[\[\]:*?/\\']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || `GL ${i + 1}`;
  let u = dasar, k = 2; while (pakai.has(u.toLowerCase()) || u.toLowerCase() === 'report') { u = `${dasar.slice(0, 25)} ${k}`; k += 1; }
  pakai.add(u.toLowerCase()); return u;
};

function sheetReport(tpl, daftar, namaS, judul) {
  const N = daftar.length; const d = (N - 8) * 2;
  const rows = [...tpl.matchAll(/<row r="(\d+)"[\s\S]*?<\/row>/g)].map(m => ({ r: +m[1], xml: m[0] }));
  const gaya = {}; const gaya2 = {};
  [...rows.find(x => x.r === 4).xml.matchAll(/<c r="([A-Z]+)4"[^>]*? s="(\d+)"/g)].forEach(m => { gaya[m[1]] = m[2]; });
  [...rows.find(x => x.r === 5).xml.matchAll(/<c r="([A-Z]+)5"[^>]*? s="(\d+)"/g)].forEach(m => { gaya2[m[1]] = m[2]; });
  const huruf = 'ABCDEFGHIJKLMNOPQRST'.split('');
  const t = (ref, k, v) => (v === '' || v == null ? `<c r="${ref}" s="${(k.r === 4 ? gaya : gaya2)[k.c]}"/>` : typeof v === 'number' ? `<c r="${ref}" s="${(k.r === 4 ? gaya : gaya2)[k.c]}"><v>${v}</v></c>` : `<c r="${ref}" s="${(k.r === 4 ? gaya : gaya2)[k.c]}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
  const f = (ref, k, rumus, str) => `<c r="${ref}" s="${(k.r === 4 ? gaya : gaya2)[k.c]}"${str ? ' t="str"' : ''}><f>${esc(rumus)}</f></c>`;
  const gen = [];
  daftar.forEach((g, i) => {
    const a = 4 + i * 2, b = a + 1; const q = `'${namaS[i].replace(/'/g, "''")}'`;
    const A = c => ({ r: 4, c }); const B = c => ({ r: 5, c });
    const nilai = { A: i + 1, B: g.Nama, C: g.NRP, D: g.Departemen, E: g.Jabatan, F: g.SKKP, G: g.Bridging, H: num(g.Demerit), I: g.LPI, J: g.DeskInsiden, O: num(g.Merit), P: g.NoSS, Q: g.DeskSS, T: g.Ket };
    const c1 = huruf.map(c => {
      const ref = `${c}${a}`;
      if (c === 'K') return f(ref, A(c), `${q}!J37`);
      if (c === 'L') return f(ref, A(c), `${q}!K37`);
      if (c === 'M') return f(ref, A(c), `${q}!L37`);
      if (c === 'N') return f(ref, A(c), `MIN(K${a}:M${b})`);
      if (c === 'R') return f(ref, A(c), `SUM(N${a}:O${b})`);
      if (c === 'S') return f(ref, A(c), `IF(R${a}<=0.8,"LEVEL 1",IF(R${a}<1,"LEVEL 2",IF(R${a}>=1,"LEVEL 3")))`, true);
      return t(ref, A(c), nilai[c]);
    }).join('');
    const c2 = huruf.map(c => {
      const ref = `${c}${b}`;
      if (c === 'K' || c === 'L' || c === 'M') return f(ref, B(c), `${c}${a}-H${a}`);
      return t(ref, B(c), '');
    }).join('');
    gen.push(`<row r="${a}" spans="1:20">${c1}</row>`, `<row r="${b}" spans="1:20">${c2}</row>`);
  });
  const geser = (xml, r) => xml.replace(/<row r="\d+"/, `<row r="${r + d}"`).replace(/<c r="([A-Z]+)\d+"/g, `<c r="$1${r + d}"`);
  let isi = rows.filter(x => x.r < 4).map(x => x.xml).join('') + gen.join('') + rows.filter(x => x.r >= 20).map(x => geser(x.xml, x.r)).join('');
  isi = isi.replace(/(<c r="A1"[^>]*?) t="s"><v>\d+<\/v><\/c>/, (m, p) => `${p} t="inlineStr"><is><t xml:space="preserve">${esc(judul)}</t></is></c>`);
  const kepala = tpl.slice(0, tpl.indexOf('<sheetData>'));
  const ekor = tpl.slice(tpl.indexOf('</sheetData>') + '</sheetData>'.length);
  const mg = [...ekor.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map(m => m[1]);
  const geserRef = ref => ref.replace(/([A-Z]+)(\d+)/g, (m, c, r) => `${c}${+r + d}`);
  const merges = [];
  mg.forEach(m => { const r1 = +(/(\d+)/.exec(m)[1]); if (r1 < 4) merges.push(m); else if (r1 >= 20) merges.push(geserRef(m)); });
  daftar.forEach((g, i) => { const a = 4 + i * 2; ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'N', 'O', 'R', 'S'].forEach(c => merges.push(`${c}${a}:${c}${a + 1}`)); });
  const sisa = ekor.replace(/<mergeCells[\s\S]*?<\/mergeCells>/, `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`).replace(/<conditionalFormatting[\s\S]*?<\/conditionalFormatting>/g, '');
  const k2 = kepala.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:T${40 + d}"/>`);
  return tanpaCache(k2 + '<sheetData>' + isi + '</sheetData>' + sisa);
}

/** daftar: baris GL (data SL) satu bulan. judul: teks judul laporan. JSZip: kelas. Hasil: Uint8Array xlsx. */
export async function buatExcelSL(JSZip, daftar, tpl, judul) {
  const z = new JSZip(); const pakai = new Set();
  const namaS = daftar.map((g, i) => namaSheet(g.Nama, i, pakai));
  z.file('xl/worksheets/sheet1.xml', sheetReport(tpl.report, daftar, namaS, judul));
  daftar.forEach((g, i) => z.file(`xl/worksheets/sheet${i + 2}.xml`, sheetGL(tpl.gl, g)));
  const sheets = ['Report', ...namaS];
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0" tabRatio="801"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s)}" sheetId="${i + 1}" r:id="rId${i + 10}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>${sheets.map((s, i) => `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`);
  z.file('xl/styles.xml', tpl.styles); z.file('xl/theme/theme1.xml', tpl.theme); z.file('xl/sharedStrings.xml', tpl.sharedStrings);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function muatCetakanSL(JSZip, url = '/template-sl.xlsx') {
  const z = await JSZip.loadAsync(await (await fetch(url)).arrayBuffer());
  const t = n => z.file(n).async('string');
  return { report: await t('report.xml'), gl: await t('gl.xml'), styles: await t('styles.xml'), theme: await t('theme1.xml'), sharedStrings: await t('sharedStrings.xml') };
}
