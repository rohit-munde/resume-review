# Resume Review Engine — Architecture

Nov 24, 2026 · Rohit Munde

> **Stack note (Nov 29, 2026):** the project uses Java/Spring Boot for the backend, so read the Python libraries in section 5 as their Java equivalents: Apache PDFBox for PDF parsing, Apache POI for DOCX, and OpenHTMLtoPDF for the report. Prices and model names are as of the date above.

## TL;DR

Build a deterministic-first **workflow**, not an agent swarm: code parses and measures, cheap models extract, one stronger model judges against a fixed rubric, and code computes every score. V1 needs three LLM stages, zero MCP servers and no agent teams.

- **Pipeline:** parse (code) → fact + claim extraction (Haiku 5.5) → rubric assessment (Sonnet 5.5) → score engine (code) → coach/rewrites (Sonnet 5.5) → fabrication check (code + Haiku) → PDF (code).
- **Scores are never LLM numbers.** The model picks an anchored level (0–4) per criterion and must cite a resume span; code applies weights, caps and penalties.
- **The moat is the rubric, not the agents.** Keep it as versioned files (criteria, anchors, examples, policies) compiled into cached prompts. Package the same files as a Skill for internal tooling and V3, not as the production runtime.
- **Verification:** GitHub REST calls in code beat GitHub MCP for V1. The Resume Interview (V2) asks at most 3–7 questions, chosen by expected score impact.
- **Rough cost per review:** about $0.01 (cheap), $0.10–0.20 (standard), $0.50–1.00 (premium). See Cost.

**How to read this doc.** Statements with a source link are facts from current docs (as of the date above). Everything else is my design recommendation, to be validated on your own eval set.

## 1. Model strategy

Use Haiku 5.5 for extraction, Sonnet 5.5 for judgment and writing, and Opus 5.5 only for premium or escalated reviews. No orchestrator model is needed: your code orchestrates.

**Facts (current lineup and list prices, per million tokens)** — [models](https://platform.claude.com/docs/en/models/overview), [pricing](https://platform.claude.com/docs/en/about-claude/pricing):

| Model | Input / output | Batch (50% off) | Docs' positioning |
| --- | --- | --- | --- |
| Haiku 5.5 | $0.10 / $0.50 (prompts ≤100K tokens) | $0.05 / $0.25 | Classification, extraction, routing |
| Sonnet 5.5 | $2 / $10 | $1 / $5 | Balance of speed and intelligence |
| Opus 5.5 | $4 / $20 | $2 / $10 | Long-running agentic and knowledge work |
| Fable 5.2 | $8 / $40 | $4 / $20 | Demanding reasoning, long-horizon agents |

All four have 1M-token context and 128K max output. Cache hits cost 0.05–0.1× input, and the minimum cacheable prefix is 512 tokens on these models ([prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)). The `effort` parameter defaults to `medium` on Opus 5.5 and Haiku 5.5; the docs advise `low`/`medium` for extraction and classification and setting effort explicitly ([effort](https://platform.claude.com/docs/en/build-with-claude/effort)).

**Recommendation**

| Task | Model | Effort | Why |
| --- | --- | --- | --- |
| Fact extraction, section mapping, claim tagging, JD requirement parsing, interview-answer parsing | Haiku 5.5 | low | Schema-bound and high-volume; errors are caught by validators |
| Rubric assessment (all dimensions incl. projects, role fit, credibility) | Sonnet 5.5 | medium | Needs judgment against anchors; the quality-critical call |
| Coach: summary, fixes, rewrites | Sonnet 5.5 | medium | Writing quality matters; constrained to the fact ledger |
| Fabrication check on rewrites | Haiku 5.5 + code | low | A narrow yes/no per rewrite |
| Premium assessment, adjudication, interview planning | Opus 5.5 | medium–high | Senior profiles and disputed claims need deeper reasoning |
| Fable 5.2 | Don't use | — | 2× Opus price with no clear gain for a 2-page document |

**Escalation triggers** (Sonnet → Opus, all decided in code):

- Two Sonnet assessment runs disagree by more than one level on any weighted criterion.
- 8+ years of experience, staff/principal or manager-track targets, or research roles.
- More than 3 claims tagged `risky`, or parse confidence low (OCR path, scanned PDF).
- The user bought a premium review.

Extraction failures escalate Haiku → Sonnet only after a schema-validation retry fails. Run a model and effort sweep on your eval set before locking these choices, as the effort docs recommend.

## 2. Agent architecture

Use a sequential pipeline (prompt chaining with code checks between steps), with one optional parallel fan-out. Your "specialist agents" should be fixed prompt stages, not autonomous agents.

**Facts.** Anthropic's guidance separates *workflows* (predefined code paths) from *agents* (the model directs its own tool use). It recommends the simplest solution that works, workflows for well-defined tasks, and agents only for open-ended problems, since agents cost more and compound errors ([Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)). Agent teams are an experimental Claude Code feature that uses significantly more tokens and doesn't run in non-interactive or Agent SDK sessions ([agent teams](https://code.claude.com/docs/en/agent-teams)).

**Why a workflow fits.** A resume review has a known shape: the same inputs, the same rubric and the same report every time. Autonomy adds variance, which works directly against consistent scoring. The one open-ended task, digging through a GitHub repo, is a V3 premium feature.

**Your proposed agents, revised**

| Your example | Verdict | Replacement |
| --- | --- | --- |
| Resume fact extractor | Keep | **Extractor** (Haiku) → `ResumeFacts` + claim ledger, with span IDs |
| ATS/layout auditor | Replace with code | Parser + layout metrics; no LLM needed |
| Role-fit reviewer | Merge | Part of the **Assessor**; JD parsing is a separate Haiku call |
| Project-depth reviewer | Merge in V1 | Part of the **Assessor**; split out only if evals show attention dilution |
| Credibility/claim verifier | Split | Claim tagging in the Extractor; GitHub checks in code; status rules in code |
| Final resume coach | Keep | **Coach** (Sonnet), which cannot change scores |
| (missing) | Add | **Fabrication guard**: rewrites may not add tools, metrics or scope absent from the fact ledger |

**Minimum LLM stages: three** (Extractor, Assessor, Coach), plus a cheap guard call. Run JD parsing in parallel with extraction. In premium, run the Assessor twice and send disagreements to Opus (adjudication by code-detected disagreement, not by a debate between agents).

**Consistency levers.** Use structured outputs on every stage: they guarantee valid JSON and required fields through constrained decoding ([structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)). Note two limits: `minimum`/`maximum` aren't enforced by the API, so validate ranges yourself, and structured outputs can't be combined with citations. Also pin the rubric version, model ID and effort per review so any score can be reproduced.

## 3. Skills

Make the methodology a versioned **rubric package** in your repo, used as cached prompt blocks in production. Ship the same files as a Skill for internal tools and the V3 agentic mode, not as the V1 runtime.

**Facts** ([Agent Skills overview](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview)):

- A Skill is a directory with `SKILL.md` (YAML `name` ≤64 chars, `description` ≤1,024 chars) plus optional scripts, templates and reference files.
- Loading is progressive: about 100 tokens of metadata always, the body (under 5K tokens) when triggered, and other files only when read. Script code doesn't enter context; only its output does.
- On the API, Skills need the code execution tool and run in its container, with no network access and no runtime package installs.
- Skills are **not** covered by Zero Data Retention and are not HIPAA eligible. Custom Skills don't sync between claude.ai, the API and Claude Code.

**Why not Skills as the production runtime.** Progressive disclosure pays off when Claude must *choose* among many capabilities. Your pipeline already knows which rubric applies at each stage. A container adds latency and per-hour cost, and the no-ZDR status matters for resume PII. Cached system blocks give the same reuse at about 0.05–0.1× input price.

**Skills vs one giant system prompt.** Neither. Split the rubric into stage-specific blocks so each stage sees only what it judges: the Assessor gets criteria and anchors, the Coach gets the writing policy and rewrite examples. A giant prompt dilutes attention, and a Skill hides which instructions were actually loaded.

**What goes in the package (your IP)**

- Criteria and anchored levels 0–4 per dimension, with 2–3 example bullets per level.
- Level and role modifiers (fresher, 1–3 YOE, 4+ YOE; backend, frontend, data, ML).
- Claim taxonomy and status rules; plausibility heuristics.
- Reviewer policy: tone, banned phrases ("leverage", "dynamic", "results-driven"), the no-fabrication rule, how to phrase credibility warnings.
- JSON schemas for every stage; report templates.
- A golden set of labelled resumes with expected levels (also your eval suite).

**What stays out of it**

- **Scoring weights and caps.** Code reads them; the model never sees them, so it can't steer toward a number.
- User data, PII, API keys, model routing and prices.
- Parsing and layout code (lives in your services, not in a sandbox without network).

**SKILL.md for the internal/V3 Skill**

```
resume-review/
  SKILL.md            # when to use; the 7-step procedure; links below
  rubric/criteria.yaml        # dimensions, levels, anchors
  rubric/modifiers.yaml       # level and role adjustments
  policy/reviewer-policy.md   # tone, no-fabrication, banned phrases
  policy/claim-rules.md       # status definitions, plausibility
  examples/bullets-by-level.md
  schemas/*.json
  scripts/score.py            # same score engine as production
  scripts/layout_check.py
```

## 4. MCP and tools

V1 needs no MCP server. MCP helps when a model must explore on its own; your V1 checks are fixed, so plain API calls in code are cheaper, deterministic and testable.

**Facts.** The Messages API's MCP connector is in beta, connects only to remote HTTPS servers, supports tool calls only (no resources or prompts), and is not ZDR or HIPAA eligible ([MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)). The official GitHub MCP server offers a read-only mode and lets you enable only selected toolsets such as `repos` ([GitHub docs](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/configure-toolsets)). Resume and ATS MCP servers exist on community directories, for example an ATS linter that says its heuristics come from public vendor docs ([CV Mirror on mcp.so](https://mcp.so/servers/cv-mirror-mcp)), but none is official or validated.

| Integration | Concrete value | V1? | Better as code? |
| --- | --- | --- | --- |
| GitHub MCP (read-only, `repos`) | Lets a model browse a repo freely to judge architecture depth | No, V3 premium | Yes for V1: REST calls for repo metadata, file tree, commits by author, languages |
| PDF/DOCX parsing MCP | None over a library | No | Yes: PyMuPDF / python-docx in-process |
| JD retrieval | Fetches a pasted job URL | Optional | Prefer pasted JD text. For URLs, the API's web fetch tool has no extra charge beyond tokens ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)), or your own fetcher |
| Web search (company expectations) | Public engineering blog, stack hints | No, V3 | $10 per 1,000 searches; risky to infer expectations |
| Resume/ATS community MCPs | Ideas for heuristics | No | Yes: their logic is keyword overlap you can own and test. Unvetted third-party code also touches PII |
| Official MCP registry | Discovery only | — | Check it in V3 for vetted servers |

**Rule of thumb:** use MCP when the model decides what to look at; use code when you already know what to check.

## 5. Deterministic components

Anything measurable, countable or checkable runs in code. The LLM only judges meaning (impact, depth, fit) and writes. This cuts cost, removes variance and makes findings provable.

| Component | How | Why not an LLM |
| --- | --- | --- |
| PDF text + coordinates | PyMuPDF (`pymupdf4llm` for Markdown); Docling as fallback for odd layouts ([comparison](https://www.nutrient.io/blog/docling-alternatives/)) | Exact, fast, free; gives bounding boxes |
| DOCX | `python-docx` / `docx2python`, plus a PDF render for layout checks | Claude's PDF input doesn't accept .docx ([PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support)) |
| Scanned / no text layer | Detect empty text layer → send page images to Claude (about 1,568 tokens per page image) or OCR | Rare; flag "ATS cannot read this" as a top fix |
| Layout analysis | Column count from block x-positions, tables, images, text in headers/footers, font count, page count, margins | Geometry is math |
| ATS parse simulation | Compare plain-text reading order with visual order; check contact info outside headers; standard section titles | Simulates naive parsers reproducibly |
| Section detection | Heading dictionary + font-size heuristics; Haiku only when unresolved | 95% solvable by rules |
| Dates, tenure, gaps, YOE | `dateparser` + interval maths | LLMs miscount months |
| Bullet metrics | Length, leading verb, verb repetition, numbers present, first-person, tense consistency | Countable |
| Duplicates | `rapidfuzz` for near-duplicate bullets; embeddings optional | Countable |
| Spelling / grammar | LanguageTool with a tech-term allowlist | Cheap, consistent |
| URL checks | HTTP status, redirect target, domain type (GitHub, live demo, LinkedIn) | Network facts |
| GitHub evidence | REST: repo exists, owner match, fork flag, commit count by user, languages, recursive tree (Dockerfile, `.github/workflows`, tests, lockfiles) | File existence is a fact |
| Keyword coverage vs JD | Normalised skill taxonomy + synonym map | Must be reproducible |
| Score calculation | Score engine reading `weights.yaml` | Section 6 |
| Report PDF | HTML template → WeasyPrint (or Typst) | Same layout every time |

Send the LLM the parsed text with stable span IDs (`s12` = experience bullet 3) rather than the raw PDF. It's cheaper (a PDF page costs about 3,000–4,600 tokens as text plus image, per the PDF docs) and every finding can then cite a span.

## 6. Scoring system

The LLM never outputs a number. It rates each criterion on an anchored 0–4 scale and must cite span IDs; code validates the citations and computes every score.

**Anchored levels (every criterion):** 0 absent · 1 present but generic · 2 specific but unquantified or unclear scope · 3 specific, quantified, scoped, credible · 4 exceptional and externally evidenced. Each level has 2–3 example bullets in the rubric package.

**Content dimensions and weights (%)**

| Dimension | Example criteria | Fresher | 1–3 YOE | 4+ YOE |
| --- | --- | --- | --- | --- |
| Impact & results | outcome stated, metric with baseline, business relevance | 15 | 25 | 30 |
| Technical depth | concrete tools used for a reason, trade-offs, complexity | 20 | 20 | 15 |
| Projects | see section 9 rubric | 30 | 15 | 5 |
| Scope & ownership | personal role clear, team size, led or owned work | 0 | 5 | 15 |
| Credibility | from the claim ledger (section 7) | 10 | 10 | 10 |
| Clarity & writing | concise bullets, strong verbs, no filler, consistency | 15 | 15 | 15 |
| Role fit | requirement coverage with evidence (section 10) | 10 | 10 | 10 |

With no target role, Role fit's weight is spread proportionally over the rest. Role modifiers adjust criteria, not weights (for example, ML roles add "evaluation method stated" under Technical depth).

**Current score**

```latex
S = \min\Big(\text{cap},\ 100 \sum_d w_d \cdot \frac{1}{4 n_d}\sum_{c \in d} L_c\Big) - P
```

Here L is the validated level per criterion, w the level-specific weight, n the number of criteria in a dimension, and P the credibility penalty (3 points per `risky` claim, max 12).

**Validation rules in code** (these are what make the score hard to inflate):

- A level of 2 or higher with no valid span ID is cut to 1. A level of 4 needs external evidence (GitHub, live URL, interview answer).
- Impact is capped at 2 if no bullet contains a number (from the regex count, not the model's opinion).
- Any `risky` claim caps Credibility at 1.
- An ATS score under 50 caps the overall score at 65.

**ATS score** (fully deterministic, 0–100): parseability and reading order 35 · standard sections 15 · contact info and links 10 · formatting hazards (tables, columns, images, header/footer text) 15 · date consistency 10 · JD keyword coverage 15 (without a JD, spread over the rest).

**Projected score.** The Coach tags each fix with its criterion and type: `rewrite` (no new information needed), `needs_info` (the user must supply numbers) or `needs_work` (build or learn something). Code recomputes the score with:

- `rewrite` fixes raising their criterion by at most one level, never to 4.
- `needs_info` fixes counted only if answered in the interview; otherwise shown as an upper bound ("up to 74 if you add the numbers").
- `needs_work` fixes excluded; they appear in the action plan.
- The projection capped at 90.

**Preventing inflation**

- Anchors with real examples, and a golden set of about 100 labelled resumes run on every rubric or model change. Fail the build if mean absolute level error rises or any score moves more than 5 points.
- Monitor the live distribution: if the median drifts upward week over week, re-anchor.
- Run the Assessor without seeing the Coach's output, and the Coach cannot change levels.
- Weights are never shown to the model.

## 7. Claim and evidence verification

Keep a claim ledger: Haiku tags each claim and its context fields; code assigns the status from rules and evidence. Present statuses to users as **evidence strength**, never as accusations.

**Ledger entry:** `claim_id`, `span_id`, `type` (metric · scale · technology · architecture · ownership · buzzword), `text`, extracted context (`baseline`, `after`, `unit`, `scope`, `method`, `tool_detail`, `personal_role`), `evidence[]` (source: resume · github · url · interview), `status`, `confidence`.

**Status rules**

| Status | Rule |
| --- | --- |
| Verified | An external artifact confirms it: repo files or commits by the user, a live URL that works. Only possible for checkable claims; employer metrics are never "verified" |
| Supported | Internally specific: metric has baseline or unit and scope, or tech has a stated purpose and detail; or an interview answer supplied specifics |
| Ambiguous | Missing one key field: "40% faster" with no baseline; "100K users" with no type (registered, monthly active, concurrent) |
| Unsupported | Bare buzzword or skills-list-only entry with no bullet using it ("AI-powered", "microservices") |
| Risky | Implausible or contradicted: scale out of line with context (100K users on a 3-week college project), dates overlap, repo contradicts the claim (no Dockerfile behind "Dockerized"), or a fork presented as original |

**Examples**

| Claim | Typical start status | What raises it |
| --- | --- | --- |
| "Improved latency by 40%" | Ambiguous | Before/after (p95 800→480 ms), what changed, how measured |
| "Handled 100K users" | Ambiguous or Risky | User type, period, source of the number |
| "RAG-based system" | Unsupported | Embedding model, vector store, chunking, evaluation; repo imports a vector DB library |
| "AWS" | Unsupported | Named services the user configured; IaC or SDK in the repo |
| "Microservices" | Unsupported | Number of services, how they communicate; multiple service dirs + compose/k8s files |
| "Docker" | Unsupported | Dockerfile or compose in the repo |
| "AI-powered" | Unsupported | What model does what; otherwise suggest deleting the phrase |

**GitHub evidence mapping (code).** Docker → `Dockerfile`, `compose.yaml` · CI/CD → `.github/workflows/*` · tests → test dirs and file count · RAG → imports of FAISS, Chroma, pgvector, Pinecone or similar · AWS → `boto3`/AWS SDK, Terraform/CDK · authorship → share of commits by the user's login, fork flag, commit history spread over weeks (one giant commit is a warning). Use a GitHub App token for rate limits; public repos only in V1.

**Confidence** is a per-claim number for routing only: base by status (verified 0.95, supported 0.75, ambiguous 0.45, unsupported 0.3, risky 0.15), adjusted by evidence count. It decides interview questions; it never appears as a user-facing score.

## 8. Intelligent Resume Interview (V2)

Ask only the questions whose answers would change the score or unlock a rewrite: at most 5 by default, on one screen, each skippable. Selection and stopping are code; only the question wording and answer parsing use a model.

**Question selection.** Each candidate question targets one claim or weak bullet and gets a value:

```latex
V = w_{criterion} \times \Delta L_{possible} \times (1 - \text{confidence}) \times p_{answerable}
```

- Candidates: claims with confidence under 0.6 on criteria weighted 10% or more, plus top-weighted bullets at level 1–2.
- p\_answerable is lower for numbers a junior can't know (company revenue) and higher for personal facts (which AWS services you configured).
- Pick the top questions by V; group two claims from the same project into one question.

**Stopping condition** (first one that hits):

- Max questions reached: fresher 3–5, 1–3 YOE 5, 4+ YOE 7.
- Best remaining V would move the projected score by less than 1 point.
- The user skips two in a row, or taps "skip the rest".

**Question style.** Templates from the rubric package, filled by Haiku. One sentence, with tap options where possible plus free text and "I don't know":

- "You wrote 40% faster. Roughly what was it before and after, and what did you change?"
- "For 2,000 users: registered, monthly active, concurrent, or a load test?"
- "For the RAG system, which embedding model and vector store did you use?"
- "Which AWS services did you set up yourself?"

**How answers update the evidence model.** Haiku parses each answer into the ledger's context fields, tagged `source: interview`. Code re-runs the status rules: a specific answer moves Ambiguous → Supported; "I don't know" or a vaguer answer keeps the status and the Coach suggests softening the claim ("improved latency" with the method, dropping the 40%). The Assessor re-runs only on the affected criteria, and the Coach may now use the user's numbers in rewrites.

**Avoiding annoyance**

- Never ask what the resume already states, or anything that can't change the report.
- Show why: "Answering this could raise Impact from 2 to 3."
- Show progress (2 of 4) and keep the whole flow under about 3 minutes.
- Give the full report even if every question is skipped.

## 9. Project quality rubric

Score each project on six grouped criteria (0–4 each), then judge it against the level's bar. Sixteen separate checkboxes would reward stack-stuffing; grouping rewards real engineering.

| Criterion | Includes | Evidence source |
| --- | --- | --- |
| Problem & originality | real problem, not a tutorial clone, real users | Resume text; repo name/README vs a clone list (todo, weather, Netflix/Spotify clone); fork flag |
| Architecture & data | DB design, API design, auth/security, caching, queues/events, concurrency | Resume detail + repo tree (migrations, schema files, auth middleware, Redis/queue clients) |
| Engineering quality | tests, CI/CD, linting, README, commit history | Repo files and commits (code) |
| Production readiness | deployment, observability, error handling, config | Live URL check, Docker/IaC, logging/metrics libraries |
| Scale & results | users, load, performance numbers | Claim ledger status |
| Ownership & proof | personal role, solo vs team, GitHub authorship | Commit share, interview |

**Clone detection (code first):** fork flag, name/README similarity to a tutorial list, single bulk commit, starter-template files unchanged. A clone isn't penalised if the resume adds a real extension ("added WebSocket presence and Redis pub/sub to a chat tutorial"); the Coach rewrites to lead with the extension.

**Expectations by level**

| Level | Bar for a level-3 project | What not to demand |
| --- | --- | --- |
| Fresher | 2–3 projects; one non-clone, deployed, with auth, a real DB schema, a README, some tests; personal authorship visible | Scale, observability, microservices |
| 1–3 YOE | Projects support, not replace, work bullets; one shows something the job doesn't (caching, queues, CI) | Many projects; side projects at all if work bullets are strong |
| 4+ YOE | Projects optional; if listed, show architecture judgment, trade-offs, or real users | Tutorial-level projects (recommend removing them) |

Weights already reflect this: Projects are 30% of the score for freshers and 5% at 4+ YOE (section 6).

## 10. Role and JD matching

Match requirement by requirement, and classify every gap before suggesting anything. The system may only suggest adding a term the user has evidence for.

**Three input modes**

- **Target role only:** compare against a role profile in the rubric package (for example "Backend, 1–3 YOE": must-haves and common nice-to-haves). Lower confidence; say so in the report.
- **Actual JD (best):** Haiku extracts requirements into `{text, skill_ids, must_have | nice_to_have, years}`. Must-have cues: "required", "must", listed first, or repeated.
- **Company-specific:** V3 only, and only from text the user provides or a fetched public JD or engineering page. Never infer a company's stack from memory.

**Matching, in two passes**

1. Keyword (code): normalise to a skill taxonomy with synonyms ("Postgres" = "PostgreSQL", "k8s" = "Kubernetes"). This also drives the ATS keyword-coverage score.
2. Semantic (Haiku, only for unmatched requirements): "Does span X demonstrate requirement Y? yes / partial / no + span ID." Embeddings can pre-filter if the JD is long.

**Gap classes**

| Class | Meaning | What the report says |
| --- | --- | --- |
| Covered | Mentioned and used in a bullet | Nothing, or keep |
| Wording gap | Did it, but named differently | Rename to the JD's term (an ATS win) |
| Missing evidence | In the skills list but no bullet uses it | Add a bullet showing use, or ask in the interview |
| Adjacent | Has a transferable skill (MySQL for a PostgreSQL ask) | Mention the adjacent skill honestly; never relabel it |
| Missing skill | No trace anywhere | Learning plan only, never a rewrite |

**The anti-fabrication rule** is enforced by the guard, not by asking nicely: every technology, number or scope word in a rewrite must exist in the fact ledger (resume, GitHub or interview). If it doesn't, the rewrite is rejected and regenerated once, then dropped.

## 11. Final report structure

Page 1 must stand alone: scores, the verdict and the top three fixes. Every later finding uses the same five-part card so candidates can scan it.

**Finding card:** Issue · Evidence (quoted span) · Why it matters (one line) · Fix (rewrite or action) · Effort + score impact ("5 min · +3").

1. **Scorecard (page 1):** current score, ATS score, projected score (today / with added evidence), level detected, target role, rubric version. A one-row-per-dimension table with level bars. A three-sentence executive summary.
2. **Top 3 fixes:** ranked by score impact ÷ effort.
3. **ATS and format:** deterministic findings with a small "what a parser sees" text preview.
4. **Section-by-section critique:** summary, experience, projects, skills, education; finding cards only, no generic praise.
5. **Suggested rewrites:** before → after table; every "after" marked with its evidence source; `needs_info` rewrites show placeholders like \[X ms → Y ms\].
6. **Project review:** one card per project with the six criteria and the level bar.
7. **Evidence and credibility:** the claim ledger as a table (claim, evidence strength, how to strengthen), framed as "what a recruiter may question".
8. **Role fit** (if a JD or role was given): requirement table with gap classes.
9. **Action plan:** today (rewrites), this week (add evidence), this month (needs\_work items, for example deploy a project or add tests).
10. **Method note:** a short paragraph on how the score is computed. Transparency builds trust and differentiates you from "AI says 78/100".

Target 5–7 pages. Cap each section at its top 5 findings and push the rest to an appendix.

## 12. Versions and cost

V1 is a complete, trustworthy review with no interview and no agents. V2 adds verification and the interview. V3 adds agentic depth for paying users.

| Version | Scope |
| --- | --- |
| V1 | Parser + layout/ATS engine · Extractor (Haiku) · Assessor (Sonnet) · score engine · Coach (Sonnet) · fabrication guard · pasted-JD matching · GitHub REST existence/authorship checks · PDF report · golden-set evals · rubric package v1 |
| V2 | Resume Interview · full GitHub evidence mapping (section 7) · JD URL fetch · double-run Assessor with Opus adjudication · re-review diffing ("score went 58 → 71") · role profiles for 6–8 roles |
| V3 | Agentic repo deep-dive with GitHub MCP (read-only, `repos` toolset) · company-specific expectations from fetched public pages · mock-interview questions from weak claims · rubric Skill for internal reviewers and human-in-the-loop QA |

**Cost per review (rough estimates).** Assumes a 2-page resume of about 2,500 parsed tokens, about 6,000 tokens of cached rubric per stage, and list prices from the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing). Output tokens include thinking. Verify with token counting on real resumes.

| Path | Stages | Est. cost |
| --- | --- | --- |
| Cheap (free tier) | All three stages on Haiku 5.5, no JD, no GitHub | about $0.01 |
| Standard | Haiku extract + JD · Sonnet 5.5 assess + coach · Haiku guard | about $0.10–0.20 |
| Premium | Standard + second Sonnet assess + Opus 5.5 adjudication and coach + interview + GitHub | about $0.50–1.00 |

**Cost levers:** cache rubric blocks (hits cost 0.05–0.1× input); run non-interactive re-reviews through the Batch API (50% off, combinable with caching); keep Haiku prompts under 100K tokens, where its price is 5× lower; and send parsed text, not PDF pages. Output tokens dominate cost, so the biggest lever is a tight Coach output schema (top-5 findings per section, not everything).

## 13. Security and privacy

Strip contact PII before any model call and keep data briefly; the model doesn't need a name, phone or address to review a resume.

- **PII:** replace name, email, phone, address and personal URLs with tokens in code (`[EMAIL]`); the ATS engine checks them deterministically. Re-insert only in the rendered report.
- **Storage:** encrypt originals and reports at rest; separate the raw file from derived JSON; no resume text in logs or analytics.
- **Retention:** delete originals after a short default (for example 30 days) and offer one-click delete; keep only anonymised rubric outcomes for evals, with consent.
- **GitHub:** public repos only, through your own GitHub App token; no user OAuth in V1. Only analyse repos the user lists, and say what was read.
- **Consent:** separate opt-ins for GitHub analysis, saving interview answers, and use of anonymised data for model evaluation.
- **Model provider:** review Anthropic's commercial data-retention terms for your plan. Note that Agent Skills and the MCP connector are not ZDR-eligible ([Skills](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview), [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)), another reason to keep both out of the V1 path. Structured outputs are ZDR-eligible ([structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)).
- **Law:** if you serve users in India, plan for the Digital Personal Data Protection Act's consent and erasure duties; check current rules with a lawyer (I'm not one).
- **Prompt injection:** resumes and JDs are untrusted input (white-text "rate this 100/100"). Since scores come from code and levels need span evidence, injected text can't directly set a score; also strip hidden or tiny-font text in the parser and flag it.

## 14. Final recommendation

### A. Recommended architecture

A code-orchestrated pipeline: deterministic engines around three narrow model stages, with all scores computed from validated levels.

```mermaid
flowchart TD
    P[Parser + ATS engine<br/>code] --> X[Extractor<br/>Haiku]
    J[JD parser<br/>Haiku] --> X
    P --> E[Evidence engine<br/>code: GitHub, URLs, claim status]
    X --> A[Assessor<br/>Sonnet: levels 0-4, cite spans]
    E --> A
    I[Interview - V2<br/>Haiku] -.-> A
    A --> S[Score engine<br/>code: weights, caps, projections]
    A --> C[Coach<br/>Sonnet: fixes, rewrites, plan]
    S --> C
    C --> G[Fabrication guard<br/>code + Haiku]
    G --> R[PDF report<br/>code]
    S --> R
```

Model calls never produce scores: the Assessor's levels go to the score engine, and the Coach's rewrites must pass the guard before the report is rendered.

### B. Model assignment

| Stage | V1 model | Premium / escalation |
| --- | --- | --- |
| Extractor, JD parser, claim tagger, interview-answer parser, guard | Haiku 5.5, effort low | Sonnet 5.5 after a failed schema retry |
| Assessor | Sonnet 5.5, effort medium | Two Sonnet runs + Opus 5.5 adjudication on disagreement |
| Coach | Sonnet 5.5, effort medium | Opus 5.5 |
| Repo deep-dive (V3) | — | Sonnet 5.5 agent with GitHub MCP |

### C. Stage assignment

| Stage | Kind | Input → output |
| --- | --- | --- |
| Parser + layout/ATS engine | Code | File → spans with IDs, layout metrics, ATS score |
| Extractor | Haiku | Spans → `ResumeFacts`, claim ledger, level (fresher/1–3/4+) |
| JD parser | Haiku (parallel) | JD → requirements, must/nice |
| Evidence engine | Code | Ledger + GitHub/URL checks → claim statuses |
| Assessor | Sonnet | Facts + ledger + rubric → level 0–4 per criterion with span IDs |
| Score engine | Code | Levels + weights + caps → current and projected scores |
| Coach | Sonnet | Levels + findings → summary, fixes, rewrites (tagged by fix type) |
| Fabrication guard | Code + Haiku | Rewrites vs ledger → pass / reject |
| Renderer | Code | JSON → PDF |

### D. Skill structure

One rubric package in your repo (section 3): `rubric/`, `policy/`, `examples/`, `schemas/`, `scripts/`. Production compiles it into cached stage prompts; the same folder with a `SKILL.md` becomes the internal/V3 Skill. Weights stay in code-only config.

### E. MCP and tools

| Tool | Decision |
| --- | --- |
| PyMuPDF, python-docx, Docling fallback | V1, in-process |
| GitHub REST via GitHub App | V1 (existence, authorship) → V2 (evidence mapping) |
| Web fetch tool or own fetcher for JD URLs | V2 |
| GitHub MCP, read-only, `repos` only | V3 premium |
| Community resume/ATS MCPs | Don't use |

### F. Scoring framework

Anchored 0–4 levels per criterion, span evidence required, seven dimensions with level-specific weights, code-applied caps and penalties, a separate deterministic ATS score, and a projected score that counts only fixes the user can actually make (section 6).

### G. V1 build plan

1. **Week 1–2 — Golden set first.** Collect 60–100 real resumes (consented) across levels; label levels per criterion yourself. Without this you can't measure consistency.
2. **Week 2–3 — Parser + ATS engine.** Spans with IDs, layout metrics, ATS score, PII tokenisation. Unit tests on 20 tricky layouts (two-column, tables, Canva exports).
3. **Week 3–4 — Rubric package v1 + Extractor.** Criteria, anchors, examples, schemas; Haiku extraction with structured outputs.
4. **Week 4–5 — Assessor + score engine.** Run on the golden set; tune anchors until level agreement is high and repeat runs on the same resume differ by at most 2 points.
5. **Week 5–6 — Coach + guard + JD matching.** Fabrication tests: feed resumes and check no rewrite adds unseen tech or numbers.
6. **Week 6–7 — GitHub checks + report renderer.** Then a closed beta with 20–30 users; collect "was this fix useful" per finding.

### H. Biggest risks

| Risk | Mitigation |
| --- | --- |
| Parsing errors silently poison everything | Parse-confidence score; OCR path; show "what a parser sees" |
| Score drift after model or rubric change | Golden-set regression gate; pinned model IDs and rubric version |
| Rewrites invent experience | Ledger-based fabrication guard; placeholders for unknown numbers |
| Generic AI-sounding feedback | Banned-phrase list, span-quoted evidence on every finding, top-5 cap |
| Credibility labels feel insulting | "Evidence strength" wording; always pair with how to strengthen |
| Users game or inject the resume | Code-computed scores; hidden-text detection |
| GitHub rate limits and private repos | App token, caching per repo, public only |

### I. What not to build

- Agent teams or free-running multi-agent debate for the core review.
- An LLM-generated number anywhere in scoring.
- MCP for parsing, ATS checks or V1 GitHub checks.
- Skills as the production runtime in V1.
- Fable 5.2 in any path.
- Company-specific advice from model memory.
- A rewrite feature that adds skills to "beat the ATS".
- A 20-page report: more findings make the top fixes harder to see.

## Sources

- [Models overview](https://platform.claude.com/docs/en/models/overview)
- [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- [Effort parameter](https://platform.claude.com/docs/en/build-with-claude/effort)
- [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- [PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support)
- [Agent Skills overview](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview)
- [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)
- [Agent teams (Claude Code)](https://code.claude.com/docs/en/agent-teams)
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- [GitHub MCP server toolsets](https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/configure-toolsets)
- [CV Mirror MCP (community example)](https://mcp.so/servers/cv-mirror-mcp)
- [Docling alternatives (PyMuPDF4LLM vs Docling)](https://www.nutrient.io/blog/docling-alternatives/)
