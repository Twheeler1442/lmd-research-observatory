// Engine tests: node tests/engine.test.js
// Loads src/model.js and src/spread.js into one module scope, then checks release-gate properties.
const fs = require('fs');
const path = require('path');
const os = require('os');

const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8').split("if (typeof module !== 'undefined')")[0];
const tmp = path.join(os.tmpdir(), 'lmd-engine-' + process.pid + '.js');
fs.writeFileSync(tmp, src('model.js') + '\n' + src('spread.js') + '\nmodule.exports = { baseParams, makeScenario, fitPK, fitModel, simulatePK, simulatePD, akaike, spSimulate, spAttribute, spFixes, AGENTS };');
const E = require(tmp);
fs.unlinkSync(tmp);

let pass = 0, fail = 0;
const check = (name, ok, detail) => { if (ok) { pass++; console.log('  pass  ' + name + (detail ? '  (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + name + (detail ? '  (' + detail + ')' : '')); } };

console.log('PK/PD model');
const base = E.baseParams();
const pk = E.simulatePK(base, 120);
check('mass balance', pk.massErr < 1e-9, 'max relative error ' + pk.massErr.toExponential(1));
check('nonnegative PK states', pk.minState >= -1e-12);

const z = eps => { const p = Object.assign({}, base, { kmax: 0, eps }); const s = E.simulatePD(p, pk, 90, 40); return s.nd[s.nd.length - 1]; };
check('zero-effect case: exposure irrelevant when kill is off', Math.abs(z(1) - z(0.1)) / z(1) < 1e-12);

const obs = E.makeScenario(20261209);
check('FS-01 scenario is deterministic', JSON.stringify(obs) === JSON.stringify(E.makeScenario(20261209)));
const pkf = E.fitPK(obs, base);
const b2 = Object.assign({}, base, { CL: pkf.CL, Qpc: pkf.Qpc });
const pkFit = E.simulatePK(b2, 60);
const fits = E.akaike(['M0', 'M1', 'M2', 'M3', 'M4'].map(m => E.fitModel(m, obs, b2, pkFit)));
const by = Object.fromEntries(fits.map(f => [f.model, f]));
check('known ambiguity: M1 and M2 indistinguishable on FS-01', Math.abs(by.M1.aic - by.M2.aic) < 2, 'ΔAIC ' + Math.abs(by.M1.aic - by.M2.aic).toFixed(2));
check('uniform sensitivity M0 is rejected', by.M0.daic > 10, 'ΔAIC ' + by.M0.daic.toFixed(1));
check('mixed population M4 is rejected', by.M4.daic > 10, 'ΔAIC ' + by.M4.daic.toFixed(1));

console.log('Spread-and-treat engine');
const run = (pattern, regimen, extra) => E.spSimulate(Object.assign({ pattern, f0: 0.01, obstruct: 'none', T: 180, regimen }, extra || {}));
const fs01 = run('nodular', [{ agent: 'it_chemo_l', start: 0, stop: 56 }]);
check('FS-01 pattern: lumbar cytology falls while the nodule grows', fs01.lumbar[28] < fs01.lumbar[0] && fs01.maxd[28] > fs01.maxd[0], 'cytology x' + (fs01.lumbar[28] / fs01.lumbar[0]).toFixed(2) + ', nodule ' + fs01.maxd[0].toFixed(1) + ' to ' + fs01.maxd[28].toFixed(1) + ' mm');
const attr = E.spAttribute(fs01);
check('depth is the leading failure for a bulky nodule under IT chemo', attr[0].k === 'depth', 'top: ' + attr[0].k);
const fixes = E.spFixes(fs01, attr);
check('at least one catalogued fix delays progression', fixes.some(f => f.dProg > 0), fixes.slice(0, 3).map(f => f.f.id + ' +' + f.dProg + 'd').join(', '));

const lp = run('linear', [{ agent: 'it_chemo_l', start: 0, stop: 56 }]);
const vent = run('linear', [{ agent: 'it_chemo_v', start: 0, stop: 56 }]);
const score = s => s.prog == null ? 999 : s.prog;
check('thin coating: ventricular delivery outlasts lumbar delivery', score(vent) > score(lp), 'lumbar day ' + lp.prog + ', ventricular day ' + vent.prog);

const pill = run('nodular', [{ agent: 'pill_hi', start: 0, stop: 180 }]);
const pillAttr = E.spAttribute(pill);
check('penetrant pill: resistance is the leading failure', pillAttr[0].k === 'resist', 'top: ' + pillAttr[0].k);

const none = run('nodular', []);
check('natural history grows', none.tot[180] > none.tot[0]);
check('simulation is deterministic', JSON.stringify(run('nodular', [{ agent: 'it_chemo_l', start: 0, stop: 56 }]).tot) === JSON.stringify(fs01.tot));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
