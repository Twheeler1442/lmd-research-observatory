# LMD Research Observatory

<p>
<a href="https://twheeler1442.github.io/lmd-research-observatory/"><img alt="Open the LMD Research Observatory in your browser" src="https://img.shields.io/badge/%E2%96%B6%20Open%20in%20browser-1A355E?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
<a href="https://github.com/Twheeler1442/lmd-research-observatory/archive/refs/heads/main.zip"><img alt="Download the LMD Research Observatory" src="https://img.shields.io/badge/Download%20and%20run%20offline-BF8400?style=for-the-badge&logo=github&logoColor=white"></a>
<a href="#build-and-test"><img alt="Build the LMD Research Observatory from source" src="https://img.shields.io/badge/Run%20from%20source-576674?style=for-the-badge&logo=python&logoColor=white"></a>
</p>

An interactive research workstation for **leptomeningeal disease (LMD)**: cancer that spreads into the cerebrospinal fluid (CSF) and the membranes around the brain and spine. It simulates disease spreading along the neuraxis, shows how each kind of treatment travels from dose to target, explains why treatments fail, and tests possible fixes, with every published claim traceable to its source.

![Spread and treat](docs/screenshots/spread-and-treat.jpg)

> **Research tool, not medical advice.** The mechanisms are real; the simulator's magnitudes are illustrative and uncalibrated. Nothing here forecasts a patient or recommends a treatment. FS-01 is a fictional case, kept separate from published cohorts throughout.

## What it does

| View | What you do there |
|---|---|
| **Spread and treat** | Play a 180-day simulation of disease seeding along 60 linked segments (ventricles, cisterns, convexity, cervical to sacral spine). Build a regimen from 9 treatment types, add a CSF flow block or a resistant subclone, pin two scenarios and compare. |
| **How drugs work** | Follow a pill, antibody, intrathecal drug, checkpoint inhibitor or radiation from dose to blood, CSF, deposit surface and deposit core. Bars show where exposure drops below EC50. |
| **Why they fail** | Ten failure modes (barrier and efflux, fast clearance, uneven distribution, flow obstruction, depth inside nodules, out of field, resistance, microenvironment, measurement blind spot, stopping early) with evidence, signatures, graded fixes and a one-click demo. |
| **Atlas** | Rotatable 3D brain and spine. Plays the spread simulation on the anatomy, with CSF glowing by drug level, or shows the FS-01 case. Tap a structure to see what is measured there and which sources back it. |
| **FS-01 fitting** | Plasma, CSF and deposit PK/PD model with five rival explanations (M0 to M4), two-stage fitting, likelihood bands, an exposure-versus-sensitivity ridge, sensitivity analysis, leave-one-out challenge, release checks and a run registry. |
| **Next observation** | Ranks candidate measurements by expected information gain about which model is true, with cost, feasibility and burden kept as separate axes. |
| **Evidence notebook** | 20 indexed records with alias-aware search (neoplastic meningitis, carcinomatous meningitis, and so on), a contrary-evidence pass, provenance tracing and a literature cutoff clock. |
| **Hypothesis ledger** | Seven hypotheses scored on five separate axes, never collapsed into a probability. Predictions can be sealed with a timestamped hash. |
| **Treatment history, Cell inspector, Coverage** | Study-family timeline, synthetic cells with measured-versus-assumed features, coverage report, release gates and a parameter registry. |
| **Research assistant** | Seven typed actions: `search_evidence`, `trace_claim`, `compare_studies`, `propose_hypotheses`, `run_registered_model`, `compare_runs`, `simulate_spread`. Runs on a local reasoning engine; inside a Claude artifact it can call Claude with the same actions. |

| | |
|---|---|
| ![How drugs work](docs/screenshots/how-drugs-work.jpg) | ![Why they fail](docs/screenshots/why-they-fail.jpg) |
| ![3D atlas](docs/screenshots/atlas-3d.jpg) | ![FS-01 fitting](docs/screenshots/fs01-fitting.jpg) |

## Run it

| Where | How |
|---|---|
| **In your browser** | [twheeler1442.github.io/lmd-research-observatory](https://twheeler1442.github.io/lmd-research-observatory/) |
| **On your own device** | [Download the zip](https://github.com/Twheeler1442/lmd-research-observatory/archive/refs/heads/main.zip), unzip it and double-click `index.html`. Everything runs locally in the browser; the 3D atlas and fonts load Three.js r128 and IBM Plex from a CDN, so they need a connection the first time. |
| **From source** | `python3 build.py` assembles `index.html` from `src/` (see below). |

It is one self-contained file served straight from the `main` branch by GitHub Pages.

## Build and test

```bash
python3 build.py        # assembles index.html from src/
node tests/engine.test.js   # 14 checks on both engines
```

The tests cover mass balance, nonnegative states, the zero-effect case, determinism, the known M1/M2 ambiguity, rejection of M0 and M4 on FS-01, the FS-01 discordance pattern, depth as the leading failure for bulky nodules, ventricular over lumbar delivery for thin coatings, and resistance as the leading failure for a penetrant pill.

## How it is built

```
src/
  model.js       PK/PD engine: plasma, CSF and deposit compartments, RK4, observation model,
                 censored likelihood, Nelder-Mead, Akaike weights, value of information
  spread.js      Spatial engine: neuraxis graph, CSF drug transport (explicit cranial flow,
                 implicit Thomas solve for spinal mixing), seeding, deposits, depth-limited
                 penetration, radiation fields, resistance, counterfactual attribution, fixes
  data.js        Evidence corpus, claims, regions, hypotheses, coverage
  content.js     Drug mechanisms, failure modes, presets
  spread_ui.js   Spread and treat, How drugs work, Why they fail
  app.js         Other views, Three.js atlas, charts, assistant, routing
  shell.html     Markup and styles
build.py         Inlines src/ into index.html
tests/           Node engine tests
docs/            Original blueprint and screenshots
```

### Spread-and-treat engine

- **Geometry.** 60 nodes: lateral ventricles, third and fourth ventricles, basal cisterns, convexity (CSF absorption), then cervical, thoracic, lumbar and sacral spine branching from the cisterns.
- **Drug transport.** Bulk flow carries CSF from the ventricles through the cisterns to the convexity. Spinal CSF mixes fast and pulsatile, solved implicitly. Systemic drugs enter through a blood-to-CSF exchange set by a penetration ratio; intrathecal drugs enter as boluses at the lumbar or ventricular site.
- **Cells.** Free-floating cells grow, die, settle toward the sacral sac and attach to the pia. Deposits grow logistically and shed cells. A resistant subclone carries its own sensitivity.
- **Depth.** Each deposit is split into four equal-volume shells. Drug from CSF decays with depth; systemic drug also arrives through leaky deposit vessels.
- **Radiation.** Ten daily fractions inside a field (bulky sites or the whole neuraxis). Radiation that covers a flow block clears it.
- **Why it fails.** Counterfactual attribution: the simulation reruns with one limitation removed (even distribution, full depth penetration, no barrier, no resistance, whole-neuraxis field, no stopping, full immune effect) and reports how much lower the burden would be and how much later progression would come.

### FS-01 PK/PD model

Amounts in plasma and CSF, concentration as amount over volume, dimensionally consistent fluxes, and a quasi-steady deposit concentration. Kill follows an Emax curve scaled by sensitivity. Stage 1 fits plasma and CSF levels; stage 2 fits burden. The five models differ only in deposit exposure (M1), deposit sensitivity (M2), both (M3) or a resistant subclone (M4). M1 and M2 fit FS-01 equally well, and the likelihood ridge shows why: a CSF measurement cannot identify deposit concentration.

## Evidence

| ID | Record | Type |
|---|---|---|
| S1 | BLOSSOM: osimertinib 80 mg in EGFR-mutant NSCLC with LM (J Clin Oncol 2024) | Phase II, single arm |
| S2, S3 | Proton craniospinal vs involved-field RT (J Clin Oncol 2022; JAMA Oncol 2025, same trial) | Randomized phase II |
| S4 | RADIATE-LM, NCT06500481 | Phase III registry |
| S5 | Lipocalin-2 iron acquisition in LM (Science 2020) | Human CSF plus mouse |
| S6, S7 | Leptomeningeal IFN-γ immunity (bioRxiv 2023; Nature 2025, same study) | Human specimens plus mouse |
| S8, S9 | SNO and ASCO consensus reviews (Neuro-Oncology 2024, 2026) | Consensus |
| S10 | EANO-ESMO guideline, MRI classification | Guideline |
| S11 | The anatomic basis of LM (J Exp Med 2024) | Review |
| S12, S20 | Intrathecal trastuzumab phase I/II (Neuro-Oncology 2023; 2019 abstract, same study) | Phase I/II |
| S13 | Intrathecal plus IV nivolumab (Nat Med 2023) | Phase 1/1b |
| S14 | Radionuclide CSF flow studies in LM | Imaging study |
| S15, S18 | P-gp and BCRP efflux of EGFR inhibitors | Preclinical |
| S16 | MD Anderson intrathecal chemotherapy explainer (2026) | Institutional |
| S17 | Carcinomatous meningitis review, focal RT to bulky disease | Review |
| S19 | DepoCyte (liposomal cytarabine) withdrawal, EMA 2018 | Regulatory |

Gaps are flagged in the app rather than hidden: a failed Europe PMC import, S3 numbers not extracted, S11 and S14 identifiers inferred, S15, S17 and S18 years unverified.

## Limits

- The spread simulator is a mechanism explorer. Doses, penetration lengths, growth rates and kill rates are illustrative; no parameter is fitted to patient data.
- Intrathecal penetration depth into tissue is an assumption; no indexed source gives a number.
- Immunotherapy is a sketch: the immune effect ramps over three weeks to a fixed fraction of its maximum.
- The FS-01 dataset is synthetic.

## Roadmap

Built against the release gates in [`docs/blueprint.md`](docs/blueprint.md):

1. Evidence vertical slice: 20 records, extraction gaps flagged. **In progress**
2. Executable baseline: mass balance, units, zero-effect, replay and ambiguity checks pass. **Release**
3. Real-study benchmark: one reproduction claim (BLOSSOM CSF ratio). **In progress**
4. Interactive investigation: question to source to simulation to export. **In progress**
5. Historical discovery: adjacent disciplines, OCR, dated snapshots. **Not started**
6. Research validation: independent data and a prospectively sealed prediction. **Not started**
