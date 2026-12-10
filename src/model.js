// ===== Model engine: pure functions, no DOM =====
const MODEL_VERSION = 'lmd-pkpd 1.3.0';
// name: [value, units, provenance, definition, compartment, plausible range]
const PARAMS = {
  dose: [80, 'mg', 'design', 'Oral dose per administration', 'Gut', '40 to 160'],
  tau: [1, 'day', 'design', 'Dosing interval', 'Gut', '1'],
  F: [0.7, '1', 'assumed', 'Oral bioavailability', 'Gut', '0.4 to 0.9'],
  ka: [12, '1/day', 'assumed', 'Absorption rate constant', 'Gut', '4 to 24'],
  Vp: [1000, 'L', 'assumed', 'Apparent plasma volume', 'Plasma', '500 to 2000'],
  CL: [336, 'L/day', 'fitted, stage 1', 'Systemic clearance', 'Plasma', '100 to 800'],
  fu: [0.05, '1', 'assumed', 'Unbound fraction in plasma', 'Plasma', '0.01 to 0.2'],
  Qpc: [0.17, 'L/day', 'fitted, stage 1', 'Blood to CSF permeability-surface product', 'CSF', '0.02 to 1'],
  Vc: [0.15, 'L', 'typical adult value', 'CSF volume', 'CSF', '0.12 to 0.17'],
  Qbulk: [0.5, 'L/day', 'typical adult value', 'CSF bulk outflow to venous blood', 'CSF', '0.4 to 0.6'],
  Qcn: [0.01, 'L/day', 'assumed', 'CSF to deposit exchange at full exposure', 'Deposit', 'unmeasured'],
  Qpn: [0.004, 'L/day', 'assumed', 'Vascular supply to deposit at full exposure', 'Deposit', 'unmeasured'],
  Vn: [0.0005, 'L', 'assumed', 'Deposit drug distribution volume, held fixed', 'Deposit', 'unmeasured'],
  kn: [20, '1/day', 'assumed', 'Deposit binding and metabolic sink', 'Deposit', 'unmeasured'],
  eps: [1, '1', 'hypothesis', 'Deposit exposure scaling (M1, M3)', 'Deposit', '0.02 to 1'],
  kmax: [0.9, '1/day', 'assumed', 'Maximum kill rate', 'Both', '0.3 to 2'],
  EC50: [0.004, 'mg/L', 'assumed', 'Unbound concentration at half-maximal kill', 'Both', '0.001 to 0.02'],
  hill: [1.5, '1', 'assumed', 'Hill coefficient', 'Both', '1 to 3'],
  sig: [1, '1', 'fitted, stage 2', 'Global sensitivity multiplier', 'Both', '0.1 to 3'],
  sigd: [1, '1', 'hypothesis', 'Deposit relative sensitivity (M2, M3)', 'Deposit', '0.02 to 1.5'],
  sigR: [0.08, '1', 'assumed', 'Resistant subclone relative sensitivity', 'Both', '0 to 0.3'],
  f0: [0, '1', 'hypothesis', 'Initial resistant fraction (M4)', 'Both', '1e-4 to 0.5'],
  gf: [0.05, '1/day', 'assumed', 'Free-floating cell net growth', 'CSF', '0 to 0.15'],
  gd: [0.045, '1/day', 'assumed', 'Deposit growth rate', 'Deposit', '0.01 to 0.1'],
  K: [5e9, 'cells', 'assumed', 'Deposit carrying capacity', 'Deposit', '1e9 to 1e10'],
  att: [0.02, '1/day', 'assumed', 'Attachment of free cells to pia', 'Exchange', '0 to 0.1'],
  shed: [4e-5, '1/day', 'assumed', 'Shedding from deposit into CSF', 'Exchange', '0 to 2e-4'],
  Nf0: [3e5, 'cells', 'scenario', 'Initial free-floating cells', 'CSF', 'scenario'],
  Nd0: [1.1e8, 'cells', 'scenario', 'Initial deposit cells', 'Deposit', 'scenario'],
  rho: [1e9, 'cells/mL', 'assumed', 'Cell packing density', 'Deposit', '1e8 to 1e9']
};
const baseParams = () => { const p = {}; for (const k in PARAMS) p[k] = PARAMS[k][0]; return p; };

const MODELS = {
  M0: { name: 'Uniform', desc: 'Uniform sensitivity and exposure', free: ['sig'] },
  M1: { name: 'Limited exposure', desc: 'Reduced drug exposure inside the deposit', free: ['sig', 'eps'] },
  M2: { name: 'Limited sensitivity', desc: 'Reduced sensitivity of deposit cells', free: ['sig', 'sigd'] },
  M3: { name: 'Both', desc: 'Reduced exposure and reduced sensitivity', free: ['sig', 'eps', 'sigd'] },
  M4: { name: 'Mixed population', desc: 'Pre-existing resistant subclone, uniform exposure', free: ['sig', 'f0'] }
};
const BOUNDS = { sig: [0.1, 3, 'log'], eps: [0.02, 1, 'log'], sigd: [0.02, 1.5, 'log'], f0: [1e-4, 0.5, 'log'], CL: [100, 800, 'log'], Qpc: [0.02, 1, 'log'] };
const toTheta = (k, v) => { const [lo, hi] = BOUNDS[k]; const u = (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)); const c = Math.min(0.999, Math.max(0.001, u)); return Math.log(c / (1 - c)); };
const fromTheta = (k, th) => { const [lo, hi] = BOUNDS[k]; const u = 1 / (1 + Math.exp(-th)); return Math.exp(Math.log(lo) + u * (Math.log(hi) - Math.log(lo))); };

const DT = 0.025;
// Linear PK, integrated once per PK parameter set. Grid at DT/2 so PD RK4 midpoints are exact samples.
function simulatePK(p, T) {
  const h = DT / 2, n = Math.round(T / h) + 1;
  const Cp = new Float64Array(n), Cc = new Float64Array(n);
  let Ag = 0, Ap = 0, Ac = 0, eP = 0, eN = 0, dosed = 0, maxErr = 0, minState = 0;
  // Deposit uptake is treated as a negligible sink for plasma and CSF (assumption A6, checked in PD).
  const f = (s) => {
    const [ag, ap, ac] = s; const cp = ap / p.Vp, cc = ac / p.Vc;
    return [-p.ka * ag,
      p.ka * p.F * ag - p.CL * cp - p.Qpc * (p.fu * cp - cc) + p.Qbulk * cc,
      p.Qpc * (p.fu * cp - cc) - p.Qbulk * cc,
      p.CL * cp + (1 - p.F) * p.ka * ag];
  };
  let s = [0, 0, 0, 0]; let nextDose = 0;
  for (let i = 0; i < n; i++) {
    const t = i * h;
    if (t >= nextDose - 1e-9) { s[0] += p.dose; dosed += p.dose; nextDose += p.tau; }
    Cp[i] = s[1] / p.Vp; Cc[i] = s[2] / p.Vc;
    for (const v of s) if (v < minState) minState = v;
    const tot = s[0] + s[1] + s[2] + s[3];
    maxErr = Math.max(maxErr, Math.abs(tot - dosed) / dosed);
    if (i === n - 1) break;
    const k1 = f(s), s2 = s.map((v, j) => v + h / 2 * k1[j]), k2 = f(s2), s3 = s.map((v, j) => v + h / 2 * k2[j]), k3 = f(s3), s4 = s.map((v, j) => v + h * k3[j]), k4 = f(s4);
    s = s.map((v, j) => v + h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
  }
  return { h, n, Cp, Cc, massErr: maxErr, minState };
}
const kill = (p, C, s) => { const c = Math.max(C, 0), a = Math.pow(c, p.hill); return p.kmax * s * a / (Math.pow(p.EC50, p.hill) + a); };
const nodC = (p, cp, cc) => (p.Qcn * p.eps * cc + p.Qpn * p.eps * p.fu * cp) / (p.Qcn * p.eps + p.Qpn * p.eps + p.kn * p.Vn);

function simulatePD(p, pk, T, every) {
  const steps = Math.round(T / DT), out = { t: [], nf: [], nd: [], fr: [], cp: [], cc: [], cn: [] };
  const rec = every || 1, H = p.hill, E = Math.pow(p.EC50, H), km = p.kmax, gf = p.gf, gd = p.gd, att = p.att, sh = p.shed, iK = 1 / p.K;
  const sS = p.sig, sR = p.sig * p.sigR, dS = p.sig * p.sigd, dR = p.sig * p.sigd * p.sigR;
  const a1 = p.Qcn * p.eps, a2 = p.Qpn * p.eps * p.fu, den = p.Qcn * p.eps + p.Qpn * p.eps + p.kn * p.Vn;
  const Cp = pk.Cp, Cc = pk.Cc; let minState = 0, sink = 0;
  let y0 = p.Nf0 * (1 - p.f0), y1 = p.Nf0 * p.f0, y2 = p.Nd0 * (1 - p.f0), y3 = p.Nd0 * p.f0;
  const e = c => { if (c <= 0) return 0; const a = Math.pow(c, H); return km * a / (E + a); };
  const d = new Float64Array(4);
  const f = (y0, y1, y2, y3, i) => {
    const ef = e(Cc[i]), ed = e((a1 * Cc[i] + a2 * Cp[i]) / den), L = 1 - (y2 + y3) * iK;
    d[0] = gf * y0 - ef * sS * y0 - att * y0 + sh * y2; d[1] = gf * y1 - ef * sR * y1 - att * y1 + sh * y3;
    d[2] = gd * y2 * L - ed * dS * y2 + att * y0 - sh * y2; d[3] = gd * y3 * L - ed * dR * y3 + att * y1 - sh * y3;
  };
  for (let k = 0; k <= steps; k++) {
    const i = 2 * k;
    if (k % rec === 0 || k === steps) {
      const cp = Cp[i], cc = Cc[i];
      out.t.push(k * DT); out.nf.push(y0 + y1); out.nd.push(y2 + y3);
      out.fr.push((y1 + y3) / (y0 + y1 + y2 + y3)); out.cp.push(cp); out.cc.push(cc); const cn = (a1 * cc + a2 * cp) / den; out.cn.push(cn); if (cc > 0) sink = Math.max(sink, p.kn * p.Vn * cn / (p.Qbulk * cc + p.CL * cp * 0 + 1e-12));
    }
    if (k === steps) break;
    f(y0, y1, y2, y3, i); const k10 = d[0], k11 = d[1], k12 = d[2], k13 = d[3], h2 = DT / 2;
    f(y0 + h2 * k10, y1 + h2 * k11, y2 + h2 * k12, y3 + h2 * k13, i + 1); const k20 = d[0], k21 = d[1], k22 = d[2], k23 = d[3];
    f(y0 + h2 * k20, y1 + h2 * k21, y2 + h2 * k22, y3 + h2 * k23, i + 1); const k30 = d[0], k31 = d[1], k32 = d[2], k33 = d[3];
    f(y0 + DT * k30, y1 + DT * k31, y2 + DT * k32, y3 + DT * k33, i + 2);
    const s6 = DT / 6;
    y0 += s6 * (k10 + 2 * k20 + 2 * k30 + d[0]); y1 += s6 * (k11 + 2 * k21 + 2 * k31 + d[1]);
    y2 += s6 * (k12 + 2 * k22 + 2 * k32 + d[2]); y3 += s6 * (k13 + 2 * k23 + 2 * k33 + d[3]);
    if (y0 < minState) minState = y0; if (y2 < minState) minState = y2;
    if (y0 < 0) y0 = 0; if (y1 < 0) y1 = 0; if (y2 < 0) y2 = 0; if (y3 < 0) y3 = 0;
  }
  out.minState = minState; out.sink = sink;
  return out;
}
// Observation model
const OBS = {
  cyto: { label: 'CSF malignant cells', unit: 'cells/mL', sd: 0.35, lod: 1, f: (p, nf) => nf / (p.Vc * 1000) },
  mri: { label: 'Deposit diameter', unit: 'mm', sd: 0.7, f: (p, nd) => 20 * Math.cbrt(3 * (nd / p.rho) / (4 * Math.PI)) },
  cp: { label: 'Plasma total', unit: 'ng/mL', sd: 0.2 },
  cc: { label: 'CSF', unit: 'ng/mL', sd: 0.2 },
  cn: { label: 'Deposit (unobserved)', unit: 'ng/mL', sd: 0.3 }
};
const at = (sim, t) => { let i = Math.round(t / (sim.t[1] - sim.t[0])); i = Math.max(0, Math.min(sim.t.length - 1, i)); return i; };
function predict(p, sim, o) {
  const i = at(sim, o.t);
  if (o.type === 'cyto') return OBS.cyto.f(p, sim.nf[i]);
  if (o.type === 'mri') return OBS.mri.f(p, sim.nd[i]);
  if (o.type === 'cp') return sim.cp[i] * 1000;
  if (o.type === 'cc') return sim.cc[i] * 1000;
  if (o.type === 'cn') return sim.cn[i] * 1000;
  if (o.type === 'maf') return sim.fr[i];
}
const erf = x => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; };
const Phi = z => 0.5 * (1 + erf(z / Math.SQRT2));
function nllObs(o, yhat) {
  if (o.type === 'mri') { const z = (o.y - yhat) / OBS.mri.sd; return 0.5 * z * z; }
  const sd = OBS[o.type].sd, ly = Math.log(Math.max(yhat, 1e-12));
  if (o.cens) return -Math.log(Math.max(1e-300, Phi((Math.log(o.y) - ly) / sd)));
  const z = (Math.log(o.y) - ly) / sd; return 0.5 * z * z;
}
// Seeded RNG
function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; const u = () => (s = s * 16807 % 2147483647) / 2147483647; u.n = () => { let a = 0, b = 0; while (!a) a = u(); b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }; return u; }
// Fictional scenario FS-01 generator
const TRUTH = { eps: 0.2, sigd: 0.3, sig: 1.0, CL: 336, Qpc: 0.17 };
function makeScenario(seed) {
  const p = Object.assign(baseParams(), TRUTH), r = rng(seed || 20261209);
  const pk = simulatePK(p, 60), sim = simulatePD(p, pk, 60, 4); const obs = [];
  for (const t of [13.98, 27.98]) {
    obs.push({ type: 'cp', t, y: +(sim.cp[at(sim, t)] * 1000 * Math.exp(0.2 * r.n())).toFixed(1), src: 'Trough plasma, LC-MS/MS' });
    obs.push({ type: 'cc', t, y: +(sim.cc[at(sim, t)] * 1000 * Math.exp(0.2 * r.n())).toFixed(2), src: 'Lumbar CSF, LC-MS/MS' });
  }
  for (const t of [0, 14, 28, 42, 56]) {
    let y = OBS.cyto.f(p, sim.nf[at(sim, t)]) * Math.exp(0.35 * r.n());
    const cens = y < OBS.cyto.lod; obs.push({ type: 'cyto', t, y: cens ? 1 : +y.toPrecision(3), cens, src: 'Lumbar CSF cytology count' });
  }
  for (const t of [0, 35, 56]) obs.push({ type: 'mri', t, y: +(OBS.mri.f(p, sim.nd[at(sim, t)]) + 0.5 * r.n()).toFixed(1), src: 'Post-contrast T1 spine MRI, conus level' });
  obs.forEach((o, i) => o.id = 'FS-' + o.type.toUpperCase() + '-' + String(i + 1).padStart(2, '0'));
  return obs;
}
// Nelder-Mead
function nelderMead(fn, x0, opt) {
  const it = (opt && opt.iter) || 220, n = x0.length; let P = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += 0.8; P.push(x); }
  let F = P.map(fn);
  for (let k = 0; k < it; k++) {
    const idx = F.map((v, i) => i).sort((a, b) => F[a] - F[b]); P = idx.map(i => P[i]); F = idx.map(i => F[i]);
    if (Math.abs(F[n] - F[0]) < 1e-7) break;
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += P[i][j] / n;
    const xr = c.map((v, j) => v + (v - P[n][j])), fr = fn(xr);
    if (fr < F[0]) { const xe = c.map((v, j) => v + 2 * (v - P[n][j])), fe = fn(xe); if (fe < fr) { P[n] = xe; F[n] = fe; } else { P[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { P[n] = xr; F[n] = fr; }
    else { const xc = c.map((v, j) => v + 0.5 * (P[n][j] - v)), fc = fn(xc);
      if (fc < F[n]) { P[n] = xc; F[n] = fc; } else { for (let i = 1; i <= n; i++) { P[i] = P[i].map((v, j) => P[0][j] + 0.5 * (v - P[0][j])); F[i] = fn(P[i]); } } }
  }
  const b = F.indexOf(Math.min(...F)); return { x: P[b], f: F[b] };
}
function fitPK(obs, base) {
  const pkObs = obs.filter(o => o.type === 'cp' || o.type === 'cc');
  const keys = ['CL', 'Qpc'];
  const fn = th => { const p = Object.assign({}, base); keys.forEach((k, i) => p[k] = fromTheta(k, th[i]));
    const pk = simulatePK(p, 30); let s = 0;
    for (const o of pkObs) { const i = Math.round(o.t / pk.h); s += nllObs(o, (o.type === 'cp' ? pk.Cp[i] : pk.Cc[i]) * 1000); } return s; };
  const r = nelderMead(fn, keys.map(k => toTheta(k, base[k])), { iter: 160 });
  const out = {}; keys.forEach((k, i) => out[k] = fromTheta(k, r.x[i])); out.nll = r.f; return out;
}
function nllModel(p, pk, obs, T) {
  const sim = simulatePD(p, pk, T, 4); let s = 0;
  for (const o of obs) if (o.type === 'cyto' || o.type === 'mri' || o.type === 'maf') s += nllObs(o, predict(p, sim, o));
  return s;
}
function fitModel(mk, obs, base, pk, quick) {
  const m = MODELS[mk], T = Math.max(...obs.map(o => o.t)) + 1;
  const fn = th => { const p = Object.assign({}, base); m.free.forEach((k, i) => p[k] = fromTheta(k, th[i])); return nllModel(p, pk, obs, T); };
  const starts = m.free.map(k => k === 'f0' ? toTheta(k, 0.01) : toTheta(k, k === 'sig' ? 1 : 0.5));
  let best = nelderMead(fn, starts, { iter: quick ? 140 : 260 });
  if (!quick) { const alt = nelderMead(fn, best.x.map((v, i) => v + (i % 2 ? -1.2 : 1.2)), { iter: 200 }); if (alt.f < best.f) best = alt; }
  const vals = {}; m.free.forEach((k, i) => vals[k] = fromTheta(k, best.x[i]));
  const kpar = m.free.length, nObs = obs.filter(o => o.type === 'cyto' || o.type === 'mri').length;
  return { model: mk, vals, nll: best.f, k: kpar, aic: 2 * kpar + 2 * best.f, bic: kpar * Math.log(nObs) + 2 * best.f, theta: best.x };
}
function paramsFor(fit, base) { const p = Object.assign({}, base); for (const k in fit.vals) p[k] = fit.vals[k]; return p; }
function akaike(fits) { const mn = Math.min(...fits.map(f => f.aic)); const w = fits.map(f => Math.exp(-0.5 * (f.aic - mn))); const s = w.reduce((a, b) => a + b, 0); fits.forEach((f, i) => { f.daic = f.aic - mn; f.w = w[i] / s; }); return fits; }
// Expected information gain about model identity from one measurement
function voi(cands, models, prior, seed) {
  const r = rng(seed || 7);
  return cands.map(c => {
    const mu = models.map(m => c.pred(m)), sd = c.sd, ns = 600; let eh = 0;
    const H = q => -q.reduce((a, v) => a + (v > 1e-12 ? v * Math.log2(v) : 0), 0);
    for (let s = 0; s < ns; s++) {
      let u = r(), mi = 0, acc = prior[0]; while (u > acc && mi < prior.length - 1) { mi++; acc += prior[mi]; }
      const y = mu[mi] + sd * r.n();
      const post = mu.map((m, j) => prior[j] * Math.exp(-0.5 * ((y - m) / sd) ** 2)); const z = post.reduce((a, b) => a + b, 0) || 1;
      eh += H(post.map(v => v / z));
    }
    return { id: c.id, gain: Math.max(0, H(prior) - eh / ns), mu };
  });
}
function hash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
if (typeof module !== 'undefined') module.exports = { MODEL_VERSION, PARAMS, baseParams, MODELS, simulatePK, simulatePD, predict, makeScenario, fitPK, fitModel, paramsFor, akaike, voi, nllModel, OBS, hash, TRUTH, rng, nodC, fromTheta, toTheta };
