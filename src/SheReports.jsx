import React, { useState } from 'react';
import Laporan from './Laporan.jsx';
import KondisiFisik from './KondisiFisik.jsx';

// Induk menu SHE Reports: satu halaman dengan beberapa bagian (tab).
const BAGIAN = [
  ['bulanan', 'Laporan Bulanan'],
  ['fisik', 'Kondisi Fisik Subkon'],
  ['sl', 'SL Report'],
  ['ss', 'SS (Suggestion System)']
];

function Segera({ judul }) {
  return (
    <div className="page-content dash">
      <div className="dash-top"><div><h1>{judul}</h1></div></div>
      <section className="panel tr-panel kf-kosong">
        <h3>Bagian ini sudah disiapkan, isinya menyusul</h3>
        <p className="subtle">Kirim contoh file kerjanya (Excel atau screenshot) supaya bisa dibuatkan formnya.</p>
      </section>
    </div>
  );
}

export default function SheReports({ laporan, fisik }) {
  const [bagian, setBagian] = useState('bulanan');
  const tampil = BAGIAN.filter(([k]) => k !== 'fisik' || fisik.bolehLihat);
  return (
    <>
      <div className="page-content dash" style={{ paddingBottom: 0 }}>
        <div className="dash-top"><div><h1>SHE Reports</h1><p className="subtle">Laporan bulanan, kondisi fisik subkon, SL Report, dan Suggestion System.</p></div></div>
        <div className="seg-tabs" role="group" aria-label="Bagian SHE Reports" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
          {tampil.map(([k, l]) => <button type="button" key={k} aria-pressed={bagian === k} onClick={() => setBagian(k)}>{l}</button>)}
        </div>
      </div>
      {bagian === 'bulanan' && <Laporan {...laporan} />}
      {bagian === 'fisik' && <KondisiFisik {...fisik.props} />}
      {bagian === 'sl' && <Segera judul="SL Report" />}
      {bagian === 'ss' && <Segera judul="SS (Suggestion System)" />}
    </>
  );
}
