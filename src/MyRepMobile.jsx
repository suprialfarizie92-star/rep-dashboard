import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase.js';

const fmtWaktu = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const fmtTanggal = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toISOString().slice(0, 10);
};

const BADGE_STYLE = {
  approved: { background: '#dcfce7', color: '#166534' },
  pending: { background: '#fef3c7', color: '#92400e' },
  revoked: { background: '#fee2e2', color: '#991b1b' },
  clock_in: { background: '#dbeafe', color: '#1e40af' },
  clock_out: { background: '#f3e8ff', color: '#6b21a8' },
  closed: { background: '#dcfce7', color: '#166534' },
  open: { background: '#fee2e2', color: '#991b1b' },
  progress: { background: '#fef3c7', color: '#92400e' }
};

function Badge({ text, tone }) {
  const s = BADGE_STYLE[String(tone || text || '').toLowerCase()] || { background: '#e5e7eb', color: '#374151' };
  return (
    <span style={{ ...s, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 600, display: 'inline-block' }}>
      {text || '—'}
    </span>
  );
}

export default function MyRepMobile({ canWrite }) {
  const [sub, setSub] = useState('absensi'); // absensi | devices | ftw | p2h_sap
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [pesan, setPesan] = useState('');
  const [cari, setCari] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [empMap, setEmpMap] = useState(() => new Map());
  const [absensi, setAbsensi] = useState([]);
  const [devices, setDevices] = useState([]);
  const [ftw, setFtw] = useState([]);
  const [p2h, setP2h] = useState([]);
  const [sap, setSap] = useState([]);

  const muat = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const [eRes, aRes, dRes, fRes, pRes, sRes] = await Promise.all([
        supabase.from('employees').select('id, employee_no, full_name, department, role'),
        supabase.from('attendance_events').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('devices').select('*').order('created_at', { ascending: false }),
        supabase.from('ftw_submissions').select('*').order('submitted_at', { ascending: false }).limit(100),
        supabase.from('p2h_reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('sap_reports').select('*').order('submitted_at', { ascending: false }).limit(100)
      ]);

      const firstErr = [eRes, aRes, dRes, fRes, pRes, sRes].find(r => r.error)?.error;
      if (firstErr) {
        setErr(`Gagal memuat data My REP: ${firstErr.message}`);
      }

      const map = new Map();
      (eRes.data || []).forEach(emp => map.set(emp.id, emp));
      setEmpMap(map);
      setAbsensi(aRes.data || []);
      setDevices(dRes.data || []);
      setFtw(fRes.data || []);
      setP2h(pRes.data || []);
      setSap(sRes.data || []);
    } catch (e) {
      setErr(`Koneksi gagal: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const namaEmp = useCallback(id => {
    const e = empMap.get(id);
    if (!e) return { nama: id ? String(id).slice(0, 8) : '—', nik: '—', dept: '—' };
    return {
      nama: e.full_name || '—',
      nik: e.employee_no || '—',
      dept: e.department || '—'
    };
  }, [empMap]);

  const q = cari.trim().toLowerCase();

  const absFiltered = useMemo(() => {
    if (!q) return absensi;
    return absensi.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, emp.dept, r.event_type, r.status, r.area_name]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [absensi, q, namaEmp]);

  const devFiltered = useMemo(() => {
    if (!q) return devices;
    return devices.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, r.label, r.platform, r.status]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [devices, q, namaEmp]);

  const ftwFiltered = useMemo(() => {
    if (!q) return ftw;
    return ftw.filter(r => {
      const emp = namaEmp(r.employee_id);
      return [emp.nama, emp.nik, r.status, r.result, r.fit_status]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q));
    });
  }, [ftw, q, namaEmp]);

  const ubahStatusDevice = async (row, statusBaru) => {
    setBusyId(row.id);
    setPesan('');
    setErr('');
    try {
      const { error } = await supabase.from('devices').update({ status: statusBaru }).eq('id', row.id);
      if (error) throw error;
      setDevices(prev => prev.map(d => (d.id === row.id ? { ...d, status: statusBaru } : d)));
      setPesan(`Status perangkat "${row.label || 'HP'}" diubah menjadi ${statusBaru}.`);
    } catch (e) {
      setErr(`Gagal mengubah status perangkat: ${e.message || e}`);
    } finally {
      setBusyId(null);
    }
  };

  const unduhCsvAbsensi = () => {
    const header = ['Tanggal', 'Waktu', 'NIK', 'Nama', 'Departemen', 'Jenis', 'Status', 'Latitude', 'Longitude', 'Akurasi_m'];
    const lines = [header.join(';')];
    absFiltered.forEach(r => {
      const emp = namaEmp(r.employee_id);
      const tgl = fmtTanggal(r.recorded_at || r.created_at);
      const wkt = fmtWaktu(r.recorded_at || r.created_at);
      const jenis = r.event_type || r.type || r.kind || '';
      const status = r.status || (r.in_geofence === false ? 'di_luar_area' : 'valid');
      const cols = [tgl, wkt, emp.nik, emp.nama, emp.dept, jenis, status, r.lat ?? r.latitude ?? '', r.lng ?? r.longitude ?? '', r.accuracy_m ?? r.accuracy ?? ''];
      lines.push(cols.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
    });
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-absensi-myrep-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingDevices = devices.filter(d => String(d.status).toLowerCase() === 'pending').length;

  return (
    <div style={{ padding: '12px 14px 16px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <div className="seg-tabs" role="group" aria-label="Menu My REP">
          <button type="button" aria-pressed={sub === 'absensi'} onClick={() => setSub('absensi')}>
            Absensi HP ({absensi.length})
          </button>
          <button type="button" aria-pressed={sub === 'devices'} onClick={() => setSub('devices')}>
            Perangkat HP{pendingDevices ? ` • ${pendingDevices} pending` : ` (${devices.length})`}
          </button>
          <button type="button" aria-pressed={sub === 'ftw'} onClick={() => setSub('ftw')}>
            FTW ({ftw.length})
          </button>
          <button type="button" aria-pressed={sub === 'p2h_sap'} onClick={() => setSub('p2h_sap')}>
            P2H ({p2h.length}) &amp; SAP ({sap.length})
          </button>
        </div>

        <input
          className="dash-search"
          value={cari}
          onChange={e => setCari(e.target.value)}
          placeholder="Cari nama, NIK, atau perangkat..."
          aria-label="Cari data My REP"
        />
        <button type="button" className="btn light" onClick={muat} disabled={loading}>
          {loading ? 'Memuat...' : 'Muat ulang'}
        </button>
        {sub === 'absensi' && absFiltered.length > 0 && (
          <button type="button" className="btn light" onClick={unduhCsvAbsensi}>
            Unduh CSV
          </button>
        )}
      </div>

      {err && (
        <div className="no-results" style={{ color: 'var(--alert)', marginBottom: 10, textAlign: 'left' }}>
          {err}
        </div>
      )}
      {pesan && (
        <div className="subtle" style={{ color: '#166534', marginBottom: 10, fontWeight: 600 }}>
          {pesan}
        </div>
      )}

      {loading && !absensi.length && !devices.length ? (
        <div className="loading-state"><div className="spinner" />Memuat data aplikasi My REP...</div>
      ) : sub === 'absensi' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Departemen</th>
                <th>Jenis</th>
                <th>Koordinat GPS</th>
                <th>Akurasi</th>
              </tr>
            </thead>
            <tbody>
              {absFiltered.map(r => {
                const emp = namaEmp(r.employee_id);
                const jenis = r.event_type || r.type || r.kind || 'absen';
                const lat = r.lat ?? r.latitude;
                const lng = r.lng ?? r.longitude;
                const acc = r.accuracy_m ?? r.accuracy;
                return (
                  <tr key={r.id}>
                    <td>{fmtWaktu(r.recorded_at || r.created_at)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td>{emp.dept}</td>
                    <td><Badge text={String(jenis).replace(/_/g, ' ')} tone={String(jenis).toLowerCase()} /></td>
                    <td>
                      {lat !== undefined && lng !== undefined && lat !== null && lng !== null
                        ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`
                        : '—'}
                    </td>
                    <td>{acc !== undefined && acc !== null ? `${Math.round(Number(acc))} m` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!absFiltered.length && (
            <div className="no-results">Belum ada log absensi dari aplikasi My REP.</div>
          )}
        </div>
      ) : sub === 'devices' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Didaftarkan</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Label Perangkat</th>
                <th>Platform</th>
                <th>Status</th>
                {canWrite && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {devFiltered.map(d => {
                const emp = namaEmp(d.employee_id);
                const st = String(d.status || '').toLowerCase();
                return (
                  <tr key={d.id}>
                    <td>{fmtWaktu(d.created_at)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td>{d.label || '—'}</td>
                    <td>{d.platform || 'android'}</td>
                    <td><Badge text={d.status} tone={st} /></td>
                    {canWrite && (
                      <td style={{ whiteSpace: 'nowrap', display: 'flex', gap: 6 }}>
                        {st !== 'approved' && (
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busyId === d.id}
                            onClick={() => ubahStatusDevice(d, 'approved')}
                          >
                            Setujui
                          </button>
                        )}
                        {st !== 'revoked' && (
                          <button
                            type="button"
                            className="btn light"
                            disabled={busyId === d.id}
                            onClick={() => ubahStatusDevice(d, 'revoked')}
                          >
                            Cabut
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!devFiltered.length && (
            <div className="no-results">Belum ada perangkat HP yang terdaftar.</div>
          )}
        </div>
      ) : sub === 'ftw' ? (
        <div className="tr-scroll">
          <table className="ttable">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>NIK</th>
                <th>Nama</th>
                <th>Status Fit</th>
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {ftwFiltered.map(r => {
                const emp = namaEmp(r.employee_id);
                const st = r.status || r.fit_status || r.result || 'terkirim';
                return (
                  <tr key={r.id}>
                    <td>{fmtWaktu(r.submitted_at || r.created_at)}</td>
                    <td>{emp.nik}</td>
                    <td><strong>{emp.nama}</strong></td>
                    <td><Badge text={st} tone={String(st).toLowerCase()} /></td>
                    <td>{r.notes || r.remarks || r.summary || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!ftwFiltered.length && (
            <div className="no-results">Belum ada data Fit To Work (FTW) dari My REP.</div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <h3 style={{ margin: '0 0 8px' }}>P2H Unit Terbaru ({p2h.length})</h3>
            <div className="tr-scroll">
              <table className="ttable">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Nama</th>
                    <th>Unit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {p2h.slice(0, 50).map(r => {
                    const emp = namaEmp(r.employee_id);
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(r.created_at)}</td>
                        <td><strong>{emp.nama}</strong></td>
                        <td>{r.unit_code || r.unit_no || r.unit || '—'}</td>
                        <td><Badge text={r.status || r.result || 'ok'} tone={String(r.status || '').toLowerCase()} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!p2h.length && <div className="no-results">Belum ada laporan P2H dari My REP.</div>}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px' }}>Laporan Hazard / SAP Terbaru ({sap.length})</h3>
            <div className="tr-scroll">
              <table className="ttable">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Pelapor</th>
                    <th>Kategori / Lokasi</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sap.slice(0, 50).map(r => {
                    const emp = namaEmp(r.employee_id);
                    const st = r.status || r.closeout_status || 'open';
                    return (
                      <tr key={r.id}>
                        <td>{fmtWaktu(r.submitted_at || r.created_at)}</td>
                        <td><strong>{emp.nama}</strong></td>
                        <td>{[r.category || r.type, r.location].filter(Boolean).join(' • ') || '—'}</td>
                        <td><Badge text={st} tone={String(st).toLowerCase()} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!sap.length && <div className="no-results">Belum ada laporan SAP dari My REP.</div>}
            </div>
          </div>
        </div>
      )}

      <p className="subtle" style={{ marginTop: 10, marginBottom: 0 }}>
        Data di atas dibaca langsung secara real-time dari tabel aplikasi <strong>My REP</strong> (<code>attendance_events</code>, <code>devices</code>, <code>ftw_submissions</code>, <code>p2h_reports</code>, <code>sap_reports</code>) tanpa mengubah data matriks Excel ATR.
      </p>
    </div>
  );
}
