import { isLicense } from './utils.js';

// Kompetensi = catatan Data_Kompetensi di luar enam jenis lisensi.
export const KOMPETENSI_PRESET = { label: 'Kompetensi (di luar lisensi)', nav: 'kompetensi', test: r => !isLicense(r) };

// Label tab untuk halaman yang punya beberapa tampilan.
export const TAB_LABEL = { Pendaftaran: 'Pendaftar', Input: 'Input manual', ImporExcel: 'Impor Excel', Absensi: 'Absensi Harian', Data_ATR: 'Rekap ATR', Training: 'Ringkasan training', TNA_Plan: 'TNA Plan', TNA_Realisasi: 'TNA Realisasi' };

/**
 * Urutan menu sama dengan dashboard Apps Script.
 * modules : kunci data yang dibuka (yang pertama jadi tampilan awal; bila lebih dari satu, muncul tab)
 * perms   : modul yang izin bacanya menentukan menu terlihat (default = modules)
 */
export const NAV = [
  { id: 'dashboard', label: 'Ringkasan', icon: 'grid', modules: ['Dashboard'] },
  { id: 'karyawan', label: 'Karyawan', icon: 'people', modules: ['Data_Karyawan'] },
  { id: 'lisensi', label: 'Lisensi', icon: 'contract', modules: ['Lisensi'], perms: ['Data_Karyawan'] },
  { id: 'unit', label: 'Unit', icon: 'truck', modules: ['Data_Unit', 'Data_LV & Bus'] },
  { id: 'kompetensi', label: 'Kompetensi', icon: 'certificate', modules: ['Data_Kompetensi'], preset: KOMPETENSI_PRESET },
  { id: 'turnover', label: 'Turnover', icon: 'exit', modules: ['Data_Resign'] },
  { id: 'kontrak', label: 'Kontrak', icon: 'edit', modules: ['Data_Kontrak'] },
  { id: 'manpower', label: 'Database Manpower', icon: 'staffing', modules: ['Data_Kebutuhan', 'Data_PICA'] },
  { id: 'rekrutmen', label: 'Rekrutmen', icon: 'recruitment', modules: ['Data_Rekrutmen'] },
  { id: 'pendaftaran', label: 'Pendaftaran & Input Data', icon: 'plus', modules: ['Pendaftaran', 'Input', 'ImporExcel'], perms: ['Data_Rekrutmen'] }, // khusus Admin dan HR
  { id: 'tes', label: 'Tes Teori', icon: 'action', modules: ['Tes'] },
  { id: 'training', label: 'Training', icon: 'training', modules: ['Training', 'TNA_Plan', 'TNA_Realisasi'], perms: ['TNA_Plan', 'TNA_Realisasi'] },
  { id: 'pembinaan', label: 'Pembinaan Karyawan', icon: 'discipline', modules: ['REKAP_SP'] },
  { id: 'rooster', label: 'Rooster', icon: 'attendance', modules: ['Rooster'], perms: ['Data_Karyawan'] },
  { id: 'absensi', label: 'Absensi & ATR', icon: 'attendance', modules: ['Absensi', 'Data_ATR'], perms: ['Data_Absensi', 'Data_ATR'] },
  { id: 'dokumen', label: 'Dokumen Karyawan', icon: 'certificate', modules: ['Dokumen'], perms: ['Data_Dokumen'] },
  { id: 'persetujuan', label: 'Persetujuan', icon: 'check', modules: ['Persetujuan'] }, // Editor/HR/Admin; aturan di tabel persetujuan
  { id: 'analisis', label: 'Analisis', icon: 'chart', modules: ['Analisis'], perms: ['Data_Karyawan'] },
  { id: 'laporan', label: 'SHE Reports', icon: 'report', modules: ['Laporan'], perms: ['Data_Karyawan'] },
  { id: 'spip', label: 'SPIP', icon: 'audit', modules: ['SPIP'], perms: ['Data_SPIP'] },
  { id: 'smkp', label: 'SMKP', icon: 'audit', modules: ['SMKP_Elemen'], perms: ['SMKP_Elemen'] },
  { id: 'myrep', label: 'My REP', icon: 'people', modules: ['MyREP'], perms: ['Data_Absensi'] }
];
