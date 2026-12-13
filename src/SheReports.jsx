import React, { useState } from 'react';
import Laporan from './Laporan.jsx';
import KondisiFisik from './KondisiFisik.jsx';
import SlReport from './SlReport.jsx';
import Ss from './Ss.jsx';

// Induk menu SHE Reports: satu halaman dengan beberapa bagian (tab).
const BAGIAN = [
  ['bulanan', 'Laporan Bulanan'],
  ['fisik', 'Kondisi Fisik Subkon'],
  ['sl', 'SL Report'],
  ['ss', 'SS (Suggestion System)']
];

export default function SheReports({ laporan, fisik, sl, ss }) {
  const [bagian, setBagian] = useState('bulanan');
  const tampil = BAGIAN.filter(([k]) => k === 'bulanan' || (k === 'fisik' && fisik.bolehLihat) || (k === 'sl' && sl.bolehLihat) || (k === 'ss' && ss.bolehLihat));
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
      {bagian === 'sl' && <SlReport {...sl} />}
      {bagian === 'ss' && <Ss {...ss} />}
    </>
  );
}
