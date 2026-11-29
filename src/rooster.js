// Rooster operator dan checker.
// Pola dasar 21 hari (3 minggu, minggu dimulai Sabtu): minggu 1 = S1 (Sabtu sampai Kamis) + S1L (Jumat),
// minggu 2 = S2 + S2L, minggu 3 = S3 + OFF (Jumat). Tiap orang ada di salah satu dari 3 grup (A, B, C) yang
// berbeda satu minggu, jadi tiap minggu ketiga shift terisi.
// Cuti: setelah 70 hari kerja => C (6 hari) => IND (induksi) => S1 (2 hari) => kembali ke pola grup masing-masing.
// Cuti baru dimulai bila setiap shift tetap berisi minimal N orang (bila tidak mungkin, cuti ditunda paling lama 14 hari).

export const DEFAULT_CFG = { min: 15, kerja: 70, cuti: 6, ind: 1, s1: 2, start: '2026-01-03' };
export const GRUP = ['A', 'B', 'C'];
export const KODE = ['S1', 'S1L', 'S2', 'S2L', 'S3', 'OFF', 'C', 'IND'];
export const KETERANGAN = {
  S1: 'Shift 1 (Sabtu sampai Kamis)', S1L: 'Shift 1 hari Jumat', S2: 'Shift 2 (Sabtu sampai Kamis)', S2L: 'Shift 2 hari Jumat',
  S3: 'Shift 3 (Sabtu sampai Kamis)', OFF: 'Libur (Jumat)', C: 'Cuti', IND: 'Induksi setelah cuti'
};

const DAY = 86400000;
const ANCHOR = Date.UTC(2026, 0, 3); // Sabtu
const MAX_WAIT = 14;
export const isoToUtc = s => { if (!s) return null; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };
export const utcToIso = t => new Date(t).toISOString().slice(0, 10);
export const shiftOf = code => (code === 'S1' || code === 'S1L' ? 0 : code === 'S2' || code === 'S2L' ? 1 : code === 'S3' ? 2 : -1);

/** Kode dasar untuk grup g (0, 1, 2) pada hari t (ms UTC). */
export function baseCode(t, g) {
  const w = Math.floor((t - ANCHOR) / (7 * DAY));
  const s = (((w + g) % 3) + 3) % 3;
  const fri = new Date(t).getUTCDay() === 5;
  return fri ? ['S1L', 'S2L', 'OFF'][s] : ['S1', 'S2', 'S3'][s];
}

/**
 * @param {{key: string, g: number, from?: number|null, to?: number|null, anchor?: number|null, offset?: number}[]} people urutan tetap (menentukan sebaran awal cuti)
 * @param {{min:number,kerja:number,cuti:number,ind:number,s1:number,start:string}} cfg
 * @param {number} fromT awal bulan (ms UTC)
 * @param {number} toT akhir bulan (ms UTC)
 * @returns {{days: number[], codes: Record<string,string[]>, counts: number[][], below: boolean[]}}
 */
/** Hari kerja awal (sebaran cuti) bawaan untuk orang ke-idx dari n orang. */
export const defaultOffset = (idx, n, kerja) => Math.floor((idx * kerja) / Math.max(1, n));
/** Nomor minggu (minggu dimulai Sabtu) terhadap Sabtu acuan; dipakai untuk menghitung grup dari shift pada satu tanggal. */
const weekIdx = t => Math.floor((t - ANCHOR) / (7 * DAY));
/** Grup (0, 1, 2) bagi orang yang pada tanggal refT (ms UTC) berada di shift shiftIdx (0 = S1, 1 = S2, 2 = S3). */
export const groupFrom = (shiftIdx, refT) => (((shiftIdx - weekIdx(refT)) % 3) + 3) % 3;
/** Shift (0, 1, 2) grup g pada tanggal t, atau -1 bila libur Jumat. */
export const shiftOn = (g, t) => shiftOf(baseCode(t, g));

/** Urutan kode satu rangkaian cuti yang dimulai pada hari t0: C x cuti, (C bila Jumat OFF), IND x ind, S1 x s1. */
function leaveSeq(t0, g, cfg) {
  const seq = [];
  for (let d = 0; d < cfg.cuti; d += 1) seq.push('C');
  if (baseCode(t0 + cfg.cuti * DAY, g) === 'OFF') seq.push('C'); // Jumat OFF ikut terhitung cuti
  for (let d = 0; d < cfg.ind; d += 1) seq.push('IND');
  for (let d = 0; d < cfg.s1; d += 1) seq.push('S1');
  return seq;
}
const s1Code = t => (new Date(t).getUTCDay() === 5 ? 'S1L' : 'S1');

/**
 * @param {{key: string, g: number, from?: number|null, to?: number|null, anchor?: number|null, offset?: number, plans?: {a:number,b:number,i:number}[]}[]} people
 *   plans = rencana cuti manual (awal, akhir, induksi; ms UTC). Sebelum rencana pertama tidak ada cuti otomatis.
 * @param {{min:number,kerja:number,cuti:number,ind:number,s1:number,start:string}} cfg
 * @param {number} fromT awal bulan (ms UTC)  @param {number} toT akhir bulan (ms UTC)
 * @param {number} [extra] hari tambahan setelah akhir bulan yang ikut disimulasikan (untuk mencari rencana cuti berikutnya)
 */
export function simulate(people, cfg, fromT, toT, extra = 0) {
  const n = people.length;
  const planStarts = people.flatMap(p => (p.plans || []).map(x => x.a)).filter(Number.isFinite);
  const anchors = people.map(p => p.anchor).filter(Number.isFinite);
  const startT = Math.min(isoToUtc(cfg.start) ?? fromT, fromT, ...anchors, ...planStarts);
  const endT = toT + extra * DAY;
  const total = Math.round((endT - startT) / DAY) + 1;
  const L = cfg.cuti + 1 + cfg.ind + cfg.s1;
  const size = total + L + 2;
  const tOf = i => startT + i * DAY;
  const idxOf = t => Math.round((t - startT) / DAY);
  const activeAt = (p, i) => (p.from == null || tOf(i) >= p.from) && (p.to == null || tOf(i) < p.to);
  const cov = Array.from({ length: size }, () => [0, 0, 0]);
  people.forEach(p => { for (let i = 0; i < size; i += 1) if (activeAt(p, i)) { const b = shiftOf(baseCode(tOf(i), p.g)); if (b >= 0) cov[i][b] += 1; } });
  const codes = people.map(() => new Array(size).fill(''));
  const fixed = people.map(() => new Array(size).fill(''));
  const resetAt = people.map(() => new Set());
  const apply = (k, i, code) => { // pasang kode cuti pada hari i dan sesuaikan kapasitas
    if (i < 0 || i >= size) return;
    const p = people[k]; const b = shiftOf(baseCode(tOf(i), p.g));
    const w = shiftOf(code);
    if (b >= 0 && b !== w) cov[i][b] -= 1;
    if (w >= 0 && w !== b) cov[i][w] += 1;
    codes[k][i] = code;
  };
  const st = people.map((p, k) => {
    const plans = [...(p.plans || [])].filter(x => Number.isFinite(x.a) && Number.isFinite(x.b)).sort((x, y) => x.a - y.a);
    plans.forEach(pl => {
      const a = idxOf(pl.a); const b = idxOf(pl.b); const ind = Number.isFinite(pl.i) ? idxOf(pl.i) : b + 1;
      for (let i = a; i <= b; i += 1) { fixed[k][i] = 'C'; apply(k, i, 'C'); }
      for (let d = 0; d < cfg.ind; d += 1) { fixed[k][ind + d] = 'IND'; apply(k, ind + d, 'IND'); }
      for (let d = 0; d < cfg.s1; d += 1) { const i = ind + cfg.ind + d; fixed[k][i] = s1Code(tOf(i)); apply(k, i, fixed[k][i]); }
      resetAt[k].add(ind + cfg.ind + cfg.s1);
    });
    const aIdx = plans.length ? idxOf(plans[0].a) : Number.isFinite(p.anchor) ? idxOf(p.anchor) : -1;
    const worked = plans.length || Number.isFinite(p.anchor) ? 0 : Number.isFinite(p.offset) ? p.offset : defaultOffset(k, n, cfg.kerja);
    return { worked, busy: -1, wait: 0, aIdx };
  });

  for (let i = 0; i < total; i += 1) {
    people.forEach((_, k) => { if (resetAt[k].has(i)) { st[k].worked = 0; st[k].wait = 0; } });
    const sat = new Date(tOf(i)).getUTCDay() === 6;
    const cand = [];
    people.forEach((p, k) => {
      const s = st[k];
      if (s.busy > i || fixed[k][i] || !activeAt(p, i) || s.aIdx > i || !sat) return;
      if (s.worked >= cfg.kerja) cand.push(k);
    });
    cand.sort((a, b) => st[b].worked - st[a].worked || a - b);
    cand.forEach(k => {
      const p = people[k]; const s = st[k];
      const seq = leaveSeq(tOf(i), p.g, cfg);
      let ok = true;
      seq.forEach((c, d) => {
        const ii = i + d; if (ii >= size || !ok) return;
        const b = shiftOf(baseCode(tOf(ii), p.g)); const w = shiftOf(c === 'S1' ? s1Code(tOf(ii)) : c);
        if (b >= 0 && b !== w && cov[ii][b] - 1 < cfg.min) ok = false;
      });
      if (!ok && s.wait < MAX_WAIT) { s.wait += 7; return; } // dicek tiap Sabtu; ditunda paling lama 2 minggu
      seq.forEach((c, d) => { const ii = i + d; if (ii < size) { fixed[k][ii] = c === 'S1' ? s1Code(tOf(ii)) : c; apply(k, ii, fixed[k][ii]); } });
      resetAt[k].add(i + seq.length); s.worked = 0; s.wait = 0;
    });
    people.forEach((p, k) => {
      const s = st[k];
      if (!activeAt(p, i)) { codes[k][i] = ''; return; }
      if (fixed[k][i]) { codes[k][i] = fixed[k][i]; return; }
      const c = baseCode(tOf(i), p.g); codes[k][i] = c;
      if (s.aIdx <= i && shiftOf(c) >= 0) s.worked += 1;
    });
  }

  const i0 = idxOf(fromT); const nd = Math.round((toT - fromT) / DAY) + 1;
  const days = Array.from({ length: nd }, (_, d) => fromT + d * DAY);
  const out = {}; const next = {};
  people.forEach((p, k) => {
    out[p.key] = codes[k].slice(i0, i0 + nd);
    let ns = -1; for (let i = i0; i < total; i += 1) if (codes[k][i] === 'C' && codes[k][i - 1] !== 'C') { ns = i; break; }
    if (ns >= 0) { let e = ns; while (codes[k][e + 1] === 'C') e += 1; let ind = e + 1; while (codes[k][ind] && codes[k][ind] !== 'IND' && ind < e + 4) ind += 1; next[p.key] = { a: tOf(ns), b: tOf(e), i: tOf(e + 1) }; }
  });
  const counts = days.map((_, d) => { const c = [0, 0, 0]; people.forEach(p => { const sh = shiftOf(out[p.key][d]); if (sh >= 0) c[sh] += 1; }); return c; });
  const below = counts.map((c, d) => c.some((v, sh) => !(sh === 2 && new Date(days[d]).getUTCDay() === 5) && v < cfg.min));
  return { days, codes: out, counts, below, next };
}

/** Ringkas rentang cuti (C) dalam bulan, mis. "12-17". */
export function cutiRanges(codes, days) {
  const out = []; let s = -1;
  codes.forEach((c, i) => {
    if (c === 'C' && s < 0) s = i;
    if ((c !== 'C' || i === codes.length - 1) && s >= 0) { const e = c === 'C' ? i : i - 1; const d1 = new Date(days[s]).getUTCDate(); const d2 = new Date(days[e]).getUTCDate(); out.push(d1 === d2 ? `${d1}` : `${d1}-${d2}`); s = -1; }
  });
  return out.join(', ');
}
