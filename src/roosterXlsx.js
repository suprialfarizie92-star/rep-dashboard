// Penulis file Excel rooster dengan tampilan seperti ROOSTER OPERATOR DT: judul, blok per unit, ringkasan jumlah per shift,
// keterangan kode berwarna (conditional formatting, jadi warna ikut berubah bila kode diedit di Excel), dan lembar CUTI.
import { BULAN } from './laporan.js';

const HARI = ['Mgg', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const WARNA = { S1: 'FFFF00', S1L: 'FFF59D', S2: 'A6A6A6', S2L: 'D9D9D9', S3: '00B0F0', C: '00FF00', IND: 'FFC7CE', OFF: 'FFC000' };
const LEGENDA = [['S1', 'Shift 1 (Sabtu sampai Kamis)'], ['S1L', 'Shift 1 hari Jumat'], ['S2', 'Shift 2 (Sabtu sampai Kamis)'], ['S2L', 'Shift 2 hari Jumat'], ['S3', 'Shift 3 (Sabtu sampai Kamis)'], ['C', 'Cuti'], ['IND', 'Induksi setelah cuti'], ['OFF', 'Libur (Jumat)']];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = n => { let s = ''; let x = n; while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; };
const serial = t => Math.round((t - Date.UTC(1899, 11, 30)) / 86400000);

/** Registri gaya sel: setiap kombinasi (tebal, ukuran, rata, garis, format angka) dipetakan ke satu indeks xf. */
function makeStyles() {
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']; const idx = new Map();
  const fonts = ['<font><sz val="10"/><name val="Arial"/></font>', '<font><b/><sz val="10"/><name val="Arial"/></font>', '<font><b/><sz val="16"/><name val="Arial"/></font>', '<font><b/><sz val="11"/><name val="Arial"/></font>'];
  const get = ({ b = false, sz = 10, al = 'left', bd = false, fmt = 0, wrap = false }) => {
    const key = [b, sz, al, bd, fmt, wrap].join('|');
    if (idx.has(key)) return idx.get(key);
    const font = sz === 16 ? 2 : sz === 11 ? 3 : b ? 1 : 0;
    xfs.push(`<xf numFmtId="${fmt}" fontId="${font}" fillId="0" borderId="${bd ? 1 : 0}" xfId="0" applyFont="1" applyBorder="${bd ? 1 : 0}" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${al}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`);
    idx.set(key, xfs.length - 1); return xfs.length - 1;
  };
  const dxfs = Object.values(WARNA).map(c => `<dxf><fill><patternFill><bgColor rgb="FF${c}"/></patternFill></fill></dxf>`);
  const xml = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yy"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs></styleSheet>`;
  return { get, xml };
}

/** Lembar kerja: kumpulkan sel per baris lalu tulis XML. */
function makeSheet() {
  const rows = new Map(); const merges = []; const cols = []; const cf = []; let maxC = 1; let maxR = 1;
  const put = (r, c, cell) => { if (!rows.has(r)) rows.set(r, new Map()); rows.get(r).set(c, cell); maxC = Math.max(maxC, c); maxR = Math.max(maxR, r); };
  const text = (r, c, v, s) => put(r, c, { t: 'str', v, s });
  const num = (r, c, v, s) => put(r, c, { t: 'n', v, s });
  const blank = (r, c, s) => put(r, c, { t: 'blank', s });
  const formula = (r, c, f, v, s) => put(r, c, { t: 'f', f, v, s });
  const merge = (r1, c1, r2, c2) => merges.push(`${colName(c1)}${r1}:${colName(c2)}${r2}`);
  const xml = ({ landscape = true, cfRange = null, heights = {} } = {}) => {
    const body = [...rows.keys()].sort((a, b) => a - b).map(r => {
      const cells = [...rows.get(r).keys()].sort((a, b) => a - b).map(c => {
        const x = rows.get(r).get(c); const ref = `${colName(c)}${r}`;
        if (x.t === 'str') return `<c r="${ref}" s="${x.s}" t="inlineStr"><is><t xml:space="preserve">${esc(x.v)}</t></is></c>`;
        if (x.t === 'n') return `<c r="${ref}" s="${x.s}"><v>${x.v}</v></c>`;
        if (x.t === 'f') return `<c r="${ref}" s="${x.s}"><f>${esc(x.f)}</f><v>${x.v}</v></c>`;
        return `<c r="${ref}" s="${x.s}"/>`;
      }).join('');
      return `<row r="${r}"${heights[r] ? ` ht="${heights[r]}" customHeight="1"` : ''}>${cells}</row>`;
    }).join('');
    const cfXml = cfRange ? `<conditionalFormatting sqref="${cfRange}">${Object.keys(WARNA).map((k, i) => `<cfRule type="cellIs" dxfId="${i}" priority="${i + 1}" operator="equal"><formula>"${k}"</formula></cfRule>`).join('')}</conditionalFormatting>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${colName(maxC)}${maxR}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols.map(([a, b, w]) => `<col min="${a}" max="${b}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${cfXml}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  return { text, num, blank, formula, merge, cols, xml, get maxR() { return maxR; } };
}

/**
 * @param {{label:string, month:number, year:number, days:number[], blocks:{unit:string, rows:{nama:string, codes:string[]}[]}[],
 *          counts:number[][], min:number, cuti:{nama:string, a:number, b:number, i:number}[], pembuat?:string, jabatanPembuat?:string}} d
 */
export async function buildRosterXlsx(d, type = 'blob') {
  const { default: JSZip } = await import('jszip');
  const S = makeStyles(); const ws = makeSheet(); const nd = d.days.length;
  const C0 = 4; const cLast = C0 + nd - 1; const cKet = cLast + 1;
  const sTitle = S.get({ b: true, sz: 16, al: 'center' }); const sBold = S.get({ b: true });
  const sHead = S.get({ b: true, al: 'center', bd: true, wrap: true }); const sCell = S.get({ al: 'center', bd: true }); const sName = S.get({ al: 'left', bd: true });
  const sNo = S.get({ al: 'center', bd: true }); const sLeft = S.get({ al: 'left', bd: true }); const sCenter = S.get({ al: 'center' });
  ws.text(3, 1, 'PT. RYAN EKA PRATAMA', sBold); ws.text(4, 1, 'Job Site Indominco - Pama', sBold); ws.text(5, 1, 'Bontang', sBold);
  ws.text(6, 1, `ROSTER ${d.label.toUpperCase()} BULAN ${BULAN[d.month].toUpperCase()} ${d.year}`, sTitle); ws.merge(6, 1, 6, cKet);
  // header
  ['NO', 'NAMA', 'UNIT'].forEach((t, i) => { ws.text(8, i + 1, t, sHead); ws.blank(9, i + 1, sHead); ws.blank(10, i + 1, sHead); ws.merge(8, i + 1, 10, i + 1); });
  ws.text(8, C0, 'HARI / TANGGAL', sHead); for (let c = C0 + 1; c <= cLast; c += 1) ws.blank(8, c, sHead); ws.merge(8, C0, 8, cLast);
  d.days.forEach((t, i) => { ws.text(9, C0 + i, HARI[new Date(t).getUTCDay()], sHead); ws.num(10, C0 + i, new Date(t).getUTCDate(), sHead); });
  ws.text(8, cKet, 'KETERANGAN', sHead); ws.blank(9, cKet, sHead); ws.blank(10, cKet, sHead); ws.merge(8, cKet, 10, cKet);
  // isi per unit
  let r = 11; let no = 0; const firstData = r;
  d.blocks.forEach((b, bi) => {
    if (bi > 0) r += 1; // baris kosong antar unit
    b.rows.forEach((p, pi) => {
      no += 1; ws.num(r, 1, no, sNo); ws.text(r, 2, p.nama, sName); if (pi === 0) ws.text(r, 3, b.unit, sCell); else ws.blank(r, 3, sCell);
      p.codes.forEach((c, i) => { if (c) ws.text(r, C0 + i, c, sCell); else ws.blank(r, C0 + i, sCell); });
      r += 1;
    });
  });
  const lastData = Math.max(r - 1, firstData);
  // ringkasan
  r += 1; const rSum = r;
  ws.text(r, 2, 'Cuti Lapangan', S.get({ b: true, bd: true })); ws.blank(r, 3, sLeft); ws.merge(r, 2, r, 3);
  d.days.forEach((t, i) => ws.text(r, C0 + i, HARI[new Date(t).getUTCDay()], sHead));
  r += 1; ws.text(r, 2, 'DATE', S.get({ b: true, bd: true })); ws.blank(r, 3, sLeft); ws.merge(r, 2, r, 3);
  d.days.forEach((t, i) => ws.num(r, C0 + i, new Date(t).getUTCDate(), sHead));
  ws.text(r, cKet, 'AVERAGE', sHead);
  const rng = c => `${colName(c)}${firstData}:${colName(c)}${lastData}`;
  const lines = [['Shift 1', ['S1', 'S1L'], 0], ['Shift 2', ['S2', 'S2L'], 1], ['Shift 3', ['S3'], 2], ['OFF', ['OFF'], null], ['Cuti Lapangan', ['C'], null]];
  const sumRows = {};
  lines.forEach(([label, codes, sh]) => {
    r += 1; sumRows[label] = r; ws.text(r, 2, label, S.get({ b: true, bd: true })); ws.blank(r, 3, sLeft); ws.merge(r, 2, r, 3);
    const vals = d.days.map((_, i) => { let n = 0; d.blocks.forEach(b => b.rows.forEach(p => { if (codes.includes(p.codes[i])) n += 1; })); return n; });
    vals.forEach((v, i) => ws.formula(r, C0 + i, codes.map(k => `COUNTIF(${rng(C0 + i)},"${k}")`).join('+'), v, sCell));
    ws.formula(r, cKet, `AVERAGE(${colName(C0)}${r}:${colName(cLast)}${r})`, (vals.reduce((a, b) => a + b, 0) / Math.max(1, nd)).toFixed(2), sCell);
  });
  r += 1; ws.text(r, 2, 'Total Hadir / Day', S.get({ b: true, bd: true })); ws.blank(r, 3, sLeft); ws.merge(r, 2, r, 3);
  const tot = d.days.map((_, i) => d.counts[i].reduce((a, b) => a + b, 0));
  tot.forEach((v, i) => ws.formula(r, C0 + i, `SUM(${colName(C0 + i)}${sumRows['Shift 1']}:${colName(C0 + i)}${sumRows['Shift 3']})`, v, sCell));
  ws.formula(r, cKet, `AVERAGE(${colName(C0)}${r}:${colName(cLast)}${r})`, (tot.reduce((a, b) => a + b, 0) / Math.max(1, nd)).toFixed(2), sCell);
  r += 1; ws.text(r, 2, `Minimal per shift: ${d.min} orang`, S.get({ al: 'left' }));
  // keterangan kode
  LEGENDA.forEach(([k, t], i) => { ws.text(firstData + i, cKet, `${k} = ${t}`, sLeft); });
  r += 3; ws.text(r, 2, 'Dibuat Oleh :', S.get({ al: 'left' })); r += 4; ws.text(r, 2, d.pembuat || '', sBold); r += 1; ws.text(r, 2, d.jabatanPembuat || '', S.get({ al: 'left' }));
  ws.cols.push([1, 1, 4.5], [2, 2, 26], [3, 3, 13], [C0, cLast, 4.6], [cKet, cKet, 34]);
  const sheet1 = ws.xml({ cfRange: `${colName(C0)}${firstData}:${colName(cLast)}${lastData}`, heights: { 6: 24 } });

  // lembar CUTI
  const w2 = makeSheet(); const sDate = S.get({ al: 'center', bd: true, fmt: 164 });
  ['NO', 'NAMA', 'PLAN AWAL CUTI', 'PLAN AKHIR CUTI', 'PLAN INDUKSI'].forEach((t, i) => w2.text(1, i + 1, t, sHead));
  d.cuti.forEach((p, i) => { w2.num(i + 2, 1, i + 1, sNo); w2.text(i + 2, 2, p.nama, sName); w2.num(i + 2, 3, serial(p.a), sDate); w2.num(i + 2, 4, serial(p.b), sDate); w2.num(i + 2, 5, serial(p.i), sDate); });
  w2.cols.push([1, 1, 5], [2, 2, 28], [3, 5, 18]);
  const sheet2 = w2.xml({ landscape: false });

  const zip = new JSZip();
  const sn = `${BULAN[d.month].slice(0, 3).toUpperCase()} ${d.year} ${d.label.split(' ').pop().toUpperCase()}`.slice(0, 31);
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sn)}" sheetId="1" r:id="rId1"/><sheet name="CUTI" sheetId="2" r:id="rId2"/></sheets></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.file('xl/styles.xml', S.xml());
  zip.file('xl/worksheets/sheet1.xml', sheet1);
  zip.file('xl/worksheets/sheet2.xml', sheet2);
  return zip.generateAsync({ type, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
}

export async function downloadRosterXlsx(d) {
  const blob = await buildRosterXlsx(d, 'blob');
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `ROOSTER_${d.label.replace(/\s+/g, '_').toUpperCase()}_${BULAN[d.month].toUpperCase()}_${d.year}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
}
