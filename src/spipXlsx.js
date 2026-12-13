// Ekspor SPIP ke Excel dengan tata letak sama dengan file asli "Daftar SPIP REP-INDO": judul, kepala tabel, baris kelompok, gaya, lebar kolom.
// Cetakan: public/template-spip.xlsx (head.xml, top.xml, tail.xml, meta.json, styles, theme, sharedStrings).
import { isoValid } from './spip.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const serial = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); };
const HURUF = 'ABCDEFGHIJKLMNOPQRS'.split('');
const KUNCI = { B: 'Daftar', C: 'Nama', D: 'Spesifikasi', E: 'Merek', F: 'Kode', H: 'Lokasi', I: 'SOP', J: 'Tahun', K: 'Form', L: 'Frekuensi', M: 'Terakhir', N: 'Expired', O: 'Inspeksi', P: 'Perawatan', Q: 'TTPYB', R: 'Kajian', S: 'Criticality' };

export async function buatExcelSPIP(JSZip, daftar, tpl) {
  const meta = tpl.meta;
  const urut = []; const grup = new Map();
  daftar.forEach(r => { const k = String(r.Kelompok || 'Lainnya').trim(); if (!grup.has(k)) { grup.set(k, []); urut.push(k); } grup.get(k).push(r); });
  let baris = 5; const rows = []; const merges = [];
  const gayaBawaan = meta.data[meta.defSec] || Object.values(meta.data).find(Boolean);
  urut.forEach(kel => {
    const sec = meta.secs[kel] || meta.secs[meta.defSec];
    const sr = baris; baris += 1; merges.push(`A${sr}:S${sr}`);
    rows.push(`<row r="${sr}" spans="1:19" ht="${sec.ht || 20.15}" customHeight="1">${HURUF.map(h => { const s = h === 'A' ? sec.A : h === 'S' ? sec.S : sec.B; return h === 'A' ? `<c r="A${sr}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(kel)}</t></is></c>` : `<c r="${h}${sr}" s="${s}"/>`; }).join('')}</row>`);
    const g = meta.data[kel] || gayaBawaan;
    grup.get(kel).forEach((r, i) => {
      const n = baris; baris += 1;
      const cells = HURUF.map(h => {
        const s = g.cols[h]; const ref = `${h}${n}`;
        if (h === 'A') return `<c r="${ref}" s="${s}"><f>ROW()-ROW($A$${sr})</f><v>${i + 1}</v></c>`;
        const k = KUNCI[h]; if (!k) return `<c r="${ref}" s="${s}"/>`;
        const v = String(r[k] ?? '').trim();
        if (!v) return `<c r="${ref}" s="${s}"/>`;
        if ((h === 'M' || h === 'N') && isoValid(v)) { const ds = (g.date && (g.date[h] || g.date.M)) || s; return `<c r="${ref}" s="${ds}"><v>${serial(v)}</v></c>`; }
        if (h === 'J' && g.jNum && /^\d{4}$/.test(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('');
      rows.push(`<row r="${n}" spans="1:19" ht="${g.ht || 16}" customHeight="1">${cells}</row>`);
    });
  });
  const akhir = baris - 1;
  const sheet = tpl.head.replace('__END__', String(akhir)) + '<sheetData>' + tpl.top + rows.join('') + '</sheetData>' + tpl.tail.replace('__MERGES__', `<mergeCells count="${merges.length + 2}"><mergeCell ref="A2:S2"/><mergeCell ref="A3:S3"/>${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
  const z = new JSZip();
  z.file('xl/worksheets/sheet1.xml', sheet);
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Daftar SPIP (UPDATE)" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
  z.file('xl/styles.xml', tpl.styles); z.file('xl/theme/theme1.xml', tpl.theme); z.file('xl/sharedStrings.xml', tpl.sharedStrings);
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function muatCetakanSPIP(JSZip, url = '/template-spip.xlsx') {
  const z = await JSZip.loadAsync(await (await fetch(url)).arrayBuffer());
  const t = n => z.file(n).async('string');
  return { head: await t('head.xml'), top: await t('top.xml'), tail: await t('tail.xml'), meta: JSON.parse(await t('meta.json')), styles: await t('styles.xml'), theme: await t('theme1.xml'), sharedStrings: await t('sharedStrings.xml') };
}
