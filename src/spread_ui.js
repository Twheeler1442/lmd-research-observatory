// ===== Spread-and-treat, drugs and failure views =====
const SP = { cfg: null, res: null, attr: null, fixes: null, day: 0, playing: false, undo: [], A: null, B: null, gen: 0, drug: 'it_chemo_l' };
const AG_KEYS = Object.keys(AGENTS);
const tagHtml = t => /^S\d/.test(t) ? `<button class="chip s" data-ref="${t}" type="button">${t}</button>` : `<span class="tagl">${t === 'est' ? 'established pharmacology, not yet sourced' : t === 'model' ? 'simulator assumption' : 'hypothesis'}</span>`;
const spPresetCfg = id => { const p = SP_PRESETS.find(x => x.id === id) || SP_PRESETS[0]; return { pattern: p.pattern, f0: p.f0, obstruct: p.obstruct, T: 180, regimen: p.regimen.map(x => ({ ...x })), preset: p.id }; };
const spNodeX = (W, m) => { const gap = 10, segs = SP_REG.length, usable = W - m.l - m.r - gap * (segs - 1), w = usable / SP_N; const xs = []; for (let i = 0; i < SP_N; i++) { const ri = SP_REG.findIndex(r => i >= r[1] && i <= r[2]); xs.push(m.l + i * w + ri * gap + w / 2); } return { xs, w }; };
function spDrawStrip() {
  const svg = $('#spStrip'), R = SP.res; if (!R) return; const W = svg.clientWidth, H = svg.clientHeight; if (!W) return;
  const d = Math.min(SP.day, R.days.length - 1), s = R.days[d], nar = W < 560, m = { l: 12, r: 12, t: 50, b: 58 };
  const { xs, w } = spNodeX(W, m), chT = 112, chH = 62, pia = chT + chH + 4; let g = '';
  g += `<text class="big" x="${m.l}" y="28">Day ${d}</text><text x="${m.l}" y="48">${fmt(R.tot[d])} cells · largest deposit ${fmt(R.maxd[d], 1)} mm${nar ? '' : ' · lumbar CSF ' + fmt(R.lumbar[d]) + ' cells/mL'}</text>`;
  const act = SP.cfg.regimen.filter(x => { const A = AGENTS[x.agent]; return A.rt ? d >= x.start && d < x.start + A.rt.fx : d >= x.start && d < x.stop; }).map(x => AGENTS[x.agent].short);
  g += `<text x="${m.l}" y="66">${act.length ? 'On treatment: ' + esc(act.join(', ')) : d < 1 ? 'Before treatment' : 'Off treatment'}</text>`;
  // junction connector cisterns to cervical
  const xj = xs[SP_JUNC], xc = xs[SP_SP0]; g += `<path d="M${xj} ${chT}C${xj} ${chT - 34} ${xc} ${chT - 34} ${xc} ${chT}" fill="none" stroke="var(--mute)" stroke-dasharray="3 3"/><text x="${(xj + xc) / 2}" y="${chT - 26}" text-anchor="middle">${nar ? 'joins spine' : 'cisterns open into the spinal canal'}</text>`;
  if (s.rt) for (let i = 0; i < SP_N; i++) if (s.rt[i]) g += `<rect x="${xs[i] - w / 2 - 1}" y="${chT - 8}" width="${w + 2}" height="${chH + 40}" fill="var(--gold)" opacity=".22"/>`;
  for (let i = 0; i < SP_N; i++) { const pct = Math.min(100, Math.log10(1 + s.C[i]) * 70); g += `<rect x="${(xs[i] - w / 2).toFixed(1)}" y="${chT}" width="${(w + 0.6).toFixed(1)}" height="${chH}" style="fill:color-mix(in srgb,var(--csf) ${pct.toFixed(0)}%,var(--panel2))"/>`; }
  for (const r of SP_REG) { const x0 = xs[r[1]] - w / 2, x1 = xs[r[2]] + w / 2; g += `<rect x="${x0}" y="${chT}" width="${x1 - x0}" height="${chH}" fill="none" stroke="var(--line)" rx="4"/><text x="${(x0 + x1) / 2}" y="${H - 8}" text-anchor="middle">${nar ? r[3] : esc(r[0].replace('Cerebral ', '').replace('3rd and 4th ', 'Lower '))}</text>`; }
  const rr = rng(5); for (let i = 0; i < SP_N; i++) { const n = Math.min(9, Math.round(Math.log10(1 + s.F[i] / SP_NODE_ML) * 1.5)); for (let k = 0; k < n; k++) g += `<circle cx="${(xs[i] + (rr() - 0.5) * w * 0.8).toFixed(1)}" cy="${(chT + 6 + rr() * (chH - 12)).toFixed(1)}" r="1.8" fill="var(--ink)"/>`; }
  g += `<line x1="${m.l}" x2="${W - m.r}" y1="${pia}" y2="${pia}" stroke="var(--mute)"/>`;
  for (let i = 0; i < SP_N; i++) { const rad = spRad(s.B[i]); if (rad < 0.15) continue; const px = Math.min(28, 2 + rad * 2.8); g += `<circle cx="${xs[i]}" cy="${pia + px}" r="${px.toFixed(1)}" style="fill:var(--gad)" opacity=".85"${s.R[i] > 0.05 ? ` stroke="var(--gold)" stroke-width="${(1 + 4 * s.R[i]).toFixed(1)}"` : ''}><title>${esc(spRegion(i)[0])}: ${fmt(2 * rad, 1)} mm${s.R[i] > 0.05 ? ', ' + (s.R[i] * 100).toFixed(0) + '% resistant' : ''}</title></circle>`; }
  const ob = SP_OBS[SP.cfg.obstruct]; if (ob) { const x = (xs[ob[0]] + xs[ob[1]]) / 2; g += `<rect x="${x - 3}" y="${chT - 4}" width="6" height="${chH + 8}" fill="var(--ink)"/><text class="lab" x="${x}" y="${chT - 8}" text-anchor="middle">block</text>`; }
  for (const x of SP.cfg.regimen) { const A = AGENTS[x.agent]; if (!A.it) continue; const xi = xs[A.it.node]; g += `<path d="M${xi - 6} ${chT - 14}L${xi + 6} ${chT - 14}L${xi} ${chT - 3}Z" fill="var(--gold)"/><text class="lab" x="${xi}" y="${chT - 18}" text-anchor="middle">${A.it.node === SP_LP ? 'LP' : 'VAD'}</text>`; }
  svg.innerHTML = g;
}
function spLegend() { $('#spLegend').innerHTML = `<span><svg width="22" height="10"><rect width="22" height="10" style="fill:color-mix(in srgb,var(--csf) 70%,var(--panel2))"/></svg>drug in CSF</span><span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="var(--gad)"/></svg>deposit on the pia, size to scale within the strip</span><span><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="none" stroke="var(--gold)" stroke-width="2"/></svg>resistant share</span><span><svg width="10" height="10"><circle cx="5" cy="5" r="2" fill="var(--ink)"/></svg>free-floating cells</span><span><svg width="16" height="10"><rect width="16" height="10" fill="var(--gold)" opacity=".3"/></svg>radiation field today</span>`; }
function spCtl() {
  $('#spPreset').innerHTML = SP_PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('') + '<option value="custom">Custom</option>';
  $('#spPattern').innerHTML = Object.entries(SP_PATTERNS).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('');
}
function spSyncCtl() {
  const c = SP.cfg; $('#spPreset').value = c.preset || 'custom'; $('#spPattern').value = c.pattern; $('#spObs').value = c.obstruct; $('#spF0').value = c.f0; $('#spF0o').textContent = (c.f0 * 100).toFixed(1).replace('.0', '') + '%';
  $('#spRegimen').innerHTML = c.regimen.map((x, i) => `<div class="regrow"><select data-ri="${i}" data-k="agent" aria-label="Agent ${i + 1}">${AG_KEYS.map(k => `<option value="${k}"${k === x.agent ? ' selected' : ''}>${esc(AGENTS[k].short)}</option>`).join('')}</select><input type="number" data-ri="${i}" data-k="start" min="0" max="179" value="${x.start}" aria-label="Start day"><input type="number" data-ri="${i}" data-k="stop" min="1" max="180" value="${x.stop}" aria-label="Stop day"${AGENTS[x.agent].rt ? ' disabled title="Radiation runs 10 daily fractions"' : ''}><button class="btn sm" data-rdel="${i}" type="button" aria-label="Remove agent">×</button></div>`).join('') || '<p class="small muted">No treatment: natural history.</p>';
}
function spSet(cfg, keepUndo) { if (!keepUndo && SP.cfg) SP.undo.push(JSON.stringify(SP.cfg)); SP.cfg = cfg; spSyncCtl(); spRun(); }
function spRun() {
  const gen = ++SP.gen; SP.res = spSimulate(SP.cfg); SP.attr = null; SP.fixes = null;
  $('#spDay').max = SP.cfg.T; if (!SP.playing) SP.day = Math.min(SP.day, SP.cfg.T);
  spDrawAll(); $('#spCause').innerHTML = '<p class="small muted">Running counterfactuals...</p>'; $('#spFixes').innerHTML = '<p class="small muted">Simulating fixes...</p>';
  setTimeout(() => { if (gen !== SP.gen) return; SP.attr = spAttribute(SP.res); spCause(); setTimeout(() => { if (gen !== SP.gen) return; SP.fixes = spFixes(SP.res, SP.attr); spFixCards(); spFinding(); }, 0); }, 30);
}
function spFinding() {
  const R = SP.res, top = SP.attr && SP.attr[0], f = SP.fixes && SP.fixes.find(x => x.dProg > 0 || x.dEnd > 0.1);
  const lumbarDrop = R.lumbar[0] / Math.max(1e-9, R.lumbar[Math.min(28, R.lumbar.length - 1)]), depGrow = R.maxd[Math.min(28, R.maxd.length - 1)] / R.maxd[0];
  const disc = lumbarDrop > 2 && depGrow > 1.03 ? ` Lumbar cytology falls ${fmt(lumbarDrop, 0)}-fold by day 28 while the largest deposit grows: the FS-01 pattern.` : '';
  $('#spFinding').textContent = (R.prog == null ? `Burden stays below its starting level through day ${SP.cfg.T}.` : `Burden is back above its starting level by day ${R.prog}.`) + disc + (top && top.dLog > 0.05 ? ` Biggest limitation: ${SP_REASONS[top.k].name.replace(/^([A-Z])(?=[a-z])/, c => c.toLowerCase())}.` : '') + (f ? ` Best simulated fix: ${f.f.name.toLowerCase()}.` : '');
}
function spKpis() { const R = SP.res, k = (v, l, c) => `<div class="kpi" style="border-color:${c}"><b>${v}</b><span>${l}</span></div>`;
  $('#spKpis').innerHTML = k(R.prog == null ? 'none by ' + SP.cfg.T : 'day ' + R.prog, 'CNS progression (burden above start)', 'var(--gad)') + k(fmt(R.logRed, 1) + ' log', 'deepest reduction, day ' + R.nadir, 'var(--csf)') + k(fmt(R.maxd[R.maxd.length - 1], 1) + ' mm', 'largest deposit at day ' + SP.cfg.T, 'var(--gad)') + k(((R.res[R.res.length - 1] / R.tot[R.tot.length - 1]) * 100).toFixed(0) + '%', 'resistant share at the end', 'var(--gold)'); }
function spCharts() {
  const R = SP.res, t = R.tot.map((_, i) => i), mx = Math.max(...R.tot), mn = Math.max(1, Math.min(...R.res.filter(v => v > 0), ...R.free));
  chart($('#spBurden'), { xmax: SP.cfg.T, ylog: true, yr: [Math.pow(10, Math.floor(Math.log10(mn))), Math.pow(10, Math.ceil(Math.log10(mx)))], ylab: 'cells, log', rlab: true, vline: SP.day, series: [{ x: t, y: R.tot, cls: 'kA', dash: '', label: 'Total' }, { x: t, y: R.dep, cls: 'kB', dash: '8 3', label: 'Deposits' }, { x: t, y: R.free, cls: 'k1', dash: '3 3', label: 'Floating' }, { x: t, y: R.res.map(v => Math.max(v, 1)), cls: 'k3', dash: '1 3', w: 2.5, label: 'Resistant' }] });
  $('#spGantt').innerHTML = SP.cfg.regimen.map(x => { const A = AGENTS[x.agent], e = A.rt ? x.start + A.rt.fx : x.stop; return `<div class="g"><span>${esc(A.short)}</span><span class="t"><i style="left:${x.start / SP.cfg.T * 100}%;width:${Math.max(0.6, (e - x.start) / SP.cfg.T * 100)}%;background:${A.rt ? 'var(--gold)' : A.it ? 'var(--csf)' : 'var(--ink)'}"></i></span></div>`; }).join('');
  const l0 = Math.max(R.lumbar[0], 1e-9), d0 = R.dep[0], lum = R.lumbar.map(v => Math.max(v / l0, 1e-4)), dep = R.dep.map(v => Math.max(v / d0, 1e-4)), all = lum.concat(dep);
  chart($('#spTap'), { xmax: SP.cfg.T, ylog: true, yr: [Math.pow(10, Math.max(-4, Math.floor(Math.log10(Math.min(...all))))), Math.pow(10, Math.ceil(Math.log10(Math.max(...all, 2))))], ylab: 'relative to day 0, log', rlab: true, vline: SP.day, series: [{ x: t, y: lum, cls: 'k1', dash: '3 3', label: 'Lumbar cytology' }, { x: t, y: dep, cls: 'kB', dash: '', label: 'Deposit burden' }] });
  const e = R.expo, td = e.lv.map((_, i) => i), first = SP.cfg.regimen.find(x => AGENTS[x.agent].sys || AGENTS[x.agent].it);
  if (first) chart($('#spExpo'), { xmax: Math.max(1, td.length - 1), xstep: 7, ylog: true, yr: [0.01, 100], ylab: '× EC50, ' + AGENTS[first.agent].short, rlab: true, series: [{ x: td, y: e.lumb.map(v => Math.max(v, 0.005)), cls: 'k1', dash: '10 4', label: 'Lumbar CSF' }, { x: td, y: e.cerv.map(v => Math.max(v, 0.005)), cls: 'k0', dash: '4 3', label: 'Cervical CSF' }, { x: td, y: e.lv.map(v => Math.max(v, 0.005)), cls: 'k4', dash: '2 3', label: 'Ventricle' }, { x: td, y: e.surf.map(v => Math.max(v, 0.005)), cls: 'k2', dash: '6 2', label: 'Nodule surface' }, { x: td, y: e.core.map(v => Math.max(v, 0.005)), cls: 'kB', dash: '', w: 2.5, label: 'Nodule core' }], vline: null });
  else $('#spExpo').innerHTML = `<text x="12" y="30" style="fill:var(--mute)">No drug in this regimen. Radiation and immune effects do not travel through CSF.</text>`;
  const ex = $('#spExpo'); if (first && ex.clientWidth) { const W = ex.clientWidth, H = ex.clientHeight, y1 = 16 + (1 - (0 + 2) / 4) * (H - 46); ex.insertAdjacentHTML('beforeend', `<line x1="${W < 520 ? 42 : 52}" x2="${W - (W < 520 ? 12 : 92)}" y1="${y1}" y2="${y1}" stroke="var(--gold)" stroke-dasharray="5 4"/><text class="lab" x="${(W < 520 ? 42 : 52) + 4}" y="${y1 - 4}">EC50</text>`); }
  spCmp();
}
function spCause() {
  if (!SP.attr) return; const A = SP.attr.filter(a => a.dLog > 0.01 || a.dProg > 0), mx = Math.max(0.2, ...A.map(a => a.dLog));
  $('#spCause').innerHTML = A.length ? A.map(a => `<div class="r"><span><b>${esc(SP_REASONS[a.k].name)}</b><br><span class="small muted">${esc(SP_REASONS[a.k].why)}</span></span><span class="t" title="${esc(SP_REASONS[a.k].test)}"><i style="width:${(Math.min(a.dLog, mx) / mx * 100).toFixed(1)}%"></i></span><span class="mono small">${a.dLog >= 3 ? '>3' : fmt(a.dLog, 1)} log<br>${a.dProg > 0 ? '+' + a.dProg + ' days' : 'no delay'}</span></div>`).join('') : '<p class="small muted">No single limitation explains the outcome; nothing removed here changes the horizon burden by more than 2%.</p>';
}
function spFixCards() {
  const F = SP.fixes || []; if (!F.length) { $('#spFixes').innerHTML = '<p class="small muted">No catalogued fix targets the main limitation here.</p>'; return; }
  $('#spFixes').innerHTML = F.map((x, i) => { const good = x.dProg > 0 || x.dEnd > 0.1, bad = x.dProg < 0 || x.dEnd < -0.1; return `<div class="fix"><b>${esc(x.f.name)}</b><span class="small muted">${esc(x.f.status)} ${x.f.src.map(s => `<button class="chip s" data-ref="${s}" type="button">${s}</button>`).join(' ')}</span><span class="d ${good ? 'good' : bad ? 'bad' : ''}">${x.dProg === 0 ? 'progression unchanged' : (x.dProg > 0 ? '+' : '') + x.dProg + ' days to progression'}; ${x.dEnd >= 0 ? fmt(x.dEnd, 1) + ' log lower' : fmt(-x.dEnd, 1) + ' log higher'} at day ${SP.cfg.T}</span>${bad ? '<span class="small">Would make things worse here.</span>' : ''}<button class="btn sm${good ? ' pri' : ''}" data-fix="${i}" type="button">Apply this fix</button></div>`; }).join('');
}
function spCmp() {
  const svg = $('#spCmp'), A = SP.A, B = SP.B; if (!A || !B) { svg.innerHTML = ''; $('#spCmpTxt').innerHTML = '<p class="muted">Pin two scenarios as A and B to compare them.</p>'; return; }
  const all = A.tot.concat(B.tot); chart(svg, { xmax: 180, ylog: true, yr: [Math.pow(10, Math.floor(Math.log10(Math.max(1, Math.min(...all))))), Math.pow(10, Math.ceil(Math.log10(Math.max(...all))))], ylab: 'total cells, log', rlab: true, series: [{ x: A.tot.map((_, i) => i), y: A.tot, cls: 'kA', dash: '10 4', label: 'A' }, { x: B.tot.map((_, i) => i), y: B.tot, cls: 'kB', dash: '3 3', label: 'B' }] });
  const desc = r => r.cfg.regimen.map(x => AGENTS[x.agent].short + ' ' + x.start + ' to ' + (AGENTS[x.agent].rt ? x.start + 10 : x.stop)).join(', ') || 'no treatment';
  $('#spCmpTxt').innerHTML = `<table><thead><tr><th></th><th>A</th><th>B</th></tr></thead><tbody><tr><td>Regimen</td><td>${esc(desc(A))}</td><td>${esc(desc(B))}</td></tr><tr><td>Disease</td><td>${esc(SP_PATTERNS[A.cfg.pattern].name)}</td><td>${esc(SP_PATTERNS[B.cfg.pattern].name)}</td></tr><tr><td>CSF flow</td><td>${A.cfg.obstruct}</td><td>${B.cfg.obstruct}</td></tr><tr><td>Progression</td><td>${A.prog == null ? 'none' : 'day ' + A.prog}</td><td>${B.prog == null ? 'none' : 'day ' + B.prog}</td></tr><tr><td>Deepest reduction</td><td>${fmt(A.logRed, 1)} log</td><td>${fmt(B.logRed, 1)} log</td></tr></tbody></table>`;
}
function spDrawAll() { spDrawStrip(); spKpis(); spCharts(); $('#spDay').value = SP.day; $('#spDayO').textContent = 'day ' + SP.day; if (A.ok && S.amode === 'spread') A.update(); }
function spDay(d) { SP.day = Math.max(0, Math.min(SP.cfg.T, d)); $('#spDay').value = SP.day; $('#spDayO').textContent = 'day ' + SP.day; spDrawStrip(); if (S.view === 'spread') { spCharts(); } if (A.ok && S.amode === 'spread') A.update(); if (S.view === 'atlas') renderInspector(); }
function spPlay() {
  if (SP.playing) { SP.playing = false; $('#spPlay').textContent = 'Play'; return; }
  if (SP.day >= SP.cfg.T) SP.day = 0; SP.playing = true; $('#spPlay').textContent = 'Pause'; let last = 0;
  const step = now => { if (!SP.playing) return; if (now - last > 60) { last = now; spDay(SP.day + 1); if (SP.day >= SP.cfg.T) { SP.playing = false; $('#spPlay').textContent = 'Replay'; return; } } requestAnimationFrame(step); }; requestAnimationFrame(step);
}
function spWire() {
  spCtl(); spLegend();
  $('#spPreset').addEventListener('change', e => { if (e.target.value !== 'custom') { SP.day = 0; spSet(spPresetCfg(e.target.value)); } });
  $('#spPattern').addEventListener('change', e => spSet({ ...SP.cfg, pattern: e.target.value, preset: 'custom' }));
  $('#spObs').addEventListener('change', e => spSet({ ...SP.cfg, obstruct: e.target.value, preset: 'custom' }));
  let ft; $('#spF0').addEventListener('input', e => { $('#spF0o').textContent = (+e.target.value * 100).toFixed(1).replace('.0', '') + '%'; clearTimeout(ft); ft = setTimeout(() => spSet({ ...SP.cfg, f0: +e.target.value, preset: 'custom' }), 200); });
  $('#spRegimen').addEventListener('change', e => { const i = e.target.dataset.ri; if (i == null) return; const reg = SP.cfg.regimen.map(x => ({ ...x })), k = e.target.dataset.k; reg[i][k] = k === 'agent' ? e.target.value : Math.max(0, Math.min(180, Math.round(+e.target.value || 0))); if (k === 'agent' && AGENTS[reg[i].agent].rt) reg[i].stop = reg[i].start + 10; if (reg[i].stop <= reg[i].start) reg[i].stop = reg[i].start + 1; spSet({ ...SP.cfg, regimen: reg, preset: 'custom' }); });
  $('#spRegimen').addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (!b) return; const reg = SP.cfg.regimen.filter((_, i) => i !== +b.dataset.rdel); spSet({ ...SP.cfg, regimen: reg, preset: 'custom' }); });
  $('#spAdd').addEventListener('click', () => spSet({ ...SP.cfg, regimen: [...SP.cfg.regimen, { agent: 'pill_hi', start: 0, stop: 180 }], preset: 'custom' }));
  $('#spUndo').addEventListener('click', () => { const u = SP.undo.pop(); if (u) spSet(JSON.parse(u), true); });
  $('#spPinA').addEventListener('click', () => { SP.A = SP.res; spCmp(); }); $('#spPinB').addEventListener('click', () => { SP.B = SP.res; spCmp(); });
  $('#spDay').addEventListener('input', e => spDay(+e.target.value)); $('#spPlay').addEventListener('click', spPlay);
  $('#spFixes').addEventListener('click', e => { const b = e.target.closest('[data-fix]'); if (!b) return; const f = SP.fixes[+b.dataset.fix]; SP.A = SP.res; spSet({ ...f.f.apply(SP.cfg), preset: 'custom' }); SP.B = SP.res; spCmp(); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-sim]'); if (!b) return; SP.day = 0; spSet(spPresetCfg(b.dataset.sim)); show('spread'); if (!reduce) setTimeout(spPlay, 300); });
}
// ---------- How drugs work ----------
function drugJourney(k) {
  const A = AGENTS[k]; if (A.rt) { const kill = -A.rt.fx * Math.log10(A.rt.sf); return { unit: 'log kill per course', st: [['In field, floating cells', kill], ['In field, nodule core', kill], ['Outside the field', 0]], thr: 1, note: 'Radiation is not limited by depth or CSF flow, only by the field. Field: ' + (A.rt.field === 'all' ? 'whole neuraxis.' : 'bulky sites only.') }; }
  if (A.imm) { const r = A.imm.resp; return { unit: '% of maximum immune kill', st: [['Dose, IT plus IV', 100], ['T-cell activation by week 3', 63], ['Floating cells', 63 * r], ['Nodule surface', 63 * r], ['Nodule core, 3 mm', 63 * r * Math.exp(-3 / A.imm.lam)]], thr: 25, note: 'A sketch: the model treats the immune effect as building over three weeks and reaching about ' + (r * 100).toFixed(0) + '% of its potential.' }; }
  const r = spSimulate({ pattern: 'nodular', T: 21, regimen: [{ agent: k, start: 0, stop: 21 }], lite: true }).avg;
  const st = A.sys ? [['Blood, unbound', r.plasma.mean, r.plasma.above], ['Lumbar CSF', r.lumb.mean, r.lumb.above], ['Ventricles', r.lv.mean, r.lv.above], ['Nodule surface', r.surf.mean, r.surf.above], ['Nodule core, 3 mm', r.core.mean, r.core.above]] : [[A.it.node === SP_LP ? 'Lumbar CSF, at injection' : 'Ventricle, at injection', A.it.node === SP_LP ? r.lumb.mean : r.lv.mean, A.it.node === SP_LP ? r.lumb.above : r.lv.above], ['Cervical CSF', r.cerv.mean, r.cerv.above], [A.it.node === SP_LP ? 'Ventricles' : 'Lumbar CSF', A.it.node === SP_LP ? r.lv.mean : r.lumb.mean, A.it.node === SP_LP ? r.lv.above : r.lumb.above], ['Nodule surface', r.surf.mean, r.surf.above], ['Nodule core, 3 mm', r.core.mean, r.core.above]];
  return { unit: '× EC50, average over 3 weeks', st, thr: 1, note: 'Bars show the average level over three weeks; the figure under each bar is the share of time above EC50. Values come from the spread simulator and are illustrative.' };
}
function drawJourney() {
  const svg = $('#dJourney'), W = svg.clientWidth, H = svg.clientHeight; if (!W) return; const J = SP.j, n = J.st.length, log = J.unit.startsWith('×');
  const m = { l: 44, r: 12, t: 30, b: 70 }, bw = Math.min(64, (W - m.l - m.r) / n * 0.5), X = i => m.l + (i + 0.5) * (W - m.l - m.r) / n;
  const lo = log ? -2 : 0, hi = log ? 2 : Math.max(J.thr * 2, ...J.st.map(s => s[1])) * 1.1, Y = v => { const y = log ? Math.log10(Math.max(v, 0.01)) : v; return m.t + (1 - (Math.min(y, hi) - lo) / (hi - lo)) * (H - m.t - m.b); };
  let g = ''; const ticks = log ? [0.01, 0.1, 1, 10, 100] : nice(0, hi, 4);
  for (const v of ticks) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text class="m" x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(J.thr)}" y2="${Y(J.thr)}" stroke="var(--gold)" stroke-dasharray="5 4" stroke-width="1.5"/><text class="m" x="${W - m.r}" y="${Y(J.thr) - 5}" text-anchor="end" style="fill:var(--gold)">${log ? 'EC50' : J.unit.startsWith('log') ? '1 log' : 'meaningful'}</text>`;
  J.st.forEach((s, i) => { const x = X(i), v = s[1], ok = v >= J.thr, y = Y(Math.max(v, log ? 0.01 : 0)), y0 = Y(log ? 0.01 : 0);
    g += `<rect x="${x - bw / 2}" y="${y}" width="${bw}" height="${Math.max(1, y0 - y)}" rx="3" style="fill:${ok ? 'var(--csf)' : 'var(--gad)'}"/>`;
    g += `<text x="${x}" y="${Math.max(14, y - 6)}" text-anchor="middle">${log ? fmt(v, v < 0.1 ? 3 : 2) : fmt(v, 1)}</text>`;
    const words = s[0].split(' '), l1 = [], l2 = []; words.forEach(w => (l1.join(' ').length + w.length < 13 && !l2.length ? l1 : l2).push(w));
    g += `<text x="${x}" y="${H - m.b + 18}" text-anchor="middle">${esc(l1.join(' '))}</text><text x="${x}" y="${H - m.b + 34}" text-anchor="middle">${esc(l2.join(' '))}</text>`;
    if (s[2] != null) g += `<text class="m" x="${x}" y="${H - m.b + 52}" text-anchor="middle">${(s[2] * 100).toFixed(0)}% of time</text>`;
    if (i > 0 && log && J.st[i - 1][1] > 0) { const f = v / J.st[i - 1][1]; if (f < 0.34) g += `<text class="m" x="${(X(i - 1) + x) / 2}" y="${Math.min(Y(J.st[i - 1][1]), Y(Math.max(v, 0.01))) - 22}" text-anchor="middle" style="fill:var(--gad)">${f < 0.001 ? '×<0.001' : '×' + fmt(f, 2)}</text>`; } });
  g += `<text class="m" x="${m.l}" y="14">${esc(J.unit)}</text>`;
  svg.innerHTML = g;
}
function renderDrugs() {
  $('#dList').innerHTML = AG_KEYS.map(k => `<button type="button" data-drug="${k}" aria-pressed="${k === SP.drug}">${esc(AGENTS[k].short)}<small>${esc(AGENTS[k].route)}</small></button>`).join('');
  const k = SP.drug, A = AGENTS[k], M = MECH[k]; SP.j = drugJourney(k);
  $('#dHead').innerHTML = `<h3>${esc(A.name)}</h3><p class="small muted" style="margin:4px 0 8px">${esc(A.ex)} ${A.src.map(s => `<button class="chip s" data-ref="${s}" type="button">${s}</button>`).join(' ')}</p>`;
  $('#dNote').textContent = SP.j.note; drawJourney();
  $('#dHow').innerHTML = M.how.map(([t, s]) => `<li>${esc(t)} ${tagHtml(s)}</li>`).join('');
  $('#dFail').innerHTML = M.fails.map(id => { const f = FAILS2.find(x => x.id === id); return `<div style="padding:6px 0;border-bottom:1px solid var(--line)"><b>${esc(f.name)}</b><br><span class="small">${esc(f.what)}</span><br><button class="btn sm" data-sim="${f.demo}" type="button">Show me</button> <button class="btn sm" data-view="failure" type="button">All failure modes</button></div>`; }).join('') + '<h3 style="margin-top:12px">Possible fixes</h3><ul class="mlist">' + M.fixes.map(([t, s, p]) => `<li>${esc(t)} ${tagHtml(s)}${p ? ` <button class="btn sm" data-sim="${p}" type="button">Simulate</button>` : ''}</li>`).join('') + '</ul>';
}
function renderFM() {
  const st = s => ({ human: 'tested in humans', practice: 'used in practice', randomized: 'randomized trial', registered: 'trial registered', consensus: 'consensus advice', preclinical: 'preclinical', 'mouse only': 'mouse only', 'phase 1': 'phase 1', withdrawn: 'withdrawn', principle: 'general principle' }[s] || s);
  $('#fmTbl').innerHTML = '<thead><tr><th>Failure mode</th><th>What happens</th><th>Hits</th><th>Evidence</th><th>What you would see</th><th>Possible fixes</th><th></th></tr></thead><tbody>' + FAILS2.map(f => `<tr><td><b>${esc(f.name)}</b></td><td>${esc(f.what)}</td><td class="small">${f.hit.map(h => esc(AGENTS[h].short)).join(', ')}</td><td>${f.ev.map(s => `<button class="chip s" data-ref="${s}" type="button">${s}</button>`).join(' ') || '<span class="small muted">model and principle</span>'}</td><td class="small">${esc(f.sign)}</td><td>${f.fixes.map(([t, s, src]) => `<div>${esc(t)} <span class="st">${esc(st(s))}</span> ${src ? `<button class="chip s" data-ref="${src}" type="button">${src}</button>` : ''}</div>`).join('')}</td><td><button class="btn sm pri" data-sim="${f.demo}" type="button">Show me</button></td></tr>`).join('') + '</tbody>';
}
