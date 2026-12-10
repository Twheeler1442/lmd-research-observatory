// ===== Spread-and-treat engine: neuraxis graph, CSF transport, seeding, treatment, counterfactual failure attribution =====
const SP_VERSION = 'lmd-spread 1.0.0';
const SP_N = 60, SP_LP = 48, SP_VAD = 2, SP_JUNC = 9, SP_SP0 = 22, SP_NODE_ML = 2.5;
const SP_REG = [['Lateral ventricles', 0, 5, 'LV'], ['3rd and 4th ventricles', 6, 7, 'V'], ['Basal cisterns', 8, 15, 'Cis'], ['Cerebral convexity', 16, 21, 'Cvx'], ['Cervical', 22, 29, 'C'], ['Thoracic', 30, 43, 'T'], ['Lumbar', 44, 51, 'L'], ['Sacral sac', 52, 59, 'S']];
const spRegion = i => SP_REG.find(r => i >= r[1] && i <= r[2]);
const SP_OBS = { none: null, thoracic: [36, 37], foramen: [SP_JUNC, SP_SP0] };
// Mechanisms are real; magnitudes are illustrative, in multiples of each agent's EC50.
const AGENTS = {
  pill_hi: { name: 'Penetrant targeted pill', short: 'Penetrant pill', cls: 'targeted', route: 'Oral, daily', sys: { Pss: 6, th: 2, tau: 1, pen: 0.22, penT: 0.8 }, lamC: 1, lamV: 3, kmax: 0.8, sensR: 0.03, src: ['S1', 'S15'], ex: 'Third-generation EGFR inhibitor pattern. S1 measured CSF at 22% of unbound plasma for osimertinib.' },
  pill_lo: { name: 'Efflux-limited targeted pill', short: 'Efflux-limited pill', cls: 'targeted', route: 'Oral, daily', sys: { Pss: 6, th: 1.5, tau: 1, pen: 0.02, penT: 0.35 }, lamC: 1, lamV: 3, kmax: 0.8, sensR: 0.03, src: ['S15'], ex: 'Early-generation EGFR inhibitor pattern: P-gp and BCRP pump the drug back out at the barrier (S15).' },
  iv_ab: { name: 'IV antibody', short: 'IV antibody', cls: 'antibody', route: 'IV, every 3 weeks', sys: { Pss: 20, th: 18, tau: 21, pen: 0.003, penT: 0.1 }, lamC: 0.3, lamV: 0.6, kmax: 0.5, sensR: 0.1, src: ['S12'], ex: 'Trastuzumab pattern: a large molecule with little CNS penetration (S12).' },
  it_ab: { name: 'Intrathecal antibody, ventricular', short: 'IT antibody', cls: 'antibody', route: 'Ventricular device, twice weekly', it: { node: SP_VAD, dose: 120, every: 3.5, loss: 0.5 }, lamC: 0.3, kmax: 0.5, sensR: 0.1, src: ['S12'], ex: 'Intrathecal trastuzumab pattern, tested in a phase I/II trial (S12).' },
  it_chemo_l: { name: 'Intrathecal chemo, lumbar puncture', short: 'IT chemo, lumbar', cls: 'cytotoxic', route: 'Lumbar puncture, twice weekly', it: { node: SP_LP, dose: 250, every: 3.5, loss: 1.5 }, lamC: 0.15, kmax: 1.3, sensR: 1, src: ['S16', 'S14'], ex: 'Small cytotoxic molecule injected into lumbar CSF. Leaves CSF within hours and soaks only a thin layer of tissue.' },
  it_chemo_v: { name: 'Intrathecal chemo, ventricular device', short: 'IT chemo, ventricular', cls: 'cytotoxic', route: 'Ventricular device, twice weekly', it: { node: SP_VAD, dose: 250, every: 3.5, loss: 1.5 }, lamC: 0.15, kmax: 1.3, sensR: 1, src: ['S16', 'S14', 'S9'], ex: 'Same drug delivered into the lateral ventricle and carried through the whole CSF circuit by bulk flow.' },
  ici: { name: 'Checkpoint inhibitor, IT plus IV', short: 'Checkpoint, IT+IV', cls: 'immune', route: 'IT plus IV, every 2 weeks', imm: { ramp: 21, k: 0.24, resp: 0.45, lam: 1.5 }, src: ['S13', 'S7'], ex: 'Anti-PD-1 pattern given into CSF and vein together (S13). Effect builds over weeks and depends on an immune response the model only sketches.' },
  rt_if: { name: 'Involved-field radiation to bulky sites', short: 'Focal RT', cls: 'radiation', route: '10 daily fractions', rt: { fx: 10, sf: 0.55, field: 'bulky' }, src: ['S2', 'S17'], ex: 'Photon RT to symptomatic or bulky sites. Reaches any depth, but only inside the field.' },
  rt_csi: { name: 'Proton craniospinal irradiation', short: 'Proton CSI', cls: 'radiation', route: '10 daily fractions', rt: { fx: 10, sf: 0.55, field: 'all' }, src: ['S2', 'S3'], ex: 'Whole neuraxis in the field. Randomized phase II CNS PFS benefit over IFRT (S2).' }
};
const SP_PATTERNS = {
  nodular: { name: 'Bulky lumbar nodule plus seeds', init: r => { const B = new Float64Array(SP_N), F = new Float64Array(SP_N); B[50] = 1.2e8; for (const i of [12, 27, 38, 45]) B[i] = 2e6; for (let i = 44; i < SP_N; i++) F[i] = 3e4; for (let i = 0; i < 44; i++) F[i] = 1500; return { B, F }; } },
  linear: { name: 'Thin coating everywhere', init: r => { const B = new Float64Array(SP_N), F = new Float64Array(SP_N); for (let i = 0; i < SP_N; i++) { B[i] = 2e6 * (0.5 + r()); F[i] = 8000 * (0.5 + r()); } return { B, F }; } },
  cranial: { name: 'Posterior fossa nodule plus coating', init: r => { const B = new Float64Array(SP_N), F = new Float64Array(SP_N); B[11] = 9e7; for (let i = 0; i < SP_N; i++) { B[i] += 1e6 * r(); F[i] = 4000; } return { B, F }; } }
};
const SP_BIO = { gF: 0.06, mF: 0.03, att: 0.05, shed: 0.0003, gD: 0.05, K: 3e9, rho: 1e6, cMix: 3, cSed: 0.4, cFlow: 1 };
const SP_FLOW = { v: 24, vJ: 14, mCran: 14, mJunc: 150, mSpine: 3000, abs: 2, absSp: 0.3, kex: 2 };
const SHELL = [0.125, 0.375, 0.625, 0.875].map(q => 1 - Math.cbrt(1 - q));
const spRad = b => Math.cbrt(3 * Math.max(b, 0) / SP_BIO.rho / (4 * Math.PI)); // mm; 1e6 cells per mm^3
const spE = c => c <= 0 ? 0 : (c * c) / (1 + c * c);
function spField(kind, B0) { const f = new Uint8Array(SP_N); if (kind === 'all') f.fill(1); else for (let i = 0; i < SP_N; i++) if (spRad(B0[i]) >= 1.5) for (let j = Math.max(0, i - 2); j <= Math.min(SP_N - 1, i + 2); j++) f[j] = 1; return f; }
// One CSF drug field: cranial chain explicit (flow + mixing), spinal chain implicit diffusion (Thomas), junction explicit.
function spTransport(blockEdge) {
  const n = SP_N - SP_SP0, ms = new Float64Array(n - 1); for (let k = 0; k < n - 1; k++) { const a = SP_SP0 + k; ms[k] = SP_FLOW.mSpine * (blockEdge && blockEdge[0] === a ? 0.01 : 1); }
  const jBlock = blockEdge && blockEdge[0] === SP_JUNC;
  return { ms, jBlock, n };
}
function spMakeSolver(tr, dt, kl) { // LU of (I + dt*(mix Laplacian + loss)) on spinal chain
  const n = tr.n, a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), cp = new Float64Array(n), dn = new Float64Array(n);
  for (let k = 0; k < n; k++) { const l = k > 0 ? tr.ms[k - 1] * dt : 0, r = k < n - 1 ? tr.ms[k] * dt : 0; a[k] = -l; c[k] = -r; b[k] = 1 + l + r + dt * (kl + SP_FLOW.absSp); }
  cp[0] = c[0] / b[0]; dn[0] = b[0]; for (let k = 1; k < n; k++) { dn[k] = b[k] - a[k] * cp[k - 1]; cp[k] = c[k] / dn[k]; }
  return { a, cp, dn, n, y: new Float64Array(n) };
}
function spSolve(S, C) { const { a, cp, dn, n, y } = S; y[0] = C[SP_SP0] / dn[0]; for (let k = 1; k < n; k++) y[k] = (C[SP_SP0 + k] - a[k] * y[k - 1]) / dn[k]; C[SP_SP0 + n - 1] = y[n - 1]; for (let k = n - 2; k >= 0; k--) { y[k] -= cp[k] * y[k + 1]; C[SP_SP0 + k] = y[k]; } }
// cfg: { pattern, f0, obstruct, T, regimen: [{agent,start,stop}], seed, ideal: {dist,depth,barrier,resist,field,regrow,immune} }
function spSimulate(cfg) {
  const T = cfg.T || 180, r = rng(cfg.seed || 4242), init = SP_PATTERNS[cfg.pattern || 'nodular'].init(r), f0 = cfg.f0 == null ? 0.01 : cfg.f0, I = cfg.ideal || {}, lite = !!cfg.lite;
  const FS = new Float64Array(SP_N), FR = new Float64Array(SP_N), BS = new Float64Array(SP_N), BR = new Float64Array(SP_N);
  for (let i = 0; i < SP_N; i++) { FS[i] = init.F[i] * (1 - f0); FR[i] = init.F[i] * f0; BS[i] = init.B[i] * (1 - f0); BR[i] = init.B[i] * f0; }
  let block = SP_OBS[cfg.obstruct || 'none'] || null, tr = spTransport(block);
  let reg = (cfg.regimen || []).map(x => Object.assign({ A: AGENTS[x.agent] }, x)).filter(x => x.A);
  if (I.regrow) reg = reg.map(x => x.A.rt ? x : Object.assign({}, x, { stop: T }));
  const dtc = 0.1, sub = 30, dtd = dtc / sub;
  const drugs = reg.filter(x => x.A.sys || x.A.it).map(x => { const A = x.A, kl = A.it ? A.it.loss : 0; return { x, A, kl, C: new Float64Array(SP_N), P: 0, nextDose: x.start, ke: A.sys ? Math.LN2 / A.sys.th : 0, pen: A.sys ? (I.barrier ? 1 : A.sys.pen) : 0, penT: A.sys ? (I.barrier ? 1 : A.sys.penT) : 0, lamC: I.depth ? 1e9 : A.lamC, lamV: I.depth ? 1e9 : (A.lamV || 1), sensR: I.resist ? 1 : A.sensR, S: spMakeSolver(tr, dtd, kl + (A.sys ? SP_FLOW.kex : 0)), active: false }; });
  const rts = reg.filter(x => x.A.rt).map(x => ({ x, field: I.field ? spField('all', init.B) : spField(x.A.rt.field, init.B), done: 0 }));
  const imms = reg.filter(x => x.A.imm);
  const lastDay = reg.length ? Math.max(...reg.map(x => x.A.rt ? x.start + x.A.rt.fx : x.stop)) : 0;
  const days = [], tot = [], free = [], dep = [], res = [], lumbar = [], maxd = [], expo = { lv: [], cerv: [], lumb: [], surf: [], core: [] };
  const acc = { n: 0, plasma: 0, lv: 0, cerv: 0, lumb: 0, surf: 0, core: 0, aLv: 0, aCerv: 0, aLumb: 0, aSurf: 0, aCore: 0, aPlasma: 0 };
  const fl = new Float64Array(SP_N), Cmax = new Float64Array(SP_N), absC = new Float64Array(22); for (let i = 16; i <= 21; i++) absC[i] = SP_FLOW.abs;
  const cranEdges = []; for (let i = 0; i < 15; i++) cranEdges.push([i, i + 1]); for (let i = 15; i < 21; i++) cranEdges.push([i, i + 1]);
  let rtField = null;
  const snap = d => { const s = lite ? null : { d, F: new Float32Array(SP_N), B: new Float32Array(SP_N), R: new Float32Array(SP_N), C: new Float32Array(SP_N), rt: rtField };
    let tf = 0, tb = 0, trr = 0, md = 0; for (let i = 0; i < SP_N; i++) { const f = FS[i] + FR[i], b = BS[i] + BR[i]; if (s) { s.F[i] = f; s.B[i] = b; s.R[i] = (FR[i] + BR[i]) / Math.max(1, f + b); s.C[i] = Cmax[i]; } tf += f; tb += b; trr += FR[i] + BR[i]; md = Math.max(md, 2 * spRad(b)); }
    if (s) days.push(s); tot.push(tf + tb); free.push(tf); dep.push(tb); res.push(trr); lumbar.push((FS[SP_LP] + FR[SP_LP]) / SP_NODE_ML); maxd.push(md); };
  for (let step = 0; ; step++) {
    const t = step * dtc, isDay = step % 10 === 0, day = Math.round(t);
    // drugs
    for (const g of drugs) { const A = g.A, on = t >= g.x.start - 1e-9 && t < g.x.stop - 1e-9, C = g.C;
      if (A.sys && on && t >= g.nextDose - 1e-9) { g.P += A.sys.Pss * g.ke * A.sys.tau; g.nextDose += A.sys.tau; g.active = true; }
      if (A.it && on && t >= g.nextDose - 1e-9) { const nd = A.it.node; C[nd] += A.it.dose * 0.5; C[nd - 1] += A.it.dose * 0.25; C[nd + 1] += A.it.dose * 0.25; g.nextDose += A.it.every; g.active = true; }
      if (!g.active) continue;
      let mass = 0;
      for (let k = 0; k < sub; k++) {
        fl.fill(0);
        for (const [a, b] of cranEdges) { const f = (SP_FLOW.v * C[a] + SP_FLOW.mCran * (C[a] - C[b])) * dtd; fl[a] -= f; fl[b] += f; }
        const fj = (tr.jBlock ? 0.03 : 1) * (SP_FLOW.vJ * C[SP_JUNC] + SP_FLOW.mJunc * (C[SP_JUNC] - C[SP_SP0])) * dtd; fl[SP_JUNC] -= fj; fl[SP_SP0] += fj;
        const sysIn = A.sys ? SP_FLOW.kex * g.pen * g.P * dtd : 0;
        for (let i = 0; i < SP_SP0; i++) { const c = C[i] + fl[i] - (g.kl + absC[i]) * C[i] * dtd + (A.sys ? sysIn - SP_FLOW.kex * C[i] * dtd : 0); C[i] = c > 0 ? c : 0; }
        for (let i = SP_SP0; i < SP_N; i++) C[i] = C[i] + fl[i] + sysIn;
        spSolve(g.S, C);
        if (I.dist && A.it) { let m1 = 0, m2 = 0; for (let i = 0; i < SP_SP0; i++) m1 += C[i]; for (let i = SP_SP0; i < SP_N; i++) m2 += C[i]; C.fill(Math.max(m1 / SP_SP0, m2 / (SP_N - SP_SP0))); }
        if (A.sys) g.P *= Math.exp(-g.ke * dtd);
      }
      for (let i = 0; i < SP_N; i++) mass += C[i]; if (mass < 1e-6 && (!A.sys || g.P < 1e-6) && !on) g.active = false;
    }
    for (let i = 0; i < SP_N; i++) { let m = 0; for (const g of drugs) if (g.C[i] > m) m = g.C[i]; Cmax[i] = m; }
    // radiation fractions
    rtField = null;
    if (isDay) for (const q of rts) if (day >= q.x.start && q.done < q.x.A.rt.fx) { q.done++; rtField = q.field; const sf = q.x.A.rt.sf; for (let i = 0; i < SP_N; i++) if (q.field[i]) { FS[i] *= sf; FR[i] *= sf; BS[i] *= sf; BR[i] *= sf; }
      if (q.done === q.x.A.rt.fx && block && q.field[block[0]] && q.field[block[1]]) { block = null; tr = spTransport(null); for (const g of drugs) g.S = spMakeSolver(tr, dtd, g.kl + (g.A.sys ? SP_FLOW.kex : 0)); } }
    if (isDay) { snap(day); if (day <= 21 && drugs[0]) { const g = drugs[0], R = spRad(BS[50] + BR[50]); const cv = g.A.sys ? g.penT * g.P : 0, d = Math.min(R, 3); expo.lv.push(g.C[2]); expo.cerv.push(g.C[25]); expo.lumb.push(g.C[SP_LP]); expo.surf.push(g.C[50] + cv); expo.core.push(g.C[50] * Math.exp(-d / g.lamC) + cv * Math.exp(-d / g.lamV)); } }
    if (drugs[0] && t < 21) { const g = drugs[0], R = spRad(BS[50] + BR[50]), cv = g.A.sys ? g.penT * g.P : 0, d = Math.min(R, 3), core = g.C[50] * Math.exp(-d / g.lamC) + cv * Math.exp(-d / g.lamV), v = { plasma: g.A.sys ? g.P : 0, lv: g.C[2], cerv: g.C[25], lumb: g.C[SP_LP], surf: g.C[50] + cv, core };
      acc.n++; for (const k in v) { acc[k] += v[k]; if (v[k] >= 1) acc['a' + k[0].toUpperCase() + k.slice(1)]++; } }
    if (t >= T - 1e-9) break;
    // cells
    const immOn = imms.filter(x => t >= x.start && t < x.stop), IM = immOn[0] && immOn[0].A.imm, ramp = IM ? 1 - Math.exp(-(t - immOn[0].start) / IM.ramp) : 0, resp = IM ? (I.immune ? 1 : IM.resp) : 0;
    for (let i = 0; i < SP_N; i++) {
      const R = spRad(BS[i] + BR[i]); let kfS = 0, kfR = 0, kdS = 0, kdR = 0;
      for (const g of drugs) { if (!g.active && g.P <= 0) continue; const cs = g.C[i], cv = g.A.sys ? g.penT * g.P : 0;
        const ef = g.A.kmax * spE(cs); kfS += ef; kfR += ef * g.sensR;
        let ed = 0; for (const q of SHELL) { const d = R * q; ed += g.A.kmax * spE(cs * Math.exp(-d / g.lamC) + cv * Math.exp(-d / g.lamV)); } ed /= 4; kdS += ed; kdR += ed * g.sensR; }
      let kiF = 0, kiD = 0; if (IM) { kiF = IM.k * resp * ramp; for (const q of SHELL) kiD += IM.k * resp * ramp * Math.exp(-R * q / (I.depth ? 1e9 : IM.lam)) / 4; }
      const b = SP_BIO, L = 1 - (BS[i] + BR[i]) / b.K;
      const nFS = (b.gF - b.mF - b.att - kfS - kiF) * FS[i] + b.shed * BS[i], nFR = (b.gF - b.mF - b.att - kfR - kiF) * FR[i] + b.shed * BR[i];
      const nBS = (b.gD * L - kdS - kiD - b.shed) * BS[i] + b.att * FS[i], nBR = (b.gD * L - kdR - kiD - b.shed) * BR[i] + b.att * FR[i];
      FS[i] = Math.max(0, FS[i] + nFS * dtc); FR[i] = Math.max(0, FR[i] + nFR * dtc); BS[i] = Math.max(0, BS[i] + nBS * dtc); BR[i] = Math.max(0, BR[i] + nBR * dtc);
    }
    // free-cell transport: pulsatile mixing, sedimentation toward the sacral sac, cranial bulk flow
    for (const arr of [FS, FR]) { fl.fill(0);
      for (const [a, bb] of cranEdges) { const f = (SP_BIO.cFlow * arr[a] + SP_BIO.cMix * 0.3 * (arr[a] - arr[bb])) * dtc; fl[a] -= f; fl[bb] += f; }
      const fj = (tr.jBlock ? 0.03 : 1) * SP_BIO.cMix * (arr[SP_JUNC] - arr[SP_SP0]) * dtc; fl[SP_JUNC] -= fj; fl[SP_SP0] += fj;
      for (let i = SP_SP0; i < SP_N - 1; i++) { const bk = block && block[0] === i ? 0.03 : 1, f = bk * (SP_BIO.cSed * arr[i] + SP_BIO.cMix * (arr[i] - arr[i + 1])) * dtc; fl[i] -= f; fl[i + 1] += f; }
      for (let i = 0; i < SP_N; i++) arr[i] = Math.max(0, arr[i] + fl[i]); }
  }
  const T0 = tot[0]; let nad = 0; for (let d = 1; d < tot.length; d++) if (tot[d] < tot[nad]) nad = d;
  let prog = null; for (let d = Math.max(nad, 7); d < tot.length; d++) if (tot[d] > T0) { prog = d; break; }
  const avg = {}; if (acc.n) for (const k of ['plasma', 'lv', 'cerv', 'lumb', 'surf', 'core']) avg[k] = { mean: acc[k] / acc.n, above: acc['a' + k[0].toUpperCase() + k.slice(1)] / acc.n };
  return { cfg, avg, days, tot, free, dep, res, lumbar, maxd, expo, nadir: nad, logRed: Math.log10(T0 / tot[nad]), prog, end: tot[tot.length - 1], T0, lastDay };
}
const SP_REASONS = {
  dist: { name: 'CSF distribution', why: 'Drug injected into CSF stays near the injection site or is cleared before it reaches distant segments.', test: 'Spread the same drug evenly through all CSF' },
  depth: { name: 'Depth inside deposits', why: 'Drug arriving from CSF reaches the surface of a nodule but not its core.', test: 'Let drug reach every layer of every deposit' },
  barrier: { name: 'Blood to CSF barrier', why: 'Only a fraction of drug in blood crosses into CSF and deposits.', test: 'Let CSF and deposits see the full blood level' },
  resist: { name: 'Resistant cells', why: 'A subclone the drug barely touches keeps growing while sensitive cells die.', test: 'Make every cell as sensitive as the majority' },
  field: { name: 'Outside the radiation field', why: 'Cells outside the treated field receive no dose.', test: 'Put the whole neuraxis in the field' },
  regrow: { name: 'Stopping too early', why: 'Survivors regrow once drug treatment ends.', test: 'Keep every drug running to the horizon' },
  immune: { name: 'Weak immune response', why: 'The immune effect reaches only part of its potential.', test: 'Let the immune response reach full strength' }
};
function spRelevant(cfg) {
  const A = (cfg.regimen || []).map(x => AGENTS[x.agent]), out = [];
  if (A.some(a => a.it)) out.push('dist'); if (A.some(a => a.it || a.sys || a.imm)) out.push('depth'); if (A.some(a => a.sys)) out.push('barrier');
  if ((cfg.f0 || 0) > 0 && A.some(a => a.sensR < 1)) out.push('resist'); if (A.some(a => a.rt && a.rt.field !== 'all')) out.push('field');
  if ((cfg.regimen || []).some(x => !AGENTS[x.agent].rt && x.stop < (cfg.T || 180))) out.push('regrow'); if (A.some(a => a.imm)) out.push('immune'); return out;
}
const spScore = s => (s.prog == null ? (s.cfg.T || 180) + 30 : s.prog);
// Counterfactual attribution: remove one limitation at a time, measure the gain
function spAttribute(base) {
  return spRelevant(base.cfg).map(k => { const s = spSimulate(Object.assign({}, base.cfg, { ideal: { [k]: true }, lite: true })); return { k, dLog: Math.log10(base.end / Math.max(1, s.end)), dProg: spScore(s) - spScore(base), s }; }).sort((a, b) => b.dLog - a.dLog);
}
const SP_FIXES = [
  { id: 'vent', for: ['dist'], name: 'Deliver into the ventricle instead of the lumbar sac', status: 'used in practice', src: ['S14', 'S9', 'S16'], when: c => c.regimen.some(x => x.agent === 'it_chemo_l'), apply: c => ({ ...c, regimen: c.regimen.map(x => x.agent === 'it_chemo_l' ? { ...x, agent: 'it_chemo_v' } : x) }) },
  { id: 'flow', for: ['dist'], name: 'Restore CSF flow before intrathecal therapy', status: 'used in practice', src: ['S14', 'S9'], when: c => c.obstruct !== 'none' && c.regimen.some(x => AGENTS[x.agent].it), apply: c => ({ ...c, obstruct: 'none' }) },
  { id: 'focal', for: ['depth'], name: 'Add focal radiation to bulky nodules first', status: 'standard practice', src: ['S17', 'S16'], when: c => !c.regimen.some(x => AGENTS[x.agent].rt), apply: c => ({ ...c, regimen: [{ agent: 'rt_if', start: 0, stop: 10 }, ...c.regimen] }) },
  { id: 'syshi', for: ['depth', 'barrier'], name: 'Add a penetrant systemic drug that reaches deposits through blood', status: 'tested in humans', src: ['S1', 'S15'], when: c => !c.regimen.some(x => x.agent === 'pill_hi'), apply: c => ({ ...c, regimen: [...c.regimen.filter(x => x.agent !== 'pill_lo'), { agent: 'pill_hi', start: 0, stop: c.T }] }) },
  { id: 'csi', for: ['field', 'dist', 'depth'], name: 'Treat the whole neuraxis with proton CSI', status: 'randomized phase II', src: ['S2', 'S3', 'S4'], when: c => !c.regimen.some(x => x.agent === 'rt_csi'), apply: c => ({ ...c, regimen: [...c.regimen.filter(x => x.agent !== 'rt_if'), { agent: 'rt_csi', start: 0, stop: 10 }] }) },
  { id: 'other', for: ['resist'], name: 'Add a drug with a different mechanism', status: 'general principle', src: ['S16'], when: c => !c.regimen.some(x => AGENTS[x.agent].cls === 'cytotoxic'), apply: c => ({ ...c, regimen: [...c.regimen, { agent: 'it_chemo_v', start: 0, stop: Math.min(c.T, 56) }] }) },
  { id: 'maint', for: ['regrow'], name: 'Keep drug treatment running', status: 'general principle', src: [], when: c => c.regimen.some(x => !AGENTS[x.agent].rt && x.stop < c.T), apply: c => ({ ...c, regimen: c.regimen.map(x => AGENTS[x.agent].rt ? x : { ...x, stop: c.T }) }) },
  { id: 'itab', for: ['barrier'], name: 'Give the antibody into CSF as well', status: 'phase I/II', src: ['S12'], when: c => c.regimen.some(x => x.agent === 'iv_ab') && !c.regimen.some(x => x.agent === 'it_ab'), apply: c => ({ ...c, regimen: [...c.regimen, { agent: 'it_ab', start: 0, stop: c.T }] }) },
  { id: 'swap', for: ['barrier'], name: 'Switch to a pill that escapes efflux pumps', status: 'tested in humans', src: ['S15', 'S1'], when: c => c.regimen.some(x => x.agent === 'pill_lo'), apply: c => ({ ...c, regimen: c.regimen.map(x => x.agent === 'pill_lo' ? { ...x, agent: 'pill_hi' } : x) }) }
];
function spFixes(base, attr) {
  const top = (attr || spAttribute(base)).filter(a => a.dLog > 0.05 || a.dProg > 3).map(a => a.k);
  return SP_FIXES.filter(f => f.when(base.cfg) && f.for.some(k => top.includes(k))).map(f => { const s = spSimulate(Object.assign(f.apply(base.cfg), { lite: true })); return { f, s, dProg: spScore(s) - spScore(base), dEnd: Math.log10(base.end / Math.max(1, s.end)) }; }).sort((a, b) => b.dProg - a.dProg || b.dEnd - a.dEnd);
}
if (typeof module !== 'undefined') module.exports = { spSimulate, spFixes, spAttribute, AGENTS, SP_PATTERNS, SP_REG, SP_N, spRad, SP_REASONS };
