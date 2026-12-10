# Leptomeningeal Disease Research Observatory
## Engineering blueprint for an evidence-backed, multiscale research assistant

**Mission.** Help a researcher trace how a particular cancer survives in the fluid and tissues surrounding the brain and spine, reconstruct what past interventions accomplished, and identify the next observation most likely to distinguish competing explanations for failure. The long-term scientific goal is durable elimination of disease with preserved neurological function. The software deliverable is a reproducible investigation that another team can challenge and rerun.

**Opening investigation.** A fictional study reports fewer malignant cells in lumbar cerebrospinal fluid (CSF) while an enhancing spinal deposit enlarges. Ask the assistant, “Find this pattern across the literature. What could produce it? Show me which measurements would change your answer.” Follow the question through historical papers, a rotatable spine, two executable models, and a ranked list of unresolved questions. Keep the fictional scenario visibly separate from the published cohorts used to investigate it.

### 1. Design the conversation around scientific actions

| User action | Assistant action | What appears on screen |
|---|---|---|
| Explain where disease lives | Retrieve anatomy and subtype-specific observations | Brain and spine, CSF spaces, surface deposits and sampling sites. Clicking a region reveals supporting sources. |
| Trace a finding backward | Follow references, trial identifiers and earlier names for the disease | A dated chain from review to primary result to original measurement, with gaps visible. |
| Ask why a therapy failed | Extract outcome, comparator, prior treatment, timing and uncertainty | Rival explanations and a prediction that could contradict each one. |
| Borrow an idea from another field | Translate the idea into a mechanism, measurable variables and boundary conditions | Side-by-side source problem and LMD problem. Unsupported transfers remain labeled analogies. |
| Run a comparison | Validate units and parameters, execute the registered model and log inputs | Paired trajectories, uncertainty bands, parameter sensitivity and a reproducible run ID. |
| Challenge a result | Rerun with a different assumption, null model or omitted study | Which conclusions survive, which reverse and why. |

Keep the assistant visible alongside every view. “Why does this region glow?” should open the exact MRI observation or model output responsible. Use separate controls for observation time, simulation time and literature cutoff date. Three clocks answer three different questions.

### 2. Build historical reach as a searchable evidence system

Start with LMD papers, registered trials, supplementary tables and openly accessible datasets. Expand outward from a named mechanism into oncology, neuroscience, pharmacology, immunology, transport physics, control theory, ecology and statistics. Add public-domain monographs and licensed historical archives where appropriate. Universal coverage is unattainable. Give the researcher a live coverage report listing indexed collections, publication years, languages, full-text availability, inaccessible citations, last sync and failed imports.

1. **Discover.** Use Europe PMC for biomedical literature and available full text, OpenAlex for citation links across disciplines, and ClinicalTrials.gov for registry records. Search historical aliases including neoplastic meningitis, carcinomatous meningitis and leptomeningeal carcinomatosis. Record original wording alongside normalized concepts. Track study enrollment dates separately from publication dates. [Europe PMC](https://europepmc.org/RestfulWebService) · [OpenAlex](https://help.openalex.org/api/) · [ClinicalTrials.gov](https://clinicaltrials.gov/data-api/api)
2. **Recover.** Follow backward and forward citations. For historical scans, preserve the page image reference, OCR text, language, translation and confidence. Require human verification of OCR-derived numbers before fitting. Respect source permissions and store metadata for inaccessible material.
3. **Extract.** Capture cancer lineage and subtype, age group, prior therapy, anatomical compartment, route of administration, sample site, time point, outcome definition, population at risk, units and uncertainty. Save the source passage or table coordinates wherever licensing allows. Record “unreported” explicitly.
4. **Reconcile.** Link registry, abstract, paper, correction and follow-up report to one study family. Record overlapping cohorts, retractions, negative findings and missing results. A later publication of the same trial cannot serve as independent validation.
5. **Retrieve.** Combine lexical search for historical terminology, vector search for related mechanisms and graph traversal for provenance. Rerank first by relevance to the question, then by directness of evidence. Give contrary evidence its own retrieval pass.
6. **Replay history.** Freeze a corpus at a date, generate and seal hypotheses, then reveal later studies. Block later abstracts, citation edges, database annotations and revised documents. An LLM trained on later material can still leak knowledge. Label model-assisted historical replay exploratory unless the entire predictive path satisfies the cutoff. Use prospectively sealed predictions as the stronger test.

### 3. Give evidence a schema that can express disagreement

| Record | Minimum fields |
|---|---|
| Source and study | Stable identifiers, version, rights, date, cohort ID, overlapping cohorts, correction status |
| Observation | Study, anatomical site, specimen, assay, time, numerical value, units, detection limit, missingness and provenance |
| Claim | Subject, relationship, object, direction, population, species, evidence type, supporting and conflicting observations |
| Hypothesis | Mechanism, rival, scope, predicted observation, falsifier, assumptions, novelty search and status |
| Parameter | Definition, units, applicable compartment, measured or assumed value, plausible range, source and uncertainty |
| Simulation run | Model version, input snapshot, solver, seed, comparison group, configuration, outputs, fit diagnostics and limitations |

Use PostgreSQL and object storage first. Implement evidence edges as relational tables with typed relationships such as measured_in, contradicts, derived_from and same_cohort_as. Add a separate graph database only if measured query performance warrants it. Preserve differences between mechanistic plausibility, associations in humans, comparative clinical outcomes and simulation outputs. A single confidence percentage hides those differences.

### 4. Connect the cell to its location

LMD from solid tumors describes metastatic cells in the leptomeninges and CSF. The originating cancer determines the biological starting point. Represent cell phenotype as a distribution within a cohort. A synthetic cell shown in 3D should reveal the measured features and assumptions used to construct it. [Anatomical review](https://pubmed.ncbi.nlm.nih.gov/38451255/) · [Clinical consensus](https://pubmed.ncbi.nlm.nih.gov/38902944/)

| Scale | First implementation | Advanced extension with a data prerequisite |
|---|---|---|
| Cell | Sensitive and less-sensitive populations, treatment target, net growth and loss | Infer state distributions from patient-linked single-cell measurements. Keep cells from the same patient together in train/test splits. |
| Local environment | Free-floating cells and attached deposits with separate exposure | Investigate nutrient availability or immune state where a dataset measures the proposed mechanism. Model iron dependence as a scoped hypothesis. [Primary research](https://pubmed.ncbi.nlm.nih.gov/32675368/) |
| Fluid and tissue | Plasma, CSF and nodule compartments with transport and clearance | Add cranial and spinal compartments when sampling locations and timing support separate estimates. Require anatomical geometry and flow data before making patient-specific spatial claims. |
| Whole disease | Track central nervous system burden, extracranial progression and treatment timing separately | Test whether a reseeding term improves predictions in an independent cohort with relevant longitudinal observations. |
| Measurement | Map latent burden to sample results and imaging separately | Add assay limits, sampling variability, scan intervals and missing follow-up. Model neurological function as a separate outcome when measured. |

### 5. Give the assistant a scientific computing backend

Start with a transparent pharmacokinetic/pharmacodynamic model. Pharmacokinetics describes where a drug goes over time. Pharmacodynamics describes the effect of the resulting exposure. Use a separate observation model to describe what a researcher actually sees.

For a minimal research implementation, track amount in each compartment, compute concentration as amount divided by compartment volume, and move drug between compartments with dimensionally consistent fluxes. Within each location, update cell burden using growth, loss associated with local exposure and sensitivity, and any explicitly assumed exchange. Fit observed plasma and CSF values before introducing unobserved tissue parameters. A CSF measurement alone cannot identify local nodule concentration.

**Candidate comparisons.** M0 assumes uniform sensitivity and exposure. M1 allows reduced nodule exposure. M2 allows reduced nodule sensitivity. M3 includes both. Fit each against identical observations. Plot the joint parameter surface. If tissue exposure and sensitivity trade off along a ridge, multiple parameter pairs explain the observations equally well. Report the ambiguity even when one optimizer returns a precise-looking answer.

**Tools.** Begin with Python, SciPy and a versioned model registry. Add PyMC or an equivalent Bayesian fitting engine for hierarchical inference and posterior predictive checks. Use global sensitivity analysis to identify which assumptions drive a result. Add spatial transport or agent-based cell models only when there is a distinct prediction and enough data to evaluate it. A finer grid can produce a more detailed picture without improving biological accuracy.

**Value of information.** For each candidate measurement, simulate plausible results under competing models, update their relative support and estimate the expected reduction in uncertainty. Rank measurements against cost, feasibility and burden as separate axes. Record how the ranking changes under alternate priors. Human researchers decide whether any collection is appropriate.

### 6. Reconstruct what has been tried

| Seed investigation | What to reproduce | What to avoid inferring |
|---|---|---|
| BLOSSOM, osimertinib in EGFR-mutant lung cancer | Extract eligibility, prior treatment, reported response criteria and available plasma/CSF summaries. Compare model output at the published sampling times. [Study](https://pubmed.ncbi.nlm.nih.gov/38828959/) | A single-arm cohort cannot establish a counterfactual outcome for a different treatment. |
| Proton craniospinal versus involved-field radiation | Reconstruct the randomized comparison, anatomical scope, endpoints and uncertainty. Link follow-up publications under the same trial. [Final analysis](https://pubmed.ncbi.nlm.nih.gov/40906462/) | A group-level difference cannot identify which individual deposit accounted for the benefit. |
| Intrathecal treatment, including HER2-directed approaches | Compare route, target, disease distribution, CSF flow and endpoint across studies. [Consensus review](https://pubmed.ncbi.nlm.nih.gov/38902944/) | Cross-study survival differences cannot rank therapies across dissimilar populations. |
| Iron acquisition and local immune biology | Trace which observations came from human specimens and which mechanisms were tested in experimental models. [Iron study](https://pubmed.ncbi.nlm.nih.gov/32675368/) · [Immunity study](https://pubmed.ncbi.nlm.nih.gov/36993586/) | A plausible vulnerability does not establish a safe or effective human treatment. |

Build a failure catalog that separates confirmed causes, explanations suggested by investigators, and explanations introduced by the assistant. Include trial-level explanations such as low enrollment, imprecision, endpoint choice and differing assessment schedules. Some trials leave the biological question open. [SNO/ASCO research consensus](https://doi.org/10.1093/neuonc/noag126)

### 7. Turn cross-disciplinary history into testable hypotheses

An analogy earns a simulation only after identifying a shared mathematical or causal structure, a feature that breaks the analogy, a measurable prediction and a credible rival.

| Field | Transferable question | How to test the transfer |
|---|---|---|
| Transport engineering | Can a measurement in circulating fluid overstate exposure inside a deposit? | Compare lumped and diffusion-limited models on held-out exposure or spatial observations. Record uncertain geometry and binding. |
| Control theory | Can different internal disease states generate the same sequence of clinical observations? | Test observability and parameter identifiability. Simulate a second observation and quantify whether it separates the states. |
| Ecology | Could a resource constraint create a dependency specific to a local environment? | Begin with the LMD iron literature. Ask whether a predicted association reproduces across independent patients, subtype and specimen. |
| Evolutionary biology | Is apparent resistance compatible with selection from an initially mixed population? | Compare mixture and uniform-sensitivity models. Test longitudinal molecular evidence where available. Aggregate burden alone may fit either. |
| History of clinical research | Could an apparent improvement follow a change in who was enrolled or how disease was measured? | Align eligibility, follow-up and endpoint definitions across eras. Reanalyze comparable groups if data permit. |

Maintain a hypothesis ledger. Rank entries by direct evidence, independent corroboration, discriminating prediction, data availability and feasibility of falsification. Expose the axes so a promising but weakly evidenced idea remains visible. Never convert this ranking into a numerical probability of cure.

### 8. Implement the assistant and visual workspace

Use React and Three.js for the anatomical atlas, Python/FastAPI for orchestration, background workers for long simulations, and object storage for run artifacts. A single tool-using LLM can coordinate the first release. The model asks the evidence service for facts and the numerical service for calculations. Cache repeated retrieval and identical runs using source and configuration hashes.

Expose six typed actions: search_evidence, trace_claim, compare_studies, propose_hypotheses, run_registered_model and compare_runs. Validate all tool inputs. The simulator accepts named, versioned models and bounded configurations. Stream progress and uncertainty into the interface. A timeout returns an incomplete run status with its last checkpoint.

Build five linked views: an anatomical atlas, a cell inspector, a treatment history, a simulation workbench and an evidence notebook. Every result includes its cohort, time window and evidence status. Let users pin two runs side by side, switch one assumption and export the complete investigation. Use measured/simulated labels and distinct line patterns so color carries no essential meaning.

### 9. Build sequence and release gates

| Milestone | Build | Release when |
|---|---|---|
| 1. Evidence vertical slice | Curate 12–20 primary sources and reviews for EGFR-mutant lung cancer with LMD. Extract source tables, study lineage and endpoints. | A reviewer can trace every numeric answer in a frozen benchmark to the correct source, denominator and time point. Inaccessible data are flagged. |
| 2. Executable baseline | Implement plasma/CSF/nodule model and synthetic data generator. Add null, limited-exposure and limited-sensitivity variants. | Mass balance, unit consistency, nonnegative states, zero-effect cases and run replay pass. Known synthetic ambiguities are reported. |
| 3. Real-study benchmark | Reproduce eligible published summaries and label what is fitted versus independently evaluated. | Reproduction meets a preregistered tolerance appropriate to source precision. No holdout information enters fitting. Without suitable independent data, release only a reproduction claim. |
| 4. Interactive investigation | Connect chat, anatomical selection, evidence citations, scenario editing and run comparison. | A user can move from a question to source to simulation to exported notebook, then reproduce it in a clean environment. |
| 5. Historical discovery | Ingest adjacent disciplines, link corrections and same-cohort papers, add dated snapshots and analogy cards. | A blinded reviewer audits retrieved evidence, corroboration, novelty claims, contrary results and cutoff leakage. |
| 6. Research validation | Compare against simple baselines on independent data and prospectively register the next prediction. | Report errors, interval coverage, subgroup failures and whether extra complexity improves held-out performance. Escalate treatment-related interpretations for domain review. |

### 10. Definition of a successful first release

The flagship demo starts with two plausible explanations for the same clinical pattern. It retrieves relevant human evidence, identifies what was actually measured, fits or simulates both explanations, shows where their predictions overlap, and recommends a discriminating observation under explicit assumptions. The researcher can change the assumptions and watch that recommendation reverse or remain stable.

The first release succeeds even if the conclusion is “the available evidence cannot distinguish these mechanisms.” That result identifies precisely what future research would need to learn. Claims about durable control or cure ultimately require human clinical evidence and follow-up.
