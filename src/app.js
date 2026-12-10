// ===== App =====
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tick = () => new Promise(r => setTimeout(r, 0));
const store = { get(k, d) { try { const v = localStorage.getItem('lmdobs:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('lmdobs:' + k, JSON.stringify(v)); } catch (e) { } } };
const nowStamp = () => { const d = new Date(); return d.toLocaleDateString('en-CA') + ' ' + d.toTimeString().slice(0, 5); };
const fmt = (v, d) => { if (v == null || !isFinite(v)) return 'n/a'; const a = Math.abs(v); if (d != null) return v.toFixed(d); if (a >= 1e5) return v.toExponential(1); if (a >= 100) return v.toFixed(0); if (a >= 10) return v.toFixed(1); if (a >= 1) return v.toFixed(2); return v.toPrecision(2); };
const MK = Object.keys(MODELS), DASH = { M0: '2 4', M1: '10 4', M2: '4 3', M3: '12 3 2 3', M4: '1 3' }, KC = { M0: 'k0', M1: 'k1', M2: 'k2', M3: 'k3', M4: 'k4' };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = [['spread', 'Spread and treat', 'M2 12c3-6 5-6 8 0s5 6 8 0 3-4 4-2M4 20h16'], ['drugs', 'How drugs work', 'M7 17l10-10M9 5a4 4 0 0 1 10 10l-4 4a4 4 0 0 1-10-10z'], ['failure', 'Why they fail', 'M12 3l9 16H3zM12 10v4M12 17v.5'], ['atlas', 'Atlas', 'M9 3a6 5 0 1 1 0 10M9 13v8'], ['cell', 'Cell inspector', 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6'], ['history', 'Treatment history', 'M3 12h18M7 8v8M13 6v12M18 9v6'], ['workbench', 'FS-01 fitting', 'M3 19l5-7 4 4 6-10 3 4'], ['evidence', 'Evidence notebook', 'M5 4h11l3 3v13H5zM8 10h8M8 14h8'], ['hypotheses', 'Hypothesis ledger', 'M4 6h16M4 12h10M4 18h13'], ['measure', 'Next observation', 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8'], ['coverage', 'Coverage', 'M4 20V10M10 20V4M16 20v-7M21 20H3']];
const saved = store.get('ui', {});
const S = { view: 'spread', amode: 'spread', obsDay: saved.obsDay ?? 56, horizon: saved.horizon ?? 140, cutoff: saved.cutoff ?? 2026, seed: 20261209, obs: null, base: null, pkFit: null, pk: null, fit: null, curves: {}, shown: { M0: 1, M1: 1, M2: 1, M3: 0, M4: 1 }, focus: 'M2', runs: [], pinA: null, pinB: null, ridge: null, band: null, voi: null, chal: null, region: 'dep', layers: { anat: 1, csf: 1, dep: 1, cells: 1, samp: 1, lab: 1 }, depSrc: 'meas', msgs: [], sample: null, sealed: store.get('sealed', {}), hsort: 2, prior: 'fit', scn: null, selCell: null, busy: false };

// ---------- model glue ----------
const fitOf = mk => S.fit && S.fit.fits.find(f => f.model === mk);
const parOf = mk => paramsFor(fitOf(mk), S.base);
const simFor = p => simulatePD(p, S.pk, Math.max(S.horizon, 90), 40);
const dayIdx = (sim, d) => Math.max(0, Math.min(sim.t.length - 1, Math.round(d)));
const cyto = (p, nf) => OBS.cyto.f(p, nf), diam = (p, nd) => OBS.mri.f(p, nd);
function computeCurves() { S.curves = {}; for (const mk of MK) { const p = parOf(mk); const s = simFor(p); S.curves[mk] = { p, s, cy: s.nf.map(v => cyto(p, v)), di: s.nd.map(v => diam(p, v)) }; } }
function setProg(f, txt) { $('#prog').style.width = (f * 100).toFixed(0) + '%'; $('#progTxt').textContent = txt; }
async function runFits(obs) {
  S.busy = true; setProg(0.03, 'Stage 1: fitting plasma and CSF concentrations'); await tick();
  const base = baseParams(), pkf = fitPK(obs, base); base.CL = pkf.CL; base.Qpc = pkf.Qpc;
  const pkFit = simulatePK(base, 60), fits = [];
  for (let i = 0; i < MK.length; i++) { setProg(0.1 + 0.85 * i / MK.length, 'Stage 2: fitting ' + MK[i] + ', ' + MODELS[MK[i]].name.toLowerCase()); await tick(); fits.push(fitModel(MK[i], obs, base, pkFit)); }
  akaike(fits); setProg(1, 'Fitted ' + MK.length + ' models to ' + obs.filter(o => o.type === 'cyto' || o.type === 'mri').length + ' burden and ' + obs.filter(o => o.type === 'cp' || o.type === 'cc').length + ' concentration observations');
  S.busy = false; return { pkf, fits, base, pkFit };
}
function cfgKey(cfg) { return Object.keys(cfg).sort().map(k => k + '=' + (+cfg[k]).toPrecision(6)).join(';'); }
function registerRun(model, cfg, label) {
  const p = Object.assign({}, S.base, cfg), s = simFor(p);
  const cy = s.nf.map(v => cyto(p, v)), di = s.nd.map(v => diam(p, v));
  const outHash = hash(cy.map(v => v.toPrecision(9)).join(',') + '|' + di.map(v => v.toPrecision(9)).join(','));
  const id = 'run-' + hash(MODEL_VERSION + '|' + model + '|' + cfgKey(cfg) + '|' + S.seed + '|' + S.horizon + '|' + cfgKey({ CL: S.base.CL, Qpc: S.base.Qpc })).slice(0, 6);
  let r = S.runs.find(x => x.id === id);
  if (!r) { r = { id, model, label, cfg, created: nowStamp(), horizon: S.horizon, t: s.t, cy, di, outHash, sink: s.sink }; S.runs.unshift(r); }
  return r;
}
function fitCfg(mk) { const f = fitOf(mk), c = {}; for (const k of ['sig', 'eps', 'sigd', 'f0']) c[k] = k in f.vals ? f.vals[k] : baseParams()[k]; for (const k of ['dose', 'shed', 'gd']) c[k] = S.base[k]; return c; }

// ---------- generic chart ----------
function nice(lo, hi, n) { const span = hi - lo, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0); const out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10)); return out; }
let clipN = 0;
function chart(svg, o) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const nar = W < 520, m = { l: nar ? 42 : 52, r: nar || !o.rlab ? 12 : 92, t: 16, b: 30 };
  const xmax = o.xmax, X = v => m.l + v / xmax * (W - m.l - m.r);
  const ty = v => o.ylog ? Math.log10(Math.max(v, 1e-9)) : v, Y0 = ty(o.yr[0]), Y1 = ty(o.yr[1]);
  const Y = v => m.t + (1 - (ty(v) - Y0) / (Y1 - Y0)) * (H - m.t - m.b);
  const cid = 'cl' + (++clipN); let g = `<defs><clipPath id="${cid}"><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></clipPath></defs>`;
  const yt = o.ylog ? (() => { const a = []; for (let e = Math.ceil(Y0); e <= Math.floor(Y1); e++) a.push(Math.pow(10, e)); return a; })() : nice(o.yr[0], o.yr[1], nar ? 4 : 5);
  for (const v of yt) { const y = Y(v); g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${m.l - 6}" y="${y + 4}" text-anchor="end">${o.ylog ? (v >= 1e9 ? v / 1e9 + 'B' : v >= 1e6 ? v / 1e6 + 'M' : v >= 1000 ? v / 1000 + 'k' : v) : v}</text>`; }
  const xs = o.xstep || (xmax > 100 ? (nar ? 56 : 28) : (xmax > 40 ? 14 : 7));
  for (let v = 0; v <= xmax + 1e-9; v += xs) g += `<text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle">${v}</text>`;
  g += `<text x="${W - m.r}" y="${H - 2}" text-anchor="end">${esc(o.xlab || 'day')}</text><text x="${m.l}" y="${m.t - 4}">${esc(o.ylab)}</text>`;
  g += `<g clip-path="url(#${cid})">`;
  for (const b of o.bands || []) { let d = ''; b.x.forEach((x, i) => d += (i ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(b.hi[i]).toFixed(1)); for (let i = b.x.length - 1; i >= 0; i--) d += 'L' + X(b.x[i]).toFixed(1) + ' ' + Y(b.lo[i]).toFixed(1); g += `<path d="${d}Z" class="${b.cls}" opacity=".16"/>`; }
  if (o.vline != null && o.vline <= xmax) g += `<line x1="${X(o.vline)}" x2="${X(o.vline)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--gold)" stroke-dasharray="3 3"/>`;
  if (o.shade != null) g += `<rect x="${X(o.shade)}" y="${m.t}" width="${Math.max(0, X(xmax) - X(o.shade))}" height="${H - m.t - m.b}" fill="var(--ink)" opacity=".035"/>`;
  const ends = [];
  for (const s of o.series || []) {
    let d = ''; for (let i = 0; i < s.x.length; i++) { if (s.x[i] > xmax) break; d += (d ? 'L' : 'M') + X(s.x[i]).toFixed(1) + ' ' + Y(s.y[i]).toFixed(1); }
    g += `<path d="${d}" class="ln ${s.cls}" stroke-dasharray="${s.dash || ''}" stroke-width="${s.w || 2}"/>`;
    const li = Math.min(s.x.length - 1, s.x.findIndex(x => x >= xmax) < 0 ? s.x.length - 1 : s.x.findIndex(x => x >= xmax));
    if (s.label) ends.push({ y: Y(s.y[li]), label: s.label, cls: s.cls });
  }
  for (const p of o.pts || []) { const x = X(p.x), y = Y(p.y); g += p.cens ? `<path d="M${x - 6} ${y - 5}L${x + 6} ${y - 5}L${x} ${y + 5}Z" fill="var(--bg)" stroke="var(--ink)" stroke-width="1.5"><title>${esc(p.tip)}</title></path>` : `<circle cx="${x}" cy="${y}" r="5" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"><title>${esc(p.tip)}</title></circle>`; }
  g += '</g>';
  if (o.vline != null && o.vline <= xmax) g += `<text class="lab" x="${Math.min(X(o.vline) + 4, W - m.r - 40)}" y="${m.t + 10}">day ${o.vline}</text>`;
  if (o.rlab && !nar) { ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14; for (const e of ends) g += `<text class="lab" x="${W - m.r + 6}" y="${e.y + 4}">${esc(e.label)}</text>`; }
  svg.innerHTML = g;
}
const legendSvg = (cls, dash, solid) => solid ? `<svg width="14" height="10"><circle cx="7" cy="5" r="4" fill="var(--ink)"/></svg>` : `<svg width="26" height="10"><line x1="0" x2="26" y1="5" y2="5" class="ln ${cls}" stroke-dasharray="${dash}"/></svg>`;

// ---------- workbench ----------
const SCN = [['dose', 'Dose', 'mg', 20, 160, 10], ['eps', 'Deposit exposure ε', '', 0.02, 1, 0.01], ['sigd', 'Deposit sensitivity', '', 0.02, 1.5, 0.01], ['f0', 'Resistant fraction', '', 0, 0.5, 0.005], ['shed', 'Shedding', '1/day', 0, 2e-4, 5e-6], ['gd', 'Deposit growth', '1/day', 0.01, 0.1, 0.005], ['sig', 'Global sensitivity', '', 0.1, 3, 0.01]];
function scnFromFocus() { const c = fitCfg(S.focus); return { dose: S.base.dose, eps: c.eps, sigd: c.sigd, f0: c.f0, shed: S.base.shed, gd: S.base.gd, sig: c.sig }; }
function renderScnCtl() {
  $('#scnCtl').innerHTML = SCN.map(([k, l, u, lo, hi, st]) => `<label for="sc-${k}">${l}${u ? ' (' + u + ')' : ''}</label><div class="row"><input type="range" id="sc-${k}" min="${lo}" max="${hi}" step="${st}" value="${S.scn[k]}"><output id="so-${k}">${fmt(S.scn[k])}</output></div>`).join('');
  for (const [k] of SCN) $('#sc-' + k).addEventListener('input', e => { S.scn[k] = +e.target.value; $('#so-' + k).textContent = fmt(S.scn[k]); });
}
function bandFor(mk) { return S.band && S.band.mk === mk ? S.band : null; }
async function computeBand(mk) {
  const f = fitOf(mk), m = MODELS[mk], r = rng(99), keep = []; const T = 57;
  for (let i = 0; i < 140; i++) {
    const th = f.theta.map(v => v + 0.55 * r.n()), p = Object.assign({}, S.base); m.free.forEach((k, j) => p[k] = fromTheta(k, th[j]));
    if (nllModel(p, S.pkFit, S.obs, T) - f.nll < 1.92) keep.push(p);
    if (i % 35 === 34) await tick();
  }
  keep.push(parOf(mk));
  const sims = keep.map(p => { const s = simFor(p); return { cy: s.nf.map(v => cyto(p, v)), di: s.nd.map(v => diam(p, v)), t: s.t }; });
  const t = sims[0].t, lo = k => t.map((_, i) => Math.min(...sims.map(s => s[k][i]))), hi = k => t.map((_, i) => Math.max(...sims.map(s => s[k][i])));
  S.band = { mk, t, cyLo: lo('cy'), cyHi: hi('cy'), diLo: lo('di'), diHi: hi('di'), n: keep.length };
}
function drawWorkbench() {
  if (!S.fit) return;
  const xmax = S.horizon, ser = k => MK.filter(m => S.shown[m]).map(m => ({ x: S.curves[m].s.t, y: S.curves[m][k], cls: KC[m], dash: DASH[m], label: m + ' ' + MODELS[m].name }));
  const b = bandFor(S.focus), bc = KC[S.focus].replace('k', 'b');
  const ob = S.obs;
  chart($('#chCyto'), { xmax, ylog: true, yr: [0.5, 2e5], ylab: 'cells/mL, log', rlab: true, vline: S.obsDay, shade: 56, series: ser('cy'), bands: b ? [{ x: b.t, lo: b.cyLo, hi: b.cyHi, cls: bc }] : [], pts: ob.filter(o => o.type === 'cyto').map(o => ({ x: o.t, y: o.y, cens: o.cens, tip: o.id + ': ' + (o.cens ? 'below 1 cell/mL' : o.y + ' cells/mL') })) });
  chart($('#chMri'), { xmax, yr: [0, 20], ylab: 'mm', rlab: true, vline: S.obsDay, shade: 56, series: ser('di'), bands: b ? [{ x: b.t, lo: b.diLo, hi: b.diHi, cls: bc }] : [], pts: ob.filter(o => o.type === 'mri').map(o => ({ x: o.t, y: o.y, tip: o.id + ': ' + o.y + ' mm' })) });
  const s1 = S.curves.M1.s, s2 = S.curves.M2.s, fu = S.base.fu;
  chart($('#chPk'), { xmax: 28, xstep: 7, ylog: true, yr: [0.1, 1000], ylab: 'ng/mL, log', rlab: true, series: [{ x: s1.t, y: s1.cp.map(v => v * 1000), cls: 'kA', dash: '6 3', label: 'Plasma total' }, { x: s1.t, y: s1.cp.map(v => v * fu * 1000), cls: 'k0', dash: '2 3', label: 'Plasma unbound' }, { x: s1.t, y: s1.cc.map(v => v * 1000), cls: 'k1', dash: '10 4', label: 'CSF' }, { x: s1.t, y: s1.cn.map(v => v * 1000), cls: 'kB', dash: '1 3', w: 2.5, label: 'Deposit if M1' }, { x: s2.t, y: s2.cn.map(v => v * 1000), cls: 'k2', dash: '4 3', label: 'Deposit if M2' }], pts: ob.filter(o => o.type === 'cp' || o.type === 'cc').map(o => ({ x: o.t, y: o.y, tip: o.id + ': ' + o.y + ' ng/mL' })) });
  $('#legend').innerHTML = `<span>${legendSvg(0, 0, 1)}measured, FS-01</span><span><svg width="14" height="10"><path d="M1 1L13 1L7 9Z" fill="none" stroke="var(--ink)"/></svg>below detection</span>` + MK.filter(m => S.shown[m]).map(m => `<span>${legendSvg(KC[m], DASH[m])}${m} simulated</span>`).join('') + (b ? `<span><svg width="14" height="10"><rect width="14" height="10" class="${bc}" opacity=".25"/></svg>${S.focus} likelihood band, ${b.n} sets</span>` : '') + '<span>shaded: after last observation</span>';
  drawRidge(); drawCmp();
}
function renderFitTable() {
  const fits = S.fit.fits.slice().sort((a, b) => a.aic - b.aic);
  $('#fitTbl').innerHTML = '<thead><tr><th>Model</th><th class="n">k</th><th class="n">−log L</th><th class="n">ΔAIC</th><th class="n">Weight</th><th>Fitted</th></tr></thead><tbody>' + fits.map(f => `<tr><td><b>${f.model}</b> ${esc(MODELS[f.model].name)}</td><td class="n">${f.k}</td><td class="n">${f.nll.toFixed(2)}</td><td class="n">${f.daic.toFixed(2)}</td><td class="n">${f.w.toFixed(2)}</td><td class="mono small">${Object.entries(f.vals).map(([k, v]) => k + ' ' + fmt(v)).join(', ')}</td></tr>`).join('') + '</tbody>';
  const a1 = fitOf('M1'), a2 = fitOf('M2'), m3 = fitOf('M3');
  const tie = Math.abs(a1.aic - a2.aic) < 2;
  $('#fitNote').textContent = (tie ? 'M1 and M2 are indistinguishable on FS-01 (ΔAIC ' + Math.abs(a1.aic - a2.aic).toFixed(2) + '). ' : '') + 'M3 lands on a boundary (ε ' + fmt(m3.vals.eps) + '): with both freedoms, the data cannot say which one to use. Akaike weights describe relative support among these five models only, not truth.';
  $('#wbFinding').textContent = tie ? 'Limited exposure and limited sensitivity explain FS-01 equally well. Uniform sensitivity and a mixed population do not.' : 'Model support has shifted; see the comparison table.';
}
async function computeRidge() {
  const n = 26, sig = fitOf('M2').vals.sig, E = [0.02, 1], D = [0.02, 1.5], lg = (a, i) => Math.exp(Math.log(a[0]) + i / (n - 1) * (Math.log(a[1]) - Math.log(a[0])));
  const z = []; setProg(0, 'Mapping the likelihood surface');
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { const p = Object.assign({}, S.base, { sig, eps: lg(E, i), sigd: lg(D, j) }); z.push({ e: p.eps, d: p.sigd, v: nllModel(p, S.pkFit, S.obs, 57) }); } setProg((i + 1) / n, 'Mapping the likelihood surface'); await tick(); }
  const mn = Math.min(...z.map(c => c.v)); z.forEach(c => c.dv = c.v - mn); S.ridge = { n, z, E, D, sig, inside: z.filter(c => c.dv < 1.92).length };
  setProg(1, 'Surface mapped: ' + S.ridge.inside + ' of ' + z.length + ' cells within ΔNLL 1.92 of the best');
}
function drawRidge() {
  const svg = $('#chRidge'); if (!S.ridge) { svg.innerHTML = ''; return; }
  const W = svg.clientWidth, H = svg.clientHeight; if (!W) return; const m = { l: 48, r: 12, t: 12, b: 36 }, { n, z, E, D } = S.ridge;
  const cw = (W - m.l - m.r) / n, ch = (H - m.t - m.b) / n, lx = v => m.l + (Math.log(v) - Math.log(E[0])) / (Math.log(E[1]) - Math.log(E[0])) * (W - m.l - m.r), ly = v => H - m.b - (Math.log(v) - Math.log(D[0])) / (Math.log(D[1]) - Math.log(D[0])) * (H - m.t - m.b);
  let g = '';
  z.forEach((c, k) => { const i = Math.floor(k / n), j = k % n, pct = Math.max(0, 100 - c.dv * 9); g += `<rect x="${(m.l + i * cw).toFixed(1)}" y="${(H - m.b - (j + 1) * ch).toFixed(1)}" width="${(cw + .6).toFixed(1)}" height="${(ch + .6).toFixed(1)}" style="fill:color-mix(in srgb,var(--csf) ${pct.toFixed(0)}%,var(--panel))"${c.dv < 1.92 ? ' stroke="var(--ink)" stroke-width=".6"' : ''}/>`; });
  for (const v of [0.02, 0.05, 0.1, 0.2, 0.5, 1]) g += `<text x="${lx(v)}" y="${H - m.b + 15}" text-anchor="middle">${v}</text>`;
  for (const v of [0.02, 0.05, 0.1, 0.2, 0.5, 1]) g += `<text x="${m.l - 6}" y="${ly(v) + 4}" text-anchor="end">${v}</text>`;
  g += `<text x="${W - m.r}" y="${H - 3}" text-anchor="end">deposit exposure ε</text><text x="${m.l}" y="${m.t - 2}" dy="0">deposit sensitivity</text>`;
  const f1 = fitOf('M1'), f2 = fitOf('M2');
  g += `<circle cx="${lx(f1.vals.eps)}" cy="${ly(1)}" r="6" fill="none" stroke="var(--ink)" stroke-width="2"/><text class="lab" x="${lx(f1.vals.eps) + 9}" y="${ly(1) + 4}">M1</text>`;
  g += `<circle cx="${lx(1)}" cy="${ly(f2.vals.sigd)}" r="6" fill="none" stroke="var(--ink)" stroke-width="2"/><text class="lab" x="${lx(1) - 9}" y="${ly(f2.vals.sigd) - 8}" text-anchor="end">M2</text>`;
  svg.innerHTML = g;
  $('#ridgeNote').textContent = 'Outlined cells fit within ΔNLL 1.92 of the best (global sensitivity held at ' + fmt(S.ridge.sig) + '). They form a ridge: lower exposure and lower sensitivity trade off, so an optimizer can return a precise-looking point anywhere along it.';
}
function tornado() {
  const mk = S.focus, p0 = parOf(mk), T = S.horizon, out = p => { const s = simulatePD(p, S.pk, T, 40); return diam(p, s.nd[s.nd.length - 1]); }, y0 = out(p0);
  const keys = ['gd', 'kmax', 'EC50', 'Qpc', 'Qcn', 'kn', 'shed', 'att', 'sig'].concat(mk === 'M1' || mk === 'M3' ? ['eps'] : []).concat(mk === 'M2' || mk === 'M3' ? ['sigd'] : []);
  const rows = keys.map(k => { const pl = Object.assign({}, p0, { [k]: p0[k] * 0.75 }), ph = Object.assign({}, p0, { [k]: p0[k] * 1.25 }); return { k, lo: out(pl) - y0, hi: out(ph) - y0 }; }).sort((a, b) => Math.max(Math.abs(b.lo), Math.abs(b.hi)) - Math.max(Math.abs(a.lo), Math.abs(a.hi)));
  const mx = Math.max(...rows.map(r => Math.max(Math.abs(r.lo), Math.abs(r.hi))), 0.1);
  const bar = v => { const w = Math.abs(v) / mx * 50; return `<i class="${v < 0 ? '' : 'neg'}" style="left:${v < 0 ? 50 - w : 50}%;width:${w}%"></i>`; };
  $('#tornado').innerHTML = rows.map(r => `<div class="r"><span class="mono">${r.k}</span><span class="t" title="−25%: ${fmt(r.lo, 2)} mm, +25%: ${fmt(r.hi, 2)} mm">${bar(r.lo)}${bar(r.hi)}</span><span class="mono" style="text-align:right">±${fmt(Math.max(Math.abs(r.lo), Math.abs(r.hi)), 2)}</span></div>`).join('');
  $('#tornNote').textContent = mk + ' predicts ' + fmt(y0, 1) + ' mm at day ' + T + '. Each parameter moved 25% down and up, one at a time; magenta widens the deposit, cyan shrinks it. Local, not global: interactions are not captured.';
}
function checks() {
  const c = [], pk = S.pk;
  c.push(['Mass balance', pk.massErr < 1e-9, 'max relative error ' + pk.massErr.toExponential(1)]);
  const mins = MK.map(m => S.curves[m].s.minState); c.push(['Nonnegative states', pk.minState >= -1e-9 && Math.min(...mins) > -1, 'min state ' + Math.min(pk.minState, ...mins).toExponential(1)]);
  const units = Object.values(PARAMS).every(v => v[1]); c.push(['Units declared', units, Object.keys(PARAMS).length + ' parameters; fluxes L/day × mg/L = mg/day']);
  const z = q => { const p = Object.assign({}, S.base, { kmax: 0, eps: q }); const s = simulatePD(p, S.pk, 90, 40); return s.nd[s.nd.length - 1]; }; const zd = Math.abs(z(1) - z(0.1)) / z(1);
  c.push(['Zero-effect case', zd < 1e-12, 'with kmax 0, changing ε changes nothing (Δ ' + zd.toExponential(1) + ')']);
  const fr = S.runs.find(r => r.label && r.label.startsWith('Fit ' + S.focus)); if (fr) { const r2 = Object.assign({}, S.base, fr.cfg), s = simulatePD(r2, S.pk, Math.max(fr.horizon, 90), 40); const h2 = hash(s.nf.map(v => cyto(r2, v).toPrecision(9)).join(',') + '|' + s.nd.map(v => diam(r2, v).toPrecision(9)).join(',')); c.push(['Run replay', h2 === fr.outHash, fr.id + ' output hash ' + fr.outHash]); }
  const sink = Math.max(...MK.map(m => S.curves[m].s.sink)); c.push(['Deposit sink negligible (A6)', sink < 0.05, 'deposit uptake at most ' + (sink * 100).toFixed(1) + '% of CSF outflow']);
  const a1 = fitOf('M1'), a2 = fitOf('M2'); c.push(['Known ambiguity reported', true, 'M1 vs M2 ΔAIC ' + Math.abs(a1.aic - a2.aic).toFixed(2) + ', shown in table and ridge']);
  const r = S.base.Qpc / (S.base.Qpc + S.base.Qbulk), need = 0.22 * S.base.Qbulk / 0.78;
  c.push(['Benchmark: BLOSSOM CSF ratio', null, 'FS-01 fit gives ' + (r * 100).toFixed(0) + '% CSF to unbound plasma; reproducing the 22% in S1 needs Qpc ' + need.toFixed(3) + ' L/day. Reproduction claim only.']);
  S.checks = c;
  $('#checks').innerHTML = c.map(([n, ok, d]) => `<div class="gate"><span class="pill ${ok == null ? 'warn' : ok ? 'ok' : 'bad'}">${ok == null ? 'info' : ok ? 'pass' : 'fail'}</span><span><b>${n}</b><br><span class="small muted">${esc(d)}</span></span><span></span></div>`).join('');
}
function renderRuns() {
  $('#runList').innerHTML = S.runs.map(r => `<li><span><span class="mono">${r.id}</span> <span class="pill">${r.model}</span><br><span class="small">${esc(r.label)}</span><br><span class="small muted">${esc(r.created)} · day ${r.horizon}: ${fmt(r.di[r.di.length - 1], 1)} mm, ${fmt(r.cy[Math.min(56, r.cy.length - 1)])} cells/mL at day 56</span></span><span style="display:flex;gap:4px;align-items:flex-start"><button class="btn sm pin ${S.pinA === r.id ? 'on' : ''}" data-pin="A" data-id="${r.id}" type="button" aria-label="Pin ${r.id} as A">A</button><button class="btn sm pin ${S.pinB === r.id ? 'on' : ''}" data-pin="B" data-id="${r.id}" type="button" aria-label="Pin ${r.id} as B">B</button></span></li>`).join('') || '<li class="muted">No runs yet</li>';
}
function drawCmp() {
  const A = S.runs.find(r => r.id === S.pinA), B = S.runs.find(r => r.id === S.pinB), svg = $('#chCmp');
  if (!A || !B) { svg.innerHTML = ''; $('#cmpDiff').innerHTML = '<p class="muted small">Pin two runs, A and B, from the registry.</p>'; return; }
  const xm = Math.min(A.t[A.t.length - 1], B.t[B.t.length - 1], S.horizon);
  chart(svg, { xmax: xm, yr: [0, Math.max(20, Math.ceil(Math.max(...A.di, ...B.di) / 5) * 5)], ylab: 'deposit diameter, mm', rlab: true, vline: S.obsDay, series: [{ x: A.t, y: A.di, cls: 'kA', dash: '10 4', label: 'A ' + A.id }, { x: B.t, y: B.di, cls: 'kB', dash: '3 3', label: 'B ' + B.id }], pts: S.obs.filter(o => o.type === 'mri').map(o => ({ x: o.t, y: o.y, tip: o.id })) });
  const keys = [...new Set([...Object.keys(A.cfg), ...Object.keys(B.cfg)])].filter(k => Math.abs((A.cfg[k] ?? S.base[k]) - (B.cfg[k] ?? S.base[k])) > 1e-12);
  const ia = Math.min(S.obsDay, A.di.length - 1), ib = Math.min(S.obsDay, B.di.length - 1), la = A.di.length - 1, lb = B.di.length - 1;
  $('#cmpDiff').innerHTML = `<table><thead><tr><th>Assumption</th><th class="n">A</th><th class="n">B</th></tr></thead><tbody>${keys.map(k => `<tr><td class="mono">${k}</td><td class="n">${fmt(A.cfg[k] ?? S.base[k])}</td><td class="n">${fmt(B.cfg[k] ?? S.base[k])}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Identical configurations</td></tr>'}<tr><td>Diameter, day ${S.obsDay}</td><td class="n">${fmt(A.di[ia], 1)} mm</td><td class="n">${fmt(B.di[ib], 1)} mm</td></tr><tr><td>Diameter, end</td><td class="n">${fmt(A.di[la], 1)} mm</td><td class="n">${fmt(B.di[lb], 1)} mm</td></tr><tr><td>CSF, end</td><td class="n">${fmt(A.cy[la])}</td><td class="n">${fmt(B.cy[lb])}</td></tr></tbody></table><p class="small muted">${keys.length === 1 ? 'One assumption switched.' : keys.length + ' assumptions differ; attribution is ambiguous.'}</p>`;
}
async function challenge() {
  const groups = S.obs.filter(o => o.type === 'cyto' || o.type === 'mri'), base = S.base, rows = [];
  for (let i = 0; i < groups.length; i++) {
    setProg(i / groups.length, 'Challenge: refitting without ' + groups[i].id); await tick();
    const sub = S.obs.filter(o => o !== groups[i]), fits = MK.map(m => fitModel(m, sub, base, S.pkFit, true)); akaike(fits);
    const best = fits.slice().sort((a, b) => a.aic - b.aic), fam = f => (f.model === 'M1' || f.model === 'M2' || f.model === 'M3');
    const survives = fam(best[0]) && fits.filter(f => !fam(f)).every(f => f.daic > 4), tie = Math.abs(fits[1].aic - fits[2].aic) < 2;
    rows.push({ id: groups[i].id, best: best[0].model, gap: best[1].aic - best[0].aic, survives, tie, m0: fits[0].daic, m4: fits[4].daic });
  }
  setProg(1, 'Challenge complete: ' + rows.filter(r => r.survives).length + ' of ' + rows.length + ' omissions keep the conclusion'); S.chal = rows; return rows;
}

// ---------- value of information ----------
function priorVec(kind) { const f = S.fit.fits; let w = kind === 'fit' ? f.map(x => Math.max(x.w, 1e-4)) : kind === 'skep' ? [1, 0.25, 1, 0.25, 1] : [1, 1, 1, 1, 1]; const s = w.reduce((a, b) => a + b, 0); return w.map(v => v / s); }
function voiCands() {
  return VOI_CANDS.map(c => Object.assign({}, c, { pred: i => { const mk = MK[i], C = S.curves[mk], k = dayIdx(C.s, 84); if (c.kind === 'cyto') return Math.log(C.cy[k]); if (c.kind === 'cc') return Math.log(C.s.cc[k] * 1000); if (c.kind === 'mri') return C.di[k]; if (c.kind === 'dce') return Math.log(C.p.eps); if (c.kind === 'maf') return Math.log(Math.max(C.s.fr[k], 0.002)); if (c.kind === 'cn') return Math.log(C.s.cn[k] * 1000); } }));
}
function computeVOI() { const cands = voiCands(), idx = MK.map((_, i) => i); S.voi = {}; for (const pk of ['fit', 'uni', 'skep']) S.voi[pk] = voi(cands, idx, priorVec(pk), 11).map((r, i) => Object.assign(r, { c: cands[i] })).sort((a, b) => b.gain - a.gain); }
const lvl = (n, lab) => `<span class="lvl" title="${lab} ${n} of 3">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
function renderVOI() {
  if (!S.voi) return; const R = S.voi[S.prior], mx = Math.max(...R.map(r => r.gain), 0.01), H0 = (() => { const p = priorVec(S.prior); return -p.reduce((a, v) => a + (v > 0 ? v * Math.log2(v) : 0), 0); })();
  $('#voiBox').innerHTML = `<div class="r small muted" style="border:0"><span>Measurement</span><span>Expected information gain about model identity</span><span>bits</span><span class="ax3" style="display:contents"><span>Cost</span><span>Feasible</span><span>Burden</span></span></div>` + R.map(r => `<div class="r"><span>${esc(r.c.name)}${r.c.note ? `<br><span class="small muted">${esc(r.c.note)}</span>` : ''}</span><span class="t"><i style="width:${(r.gain / mx * 100).toFixed(1)}%"></i></span><span class="mono">${r.gain.toFixed(2)}</span><span class="ax3" style="display:contents">${lvl(r.c.cost, 'Cost')}${lvl(r.c.feas, 'Feasibility')}${lvl(r.c.burden, 'Burden')}</span></div>`).join('');
  const top = R[0], csf = R.find(r => r.id === 'csf84');
  $('#voiFinding').textContent = `${top.c.name} would remove the most uncertainty (${top.gain.toFixed(2)} of ${H0.toFixed(2)} bits). Another paired CSF drug level adds ${csf.gain.toFixed(2)} bits: a CSF value cannot identify the deposit concentration.`;
  const ranks = pk => Object.fromEntries(S.voi[pk].map((r, i) => [r.id, i + 1]));
  const rf = ranks('fit'), ru = ranks('uni'), rs = ranks('skep');
  $('#voiShift').innerHTML = '<thead><tr><th>Measurement</th><th class="n">Fit</th><th class="n">Uniform</th><th class="n">Skeptic</th></tr></thead><tbody>' + VOI_CANDS.map(c => `<tr><td>${esc(c.name)}</td><td class="n">${rf[c.id]}</td><td class="n">${ru[c.id]}</td><td class="n">${rs[c.id]}</td></tr>`).join('') + '</tbody>';
  const cands = voiCands(), unit = c => c.kind === 'mri' ? ' mm' : '', show = (c, v) => c.kind === 'mri' ? fmt(v, 1) : c.kind === 'dce' ? 'ε ' + fmt(Math.exp(v)) : c.kind === 'maf' ? (Math.exp(v) <= 0.0021 ? '<0.2%' : (Math.exp(v) * 100).toFixed(1) + '%') : fmt(Math.exp(v));
  $('#voiPred').innerHTML = '<thead><tr><th>Measurement</th>' + MK.map(m => `<th class="n">${m}</th>`).join('') + '</tr></thead><tbody>' + cands.map(c => `<tr><td>${esc(c.name.replace(', day 84', ''))}</td>${MK.map((m, i) => `<td class="n">${show(c, c.pred(i))}${unit(c)}</td>`).join('')}</tr>`).join('') + '</tbody>';
}

// ---------- evidence ----------
const STOP = new Set('the a an of in and or to for with on by is are what which how why does do this that from at as be it its into than then show me find across could produce would change your answer'.split(' '));
const visible = s => s.year <= S.cutoff;
function tokens(q) { let t = q.toLowerCase(); let alias = false; for (const a of ALIASES) if (t.includes(a)) { alias = true; t = t.replace(a, ' '); } const w = t.split(/[^a-z0-9γ-]+/).filter(x => x.length > 1 && !STOP.has(x)); if (alias) w.push('leptomeningeal'); return [...new Set(w)]; }
function searchEvidence(q) {
  const tk = tokens(q || ''), res = [];
  for (const s of SOURCES) {
    const hay = { t: s.title.toLowerCase(), k: (s.kw + ' ' + s.terms + ' ' + s.short).toLowerCase(), o: s.obs.map(o => o.join(' ')).join(' ').toLowerCase() + ' ' + s.design.toLowerCase() };
    let sc = tk.length ? 0 : 1; for (const w of tk) { if (hay.t.includes(w)) sc += 3; if (hay.k.includes(w)) sc += 2; if (hay.o.includes(w)) sc += 1; }
    if (sc > 0) res.push({ s, sc, dir: ETYPE[s.etype][1], sealed: !visible(s) });
  }
  const open = res.filter(r => !r.sealed).sort((a, b) => b.sc - a.sc || b.dir - a.dir), sealed = res.filter(r => r.sealed);
  const ids = new Set(open.map(r => r.s.id)), contra = CLAIMS.filter(c => c.contra.some(x => ids.has(x)) || tokens(c.text).some(w => tk.includes(w))).filter(c => c.contra.length);
  return { q, tokens: tk, open, sealed, contra };
}
const idLinks = s => [s.ids.pmid && `<a href="https://pubmed.ncbi.nlm.nih.gov/${s.ids.pmid}/">PMID ${s.ids.pmid}</a>`, s.ids.doi && `<a href="https://doi.org/${s.ids.doi}">DOI</a>`, s.ids.nct && `<a href="https://clinicaltrials.gov/study/${s.ids.nct}">${s.ids.nct}</a>`, s.ids.pmc && `<a href="https://pmc.ncbi.nlm.nih.gov/articles/${s.ids.pmc}/">${s.ids.pmc}</a>`].filter(Boolean).join(' · ');
function srcCard(s, hl) {
  const fam = EDGES.filter(e => e[0] === s.id || e[1] === s.id).map(e => `<span class="pill">${e[0] === s.id ? e[2].replace(/_/g, ' ') + ' ' + e[1] : e[0] + ' ' + e[2].replace(/_/g, ' ') + ' this'}</span>`).join(' ');
  return `<article class="src${hl ? ' hl' : ''}" id="src-${s.id}"><header><button class="chip s" data-ref="${s.id}" type="button">${s.id}</button><h3>${esc(s.title)}</h3><span class="pill">${esc(ETYPE[s.etype][0])}</span><span class="pill ${/unverified|not extracted|partial|registry/.test(s.status) ? 'warn' : 'ok'}">${esc(s.status)}</span></header><div class="meta">${esc(s.authors)} · ${esc(s.venue)} · ${esc(s.species)} · ${esc(s.lineage)} · term used: ${esc(s.terms)}<br>${idLinks(s)}</div><div class="scroll"><table class="stack"><thead><tr><th>Observation</th><th>Value</th><th>Unit</th><th>Denominator or time</th></tr></thead><tbody>${s.obs.map(o => `<tr><td>${esc(o[0])}</td><td>${esc(o[1])}</td><td>${esc(o[2])}</td><td class="muted">${esc(o[3])}</td></tr>`).join('')}</tbody></table></div><p class="small" style="margin:8px 0 4px"><b>Limits.</b> ${esc(s.limits)}</p>${fam ? `<div class="chain">${fam}</div>` : ''}<button class="btn sm" data-trace="${s.id}" type="button">Trace backward</button></article>`;
}
function renderEvidence(q, hl) {
  const r = searchEvidence(q != null ? q : $('#sQ').value);
  let h = `<p class="small muted">${r.open.length} records match${r.tokens.length ? ' <span class="mono">' + esc(r.tokens.join(' ')) + '</span>' : ''}. ${r.sealed.length ? r.sealed.length + ' sealed after the ' + S.cutoff + ' literature clock.' : ''}</p>`;
  if (r.contra.length) h += r.contra.map(c => `<div class="contra"><b>Contrary evidence pass, ${c.id}.</b> "${esc(c.text)}" is challenged by ${c.contra.map(x => `<button class="chip s" data-ref="${x}" type="button">${x}</button>`).join(' ')}. ${esc(c.note)}</div>`).join('');
  h += r.open.map(x => srcCard(x.s, hl === x.s.id)).join('');
  h += r.sealed.map(x => `<div class="src sealed"><b>${x.s.id}</b> sealed: published ${x.s.year}, after the literature clock.</div>`).join('');
  $('#sOut').innerHTML = h || '<p class="muted">No matching records. Try a historical alias such as carcinomatous meningitis.</p>';
  if (hl) { const el = $('#src-' + hl); if (el) el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); }
}
function trace(id) {
  if (/^S\d+$/.test(id)) { const s = SOURCES.find(x => x.id === id); if (!s) return { id, error: 'unknown source' };
    const fam = SOURCES.filter(x => x.family === s.family).sort((a, b) => a.year - b.year);
    return { id, chain: fam.map(x => ({ id: x.id, year: x.year, role: x.etype === 'preprint' ? 'preprint' : x.etype === 'registry' ? 'registry' : x.id === s.id ? 'this record' : 'same family', sealed: !visible(x) })), measurement: s.obs.slice(0, 3).map(o => o[0] + ': ' + o[1] + (o[2] ? ' ' + o[2] : '')), gaps: ['Citation edges not traversed: OpenAlex not connected', s.status.includes('unverified') ? 'Identifier mapping unverified' : null, s.status.includes('not extracted') ? 'Numbers not extracted' : null].filter(Boolean), independent: s.family === 'F-PCSI' ? 'S4 pending' : 'none indexed' }; }
  if (/^C\d$/.test(id)) { const c = CLAIMS.find(x => x.id === id); return { id, claim: c.text, support: c.support.map(x => { const s = SOURCES.find(y => y.id === x); return { id: x, year: s.year, family: s.family, sealed: !visible(s) }; }), contrary: c.contra, independent_test: c.indep || [], note: c.note }; }
  if (/^H\d$/.test(id)) { const h = HYPS.find(x => x.id === id); return { id, name: h.name, provenance: h.prov, sources: h.src, model: h.model, prediction: h.pred, falsifier: h.fals }; }
  const o = S.obs.find(x => x.id === id); if (o) { const mk = S.focus, C = S.curves[mk]; return { id, fictional: true, value: o.y, units: OBS[o.type].unit, day: o.t, assay: o.src, censored: !!o.cens, model_at_day: o.type === 'mri' ? C.di[dayIdx(C.s, o.t)] : o.type === 'cyto' ? C.cy[dayIdx(C.s, o.t)] : null, model: mk, used_in_fit: o.type === 'cp' || o.type === 'cc' ? 'stage 1, PK' : 'stage 2, burden' }; }
  return { id, error: 'unknown id' };
}

// ---------- hypotheses ----------
function renderHyps(hl) {
  const sel = $('#hSort'); if (!sel.options.length) sel.innerHTML = AXES.map((a, i) => `<option value="${i}">${a}</option>`).join('') + '<option value="id">Identifier</option>';
  sel.value = String(S.hsort);
  const list = HYPS.slice().sort((a, b) => S.hsort === 'id' ? a.id.localeCompare(b.id) : (b.ax[S.hsort] - a.ax[S.hsort]) || a.id.localeCompare(b.id));
  const modelTxt = h => { if (!h.model || !S.fit) return '<span class="muted">not modeled</span>'; const f = fitOf(h.model); return `<span class="mono">${h.model}</span> ΔAIC ${f.daic.toFixed(1)}${f.daic > 4 ? ' <span class="pill bad">disfavored by FS-01</span>' : ' <span class="pill ok">consistent</span>'}`; };
  $('#hTbl').innerHTML = '<thead><tr><th>Hypothesis</th><th>Evidence axes, 0 to 4</th><th>Discriminating prediction and falsifier</th><th>Fit to FS-01</th><th>Sealed prediction</th></tr></thead><tbody>' + list.map(h => {
    const sealedOut = h.from > S.cutoff, sp = S.sealed[h.id];
    return `<tr id="hyp-${h.id}" class="${sealedOut ? 'sealed' : ''}"${hl === h.id ? ' style="outline:2px solid var(--gold)"' : ''}><td><button class="chip h" data-ref="${h.id}" type="button">${h.id}</button> <b>${esc(h.name)}</b><br><span class="small muted">${esc(h.field)} · rival ${h.rival} · ${h.prov === 'assistant' ? 'introduced by the assistant' : 'suggested by investigators'}</span><br>${h.src.map(x => `<button class="chip s" data-ref="${x}" type="button">${x}</button>`).join(' ')}${sealedOut ? `<br><span class="small">Not formulable before ${h.from}</span>` : ''}</td><td><div class="axg">${h.ax.map((v, i) => `<span${i === S.hsort ? ' style="color:var(--ink);font-weight:500"' : ''}>${AXES[i]}</span><span class="ax" aria-label="${v} of 4">${[1, 2, 3, 4].map(k => `<i class="${k <= v ? 'on' : ''}"></i>`).join('')}</span><span class="why">${esc(h.why[i])}</span>`).join('')}</div></td><td>${esc(h.pred)}<br><span class="small muted">Falsified if: ${esc(h.fals)}</span></td><td>${modelTxt(h)}</td><td>${sp ? `<span class="mono small">${sp.h}</span><br><span class="small muted">${esc(sp.at)}</span>` : `<button class="btn sm" data-seal="${h.id}" type="button">Seal</button>`}</td></tr>`;
  }).join('') + '</tbody>';
  if (hl) { const el = $('#hyp-' + hl); if (el) el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); }
}

// ---------- history ----------
function drawTimeline() {
  const svg = $('#tlSvg'), W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const nar = W < 600, m = { l: nar ? 10 : 120, r: 16, t: 26, b: 28 }, x0 = 2019.5, x1 = 2026.95, X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r);
  const lanes = [['Trials', ['rct', 'single', 'registry']], ['Mechanism', ['specimen', 'preprint', 'preclinical']], ['Consensus', ['consensus', 'explainer']]], lh = (H - m.t - m.b) / lanes.length;
  const when = { S1: 2024.42, S2: 2022.88, S3: 2025.68, S4: 2024.55, S5: 2020.54, S6: 2023.21, S7: 2025.37, S8: 2024.47, S9: 2026.4, S10: 2023.8, S11: 2024.2, S12: 2023.2, S13: 2023.25, S16: 2026.1, S20: 2019.62 };
  const pos = {}; let g = '';
  for (let y = 2020; y <= 2026; y++) g += `<line x1="${X(y)}" x2="${X(y)}" y1="${m.t - 6}" y2="${H - m.b}" stroke="var(--line)"/><text x="${X(y)}" y="${H - 8}" text-anchor="middle" style="fill:var(--mute)">${nar && y % 2 ? '' : y}</text>`;
  lanes.forEach(([name, types], li) => { const yc = m.t + li * lh + lh / 2; if (!nar) g += `<text x="8" y="${yc + 4}" style="fill:var(--mute)">${name}</text>`; else g += `<text x="${m.l}" y="${m.t + li * lh + 12}" style="fill:var(--mute)">${name}</text>`;
    const items = SOURCES.filter(s => types.includes(s.etype) && when[s.id]).sort((a, b) => when[a.id] - when[b.id]); items.forEach((s, k) => { pos[s.id] = { x: X(when[s.id]), y: yc + [-10, 13, -28, 31][k % 4] * (lh > 90 ? 1 : 0.6) }; }); });
  const pc = SOURCES.find(s => s.id === 'S2'); g += `<rect x="${X(pc.enroll[0])}" y="${pos.S2.y - 22}" width="${X(pc.enroll[1]) - X(pc.enroll[0])}" height="8" rx="2" fill="var(--csf)" opacity=".6"/><text x="${X(pc.enroll[0])}" y="${pos.S2.y - 27}" style="fill:var(--mute)">pCSI enrollment</text>`;
  for (const [a, b, t] of EDGES) if (pos[a] && pos[b]) { const A = pos[a], B = pos[b], mx = (A.x + B.x) / 2, my = Math.min(A.y, B.y) - 34; g += `<path d="M${B.x} ${B.y}Q${mx} ${my} ${A.x} ${A.y}" fill="none" stroke="${t === 'same_cohort_as' ? 'var(--gad)' : 'var(--mute)'}" stroke-dasharray="${t === 'same_cohort_as' ? '' : '4 3'}" stroke-width="1.5"/>`; }
  const cx = X(Math.min(S.cutoff + 1, x1)); g += `<rect x="${cx}" y="${m.t - 6}" width="${Math.max(0, X(x1) - cx)}" height="${H - m.t - m.b + 6}" fill="var(--ink)" opacity=".06"/><line x1="${cx}" x2="${cx}" y1="${m.t - 10}" y2="${H - m.b}" stroke="var(--gold)" stroke-width="2"/><text x="${Math.min(cx + 4, W - 70)}" y="${m.t - 12}" style="fill:var(--gold)">${S.cutoff < 2026 ? 'cutoff ' + S.cutoff : ''}</text>`;
  for (const s of SOURCES) { const p = pos[s.id]; if (!p) continue; const op = visible(s) ? 1 : 0.35; g += `<g opacity="${op}" style="cursor:pointer" data-ref="${s.id}"><circle cx="${p.x}" cy="${p.y}" r="7" fill="${s.etype === 'registry' || s.etype === 'preprint' ? 'var(--panel)' : 'var(--ink)'}" stroke="var(--ink)" stroke-width="2"/><text x="${p.x > W - 150 ? p.x - 10 : p.x + 10}" y="${p.y + 4}" text-anchor="${p.x > W - 150 ? 'end' : 'start'}">${nar ? s.id : s.id + ' ' + esc(s.short)}</text></g>`; }
  svg.innerHTML = g;
}
function renderFails() { $('#failTbl').innerHTML = '<thead><tr><th>Setting</th><th>Explanation</th><th>Status</th><th>Source</th><th>Avoid inferring</th></tr></thead><tbody>' + FAILS.map(f => `<tr><td>${esc(f.set)}</td><td>${esc(f.exp)}</td><td><span class="pill ${f.stat === 'confirmed' ? 'ok' : f.stat === 'assistant' ? 'warn' : ''}">${f.stat === 'assistant' ? 'introduced by assistant' : f.stat === 'investigator' ? 'suggested by investigators' : 'confirmed'}</span></td><td>${f.src.split(' ').filter(x => /^[SH]\d/.test(x)).map(x => `<button class="chip ${x[0] === 'H' ? 'h' : 's'}" data-ref="${x}" type="button">${x}</button>`).join(' ') || esc(f.src)}</td><td>${esc(f.avoid)}</td></tr>`).join('') + '</tbody>'; }

// ---------- coverage ----------
function renderCoverage() {
  $('#covTbl').innerHTML = '<thead><tr><th>Collection</th><th>Status</th><th>Years</th><th>Detail</th><th>Language</th></tr></thead><tbody>' + COVERAGE.map(r => `<tr><td>${esc(r[0])}</td><td><span class="pill ${/Failed|Not/.test(r[1]) ? 'bad' : /Partial|Metadata/.test(r[1]) ? 'warn' : 'ok'}">${esc(r[1])}</span></td><td>${esc(r[2])}</td><td class="small">${esc(r[3])}</td><td>${esc(r[4])}</td></tr>`).join('') + `<tr><td>Last sync</td><td colspan="4" class="small">2026-12-09 · ${SOURCES.length} records · ${SOURCES.filter(s => /unverified|not extracted|partial/.test(s.status)).length} with extraction gaps · literature clock ${S.cutoff}: ${SOURCES.filter(visible).length} visible</td></tr></tbody>`;
  const ck = S.checks || [], pass = ck.filter(c => c[1] === true).length;
  const G = [['Evidence vertical slice', SOURCES.length + ' of 12 to 20 sources; ' + SOURCES.filter(s => /unverified|not extracted|partial/.test(s.status)).length + ' extraction gaps flagged', 'progress'], ['Executable baseline', pass + ' of ' + ck.filter(c => c[1] != null).length + ' automated checks pass; synthetic ambiguity reported', ck.length && ck.every(c => c[1] !== false) ? 'pass' : 'progress'], ['Real-study benchmark', 'One reproduction claim (S1 CSF ratio). No independent holdout yet', 'progress'], ['Interactive investigation', 'Question to source to simulation to export works; clean-environment replay needs the export', 'progress'], ['Historical discovery', 'Adjacent disciplines, OCR and dated snapshots not built', 'todo'], ['Research validation', 'Needs independent data and a prospectively sealed prediction', 'todo']];
  $('#gates').innerHTML = G.map((g, i) => `<div class="gate"><span class="mono">${i + 1}</span><span><b>${g[0]}</b><br><span class="small muted">${esc(g[1])}</span></span><span class="pill ${g[2] === 'pass' ? 'ok' : g[2] === 'todo' ? '' : 'warn'}">${g[2] === 'pass' ? 'release' : g[2] === 'todo' ? 'not started' : 'in progress'}</span></div>`).join('');
  $('#parTbl').innerHTML = '<thead><tr><th>Parameter</th><th class="n">Value</th><th>Units</th><th>Provenance</th><th>Compartment</th><th>Range</th><th>Definition</th></tr></thead><tbody>' + Object.entries(PARAMS).map(([k, v]) => { const val = S.base && k in S.base ? S.base[k] : v[0]; return `<tr><td class="mono">${k}</td><td class="n">${fmt(val)}</td><td class="mono">${esc(v[1])}</td><td>${esc(v[2])}</td><td>${esc(v[4])}</td><td class="small">${esc(v[5])}</td><td class="small">${esc(v[3])}</td></tr>`; }).join('') + '</tbody>';
}

// ---------- cell inspector ----------
function cohort() {
  const mk = S.focus, C = S.curves[mk]; if (!C) return null; const p = C.p, k = dayIdx(C.s, S.obsDay), fr = C.s.fr[k], cc = C.s.cc[k], cn = C.s.cn[k], nd = C.s.nd[k], L = 1 - nd / p.K;
  const r = rng(77 + S.obsDay), mkc = (comp, i) => { const res = r() < fr, het = Math.exp(0.25 * r.n()), base = comp === 'csf' ? p.sig : p.sig * p.sigd, s = base * (res ? p.sigR : 1) * het, C0 = comp === 'csf' ? cc : cn, kr = kill(p, C0, s), net = comp === 'csf' ? p.gf - kr - p.att : p.gd * L - kr - p.shed; return { comp, i, res, het, s, C: C0, kr, net, lcn: comp === 'csf' ? r() < 0.8 : null }; };
  return { mk, p, k, fr, A: Array.from({ length: 96 }, (_, i) => mkc('csf', i)), B: Array.from({ length: 96 }, (_, i) => mkc('dep', i)), cy: C.cy[k], di: C.di[k] };
}
function drawCohort() {
  const co = cohort(); if (!co) return; S.co = co;
  const draw = (svg, arr) => { const W = svg.clientWidth, H = svg.clientHeight; if (!W) return; const n = 12, cs = Math.min(W / n, H / 8), r0 = cs * 0.38; svg.innerHTML = arr.map((c, i) => { const x = (i % n + 0.5) * cs + (W - n * cs) / 2, y = (Math.floor(i / n) + 0.5) * cs + (H - 8 * cs) / 2, a = Math.min(1, Math.abs(c.net) / 0.25); const fill = c.net > 0 ? `color-mix(in srgb,var(--gad) ${(35 + 65 * a).toFixed(0)}%,var(--panel))` : `color-mix(in srgb,var(--csf) ${(35 + 65 * a).toFixed(0)}%,var(--panel))`; const sel = S.selCell && S.selCell.comp === c.comp && S.selCell.i === c.i; return `<circle data-cell="${c.comp}:${c.i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r0.toFixed(1)}" style="fill:${fill}" stroke="${c.res ? 'var(--gold)' : sel ? 'var(--ink)' : 'none'}" stroke-width="${c.res ? 3 : 2}"><title>${c.net > 0 ? 'growing' : 'shrinking'}${c.res ? ', resistant' : ''}</title></circle>`; }).join(''); };
  draw($('#cohA'), co.A); draw($('#cohB'), co.B);
  const gA = co.A.filter(c => c.net > 0).length, gB = co.B.filter(c => c.net > 0).length;
  $('#cohKey').innerHTML = `Day ${S.obsDay}, focus model ${co.mk}. Magenta cells have positive net growth, cyan cells are shrinking; a gold ring marks a resistant cell. Floating: ${gA} of 96 growing; attached: ${gB} of 96 growing. Proportions, not counts: the model holds ${fmt(co.cy)} cells/mL in CSF and a ${fmt(co.di, 1)} mm deposit. Cell-to-cell spread in sensitivity (25%) is assumed.`;
  if (!S.selCell) S.selCell = co.B[0]; else S.selCell = (S.selCell.comp === 'csf' ? co.A : co.B)[S.selCell.i];
  drawCell();
}
function drawCell() {
  const c = S.selCell, co = S.co; if (!c || !co) return; const svg = $('#cellPic'), W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.36, nRec = Math.max(3, Math.round(10 * Math.min(1.5, c.s))); let g = '';
  g += `<ellipse cx="${cx + 6}" cy="${cy + R + 8}" rx="${R * 0.9}" ry="8" fill="var(--ink)" opacity=".08"/>`;
  g += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${c.net > 0 ? 'color-mix(in srgb,var(--gad) 22%,var(--panel))' : 'color-mix(in srgb,var(--csf) 22%,var(--panel))'}" stroke="${c.net > 0 ? 'var(--gad)' : 'var(--csf)'}" stroke-width="3"/>`;
  g += `<ellipse cx="${cx - R * 0.15}" cy="${cy - R * 0.05}" rx="${R * 0.42}" ry="${R * 0.34}" fill="var(--panel2)" stroke="var(--mute)"/><circle cx="${cx - R * 0.25}" cy="${cy - R * 0.1}" r="${R * 0.08}" fill="var(--mute)"/>`;
  for (let i = 0; i < nRec; i++) { const a = i / nRec * Math.PI * 2 - Math.PI / 2, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R, ox = Math.cos(a) * 12, oy = Math.sin(a) * 12; g += `<path d="M${x} ${y}L${x + ox} ${y + oy}M${x + ox} ${y + oy}l${-oy * 0.35} ${ox * 0.35}M${x + ox} ${y + oy}l${oy * 0.35} ${-ox * 0.35}" stroke="var(--ink)" stroke-width="2" fill="none"/>`; }
  const ironN = c.lcn === null ? 4 : c.lcn ? 6 : 0;
  for (let i = 0; i < ironN; i++) { const a = 0.6 + i * 0.42, x = cx + Math.cos(a) * R * 0.62, y = cy + Math.sin(a) * R * 0.62; g += `<circle cx="${x}" cy="${y}" r="5" fill="${c.lcn === null ? 'none' : 'var(--gold)'}" stroke="var(--gold)" stroke-dasharray="${c.lcn === null ? '2 2' : ''}"/>`; }
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, rr = R + 26 + (i % 3) * 6, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr, o = Math.min(1, c.C * 1000 / 3); g += `<circle cx="${x}" cy="${y}" r="2.5" fill="var(--csf)" opacity="${(0.15 + 0.85 * o).toFixed(2)}"/>`; }
  svg.innerHTML = g;
  const rows = [['Compartment', c.comp === 'csf' ? 'CSF, floating' : 'Deposit, attached', 'scenario FS-01'], ['Local drug level', fmt(c.C * 1000) + ' ng/mL', c.comp === 'csf' ? 'model, CSF fitted to FS-CC samples' : 'model only, never measured'], ['Sensitivity multiplier', fmt(c.s), c.comp === 'csf' ? 'fitted σ × assumed spread' : 'fitted σ × σd (' + co.mk + ') × assumed spread'], ['Kill rate', fmt(c.kr, 3) + ' /day', 'derived'], ['Net growth', fmt(c.net, 3) + ' /day', 'derived'], ['Resistant subclone', c.res ? 'yes' : 'no', co.mk === 'M4' ? 'fitted fraction ' + fmt(co.fr) : 'fraction 0 in ' + co.mk], ['LCN2 iron program', c.lcn === null ? 'unmeasured' : c.lcn ? 'high' : 'low', c.lcn === null ? 'no deposit specimen; S5 sampled CSF only' : 'assumed 80% high, informed qualitatively by S5']];
  $('#cellInfo').innerHTML = `<table><thead><tr><th>Feature</th><th>Value</th><th>Basis</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td style="white-space:nowrap">${esc(r[1])}</td><td class="small muted">${esc(r[2])}</td></tr>`).join('')}</tbody></table>`;
}

// ---------- atlas (Three.js) ----------
const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
const cssCol = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
const A = { ok: false };
function obsBefore(type, d) { const l = S.obs.filter(o => o.type === type && o.t <= d + 1e-9); return l[l.length - 1]; }
function depDiameter() { if (S.depSrc === 'meas') { const o = obsBefore('mri', S.obsDay); return { v: o.y, note: S.obsDay > 56 ? 'No scan after day 56; showing day 56' : 'Scan day ' + o.t + ', ' + o.id } } const C = S.curves[S.focus]; return C ? { v: C.di[dayIdx(C.s, S.obsDay)], note: 'Simulated, ' + S.focus } : { v: 6, note: '' }; }
function csfDensity() { if (S.depSrc === 'meas') { const o = obsBefore('cyto', S.obsDay); return { v: o.y, note: o.id } } const C = S.curves[S.focus]; return C ? { v: C.cy[dayIdx(C.s, S.obsDay)], note: S.focus } : { v: 100 }; }
function initAtlas() {
  const box = $('#atlasFig'); if (!window.THREE) { box.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:40% 10% auto;text-align:center" class="muted">The 3D atlas needs WebGL and the Three.js library, which did not load.</p>'); return; }
  const T = THREE; let renderer; const canvas = document.createElement('canvas'); box.prepend(canvas);
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { canvas.remove(); box.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:40% 10% auto;text-align:center" class="muted">WebGL is unavailable in this browser.</p>'); return; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 200), root = new T.Group(); scene.add(root);
  scene.add(new T.HemisphereLight(0xffffff, 0x334455, 0.85)); const dl = new T.DirectionalLight(0xffffff, 0.75); dl.position.set(4, 6, 5); scene.add(dl); const rl = new T.DirectionalLight(0xffffff, 0.35); rl.position.set(-5, 2, -6); scene.add(rl);
  const pts = [[0, 2.55, 0.05], [0, 2.1, 0.2], [0, 1.6, 0.22], [0, 1.15, 0.1], [0, 0.6, -0.14], [0, 0.0, -0.26], [0, -0.6, -0.2], [0, -1.1, -0.02], [0, -1.6, 0.16], [0, -2.1, 0.2], [0, -2.6, 0.05], [0, -3.0, -0.22], [0, -3.3, -0.48]].map(p => new T.Vector3(...p));
  const curve = new T.CatmullRomCurve3(pts), LUT = []; for (let i = 0; i <= 400; i++) LUT.push(curve.getPointAt(i / 400));
  const at = u => { const f = Math.max(0, Math.min(1, u)) * 400, i = Math.min(399, Math.floor(f)), t = f - i; return LUT[i].clone().lerp(LUT[i + 1], t); };
  const sub = (c, a, b) => new T.CatmullRomCurve3(Array.from({ length: 30 }, (_, i) => c.getPointAt(a + (b - a) * i / 29)));
  const mats = {}, M = (k, o) => (mats[k] = new T.MeshStandardMaterial(Object.assign({ roughness: 0.6, metalness: 0.05 }, o)));
  let mt0; const pick = [], add = (mesh, region, layer) => { mesh.userData = { region, layer }; root.add(mesh); pick.push(mesh); return mesh; };
  // brain
  const bg = new T.SphereGeometry(0.72, 120, 90), pa = bg.attributes.position, v = new T.Vector3();
  for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const n = v.clone().normalize(); let r = 1 + 0.035 * Math.sin(9 * n.x + 1.3) * Math.sin(10 * n.y + 0.7) * Math.sin(8 * n.z + 2.1) + 0.018 * Math.sin(23 * n.x + 19 * n.z) * Math.cos(17 * n.y); if (Math.abs(n.x) < 0.07 && n.y > -0.3) r -= 0.07 * (1 - Math.abs(n.x) / 0.07); v.copy(n.multiplyScalar(0.72 * r)); pa.setXYZ(i, v.x, v.y, v.z); }
  bg.computeVertexNormals();
  const brain = add(new T.Mesh(bg, M('brain', { color: 0xcdb9b2, transparent: true, opacity: 0.42, depthWrite: false })), 'brain', 'anat'); brain.scale.set(0.95, 0.8, 1.2); brain.position.set(0, 3.3, 0.05);
  const sas = add(new T.Mesh(bg, M('sas', { transparent: true, opacity: 0.08, depthWrite: false, side: T.DoubleSide })), 'sas', 'csf'); sas.scale.set(1.01, 0.86, 1.27); sas.position.copy(brain.position);
  const cg = new T.SphereGeometry(1, 64, 48), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) { v.fromBufferAttribute(cp, i); const s = 1 + 0.05 * Math.sin(38 * v.y); cp.setXYZ(i, v.x * s, v.y, v.z * s); } cg.computeVertexNormals();
  const cereb = add(new T.Mesh(cg, M('cereb', { color: 0xc4ada6, transparent: true, opacity: 0.6, depthWrite: false })), 'cereb', 'anat'); cereb.scale.set(0.42, 0.24, 0.3); cereb.position.set(0, 2.82, -0.42);
  const stem = add(new T.Mesh(new T.CylinderGeometry(0.11, 0.08, 0.6, 24), M('stem', { color: 0xc8b2aa })), 'cord', 'anat'); stem.position.set(0, 2.85, -0.05); stem.rotation.x = 0.25;
  const vm = M('vent', { transparent: true, opacity: 0.6, depthWrite: false }); const eg = new T.SphereGeometry(1, 32, 24);
  for (const sx of [-1, 1]) { const ve = add(new T.Mesh(eg, vm), 'vent', 'csf'); ve.scale.set(0.06, 0.06, 0.26); ve.position.set(sx * 0.1, 3.35, 0.06); ve.rotation.x = -0.25; }
  const v4 = add(new T.Mesh(eg, vm), 'vent', 'csf'); v4.scale.set(0.06, 0.05, 0.05); v4.position.set(0, 2.9, -0.25);
  // cord, sac, cauda
  add(new T.Mesh(new T.TubeGeometry(sub(curve, 0.0, 0.668), 120, 0.065, 16), M('cord', { color: 0xe7ddd2 })), 'cord', 'anat');
  const sacGeoT = new T.TubeGeometry(sub(curve, 0.0, 0.885), 160, 0.17, 24), sacCol = new Float32Array(sacGeoT.attributes.position.count * 3).fill(1); sacGeoT.setAttribute('color', new T.BufferAttribute(sacCol, 3));
  const sacMesh = add(new T.Mesh(sacGeoT, M('sac', { transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide })), 'sac', 'csf');
  const cauda = new T.Group(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.05; const g2 = new T.BufferGeometry().setFromPoints(Array.from({ length: 24 }, (_, k) => { const u = 0.665 + k / 23 * 0.21; return at(u).add(new T.Vector3(ox * (1 + k / 10), 0, oz * (1 + k / 12))); })); cauda.add(new T.Line(g2, new T.LineBasicMaterial({ color: 0xe7ddd2 }))); } cauda.userData = { layer: 'anat' }; root.add(cauda);
  const caudaHit = add(new T.Mesh(new T.TubeGeometry(sub(curve, 0.67, 0.88), 40, 0.09, 8), new T.MeshBasicMaterial({ visible: false })), 'cauda', 'anat');
  // vertebrae
  const NV = 24, up = new T.Vector3(0, 1, 0), mt = new T.Matrix4(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1);
  const bodies = new T.InstancedMesh(new T.CylinderGeometry(0.19, 0.19, 0.15, 24), M('bone', { color: 0xd8d0c2, roughness: 0.85 }), NV + 1), rings = new T.InstancedMesh(new T.TorusGeometry(0.22, 0.035, 10, 28), mats.bone, NV), spines = new T.InstancedMesh(new T.BoxGeometry(0.05, 0.08, 0.3), mats.bone, NV);
  const lvl = []; for (let i = 0; i < NV; i++) { const u = 0.04 + i * (0.76 / 23); const p = at(u), tg = curve.getTangentAt(u).negate(); q.setFromUnitVectors(up, tg); lvl.push(u);
    mt.compose(p.clone().add(new T.Vector3(0, 0, 0.42 - 0.02 * Math.min(i, 7))), q, one); bodies.setMatrixAt(i, mt);
    const qr = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), tg); mt.compose(p, qr, one); rings.setMatrixAt(i, mt);
    mt.compose(p.clone().add(new T.Vector3(0, -0.04, -0.36)), q, one); spines.setMatrixAt(i, mt); }
  const sp = at(0.9); mt.compose(sp.clone().add(new T.Vector3(0, 0, 0.15)), new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), 0.9), new T.Vector3(1.4, 2.6, 1)); bodies.setMatrixAt(NV, mt);
  for (const im of [bodies, rings, spines]) { im.instanceMatrix.needsUpdate = true; add(im, 'spine', 'anat'); }
  // deposits
  const uDep = 0.655, depBase = at(uDep).add(new T.Vector3(0.05, 0, -0.07));
  const dep = add(new T.Mesh(new T.SphereGeometry(1, 40, 30), M('dep', { emissiveIntensity: 0.7, roughness: 0.4 })), 'dep', 'dep'); dep.position.copy(depBase);
  const small = []; [[0.18, 2.78, -0.62], [-0.2, 2.8, -0.6], [0.05, 2.7, -0.66], [0.3, 2.86, -0.5]].forEach(p => { const s = add(new T.Mesh(new T.SphereGeometry(0.025, 12, 10), mats.dep), 'cereb', 'dep'); s.position.set(...p); small.push(s); });
  const spDep = new T.InstancedMesh(new T.SphereGeometry(1, 14, 10), mats.dep, SP_N); spDep.userData = { layer: 'dep', region: 'spdep' }; root.add(spDep);
  const nodePos = []; for (let i = 0; i < SP_N; i++) { let p; if (i <= 5) p = new T.Vector3(0.14, 3.36, -0.16 + i * 0.07); else if (i <= 7) p = i === 6 ? new T.Vector3(0, 3.15, -0.05) : new T.Vector3(0, 2.92, -0.28); else if (i <= 15) { const a = (i - 8) / 8 * Math.PI * 2; p = new T.Vector3(Math.cos(a) * 0.22, 2.74, -0.08 + Math.sin(a) * 0.22); } else if (i <= 21) { const a = (i - 18.5) * 0.32; p = new T.Vector3(Math.sin(a) * 0.5, 3.88 - Math.abs(a) * 0.12, 0.05 + Math.cos(a) * 0.1); } else { const u = (i - 22) / 37 * 0.88; p = at(u).add(new T.Vector3(u > 0.67 ? 0.09 : 0.055, 0, -0.06)); } nodePos.push(p); }
  // sampling
  const lpU = (lvl[21] + lvl[22]) / 2, lpP = at(lpU), needle = add(new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.9, 10), M('samp', { roughness: 0.3, metalness: 0.6 })), 'lp', 'samp'); needle.position.copy(lpP.clone().add(new T.Vector3(0, 0.05, -0.62))); needle.rotation.x = Math.PI / 2 - 0.12;
  const vad = add(new T.Mesh(new T.SphereGeometry(0.075, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), mats.samp), 'vad', 'samp'); vad.position.set(0.3, 3.86, 0.42); vad.rotation.x = 0.5;
  const cath = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0.3, 3.86, 0.42), new T.Vector3(0.18, 3.6, 0.3), new T.Vector3(0.1, 3.36, 0.14)]), new T.LineBasicMaterial({})); cath.userData = { layer: 'samp' }; root.add(cath); mats.cath = cath.material;
  // free-floating cells
  const NC = 420, cpos = new Float32Array(NC * 3), cst = Array.from({ length: NC }, (_, i) => ({ u: Math.random() * 0.86 + 0.01, a: Math.random() * 6.283, r: 0.03 + Math.random() * 0.11, sp: 0.004 + Math.random() * 0.01, ph: Math.random() * 6.28 }));
  const cgeo = new T.BufferGeometry(); cgeo.setAttribute('position', new T.BufferAttribute(cpos, 3)); const cells = new T.Points(cgeo, new T.PointsMaterial({ size: 0.045, transparent: true, opacity: 0.95 })); cells.userData = { layer: 'cells' }; root.add(cells); mats.cells = cells.material;
  // colours
  const recolor = () => { const c = x => new T.Color(cssCol(x)); mats.sas.color = c('--csf'); mats.vent.color = c('--csf'); if (!mats.sac.vertexColors) mats.sac.color = c('--csf'); mats.dep.color = c('--gad'); mats.dep.emissive = c('--gad'); mats.samp.color = c('--gold'); mats.cath.color = c('--gold'); mats.cells.color = c('--gad'); highlight(); };
  const highlight = () => { const gold = new T.Color(cssCol('--gold')); for (const m of pick) { const mat = m.material; if (!mat || !mat.emissive || mat === mats.dep) continue; mat.emissive.set(0x000000); } for (const m of pick) if (m.userData.region === S.region && m.material.emissive && m.material !== mats.dep) { m.material.emissive.copy(gold).multiplyScalar(0.35); } };
  // labels
  const LB = [['Brain', 'brain', () => new T.Vector3(-0.62, 3.75, 0.2), ''], ['Ventricles', 'vent', () => new T.Vector3(0.1, 3.38, 0.08), 'c'], ['Spinal cord', 'cord', () => at(0.3).add(new T.Vector3(0.08, 0, 0)), ''], ['Lumbar CSF', 'sac', () => at(0.8).add(new T.Vector3(0.18, 0, 0)), 'c'], ['Deposit, FS-01', 'dep', () => dep.position.clone(), 'g'], ['Lumbar puncture', 'lp', () => needle.position.clone().add(new T.Vector3(0, 0, -0.42)), 'y'], ['Ventricular access', 'vad', () => vad.position.clone(), 'y']];
  $('#atLabels').innerHTML = LB.map((l, i) => `<span class="lbl ${l[3]}" id="lb${i}">${l[0]}</span>`).join('');
  // camera
  const cs = { th: -0.55, ph: 1.42, r: 14.5, tg: new T.Vector3(0, 0.62, 0) }, goal = { th: cs.th, ph: cs.ph, r: cs.r, tg: cs.tg.clone() }; let auto = !reduce, last = performance.now();
  const setCam = () => { cam.position.set(cs.tg.x + cs.r * Math.sin(cs.ph) * Math.sin(cs.th), cs.tg.y + cs.r * Math.cos(cs.ph), cs.tg.z + cs.r * Math.sin(cs.ph) * Math.cos(cs.th)); cam.lookAt(cs.tg); };
  const ptrs = new Map(); let downAt = null, pinch0 = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; auto = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } });
  canvas.addEventListener('pointermove', e => { if (!ptrs.has(e.pointerId)) return; const pr = ptrs.get(e.pointerId); if (ptrs.size === 1) { goal.th -= (e.clientX - pr.x) * 0.008; goal.ph = Math.max(0.2, Math.min(2.9, goal.ph - (e.clientY - pr.y) * 0.006)); } ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) goal.r = Math.max(2.5, Math.min(26, goal.r * pinch0 / d)); pinch0 = d; } });
  const up2 = e => { const wasTap = downAt && ptrs.size === 1 && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (wasTap) pickAt(e); downAt = null; };
  canvas.addEventListener('pointerup', up2); canvas.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch0 = 0; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); auto = false; goal.r = Math.max(2.5, Math.min(26, goal.r * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
  canvas.addEventListener('dblclick', () => Object.assign(goal, { th: -0.55, ph: 1.42, r: 14.5, tg: new T.Vector3(0, 0.62, 0) }));
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  const pickAt = e => { const b = canvas.getBoundingClientRect(); ndc.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); ray.setFromCamera(ndc, cam); const hits = ray.intersectObjects(pick.filter(m => m.visible), false); const pri = ['dep', 'lp', 'vad', 'vent', 'cereb', 'cauda', 'cord', 'sac', 'spine', 'sas', 'brain']; hits.sort((a, b) => pri.indexOf(a.object.userData.region) - pri.indexOf(b.object.userData.region) || a.distance - b.distance); if (hits[0]) selectRegion(hits[0].object.userData.region); };
  $$('[data-cam]').forEach(b => b.addEventListener('click', () => { auto = false; const k = b.dataset.cam; if (k === 'side') Object.assign(goal, { th: Math.PI / 2, ph: 1.5, r: 14.5, tg: new T.Vector3(0, 0.62, 0) }); if (k === 'back') Object.assign(goal, { th: Math.PI, ph: 1.5, r: 14.5, tg: new T.Vector3(0, 0.62, 0) }); if (k === 'dep') Object.assign(goal, { th: -2.4, ph: 1.4, r: 3.2, tg: dep.position.clone() }); }));
  // resize, visibility, loop
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(box);
  let inView = true; const io = new IntersectionObserver(es => { inView = es[0].isIntersecting; }); io.observe(box);
  const tmp = new T.Vector3();
  const frame = now => {
    requestAnimationFrame(frame); if (!inView || S.view !== 'atlas') return; const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (auto) goal.th += dt * 0.12;
    const k = reduce ? 1 : Math.min(1, dt * 7); cs.th += (goal.th - cs.th) * k; cs.ph += (goal.ph - cs.ph) * k; cs.r += (goal.r - cs.r) * k; cs.tg.lerp(goal.tg, k); setCam();
    if (!reduce) mats.dep.emissiveIntensity = 0.55 + 0.25 * Math.sin(now / 420);
    const n = A.cellCount | 0; for (let i = 0; i < n; i++) { const c = cst[i]; if (!reduce) { c.u += dt * c.sp * (0.4 + Math.sin(now / 700 + c.ph)); if (c.u > 0.875) c.u = 0.01; if (c.u < 0.01) c.u = 0.87; c.a += dt * 0.3; } const p = at(c.u); cpos[i * 3] = p.x + Math.cos(c.a) * c.r; cpos[i * 3 + 1] = p.y; cpos[i * 3 + 2] = p.z + Math.sin(c.a) * c.r; }
    cgeo.attributes.position.needsUpdate = true; cgeo.setDrawRange(0, n);
    renderer.render(scene, cam);
    const w = box.clientWidth, h = box.clientHeight, narrow = w < 520;
    LB.forEach((l, i) => { const el = $('#lb' + i); const show = S.layers.lab && (!narrow || ['dep', 'lp', 'vad', 'brain'].includes(l[1])) && root.children.some(m => m.userData.region === l[1] && m.visible); if (!show) { el.style.display = 'none'; return; } tmp.copy(l[2]()).project(cam); if (tmp.z > 1) { el.style.display = 'none'; return; } el.style.display = ''; el.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(0)}px,${((1 - tmp.y) / 2 * h).toFixed(0)}px) translate(-50%,-130%)`; });
  };
  A.ok = true; A.recolor = recolor; A.highlight = highlight; A.root = root;
  const ident = new T.Quaternion(), sc = new T.Vector3(), cB = new T.Color();
  const spUpdate = () => { const R = SP.res, d = Math.min(SP.day, R.days.length - 1), s = R.days[d];
    for (let i = 0; i < SP_N; i++) { const r = spRad(s.B[i]) * 0.0086 * 3, k = r < 0.004 ? 0 : r; sc.set(k, k, k); mt.compose(nodePos[i], ident, sc); spDep.setMatrixAt(i, mt); } spDep.instanceMatrix.needsUpdate = true;
    const base = new T.Color(cssCol('--csf')), sp0 = SP_SP0, nsp = SP_N - SP_SP0; let cr = 0; for (let i = 0; i < SP_SP0; i++) cr += s.C[i]; cr /= SP_SP0;
    if (!mats.sac.vertexColors) { mats.sac.vertexColors = true; mats.sac.needsUpdate = true; } mats.sac.color.set(0xffffff); mats.sac.opacity = 0.32;
    const per = 25; for (let v = 0; v < sacCol.length / 3; v++) { const ti = Math.floor(v / per), node = Math.min(SP_N - 1, sp0 + Math.round(ti / 160 * (nsp - 1))), lv = Math.min(1, Math.log10(1 + s.C[node]) / 1.3); cB.copy(base).multiplyScalar(0.18 + 0.82 * lv); sacCol[v * 3] = cB.r; sacCol[v * 3 + 1] = cB.g; sacCol[v * 3 + 2] = cB.b; } sacGeoT.attributes.color.needsUpdate = true;
    const lc = Math.min(1, Math.log10(1 + cr) / 1.3); mats.sas.opacity = 0.06 + 0.3 * lc; mats.vent.emissive = base.clone().multiplyScalar(0.8 * lc);
    let fr = 0; for (let i = 0; i < SP_N; i++) fr += s.F[i]; A.cellCount = Math.min(NC, Math.round(45 * Math.log10(1 + fr / 150)));
    $('#atDay').textContent = 'Day ' + d; $('#atNote').textContent = 'Spread simulation: ' + (SP.cfg.regimen.map(x => AGENTS[x.agent].short).join(' + ') || 'no treatment'); };
  A.update = () => { for (const ch of root.children) if (ch.userData.layer) ch.visible = !!S.layers[ch.userData.layer];
    if (S.amode === 'spread' && SP.res) { dep.visible = false; small.forEach(m => m.visible = false); spUpdate(); return; }
    spDep.visible = false; if (mats.sac.vertexColors) { mats.sac.vertexColors = false; mats.sac.needsUpdate = true; mats.sac.color = new T.Color(cssCol('--csf')); mats.sac.opacity = 0.16; mats.sas.opacity = 0.08; mats.vent.emissive = new T.Color(0); }
    const d = depDiameter(), c = csfDensity(); const r = Math.max(0.02, d.v / 2 * 0.0086 * 3); dep.scale.setScalar(r); A.cellCount = Math.min(NC, Math.round(55 * Math.log10(1 + Math.max(0, c.v)))); $('#atDay').textContent = 'Day ' + S.obsDay; $('#atNote').textContent = 'FS-01, ' + (S.depSrc === 'meas' ? 'measured: ' : 'simulated: ') + fmt(d.v, 1) + ' mm deposit, ' + fmt(c.v) + ' cells/mL'; };
  recolor(); fit(); setCam(); A.update(); requestAnimationFrame(frame);
}
const LAYERS = [['anat', 'Anatomy'], ['csf', 'CSF spaces'], ['dep', 'Deposits'], ['cells', 'Free cells'], ['samp', 'Sampling'], ['lab', 'Labels']];
function renderLayers() { $('#atLayers').innerHTML = LAYERS.map(([k, l]) => `<label class="toggle"><input type="checkbox" data-layer="${k}" ${S.layers[k] ? 'checked' : ''}>${l}</label>`).join('') + `<button class="toggle" id="depSrc" type="button">${S.depSrc === 'meas' ? 'Showing measured' : 'Showing simulated'}</button>`; }
function selectRegion(k) { S.region = k; if (A.ok) A.highlight(); renderInspector(); }
function renderInspector() {
  const R = REGIONS[S.region], d = depDiameter(), c = csfDensity(); let extra = '';
  if (S.region === 'dep' && S.fit) { const C = S.curves[S.focus]; extra = `<dl><dt>Measured</dt><dd>${fmt(d.v, 1)} mm <span class="muted small">${esc(S.depSrc === 'meas' ? d.note : 'see toggle')}</span></dd><dt>${S.focus} at day ${S.obsDay}</dt><dd>${fmt(C.di[dayIdx(C.s, S.obsDay)], 1)} mm</dd><dt>Deposit drug level</dt><dd>${fmt(C.s.cn[dayIdx(C.s, S.obsDay)] * 1000)} ng/mL, never observed</dd></dl>`; }
  if ((S.region === 'sac' || S.region === 'lp') && S.fit) { const C = S.curves[S.focus], o = obsBefore('cyto', S.obsDay); extra = `<dl><dt>Last cytology</dt><dd>${o.cens ? 'below 1' : o.y} cells/mL <span class="muted small">${o.id}, day ${o.t}</span></dd><dt>${S.focus} at day ${S.obsDay}</dt><dd>${fmt(C.cy[dayIdx(C.s, S.obsDay)])} cells/mL</dd><dt>CSF drug level</dt><dd>${fmt(C.s.cc[dayIdx(C.s, S.obsDay)] * 1000)} ng/mL</dd></dl>`; }
  let spb = ''; if (S.amode === 'spread' && SP.res) { const d = Math.min(SP.day, SP.res.days.length - 1), s = SP.res.days[d]; let mi = 0; for (let i = 0; i < SP_N; i++) if (s.B[i] > s.B[mi]) mi = i; spb = `<div class="glowcard" style="border-color:var(--csf);margin:0 0 12px"><b>Spread simulation, day ${d}</b><br>${esc(SP.cfg.regimen.map(x => AGENTS[x.agent].short).join(' + ') || 'No treatment')} · ${esc(SP_PATTERNS[SP.cfg.pattern].name.toLowerCase())}<br>Largest deposit ${fmt(2 * spRad(s.B[mi]), 1)} mm, ${esc(spRegion(mi)[0].toLowerCase())}. Drug in CSF: ventricle ${fmt(s.C[2])}, cervical ${fmt(s.C[25])}, lumbar ${fmt(s.C[48])} × EC50.<br><button class="btn sm" data-view="spread" type="button">Open the simulator</button></div>`; }
  $('#atInsp').innerHTML = spb + `<h3>${esc(R.name)}</h3><span class="small muted">${esc(R.comp)}</span>${R.fict ? ' <span class="fict">FS-01</span>' : ''}<p class="small">${esc(R.text)}</p><dl><dt>Measured by</dt><dd>${esc(R.meas)}</dd><dt>Sources</dt><dd>${R.src.length ? R.src.map(x => `<button class="chip s" data-ref="${x}" type="button">${x}</button>`).join(' ') : '<span class="muted">none indexed</span>'}</dd></dl>${extra}<button class="btn sm pri" id="bGlow" type="button">Why does this region glow?</button><div id="glowOut"></div><div class="regions">${Object.keys(REGIONS).map(k => `<button class="chip${k === S.region ? ' h' : ''}" data-region="${k}" type="button">${esc(REGIONS[k].name.split(',')[0])}</button>`).join('')}</div>`;
}

// ---------- assistant ----------
const TOOLS = [
  { name: 'search_evidence', description: 'Search indexed published LMD evidence (not the fictional FS-01 scenario). Respects the literature cutoff. Returns records ranked by relevance then directness, plus a contrary-evidence pass.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    execute: a => { const r = searchEvidence(a.query || ''); return { cutoff: S.cutoff, results: r.open.slice(0, 6).map(x => ({ id: x.s.id, title: x.s.short, year: x.s.year, design: x.s.design, evidence: ETYPE[x.s.etype][0], status: x.s.status, key: x.s.obs.slice(0, 3).map(o => o[0] + ': ' + o[1] + (o[2] ? ' ' + o[2] : '')), limits: x.s.limits })), sealed_after_cutoff: r.sealed.map(x => x.s.id), contrary: r.contra.map(c => ({ claim: c.id, text: c.text, challenged_by: c.contra, note: c.note })) }; } },
  { name: 'trace_claim', description: 'Trace a source (S1 to S11), claim (C1 to C5), hypothesis (H1 to H7) or fictional observation (FS-...) backward through provenance, with gaps.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, execute: a => trace(String(a.id || '').trim()) },
  { name: 'compare_studies', description: 'Compare design, population, endpoints, study family and independence of two or more sources.', inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] },
    execute: a => { const L = (a.ids || []).map(id => SOURCES.find(s => s.id === id)).filter(Boolean); const fams = new Set(L.map(s => s.family)); return { compared: L.map(s => ({ id: s.id, design: s.design, population: s.lineage, species: s.species, year: s.year, family: s.family, sealed: !visible(s) })), independent: fams.size === L.length, warning: fams.size < L.length ? 'Some records share a study family and are not independent' : 'Different populations and designs: do not rank by cross-study outcomes' }; } },
  { name: 'propose_hypotheses', description: 'Return hypothesis ledger entries that could explain a pattern, each with rival, discriminating prediction, falsifier, provenance, evidence axes and current fit to FS-01.', inputSchema: { type: 'object', properties: { pattern: { type: 'string' } }, required: ['pattern'] },
    execute: a => HYPS.filter(h => h.from <= S.cutoff).map(h => ({ id: h.id, name: h.name, field: h.field, rival: h.rival, prediction: h.pred, falsifier: h.fals, provenance: h.prov, axes: Object.fromEntries(AXES.map((x, i) => [x, h.ax[i] + '/4'])), sources: h.src, model: h.model, fit: h.model && S.fit ? { delta_aic: +fitOf(h.model).daic.toFixed(2) } : null })) },
  { name: 'run_registered_model', description: 'Run the registered plasma/CSF/deposit model (' + MODEL_VERSION + '). mode fit_summary: fitted M0 to M4 on FS-01. mode scenario: register a run with config overrides (eps, sigd, f0, dose, shed, gd, sig) on a model and pin it as B. mode challenge: refit leaving out each burden observation. mode value_of_information: rank next measurements.', inputSchema: { type: 'object', properties: { mode: { type: 'string', enum: ['fit_summary', 'scenario', 'challenge', 'value_of_information'] }, model: { type: 'string', enum: MK }, config: { type: 'object' } }, required: ['mode'] },
    execute: async a => {
      if (a.mode === 'fit_summary') return { fictional: 'FS-01', fits: S.fit.fits.map(f => ({ model: f.model, name: MODELS[f.model].name, delta_aic: +f.daic.toFixed(2), weight: +f.w.toFixed(3), params: Object.fromEntries(Object.entries(f.vals).map(([k, v]) => [k, +v.toPrecision(3)])) })), ridge_cells_within_threshold: S.ridge ? S.ridge.inside : null, checks: (S.checks || []).map(c => c[0] + ': ' + (c[1] == null ? 'info' : c[1] ? 'pass' : 'fail')) };
      if (a.mode === 'scenario') { const mk = MK.includes(a.model) ? a.model : S.focus, cfg = Object.assign(fitCfg(mk), { dose: S.base.dose, shed: S.base.shed, gd: S.base.gd }); for (const [k, v] of Object.entries(a.config || {})) if (k in cfg && isFinite(+v)) { const sc = SCN.find(x => x[0] === k); cfg[k] = Math.max(sc[3], Math.min(sc[4], +v)); }
        const r = registerRun(mk, cfg, 'Assistant scenario on ' + mk), fr = S.runs.find(x => x.label.startsWith('Fit ' + mk + ',')); S.pinA = fr ? fr.id : S.pinA; S.pinB = r.id; renderRuns(); drawCmp(); const k56 = Math.min(56, r.cy.length - 1), kE = r.di.length - 1; return { run: r.id, model: mk, config: cfg, day56: { csf_cells_per_mL: +r.cy[k56].toPrecision(3), diameter_mm: +r.di[k56].toFixed(1) }, end: { day: r.horizon, csf_cells_per_mL: +r.cy[kE].toPrecision(3), diameter_mm: +r.di[kE].toFixed(1) }, compared_with: fr && fr.id }; }
      if (a.mode === 'challenge') { const rows = await challenge(); renderChal(); return { omissions: rows.map(r => ({ omitted: r.id, best: r.best, conclusion: r.survives ? 'survives' : 'changes', m1_m2_tie: r.tie })) }; }
      if (a.mode === 'value_of_information') { const out = {}; for (const pk of ['fit', 'uni', 'skep']) out[pk] = S.voi[pk].map(r => ({ id: r.id, name: r.c.name, bits: +r.gain.toFixed(2), cost: r.c.cost, feasibility: r.c.feas, burden: r.c.burden })); return { at_day: 84, priors: { fit: 'Akaike weights', uni: 'uniform', skep: 'exposure-skeptic' }, ranking: out }; }
      return { error: 'unknown mode' };
    } },
  { name: 'compare_runs', description: 'Compare two registered runs (ids like run-abc123), or the pinned pair if ids are omitted.', inputSchema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
    execute: a => { if (a.a) S.pinA = a.a; if (a.b) S.pinB = a.b; const A = S.runs.find(r => r.id === S.pinA), B = S.runs.find(r => r.id === S.pinB); renderRuns(); drawCmp(); if (!A || !B) return { error: 'need two registered runs', available: S.runs.slice(0, 8).map(r => r.id) }; const diff = [...new Set([...Object.keys(A.cfg), ...Object.keys(B.cfg)])].filter(k => Math.abs((A.cfg[k] ?? 0) - (B.cfg[k] ?? 0)) > 1e-12).map(k => ({ k, a: A.cfg[k], b: B.cfg[k] })); const e = r => r.di.length - 1; return { a: A.id, b: B.id, differing_assumptions: diff, end_diameter_mm: [+A.di[e(A)].toFixed(1), +B.di[e(B)].toFixed(1)], end_csf: [+A.cy[e(A)].toPrecision(3), +B.cy[e(B)].toPrecision(3)] }; } }
];
TOOLS.push({ name: 'simulate_spread', description: 'Run the spatial spread-and-treat simulator (' + SP_VERSION + '): disease seeding along the neuraxis, CSF drug transport, depth-limited penetration into deposits, radiation fields and resistant cells. Give a preset id (' + SP_PRESETS.map(p => p.id).join(', ') + ') or a custom regimen of agents (' + Object.keys(AGENTS).join(', ') + ') with start and stop days. Returns outcomes, counterfactual failure attribution and simulated fixes, and loads the scenario into the Spread view. Magnitudes are illustrative.', inputSchema: { type: 'object', properties: { preset: { type: 'string' }, pattern: { type: 'string', enum: Object.keys(SP_PATTERNS) }, obstruct: { type: 'string', enum: ['none', 'thoracic', 'foramen'] }, f0: { type: 'number' }, regimen: { type: 'array', items: { type: 'object', properties: { agent: { type: 'string' }, start: { type: 'number' }, stop: { type: 'number' } } } } } },
  execute: a => { let cfg = a.preset ? spPresetCfg(a.preset) : spPresetCfg('fs01'); if (a.regimen) cfg.regimen = a.regimen.filter(x => AGENTS[x.agent]).map(x => ({ agent: x.agent, start: Math.max(0, +x.start || 0), stop: Math.min(180, +x.stop || 180) })); if (a.pattern && SP_PATTERNS[a.pattern]) cfg.pattern = a.pattern; if (a.obstruct) cfg.obstruct = a.obstruct; if (a.f0 != null) cfg.f0 = Math.max(0, Math.min(0.5, +a.f0)); if (a.regimen || a.pattern || a.obstruct || a.f0 != null) cfg.preset = 'custom';
    SP.day = 0; SP.cfg = cfg; spSyncCtl(); const res = spSimulate(cfg), attr = spAttribute(res), fx = spFixes(res, attr); SP.res = res; SP.attr = attr; SP.fixes = fx; SP.gen++; spDrawAll(); spCause(); spFixCards(); spFinding();
    return { illustrative: true, regimen: cfg.regimen.map(x => AGENTS[x.agent].short + ' day ' + x.start + ' to ' + x.stop), disease: SP_PATTERNS[cfg.pattern].name, csf_flow: cfg.obstruct, progression_day: res.prog, deepest_log_reduction: +res.logRed.toFixed(2), lumbar_cytology_fold_change_day28: +(res.lumbar[28] / res.lumbar[0]).toPrecision(2), largest_deposit_mm: { day0: +res.maxd[0].toFixed(1), day28: +res.maxd[28].toFixed(1), end: +res.maxd[res.maxd.length - 1].toFixed(1) }, failure_attribution: attr.map(x => ({ limitation: SP_REASONS[x.k].name, burden_lower_log_if_removed: +x.dLog.toFixed(2), days_gained: x.dProg })), fixes: fx.slice(0, 5).map(x => ({ fix: x.f.name, status: x.f.status, sources: x.f.src, days_gained: x.dProg, burden_lower_log: +x.dEnd.toFixed(2) })) }; } });
const REF = /\[?\b(S20|S1[0-9]|S[1-9]|C[1-5]|H[1-7]|FS-[A-Z]+-\d{2}|run-[0-9a-f]{6})\b\]?/g;
function md(t) {
  const lines = esc(t).split('\n'); let h = '', inList = false;
  for (let ln of lines) { ln = ln.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(REF, (m, id) => `<button class="chip ${id[0] === 'H' ? 'h' : id.startsWith('FS') ? 'f' : 's'}" data-ref="${id}" type="button">${id}</button>`);
    if (/^\s*[-*] /.test(ln)) { if (!inList) { h += '<ul>'; inList = true; } h += '<li>' + ln.replace(/^\s*[-*] /, '') + '</li>'; } else { if (inList) { h += '</ul>'; inList = false; } if (ln.trim()) h += '<p>' + ln + '</p>'; } }
  return h + (inList ? '</ul>' : '');
}
function pushMsg(m) { S.msgs.push(m); const log = $('#log'), el = document.createElement('div'); m.el = el;
  if (m.role === 'tool') { el.innerHTML = `<details class="tool"><summary><b>${esc(m.name)}</b><span class="muted mono">${esc(JSON.stringify(m.args)).slice(0, 70)}</span></summary><pre></pre></details>`; }
  else { el.className = 'msg ' + (m.role === 'user' ? 'u' : 'a'); if (m.role === 'user') el.textContent = m.text; else el.innerHTML = md(m.text || ''); }
  log.appendChild(el); log.scrollTop = log.scrollHeight; return m; }
function setTool(m, res) { m.result = res; const pre = $('pre', m.el); if (pre) pre.textContent = JSON.stringify(res, null, 1).slice(0, 4000); }
async function callTool(name, args) { const t = TOOLS.find(x => x.name === name), m = pushMsg({ role: 'tool', name, args }); try { const r = await t.execute(args || {}); setTool(m, r); return r; } catch (e) { setTool(m, { error: String(e.message || e) }); throw e; } }
function sysPrompt() {
  return `You are the research assistant inside the LMD Research Observatory, a tool for researchers studying leptomeningeal disease (LMD). Rules:
- Use the tools for every fact and every calculation. Never state a number that did not come from a tool result.
- Cite ids exactly as given: S1 to S11 for published records, C1 to C5 for claims, H1 to H7 for hypotheses, FS-... for observations from the fictional scenario FS-01, run-xxxxxx for model runs.
- FS-01 is fictional: fewer malignant cells in lumbar CSF while an enhancing deposit at the conus enlarges. Never mix it with published cohorts; label it fictional.
- Separate mechanistic plausibility, human associations, comparative clinical outcomes and simulation output. Say when evidence cannot distinguish explanations.
- Never give a probability of cure, a treatment recommendation for a person, or dosing advice. This is a research tool.
- Literature cutoff is ${S.cutoff}; records after it are sealed. Observation day is ${S.obsDay}; focus model ${S.focus}.
- simulate_spread runs an illustrative spatial model of spread and treatment; say so when you use its numbers.
- Plain text, short paragraphs or "- " lists, under 220 words, no em dashes, no headings.`;
}
async function askClaude(q) {
  const raw = S.msgs.slice(0, -1).filter(m => (m.role === 'user' || m.role === 'assistant') && m.text && !m.local).slice(-8), hist = [];
  for (const m of raw) { if (hist.length && hist[hist.length - 1].role === m.role) hist[hist.length - 1].content += '\n' + m.text; else hist.push({ role: m.role, content: m.text }); }
  while (hist.length && hist[0].role !== 'user') hist.shift();
  const msg = sysPrompt() + '\n\nResearcher: ' + q; if (hist.length && hist[hist.length - 1].role === 'user') hist[hist.length - 1].content += '\n\n' + msg; else hist.push({ role: 'user', content: msg });
  const out = pushMsg({ role: 'assistant', text: 'Thinking...' });
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, execute: async a => { const m = pushMsg({ role: 'tool', name: t.name, args: a }); const r = await t.execute(a || {}); setTool(m, r); $('#log').appendChild(out.el); return r; } }));
  try { const r = await S.sample(hist, { tools, cache: false, onText: ({ text }) => { out.text = text; out.el.innerHTML = md(text); $('#log').scrollTop = 1e9; } }); out.text = r.text; out.el.innerHTML = md(r.text); }
  catch (e) { if (e && e.code === 'not_granted') { S.sample = null; setEng(); out.el.remove(); S.msgs.splice(S.msgs.indexOf(out), 1); return localAgent(q); } out.text = e && e.code === 'rate_limited' ? 'Claude is rate-limited right now. Try again in a minute, or keep working: every tool remains available.' : 'Claude did not answer (' + esc(e && (e.message || e.code) || 'error') + '). The local engine still works.'; out.el.innerHTML = md(out.text); }
}
async function opening() {
  const q = 'Find this pattern across the literature. What could produce it? Show me which measurements would change your answer.';
  pushMsg({ role: 'user', text: q, local: true });
  const ev = await callTool('search_evidence', { query: 'lumbar CSF cytology pial adherent deposit exposure' });
  await callTool('propose_hypotheses', { pattern: 'CSF malignant cells fall while an enhancing spinal deposit enlarges' });
  const fit = await callTool('run_registered_model', { mode: 'fit_summary' });
  const v = await callTool('run_registered_model', { mode: 'value_of_information' });
  const F = Object.fromEntries(fit.fits.map(f => [f.model, f])), R = v.ranking[S.prior], csf = R.find(r => r.id === 'csf84'), sk = v.ranking.skep, un = v.ranking.uni;
  const text = `**No indexed published record reports this discordance**, so FS-01 stays a fictional test case. The closest evidence is about what CSF cannot see: S8 says pial-adherent cells are missing from routine CSF collections, and S1 measured CSF exposure (22% of unbound plasma) but not exposure inside a deposit. The contrary pass flags C1: lumbar cytology tracking total burden is challenged by S8 and S9.
**What could produce it.** Limited exposure inside the deposit H1, lower sensitivity of attached cells H2, a resistant subclone H3, measurement artifact H4, or reseeding from the deposit H7.
**What the fit says.** M1 and M2 fit equally (ΔAIC ${Math.abs(F.M1.delta_aic - F.M2.delta_aic).toFixed(2)}). Uniform sensitivity M0 (ΔAIC ${F.M0.delta_aic.toFixed(1)}) and a mixed population M4 (ΔAIC ${F.M4.delta_aic.toFixed(1)}) do not. The ridge shows lower exposure and lower sensitivity trading off.
**What would change the answer.**
- ${R[0].name}: ${R[0].bits} bits, but burden ${R[0].burden} of 3.
- ${R[1].name}: ${R[1].bits} bits${R[1].id === 'dce' ? ', resting on an assumed imaging link' : ''}.
- Another paired CSF drug level: ${csf.bits} bits. A CSF value cannot identify deposit concentration.
Under a uniform prior the top pick becomes: ${un[0].name}. Under an exposure-skeptic prior: ${sk[0].name}. The available data cannot yet distinguish H1 from H2.`;
  pushMsg({ role: 'assistant', text, local: true });
  pushMsg({ role: 'user', text: 'Could the treatment itself produce this pattern? Show me why it fails and what might fix it.', local: true });
  await localAgent('intrathecal lumbar nodule fail fix');
}
async function localAgent(q) {
  const l = q.toLowerCase(), id = (q.match(/\b(S20|S1[0-9]|S[1-9]|C[1-5]|H[1-7]|FS-[A-Z]+-\d{2})\b/) || [])[1];
  if (/glow|light up|highlight/.test(l)) return glow();
  if (/intrathecal|\bit\b|lumbar puncture|ventricular|ommaya|csi|craniospinal|radiation|\brt\b|pill|tki|osimertinib|antibody|trastuzumab|checkpoint|nivolumab|immuno|spread|treat|fail|fix|block|obstruct|nodul|resist/.test(l) && !/fs-01 fit|model fit|aic/.test(l)) {
    const p = /block|obstruct/.test(l) ? 'block' : /csi|craniospinal/.test(l) ? (/pill|then/.test(l) ? 'csi_pill' : 'csi') : /focal|radiation|\brt\b/.test(l) ? 'focal' : /checkpoint|nivolumab|immuno/.test(l) ? 'ici' : /trastuzumab|antibody/.test(l) ? (/intrathecal|\bit\b|csf/.test(l) ? 'ab2' : 'ab') : /efflux|poor|gefitinib|erlotinib/.test(l) ? 'pill_lo' : /pill|tki|osimertinib|resist/.test(l) ? 'pill_hi' : /ventricular|ommaya/.test(l) ? 'linear_v' : /thin|coat|linear/.test(l) ? 'linear_lp' : /cranial|posterior|fossa/.test(l) ? 'cranial' : 'fs01';
    const r = await callTool('simulate_spread', { preset: p }); const top = r.failure_attribution.filter(x => x.burden_lower_log_if_removed > 0.05).slice(0, 3), fx = r.fixes.filter(x => x.days_gained > 0 || x.burden_lower_log > 0.1).slice(0, 3);
    return pushMsg({ role: 'assistant', text: `Simulated ${r.regimen.join(' + ') || 'no treatment'} on ${r.disease.toLowerCase()} (illustrative model). ${r.progression_day == null ? 'Burden stays below baseline through day 180.' : 'Burden is back above baseline by day ' + r.progression_day + '.'} Lumbar cytology is at ${Math.round(r.lumbar_cytology_fold_change_day28 * 100)}% of its starting level by day 28 while the largest deposit goes from ${r.largest_deposit_mm.day0} to ${r.largest_deposit_mm.day28} mm.\n**Why it fails**, removing one limitation at a time:\n${top.map(x => '- ' + x.limitation + ': ' + x.burden_lower_log_if_removed + ' log lower' + (x.days_gained > 0 ? ', ' + x.days_gained + ' days later progression' : '')).join('\n') || '- No single limitation dominates.'}\n**Fixes that help in the model**:\n${fx.map(x => '- ' + x.fix + ' (' + x.status + (x.sources.length ? ': ' + x.sources.join(' ') : '') + '): ' + (x.days_gained > 0 ? '+' + x.days_gained + ' days' : 'no delay') + ', ' + x.burden_lower_log + ' log lower').join('\n') || '- None of the catalogued fixes helps here.'}\nThe scenario is loaded in Spread and treat. Research directions, not treatment advice.`, local: true }); }
  if (/challenge|omit|leave.?out|robust|drop/.test(l)) { const r = await callTool('run_registered_model', { mode: 'challenge' }); const ok = r.omissions.filter(x => x.conclusion === 'survives').length, tie = r.omissions.filter(x => x.m1_m2_tie).length; return pushMsg({ role: 'assistant', text: `Refit without each of the ${r.omissions.length} burden observations in FS-01. The conclusion (M1 to M3 beat M0 and M4 by more than 4 AIC) survives ${ok} of ${r.omissions.length} omissions. The M1 versus M2 tie persists in ${tie} of ${r.omissions.length}. ${ok < r.omissions.length ? 'Omissions that change it: ' + r.omissions.filter(x => x.conclusion !== 'survives').map(x => x.omitted).join(', ') + '.' : 'No single observation carries the result.'} Details are in the workbench.`, local: true }); }
  if (/compare.*run|pinned|run.*vs/.test(l)) { const r = await callTool('compare_runs', {}); return pushMsg({ role: 'assistant', text: r.error ? 'Pin two runs first, or ask me to run a scenario.' : `${r.a} vs ${r.b}: ${r.differing_assumptions.map(d => d.k + ' ' + fmt(d.a) + ' to ' + fmt(d.b)).join(', ') || 'identical assumptions'}. End diameter ${r.end_diameter_mm[0]} vs ${r.end_diameter_mm[1]} mm; CSF ${fmt(r.end_csf[0])} vs ${fmt(r.end_csf[1])} cells/mL. Simulation output, FS-01 fictional.`, local: true }); }
  if (/run|simulat|what if|scenario|dose|exposure to|sensitivity to/.test(l)) { const num = +(l.replace(/\bm[0-4]\b/g, ' ').match(/(\d*\.?\d+)/) || [])[1]; const cfg = /dose/.test(l) && num ? { dose: num } : /exposure|ε|eps/.test(l) && num <= 1 ? { eps: num } : /sensitiv/.test(l) && num ? { sigd: num } : /resist|subclone/.test(l) ? { f0: num && num < 1 ? num : 0.05 } : { dose: 160 }; const r = await callTool('run_registered_model', { mode: 'scenario', model: /m1/.test(l) ? 'M1' : /m4/.test(l) ? 'M4' : /m3/.test(l) ? 'M3' : /m0/.test(l) ? 'M0' : S.focus, config: cfg }); return pushMsg({ role: 'assistant', text: `Registered ${r.run} on ${r.model} with ${Object.entries(cfg).map(([k, v]) => k + ' ' + v).join(', ')}. At day 56: ${r.day56.diameter_mm} mm and ${fmt(r.day56.csf_cells_per_mL)} cells/mL; at day ${r.end.day}: ${r.end.diameter_mm} mm. Pinned as B against ${r.compared_with} in the workbench. Simulation of fictional FS-01, not a prediction for any patient.`, local: true }); }
  if (/measure|next|observation|distinguish|value of information|voi|collect/.test(l)) { const v = await callTool('run_registered_model', { mode: 'value_of_information' }); const R = v.ranking[S.prior]; return pushMsg({ role: 'assistant', text: `Ranked by expected information about which model is true (prior: ${S.prior}):\n${R.slice(0, 4).map(r => `- ${r.name}: ${r.bits} bits; cost ${r.cost}, feasibility ${r.feasibility}, burden ${r.burden} of 3`).join('\n')}\nCost, feasibility and burden stay separate axes. Whether any collection is appropriate is for the research team to decide.`, local: true }); }
  if (/hypothes|why|explain|cause|could produce|fail/.test(l)) { const h = await callTool('propose_hypotheses', { pattern: q }); return pushMsg({ role: 'assistant', text: h.map(x => `- ${x.id} ${x.name} (${x.field}). Predicts: ${x.prediction.toLowerCase()}. Falsified if: ${x.falsifier.toLowerCase()}.${x.fit ? ' ΔAIC on FS-01 ' + x.fit.delta_aic + '.' : ''}`).join('\n') + '\nAxes are shown separately in the ledger. None of this is a probability.', local: true }); }
  if (/compare|versus|vs\b/.test(l) && (q.match(/S20|S1[0-9]|S[1-9]/g) || []).length >= 2) { const ids = (q.match(/S20|S1[0-9]|S[1-9]/g) || ['S2', 'S3']); const r = await callTool('compare_studies', { ids }); return pushMsg({ role: 'assistant', text: r.compared.map(c => `- ${c.id}: ${c.design}; ${c.population}; ${c.year}; ${c.family}`).join('\n') + '\n' + r.warning + '.', local: true }); }
  if (id || /trace|where.*from|backward|provenance|source of/.test(l)) { const r = await callTool('trace_claim', { id: id || 'C1' }); return pushMsg({ role: 'assistant', text: r.error ? 'I could not find that id.' : r.claim ? `${r.id}: ${r.claim}. Support: ${r.support.map(s => s.id + ' (' + s.year + ', ' + s.family + ')').join(', ') || 'none'}. Contrary: ${r.contrary.join(', ') || 'none indexed'}. ${r.note}` : r.chain ? `${r.id} chain: ${r.chain.map(c => c.id + ' ' + c.year + ' ' + c.role).join(' to ')}. Gaps: ${r.gaps.join('; ')}. Independent replication: ${r.independent}.` : r.fictional ? `${r.id} is fictional FS-01 data: ${r.value} ${r.units} on day ${r.day} from ${r.assay}${r.censored ? ', below detection' : ''}. ${r.model} gives ${fmt(r.model_at_day)} at that day. Used in ${r.used_in_fit}.` : `${r.id} ${r.name}: ${r.prediction}. Falsifier: ${r.falsifier}.`, local: true }); }
  const r = await callTool('search_evidence', { query: q });
  return pushMsg({ role: 'assistant', text: r.results.length ? `Top matches (cutoff ${r.cutoff}):\n${r.results.slice(0, 4).map(x => `- ${x.id} ${x.title} (${x.year}), ${x.evidence.toLowerCase()}: ${x.key[0]}`).join('\n')}${r.contrary.length ? '\nContrary pass: ' + r.contrary.map(c => c.claim + ' challenged by ' + c.challenged_by.join(', ')).join('; ') + '.' : ''}${r.sealed_after_cutoff.length ? '\nSealed after cutoff: ' + r.sealed_after_cutoff.join(', ') + '.' : ''}` : 'No indexed record matches. Try an alias such as carcinomatous meningitis.', local: true });
}
async function glow() {
  const R = REGIONS[S.region]; pushMsg({ role: 'user', text: 'Why does the ' + R.name.toLowerCase() + ' glow?', local: true });
  if (S.region === 'dep') { const o = obsBefore('mri', S.obsDay), r = await callTool('trace_claim', { id: o.id }); const t = `It glows because ${o.id} measured an enhancing deposit of ${o.y} mm on post-contrast T1 MRI at day ${o.t} (fictional FS-01). ${r.model} gives ${fmt(r.model_at_day, 1)} mm for that day. Size is drawn three times true scale. The concentration inside it has never been measured.`; pushMsg({ role: 'assistant', text: t, local: true }); $('#glowOut').innerHTML = `<div class="glowcard">${md(t)}</div>`; return; }
  if (S.region === 'sac' || S.region === 'lp') { const o = obsBefore('cyto', S.obsDay), r = await callTool('trace_claim', { id: o.id }); const t = `Floating points are free cells. Their density follows ${o.id}: ${o.cens ? 'below 1' : o.y} cells/mL in lumbar CSF on day ${o.t} (fictional). ${r.model} gives ${fmt(r.model_at_day)} for that day. Contrary evidence C1 applies: lumbar counts may miss attached cells (S8).`; pushMsg({ role: 'assistant', text: t, local: true }); $('#glowOut').innerHTML = `<div class="glowcard">${md(t)}</div>`; return; }
  const t = R.fict ? R.text : `${R.name} is highlighted because you selected it, not because of an observation. ${R.text}`; pushMsg({ role: 'assistant', text: t, local: true }); $('#glowOut').innerHTML = `<div class="glowcard">${md(t)}</div>`;
}
function setEng() { const e = $('#eng'); e.classList.toggle('on', !!S.sample); $('span', e).textContent = S.sample ? 'Claude with six typed actions' : 'Local reasoning engine, six typed actions'; }
const SUGG = ['Why does lumbar IT chemo fail on a nodule?', 'Simulate proton CSI then a pill', 'What does a CSF block do?', 'Why does the deposit glow?', 'Challenge the fit', 'Run M1 with exposure 0.5', 'Which measurement next?', 'Trace C2', 'Compare S2 and S3', 'carcinomatous meningitis iron'];
async function send(q) { q = q.trim(); if (!q || S.busy) return; if (/glow/i.test(q) && !S.sample) return glow(); pushMsg({ role: 'user', text: q }); S.busy = true; try { if (S.sample) await askClaude(q); else await localAgent(q); } finally { S.busy = false; } }

// ---------- export ----------
function exportJSON() {
  return JSON.stringify({ observatory: 'LMD Research Observatory', model_version: MODEL_VERSION, exported: nowStamp(), seed: S.seed, clocks: { observation_day: S.obsDay, simulation_horizon_days: S.horizon, literature_cutoff: S.cutoff }, scenario: { id: 'FS-01', fictional: true, observations: S.obs }, stage1_pk: { CL: S.base.CL, Qpc: S.base.Qpc }, fits: S.fit.fits.map(f => ({ model: f.model, params: f.vals, nll: f.nll, aic: f.aic, delta_aic: f.daic, weight: f.w })), runs: S.runs.map(r => ({ id: r.id, model: r.model, label: r.label, created: r.created, horizon: r.horizon, config: r.cfg, output_hash: r.outHash })), pinned: [S.pinA, S.pinB], challenge: S.chal, value_of_information: S.voi && Object.fromEntries(Object.entries(S.voi).map(([k, v]) => [k, v.map(r => ({ id: r.id, bits: +r.gain.toFixed(3) }))])), hypotheses: HYPS.map(h => ({ id: h.id, axes: h.ax, sealed: S.sealed[h.id] || null })), sources: SOURCES.map(s => ({ id: s.id, ids: s.ids, status: s.status, visible: visible(s) })), checks: S.checks, parameters: Object.fromEntries(Object.entries(PARAMS).map(([k, v]) => [k, { value: S.base[k], units: v[1], provenance: v[2] }])) }, null, 1);
}
function renderChal() { if (!S.chal) return; const ok = S.chal.filter(r => r.survives).length; $('#fitNote').innerHTML = esc($('#fitNote').textContent.split(' Challenge:')[0]) + ` Challenge: refitting without each burden observation keeps the conclusion in ${ok} of ${S.chal.length} cases; the M1 and M2 tie persists in ${S.chal.filter(r => r.tie).length}.`; }

// ---------- routing and wiring ----------
function renderRail() { $('#rail').innerHTML = VIEWS.map(([k, l, d]) => `<button class="tab" role="tab" id="tab-${k}" aria-controls="v-${k}" aria-selected="${S.view === k}" data-view="${k}" type="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>${l}</button>`).join(''); }
function show(view, opt) {
  if (!VIEWS.some(v => v[0] === view)) view = 'spread'; S.view = view; $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + view)); $$('.tab').forEach(t => t.setAttribute('aria-selected', t.dataset.view === view));
  try { if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view); } catch (e) { }
  requestAnimationFrame(() => { if (view === 'spread' && SP.res) spDrawAll(); if (view === 'drugs') renderDrugs(); if (view === 'failure') renderFM(); if (view === 'atlas') renderInspector(); if (view === 'workbench') { drawWorkbench(); } if (view === 'cell') drawCohort(); if (view === 'history') { drawTimeline(); renderFails(); } if (view === 'evidence') renderEvidence(opt && opt.q, opt && opt.hl); if (view === 'hypotheses') renderHyps(opt && opt.hl); if (view === 'measure') renderVOI(); if (view === 'coverage') renderCoverage(); });
  persist();
}
function persist() { store.set('ui', { obsDay: S.obsDay, horizon: S.horizon, cutoff: S.cutoff }); }
function openRef(id) {
  if (/^S\d/.test(id)) { $('#sQ').value = ''; return show('evidence', { q: '', hl: id }); }
  if (/^C\d/.test(id)) { const c = CLAIMS.find(x => x.id === id); $('#sQ').value = c.text; return show('evidence', { q: c.text }); }
  if (/^H\d/.test(id)) return show('hypotheses', { hl: id });
  if (/^FS-MRI/.test(id)) { selectRegion('dep'); return show('atlas'); }
  if (/^FS-/.test(id)) return show('workbench');
  if (/^run-/.test(id)) { S.pinB = id; renderRuns(); show('workbench'); }
}
function amodeBtns() { $('#amSpread').classList.toggle('pri', S.amode === 'spread'); $('#amFs').classList.toggle('pri', S.amode === 'fs01'); $('#amSpread').setAttribute('aria-pressed', S.amode === 'spread'); $('#amFs').setAttribute('aria-pressed', S.amode === 'fs01'); }
function drawer(open) { $('#asst').classList.toggle('open', open); $('#scrim').classList.toggle('open', open); }
function wire() {
  renderRail(); renderLayers();
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-view],[data-ref],[data-region],[data-trace],[data-seal],[data-pin],[data-cell],[data-layer],[data-drug],[data-amode],#depSrc,#bGlow,#atPlay');
    if (!t) return;
    if (t.dataset.view) return show(t.dataset.view);
    if (t.dataset.drug) { SP.drug = t.dataset.drug; return renderDrugs(); }
    if (t.dataset.amode) { S.amode = t.dataset.amode; amodeBtns(); if (A.ok) A.update(); return renderInspector(); }
    if (t.id === 'atPlay') { if (S.amode !== 'spread') { S.amode = 'spread'; amodeBtns(); } return spPlay(); }
    if (t.dataset.ref) { if (innerWidth < 1100 && t.closest('#asst')) drawer(false); return openRef(t.dataset.ref); }
    if (t.dataset.region) return selectRegion(t.dataset.region);
    if (t.dataset.trace) { drawer(true); return send('Trace ' + t.dataset.trace); }
    if (t.dataset.seal) { const h = HYPS.find(x => x.id === t.dataset.seal), at = nowStamp(); S.sealed[h.id] = { at, h: 'sha-' + hash(h.id + '|' + h.pred + '|' + h.fals + '|' + at) }; store.set('sealed', S.sealed); return renderHyps(); }
    if (t.dataset.pin) { S['pin' + t.dataset.pin] = t.dataset.id; renderRuns(); return drawCmp(); }
    if (t.dataset.cell) { const [c, i] = t.dataset.cell.split(':'); S.selCell = (c === 'csf' ? S.co.A : S.co.B)[+i]; return drawCohort(); }
    if (t.id === 'depSrc') { S.depSrc = S.depSrc === 'meas' ? 'sim' : 'meas'; renderLayers(); if (A.ok) A.update(); return renderInspector(); }
    if (t.id === 'bGlow') { if (innerWidth < 1100) drawer(true); return glow(); }
  });
  document.addEventListener('change', e => { const t = e.target; if (t.dataset && t.dataset.layer) { S.layers[t.dataset.layer] = t.checked ? 1 : 0; if (A.ok) A.update(); } });
  $('#rail').addEventListener('keydown', e => { if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return; const i = VIEWS.findIndex(v => v[0] === S.view), n = (i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + VIEWS.length) % VIEWS.length; show(VIEWS[n][0]); $('#tab-' + VIEWS[n][0]).focus(); e.preventDefault(); });
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  const cObs = $('#cObs'), cSim = $('#cSim'), cLit = $('#cLit'); cObs.value = S.obsDay; cSim.value = S.horizon; cLit.value = S.cutoff;
  const outs = () => { $('#oObs').textContent = 'day ' + S.obsDay; $('#oSim').textContent = S.horizon + ' days'; $('#oLit').textContent = 'to ' + S.cutoff; }; outs();
  cObs.addEventListener('input', () => { S.obsDay = +cObs.value; outs(); if (A.ok) A.update(); renderInspector(); if (S.view === 'workbench') drawWorkbench(); if (S.view === 'cell') drawCohort(); persist(); });
  let simT; cSim.addEventListener('input', () => { S.horizon = +cSim.value; outs(); clearTimeout(simT); simT = setTimeout(async () => { if (!S.fit) return; computeCurves(); await computeBand(S.focus); tornado(); drawWorkbench(); persist(); }, 200); });
  cLit.addEventListener('input', () => { S.cutoff = +cLit.value; outs(); if (S.view === 'evidence') renderEvidence(); if (S.view === 'hypotheses') renderHyps(); if (S.view === 'history') drawTimeline(); if (S.view === 'coverage') renderCoverage(); persist(); });
  $('#sForm').addEventListener('submit', e => { e.preventDefault(); renderEvidence(); });
  $('#hSort').addEventListener('change', e => { S.hsort = e.target.value === 'id' ? 'id' : +e.target.value; renderHyps(); });
  $('#prior').addEventListener('change', e => { S.prior = e.target.value; renderVOI(); });
  $('#askForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#askQ').value; $('#askQ').value = ''; send(q); });
  $('#askQ').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#askForm').requestSubmit(); } });
  $('#sugg').innerHTML = SUGG.map(s => `<button type="button" data-q="${esc(s)}">${esc(s)}</button>`).join('');
  $('#sugg').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) send(b.dataset.q); });
  $('#bAsk').addEventListener('click', () => drawer(true)); $('#bClose').addEventListener('click', () => drawer(false)); $('#scrim').addEventListener('click', () => drawer(false));
  $('#bExport').addEventListener('click', () => { $('#expPre').textContent = S.fit ? exportJSON() : 'Fitting in progress.'; const d = $('#dlg'); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); });
  $('#bDlgClose').addEventListener('click', () => $('#dlg').close());
  $('#bCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#expPre').textContent); $('#bCopy').textContent = 'Copied'; } catch (e) { const r = document.createRange(); r.selectNodeContents($('#expPre')); getSelection().removeAllRanges(); getSelection().addRange(r); $('#bCopy').textContent = 'Selected, press copy'; } setTimeout(() => $('#bCopy').textContent = 'Copy JSON', 1800); });
  $('#mVer').textContent = MODEL_VERSION;
  $('#modChecks').innerHTML = MK.map(m => `<label title="${esc(MODELS[m].desc)}"><input type="checkbox" data-mod="${m}" ${S.shown[m] ? 'checked' : ''}>${m} ${esc(MODELS[m].name)}</label>`).join('');
  $('#modChecks').addEventListener('change', e => { const m = e.target.dataset.mod; if (m) { S.shown[m] = e.target.checked ? 1 : 0; drawWorkbench(); } });
  $('#focus').innerHTML = MK.map(m => `<option value="${m}">${m} ${esc(MODELS[m].name)}</option>`).join(''); $('#focus').value = S.focus;
  $('#focus').addEventListener('change', async e => { S.focus = e.target.value; S.scn = scnFromFocus(); renderScnCtl(); setProg(0.5, 'Sampling the ' + S.focus + ' likelihood band'); await computeBand(S.focus); setProg(1, S.focus + ' band from ' + S.band.n + ' parameter sets'); tornado(); drawWorkbench(); checks(); if (A.ok) A.update(); renderInspector(); });
  $('#bRun').addEventListener('click', () => { const cfg = Object.assign({}, S.scn), r = registerRun(S.focus, cfg, 'Manual scenario on ' + S.focus); const fr = S.runs.find(x => x.label.startsWith('Fit ' + S.focus + ',')); S.pinA = fr && fr.id !== r.id ? fr.id : S.pinA; S.pinB = r.id; renderRuns(); drawCmp(); });
  $('#bReset').addEventListener('click', () => { S.scn = scnFromFocus(); renderScnCtl(); });
  $('#bFit').addEventListener('click', async () => { if (S.busy) return; S.fit = await runFits(S.obs); S.base = S.fit.base; S.pkFit = S.fit.pkFit; afterFit(); });
  $('#bChal').addEventListener('click', async () => { if (S.busy) return; S.busy = true; await challenge(); S.busy = false; renderChal(); });
  $('#bRidge').addEventListener('click', async () => { if (S.busy) return; S.busy = true; await computeRidge(); S.busy = false; drawRidge(); });
  const ro2 = new ResizeObserver(() => { if (S.view === 'spread' && SP.res) { spDrawStrip(); spCharts(); } if (S.view === 'drugs' && SP.j) drawJourney(); if (S.view === 'workbench') drawWorkbench(); if (S.view === 'history') drawTimeline(); if (S.view === 'cell') drawCohort(); }); ro2.observe($('#main'));
  const th = new MutationObserver(() => { if (A.ok) A.recolor(); }); th.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (A.ok) A.recolor(); });
}
function afterFit() {
  S.pk = simulatePK(S.base, 245); computeCurves(); S.runs = S.runs.filter(r => !r.label.startsWith('Fit '));
  for (const mk of MK.slice().reverse()) registerRun(mk, fitCfg(mk), 'Fit ' + mk + ', ' + MODELS[mk].name);
  S.pinA = S.runs.find(r => r.label.startsWith('Fit M1')).id; S.pinB = S.runs.find(r => r.label.startsWith('Fit M2')).id;
  S.scn = scnFromFocus(); renderScnCtl(); renderFitTable(); computeVOI(); checks(); renderRuns(); tornado();
  if (A.ok) A.update(); renderInspector(); show(S.view);
}
async function start() {
  wire(); spWire(); amodeBtns(); S.obs = makeScenario(S.seed); SP.cfg = spPresetCfg('fs01'); spSyncCtl(); spRun(); renderInspector();
  if (!reduce && (location.hash.slice(1) || 'spread') === 'spread') setTimeout(() => { if (!SP.playing && SP.day === 0) spPlay(); }, 900); else setTimeout(() => spDay(56), 50);
  show(location.hash.slice(1) || 'spread');
  try { initAtlas(); } catch (e) { console.error(e); }
  S.fit = await runFits(S.obs); S.base = S.fit.base; S.pkFit = S.fit.pkFit; afterFit();
  S.busy = true; await computeRidge(); setProg(0.6, 'Sampling the ' + S.focus + ' likelihood band'); await computeBand(S.focus); S.busy = false; setProg(1, 'Ready. Ridge mapped, ' + S.focus + ' band from ' + S.band.n + ' parameter sets');
  drawWorkbench(); renderFitTable(); checks();
  await opening();
  if (window.claude && claude.use) claude.use('sample').then(s => { if (s) { S.sample = s; setEng(); } }).catch(() => { });
}
setEng(); start();
