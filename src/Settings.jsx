import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { MENU_AKSES, pratinjauAkses, TES_KEY, bacaMenu, bangunBaris, kosongMenu } from './menuAkses.js';
import { PESAN_BOCOR, sandiBocor } from './sandiBocor.js';
import { ALL_EXPORT, daysSince, exportBackup, fmtTgl, getEvery, lastBackup, setEvery } from './backup.js';
import { createIsolatedClient, supabase } from './supabase';
import RiwayatPanel from './RiwayatPanel.jsx';
import { cekPasswordBaru } from './password.js';
import { FONT_SIZES, MODES, THEMES } from './appearance.jsx';

const ROLES = [
  { key: 'viewer', name: 'Viewer', hint: 'Hanya melihat data sesuai akses menu.' },
  { key: 'editor', name: 'Editor', hint: 'Melihat dan mengubah data sesuai akses menu.' },
  { key: 'hr', name: 'HR', hint: 'Seperti Editor, ditambah akses ke data pribadi karyawan dan opsi membuka menu Tes Teori.' },
  { key: 'admin', name: 'Admin', hint: 'Akses penuh ke semua menu, impor Excel, dan pengelolaan akun.' }
];

const emptyPerms = kosongMenu;

function translateAuthError(message = '') {
  const text = message.toLowerCase();
  if (text.includes('already registered')) return 'Username sudah dipakai akun lain.';
  if (text.includes('at least one character') || text.includes('weak') || text.includes('pwned')) return 'Password kurang kuat. Gunakan minimal 8 karakter dengan huruf besar, huruf kecil, angka, dan simbol.';
  if (text.includes('at least')) return 'Password terlalu pendek. Gunakan minimal 8 karakter.';
  if (text.includes('signups not allowed') || text.includes('signup is disabled')) return 'Pendaftaran akun baru dimatikan di Supabase. Aktifkan "Allow new users to sign up" di Authentication, lalu coba lagi.';
  if (text.includes('rate limit')) return 'Terlalu banyak permintaan. Tunggu beberapa menit, lalu coba lagi.';
  return message || 'Akun belum dapat dibuat.';
}

/* ---------- Tampilan ---------- */

function AppearanceSettings({ appearance }) {
  const { prefs, setTheme, setMode, setFont, reset } = appearance;
  return (
    <div className="settings-stack">
      <section className="panel setting-block">
        <h3>Mode tampilan</h3>
        <p className="subtle">Pilih terang untuk ruangan yang cerah, gelap untuk malam hari, atau biarkan mengikuti pengaturan perangkat.</p>
        <div className="seg" role="group" aria-label="Mode tampilan">
          {MODES.map(m => (
            <button type="button" key={m.key} aria-pressed={prefs.mode === m.key} onClick={() => setMode(m.key)}>
              <Icon name={m.icon} size={16} /> {m.name}
            </button>
          ))}
        </div>
      </section>

      <section className="panel setting-block">
        <h3>Tema warna</h3>
        <p className="subtle">Warna aksen, sidebar, tombol, dan grafik mengikuti tema yang dipilih.</p>
        <div className="swatch-grid" role="group" aria-label="Tema warna">
          {THEMES.map(t => (
            <button type="button" key={t.key} data-theme={t.key} className="swatch" aria-pressed={prefs.theme === t.key} onClick={() => setTheme(t.key)}>
              <span className="swatch-preview"><span className="sw-side" /><span className="sw-main"><i /><i /><i /></span></span>
              <span className="swatch-name">{t.name}{prefs.theme === t.key && <Icon name="check" size={15} />}</span>
              <span className="swatch-hint">{t.hint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel setting-block">
        <h3>Ukuran huruf</h3>
        <p className="subtle">Berlaku untuk seluruh teks di dashboard, termasuk tabel data.</p>
        <div className="font-grid" role="group" aria-label="Ukuran huruf">
          {FONT_SIZES.map(f => (
            <button type="button" key={f.key} className="font-opt" aria-pressed={prefs.font === f.key} onClick={() => setFont(f.key)}>
              <span className="aa" style={{ '--aa': f.aa }}>Aa</span>
              <strong>{f.name}</strong>
              <small>{f.hint}</small>
            </button>
          ))}
        </div>
        <div className="font-preview">
          <strong>Contoh tampilan teks</strong>
          <p>Karyawan aktif 1.248 orang. Sebanyak 37 sertifikat kompetensi akan kedaluwarsa dalam 90 hari ke depan.</p>
        </div>
      </section>

      <div className="settings-actions">
        <span className="subtle" style={{ margin: 'auto auto auto 0' }}>Pilihan tersimpan di browser ini dan langsung berlaku.</span>
        <button type="button" className="btn light" onClick={reset}>Kembalikan ke bawaan</button>
      </div>
    </div>
  );
}

/* ---------- Akun ---------- */

function PermissionMatrix({ perms, onChange, role }) {
  const patch = (key, next) => onChange({ ...perms, [key]: { ...perms[key], ...next } });
  const setRead = (key, on) => patch(key, on ? { read: true } : { read: false, write: false });
  const setWrite = (key, on) => patch(key, on ? { read: true, write: true } : { write: false });
  const setAll = (read) => onChange({ ...Object.fromEntries(MENU_AKSES.map(m => [m.id, { read: read && !m.hanyaUbah, write: false }])), [TES_KEY]: perms[TES_KEY] });
  return (
    <div className="perm-box">
      <div className="perm-head">
        <span>Hak akses menu</span>
        <span>
          <button type="button" onClick={() => setAll(true)}>Semua bisa dilihat</button>
          {' · '}
          <button type="button" onClick={() => setAll(false)}>Kosongkan</button>
        </span>
      </div>
      <div className="perm-row cols"><span>MENU</span><span>LIHAT</span><span>UBAH</span></div>
      {MENU_AKSES.map(({ id, label, hanyaUbah }) => (
        <div className="perm-row" key={id}>
          <span>{label}</span>
          {hanyaUbah ? <span /> : <label><input type="checkbox" aria-label={`Lihat ${label}`} checked={!!perms[id]?.read} onChange={e => setRead(id, e.target.checked)} /></label>}
          <label title={role === 'viewer' ? 'Peran Viewer hanya bisa melihat' : undefined}><input type="checkbox" aria-label={`Ubah ${label}`} disabled={role === 'viewer'} checked={role !== 'viewer' && !!perms[id]?.write} onChange={e => setWrite(id, e.target.checked)} /></label>
        </div>
      ))}
      {role === 'hr' && (
        <div className="perm-row">
          <span>Tes Teori (khusus HR)</span>
          <span />
          <label><input type="checkbox" aria-label="Buka menu Tes Teori" checked={!!perms[TES_KEY]?.write} onChange={e => onChange({ ...perms, [TES_KEY]: { read: e.target.checked, write: e.target.checked } })} /></label>
        </div>
      )}
    </div>
  );
}

async function savePermissions(userId, perms, role) {
  const rows = bangunBaris(userId, perms, role);
  const { error } = await supabase.from('module_permissions').upsert(rows, { onConflict: 'user_id,module_key' });
  if (error) throw error;
}

export function PratinjauAkses({ perms, role }) {
  const p = useMemo(() => pratinjauAkses(perms, role), [perms, role]);
  return (
    <details className="perm-box" style={{ marginTop: 12 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Pratinjau akses: {p.terlihat.length} menu terlihat, {p.ubahModul} data bisa diubah</summary>
      <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
        <div>
          <small className="subtle">Menu yang terlihat</small>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {p.terlihat.length ? p.terlihat.map(m => <span key={m.id} className="kal-pill" style={m.mode === 'ubah' ? { background: 'rgba(34,160,90,.15)', color: '#15803d' } : undefined}>{m.label} · {m.mode}</span>) : <span className="subtle">Tidak ada</span>}
          </div>
        </div>
        {p.tidak.length > 0 && <div><small className="subtle">Tidak terlihat</small><div className="subtle" style={{ marginTop: 4 }}>{p.tidak.join(', ')}</div></div>}
        {p.catatan.length > 0 && <div><small className="subtle">Perlu diketahui</small><ul style={{ margin: '4px 0 0 18px', padding: 0, display: 'grid', gap: 3, fontSize: '.8125rem' }}>{p.catatan.map(c => <li key={c}>{c}</li>)}</ul></div>}
      </div>
    </details>
  );
}

export function PetaAkses({ accounts }) {
  const kolom = MENU_AKSES;
  if (accounts.length < 1) return null;
  return (
    <details style={{ marginTop: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Peta akses semua akun</summary>
      <div className="tr-scroll" style={{ marginTop: 8, overflowX: 'auto' }}>
        <table className="ttable">
          <thead><tr><th>Akun</th><th>Peran</th>{kolom.map(m => <th key={m.id} style={{ fontSize: '.6875rem', whiteSpace: 'normal', minWidth: 54 }}>{m.label}</th>)}</tr></thead>
          <tbody>{accounts.map(a => (
            <tr key={a.user_id}>
              <td><strong>{a.display_name || a.username}</strong></td>
              <td>{a.role.toUpperCase()}</td>
              {kolom.map(m => {
                const sel = a.role === 'admin' ? 'U' : a.perms[m.id]?.write && a.role !== 'viewer' ? 'U' : a.perms[m.id]?.read || a.perms[m.id]?.write ? 'L' : '';
                return <td key={m.id} style={{ textAlign: 'center', fontWeight: 700, color: sel === 'U' ? '#15803d' : sel === 'L' ? 'var(--text-2)' : 'var(--faint)' }}>{sel || '·'}</td>;
              })}
            </tr>))}</tbody>
        </table>
      </div>
      <p className="subtle" style={{ margin: '6px 0 0' }}>L = bisa melihat, U = bisa melihat dan mengubah, titik = tidak terlihat.</p>
    </details>
  );
}

function EditAccessModal({ account, isSelf, onClose, onSaved }) {
  const [role, setRole] = useState(account.role);
  const [perms, setPerms] = useState(account.perms);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const { error: roleError } = await supabase.from('profiles').update({ role }).eq('user_id', account.user_id);
      if (roleError) throw roleError;
      if (role !== 'admin') await savePermissions(account.user_id, perms, role);
      onSaved(`Akses ${account.username} diperbarui.`);
    } catch (err) {
      setError(err.message || 'Perubahan belum tersimpan.');
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="record-modal" onSubmit={save}>
        <div className="modal-head">
          <div><div className="eyebrow muted">ATUR AKSES</div><h2>{account.display_name || account.username}</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup"><Icon name="close" /></button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>Peran</span>
            <select value={role} disabled={isSelf} onChange={e => setRole(e.target.value)}>
              {ROLES.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
            </select>
            <small>{isSelf ? 'Peran akun Anda sendiri tidak dapat diubah dari sini.' : ROLES.find(r => r.key === role)?.hint}</small>
          </label>
          {role === 'admin'
            ? <div className="perm-box"><div className="perm-note">Admin otomatis dapat melihat dan mengubah semua menu.</div></div>
            : <><PermissionMatrix perms={perms} onChange={setPerms} role={role} /><PratinjauAkses perms={perms} role={role} /></>}
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn light" onClick={onClose}>Batal</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan akses'}</button>
        </div>
      </form>
    </div>
  );
}

const blankForm = () => ({ displayName: '', username: '', password: '', role: 'viewer', perms: emptyPerms() });

/* ---------- Akun saya: ganti password ---------- */

function AkunSaya({ profile, onNotice }) {
  const [f, setF] = useState({ lama: '', baru: '', ulang: '' });
  const [lihat, setLihat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ubah = (k, v) => setF(x => ({ ...x, [k]: v }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    const salah = cekPasswordBaru(f.baru, f.ulang, f.lama);
    if (salah) { setError(salah); return; }
    setBusy(true);
    try {
      if (await sandiBocor(f.baru)) throw new Error(PESAN_BOCOR);
      // Password lama diperiksa lewat client terpisah, supaya sesi yang sedang aktif tidak terganggu.
      const { data: u } = await supabase.auth.getUser();
      const email = u?.user?.email;
      if (!email) throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');
      const cek = await createIsolatedClient().auth.signInWithPassword({ email, password: f.lama });
      if (cek.error) throw new Error('Password lama tidak sesuai.');
      const { error: upd } = await supabase.auth.updateUser({ password: f.baru });
      if (upd) throw new Error(translateAuthError(upd.message));
      setF({ lama: '', baru: '', ulang: '' });
      onNotice && onNotice('Password berhasil diganti. Gunakan password baru saat masuk berikutnya.');
    } catch (err) { setError(err.message || 'Password belum dapat diganti.'); }
    finally { setBusy(false); }
  };
  const tipe = lihat ? 'text' : 'password';
  return (
    <section className="panel setting-block" style={{ maxWidth: 560 }}>
      <h3>Akun saya</h3>
      <p className="subtle">Masuk sebagai <strong>{profile?.username}</strong> ({String(profile?.role || 'viewer').toUpperCase()}). Ganti password sementara dari Admin dengan password milik Anda sendiri.</p>
      <form onSubmit={submit}>
        <div className="field-grid">
          <label className="field"><span>Password lama</span><input type={tipe} value={f.lama} onChange={e => ubah('lama', e.target.value)} autoComplete="current-password" required /></label>
          <label className="field"><span>Password baru</span><input type={tipe} value={f.baru} onChange={e => ubah('baru', e.target.value)} autoComplete="new-password" required /><small>Min. 8 karakter: huruf besar, kecil, angka, simbol.</small></label>
          <label className="field"><span>Ulangi password baru</span><input type={tipe} value={f.ulang} onChange={e => ubah('ulang', e.target.value)} autoComplete="new-password" required /></label>
        </div>
        <small><button type="button" className="text-link" style={{ padding: 0 }} onClick={() => setLihat(v => !v)}>{lihat ? 'Sembunyikan password' : 'Tampilkan password'}</button></small>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="settings-actions" style={{ marginTop: 18 }}>
          <button type="submit" className="btn primary" disabled={busy}><Icon name="lock" size={16} /> {busy ? 'Menyimpan...' : 'Ganti password'}</button>
        </div>
      </form>
    </section>
  );
}

/* ---------- Admin: atur ulang password pengguna lain ---------- */

function ResetPasswordModal({ account, onClose, onDone }) {
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    const salah = cekPasswordBaru(baru, ulang);
    if (salah) { setError(salah); return; }
    setBusy(true);
    try {
      if (await sandiBocor(baru)) throw new Error(PESAN_BOCOR);
      // Mengganti password akun lain butuh kunci service_role, jadi dijalankan di Edge Function (lihat supabase/functions/admin-reset-password).
      const { data, error: fnErr } = await supabase.functions.invoke('admin-reset-password', { body: { user_id: account.user_id, password: baru } });
      if (fnErr) {
        const pesan = await fnErr.context?.json?.().then(j => j?.error).catch(() => null);
        throw new Error(pesan || (/not found|failed to send|404/i.test(fnErr.message) ? 'Fungsi reset password belum dipasang di Supabase. Lihat supabase/PANDUAN-FITUR-BARU.md.' : fnErr.message));
      }
      if (data?.error) throw new Error(data.error);
      onDone(`Password ${account.username} sudah diatur ulang. Sampaikan password sementara ini secara pribadi dan minta pengguna menggantinya di Akun saya.`);
    } catch (err) { setError(err.message || 'Password belum dapat diatur ulang.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`Atur ulang password ${account.username}`} onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="record-modal" onSubmit={submit} style={{ maxWidth: 460 }}>
        <div className="modal-head">
          <div><div className="eyebrow muted">ATUR ULANG PASSWORD</div><h2>{account.display_name || account.username}</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup"><Icon name="close" /></button>
        </div>
        <div className="modal-body">
        <p className="subtle">Akun <strong>{account.username}</strong>. Password lama tidak bisa dipakai lagi setelah ini.</p>
        <label className="field"><span>Password sementara baru</span><input type="text" value={baru} onChange={e => setBaru(e.target.value)} autoComplete="off" required /></label>
        <label className="field"><span>Ulangi</span><input type="text" value={ulang} onChange={e => setUlang(e.target.value)} autoComplete="off" required /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn light" onClick={onClose}>Batal</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Atur ulang'}</button>
        </div>
      </form>
    </div>
  );
}

function AccountSettings({ profile, onNotice }) {
  const [accounts, setAccounts] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [form, setForm] = useState(blankForm);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [editing, setEditing] = useState(null);
  const [resetting, setResetting] = useState(null);

  const loadAccounts = useCallback(async () => {
    setListLoading(true); setListError('');
    const [profilesRes, permsRes] = await Promise.all([
      supabase.from('profiles').select('user_id,username,display_name,role,created_at').order('created_at', { ascending: true }),
      supabase.from('module_permissions').select('user_id,module_key,can_read,can_write')
    ]);
    if (profilesRes.error || permsRes.error) {
      setListError((profilesRes.error || permsRes.error).message);
      setListLoading(false);
      return;
    }
    const rowsByUser = new Map();
    (permsRes.data || []).forEach(p => {
      if (!rowsByUser.has(p.user_id)) rowsByUser.set(p.user_id, []);
      rowsByUser.get(p.user_id).push(p);
    });
    setAccounts((profilesRes.data || []).map(p => ({ ...p, perms: bacaMenu(rowsByUser.get(p.user_id)) })));
    setListLoading(false);
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);

  const change = (key, value) => setForm(f => ({ ...f, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError(''); setWarning('');
    const username = form.username.trim().toLowerCase();
    const displayName = form.displayName.trim() || username;
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) { setError('Username 3–30 karakter, hanya huruf kecil, angka, titik, garis bawah, atau strip.'); return; }
    if (form.password.length < 8) { setError('Password minimal 8 karakter, memuat huruf besar, huruf kecil, angka, dan simbol.'); return; }
    if (accounts.some(a => a.username === username)) { setError('Username sudah dipakai akun lain.'); return; }
    setBusy(true);
    try {
      const temp = createIsolatedClient();
      const { data, error: signUpError } = await temp.auth.signUp({
        email: `${username}@login.rep.local`,
        password: form.password,
        options: { data: { username, display_name: displayName } }
      });
      if (signUpError) throw new Error(translateAuthError(signUpError.message));
      const user = data?.user;
      if (!user || (Array.isArray(user.identities) && user.identities.length === 0)) throw new Error('Username sudah dipakai akun lain.');

      const { error: profileError } = await supabase.from('profiles').upsert(
        { user_id: user.id, username, display_name: displayName, role: form.role },
        { onConflict: 'user_id' }
      );
      if (profileError) throw profileError;
      if (form.role !== 'admin') await savePermissions(user.id, form.perms, form.role);

      if (!data.session) setWarning(`Akun ${username} dibuat, tetapi Supabase masih meminta konfirmasi email. Matikan "Confirm email" di Authentication → Providers → Email agar akun ini bisa langsung masuk.`);
      onNotice(`Akun ${username} berhasil dibuat.`);
      setForm(blankForm());
      await loadAccounts();
    } catch (err) {
      setError(err.message || 'Akun belum dapat dibuat.');
    } finally { setBusy(false); }
  };

  const countMenus = (a) => a.role === 'admin' ? 'Semua menu' : `${MENU_AKSES.filter(m => a.perms[m.id]?.read || a.perms[m.id]?.write).length} menu`;

  return (
    <div className="account-layout">
      <section className="panel setting-block">
        <h3>Tambah akun</h3>
        <p className="subtle">Pengguna masuk dengan username dan password di bawah ini. Bagikan password sementara secara aman.</p>
        <form onSubmit={submit}>
          <div className="field-grid">
            <label className="field"><span>Nama lengkap</span><input value={form.displayName} onChange={e => change('displayName', e.target.value)} placeholder="Contoh: Andi Pratama" autoComplete="off" /></label>
            <label className="field"><span>Username</span><input value={form.username} onChange={e => change('username', e.target.value)} placeholder="Contoh: andi" autoComplete="off" required /><small>Huruf kecil, angka, titik, garis bawah, atau strip.</small></label>
            <label className="field">
              <span>Password sementara</span>
              <input type={showPassword ? 'text' : 'password'} value={form.password} onChange={e => change('password', e.target.value)} placeholder="Min. 8 karakter: huruf besar, kecil, angka, simbol" autoComplete="new-password" required />
              <small><button type="button" className="text-link" style={{ padding: 0 }} onClick={() => setShowPassword(s => !s)}>{showPassword ? 'Sembunyikan password' : 'Tampilkan password'}</button></small>
            </label>
            <label className="field">
              <span>Peran</span>
              <select value={form.role} onChange={e => change('role', e.target.value)}>{ROLES.map(r => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
              <small>{ROLES.find(r => r.key === form.role)?.hint}</small>
            </label>
          </div>
          {form.role === 'admin'
            ? <div className="perm-box"><div className="perm-note">Admin otomatis dapat melihat dan mengubah semua menu.</div></div>
            : <><PermissionMatrix perms={form.perms} onChange={perms => change('perms', perms)} role={form.role} /><PratinjauAkses perms={form.perms} role={form.role} /></>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {warning && <div className="form-error" role="status">{warning}</div>}
          <div className="settings-actions" style={{ marginTop: 18 }}>
            <button type="submit" className="btn primary" disabled={busy}><Icon name="userplus" size={16} /> {busy ? 'Membuat akun...' : 'Buat akun'}</button>
          </div>
        </form>
      </section>

      <section className="panel setting-block">
        <h3>Akun terdaftar</h3>
        <p className="subtle">{listLoading ? 'Memuat akun...' : `${accounts.length} akun`}</p>
        {listError && <div className="form-error">Daftar akun belum dapat dimuat: {listError}</div>}
        <div className="account-list">
          {accounts.map(a => (
            <div className="account-item" key={a.user_id}>
              <div className="avatar">{(a.display_name || a.username || 'U').slice(0, 1).toUpperCase()}</div>
              <div className="account-meta"><strong>{a.display_name || a.username}</strong><small>{a.username} · {countMenus(a)}</small></div>
              <span className="role-badge" data-role={a.role}>{a.role.toUpperCase()}</span>
              <button type="button" className="icon-btn" title="Atur akses" aria-label={`Atur akses ${a.username}`} onClick={() => setEditing(a)}><Icon name="edit" size={16} /></button>
              {a.user_id !== profile?.user_id && <button type="button" className="icon-btn" title="Atur ulang password" aria-label={`Atur ulang password ${a.username}`} onClick={() => setResetting(a)}><Icon name="lock" size={16} /></button>}
            </div>
          ))}
        </div>
        <PetaAkses accounts={accounts} />
      </section>

      {resetting && <ResetPasswordModal account={resetting} onClose={() => setResetting(null)} onDone={msg => { setResetting(null); onNotice(msg); }} />}
      {editing && (
        <EditAccessModal
          account={editing}
          isSelf={editing.user_id === profile?.user_id}
          onClose={() => setEditing(null)}
          onSaved={async (message) => { setEditing(null); onNotice(message); await loadAccounts(); }}
        />
      )}
    </div>
  );
}

/* ---------- Halaman ---------- */

export default function SettingsPage({ appearance, isAdmin, profile, onNotice, onExportAll, exportBusy }) {
  const [tab, setTab] = useState('appearance');

  const [selectedExportModules, setSelectedExportModules] = useState(
    () => ALL_EXPORT.map(([key]) => key)
  );
  const [bkBusy, setBkBusy] = useState('');
  const [every, setEveryState] = useState(() => getEvery());
  const [last, setLast] = useState(() => lastBackup());
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveHasil, setDriveHasil] = useState(null);
  // Backup ke Google Drive lewat Edge Function backup-drive (sama dengan jadwal mingguan otomatis).
  const backupDrive = async () => {
    if (driveBusy) return;
    setDriveBusy(true); setDriveHasil(null);
    try {
      const { data, error } = await supabase.functions.invoke('backup-drive', { body: {} });
      if (error) {
        const pesan = await error.context?.json?.().then(j => j?.error).catch(() => null);
        throw new Error(pesan || (/not found|failed to send|404/i.test(error.message) ? 'Fungsi backup-drive belum dipasang di Supabase. Lihat supabase/PANDUAN-FITUR-BARU.md.' : error.message));
      }
      if (data?.error) throw new Error(data.error);
      setDriveHasil({ ok: true, file: data.file, url: data.url, baris: data.baris });
      onNotice && onNotice(`Backup ke Google Drive berhasil: ${data.file}.`);
    } catch (e) { setDriveHasil({ ok: false, pesan: e.message || 'Backup gagal.' }); }
    finally { setDriveBusy(false); }
  };
  const runBackup = async (keys, full) => {
    if (bkBusy) return;
    setBkBusy('Menyiapkan...');
    try {
      const r = await exportBackup(keys, { full, onProgress: setBkBusy });
      setLast(lastBackup());
      onNotice && onNotice(r.failed.length ? `Backup selesai, tetapi ${r.failed.length} sheet gagal dibaca: ${r.failed.join('; ')}` : (full ? 'Backup lengkap berhasil diunduh.' : 'Data terpilih berhasil diunduh.'));
    } catch (e) { onNotice && onNotice(`Gagal mengunduh data: ${e.message || 'Terjadi kesalahan.'}`); }
    finally { setBkBusy(''); }
  };

  // Kode berikutnya tetap seperti semula
  return (
    <div className="page-content">
      <div className="welcome-row">
        <div>
          <div className="eyebrow muted">PREFERENSI</div>
          <h1>Pengaturan</h1>
          <p className="subtle">Atur tampilan dashboard{isAdmin ? ' dan kelola akun pengguna' : ''}.</p>
        </div>
            </div>
      <div className="settings-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'appearance'}
          className={`settings-tab ${tab === 'appearance' ? 'active' : ''}`}
          onClick={() => setTab('appearance')}
        >
          <Icon name="palette" size={16} /> Tampilan
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'akun'}
          className={`settings-tab ${tab === 'akun' ? 'active' : ''}`}
          onClick={() => setTab('akun')}
        >
          <Icon name="lock" size={16} /> Akun saya
        </button>

        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={`settings-tab ${tab === 'export' ? 'active' : ''}`}
            onClick={() => setTab('export')}
          >
            <Icon name="download" size={16} /> Unduh Data
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'riwayat'}
            className={`settings-tab ${tab === 'riwayat' ? 'active' : ''}`}
            onClick={() => setTab('riwayat')}
          >
            <Icon name="refresh" size={16} /> Riwayat
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accounts'}
            className={`settings-tab ${tab === 'accounts' ? 'active' : ''}`}
            onClick={() => setTab('accounts')}
          >
            <Icon name="userplus" size={16} /> Akun pengguna
          </button>
        )}
      </div>

            {tab === 'akun' ? (
        <AkunSaya profile={profile} onNotice={onNotice} />
      ) : tab === 'appearance' || !isAdmin ? (
        <AppearanceSettings appearance={appearance} />
      ) : tab === 'riwayat' ? (
        <RiwayatPanel onNotice={onNotice} />
      ) : tab === 'export' ? (
        <section className="panel setting-block">
          <h3>Unduh Data Excel</h3>

          <p className="subtle">
            Pilih menu yang ingin dimasukkan ke dalam file Excel.
            Setiap menu akan menjadi satu sheet.
          </p>

          <div style={{ marginTop: 16, padding: '14px 16px', borderRadius: 10, border: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              <strong>Backup terakhir: {last ? `${fmtTgl(last)} (${daysSince(last) === 0 ? 'hari ini' : `${daysSince(last)} hari lalu`})` : 'belum pernah'}</strong>
              <div className="subtle" style={{ marginTop: 4 }}>Backup lengkap memuat semua menu, data pribadi, dan data Tes Teori dalam satu file. Simpan filenya di tempat aman di luar aplikasi.</div>
            </div>
            <label className="subtle" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Ingatkan setiap
              <select value={every} onChange={e => { const n = Number(e.target.value); setEvery(n); setEveryState(n); }}>
                <option value={0}>Tidak</option><option value={1}>1 hari</option><option value={7}>7 hari</option><option value={14}>14 hari</option><option value={30}>30 hari</option>
              </select>
            </label>
            <button type="button" className="btn primary" disabled={!!bkBusy} onClick={() => runBackup(ALL_EXPORT.map(([k]) => k), true)}>
              <Icon name="download" size={16} /> {bkBusy ? bkBusy : 'Backup Lengkap Sekarang'}
            </button>
          </div>

          <div style={{ marginTop: 12, padding: '14px 16px', borderRadius: 10, border: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
            <div style={{ flex: '1 1 260px' }}>
              <strong>Backup otomatis ke Google Drive</strong>
              <div className="subtle" style={{ marginTop: 4 }}>Berjalan sendiri setiap Senin pukul 03.00 WITA ke folder "Backup REP Dashboard" (12 backup terakhir disimpan). Tombol ini menjalankannya sekarang juga.</div>
              {driveHasil && (driveHasil.ok
                ? <div className="subtle" role="status" style={{ marginTop: 6 }}>Tersimpan: {driveHasil.url ? <a href={driveHasil.url} target="_blank" rel="noopener noreferrer">{driveHasil.file}</a> : driveHasil.file} ({driveHasil.baris} baris data).</div>
                : <div className="form-error" role="alert" style={{ marginTop: 6 }}>{driveHasil.pesan}</div>)}
            </div>
            <button type="button" className="btn light" disabled={driveBusy} onClick={backupDrive}>
              <Icon name="upload" size={16} /> {driveBusy ? 'Mengunggah ke Drive...' : 'Backup ke Drive sekarang'}
            </button>
          </div>

          <div className="settings-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn"
              onClick={() => setSelectedExportModules(ALL_EXPORT.map(([key]) => key))}
            >
              Pilih Semua
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => setSelectedExportModules([])}
            >
              Hapus Semua Pilihan
            </button>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 12,
            marginTop: 20
          }}>
            {ALL_EXPORT.map(([key, label]) => (
              <label
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '10px 12px',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedExportModules.includes(key)}
                  onChange={(e) => {
                    setSelectedExportModules(current =>
                      e.target.checked
                        ? [...current, key]
                        : current.filter(item => item !== key)
                    );
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <p className="subtle" style={{ marginTop: 16 }}>
            {selectedExportModules.length} dari {ALL_EXPORT.length} sheet dipilih.
          </p>

          <div className="settings-actions" style={{ marginTop: 18 }}>
            <button
              type="button"
              className="btn primary"
              onClick={() => runBackup(selectedExportModules, false)}
              disabled={!!bkBusy || selectedExportModules.length === 0}
            >
              <Icon name="download" size={16} />
              {bkBusy ? 'Menyiapkan file...' : 'Unduh Sheet Terpilih'}
            </button>
          </div>
        </section>
      ) : (
        <AccountSettings profile={profile} onNotice={onNotice} />
      )}
    </div>
  );
}