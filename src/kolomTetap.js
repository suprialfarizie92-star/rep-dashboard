import { useLayoutEffect } from 'react';

// Kolom identitas (sampai Jabatan, atau sampai Nama bila tidak ada Jabatan) ditempel di kiri pada tabel lebar,
// sehingga saat digeser ke samping hanya kolom lain yang bergerak. Dipasang lewat ref ke pembungkus tabel yang bisa digulir.
const JUDUL = th => String(th.textContent || '').replace(/[▲▼↕]/g, '').replace(/\s+/g, ' ').trim();

export function hitungJumlahTetap(judul, layarSempit = false) {
  if (judul.length < 7) return 0;
  let i = judul.findIndex(t => /^jabatan\b/i.test(t));
  if (i < 0) i = judul.findIndex(t => /^(nama|name)\b/i.test(t));
  if (i < 0 || i > 9) return 0;
  let n = i + 1;
  if (layarSempit) { const nm = judul.findIndex(t => /^(nama|name)\b/i.test(t)); n = Math.min(n, nm >= 0 ? nm + 1 : 1, 2); }
  return n;
}

export function pasangKolomTetap(wrap) {
  const tabel = wrap && wrap.querySelector('table');
  if (!tabel) return;
  const head = tabel.querySelector('thead tr');
  if (!head) return;
  const ths = [...head.children];
  const sempit = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width:720px)').matches;
  const judul = ths.map(JUDUL);
  let n = hitungJumlahTetap(judul, sempit);
  const lebar = ths.map(t => t.offsetWidth);
  // Kolom tetap tidak boleh memakan lebih dari 60% lebar tabel yang terlihat; bila terlalu lebar, dikurangi dari kanan (minimal sampai kolom Nama).
  const minN = Math.max(1, judul.findIndex(t => /^(nama|name)\b/i.test(t)) + 1);
  while (n > minN && lebar.slice(0, n).reduce((s, w) => s + w, 0) > wrap.clientWidth * 0.6) n -= 1;
  const baris = [...tabel.querySelectorAll('tr')];
  baris.forEach(tr => {
    const cells = [...tr.children];
    cells.forEach((c, j) => {
      const aktif = j < n && c.colSpan === 1 && cells.length >= ths.length - 1;
      if (aktif) {
        const isTh = c.tagName === 'TH';
        c.style.position = 'sticky';
        c.style.left = `${lebar.slice(0, j).reduce((s, w) => s + w, 0)}px`;
        c.style.zIndex = isTh ? '4' : '2';
        c.style.background = isTh ? 'var(--surface-2)' : 'var(--surface)';
        c.style.boxShadow = j === n - 1 ? '2px 0 0 var(--line)' : '';
      } else if (c.dataset.kt) {
        c.style.position = ''; c.style.left = ''; c.style.zIndex = ''; c.style.background = ''; c.style.boxShadow = '';
      }
      if (aktif) c.dataset.kt = '1'; else if (c.dataset.kt) delete c.dataset.kt;
    });
  });
}

/** Pakai: const ref = useRef(); useKolomTetap(ref); lalu <div ref={ref} className="tr-scroll">…tabel…</div> */
export function useKolomTetap(ref) {
  useLayoutEffect(() => {
    pasangKolomTetap(ref.current);
    const f = () => pasangKolomTetap(ref.current);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  });
}
