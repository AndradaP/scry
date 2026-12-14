# Scry — Backlog
*(formerly The Shard)*

---

### v0 — Lovable Prototype
*Goal: write a comprehensive PRD and produce a prototype in Lovable.*
Full UI shell built in Lovable: both Generate and Critique modes, history sidebar, chat panel, download button, mock AI responses. Established the visual direction — dark editorial aesthetic, amber-gold accent, Cormorant Garamond headings.

## Alpha — Ship for First Feedback
*Goal: get the core product in front of working and aspiring PMs for qualitative feedback. Teardown quality, UX clarity, and shareability are the only things that matter at this stage.*

Alpha Build
Wired everything to real infrastructure. Supabase auth (login, signup, password reset), Postgres DB persistence, Row Level Security, real Claude API via Supabase Edge Functions, LennyData MCP for corpus retrieval, Exa for live web search, two-step query pipeline (Haiku generates queries, Sonnet generates teardown). Prompt engineering guardrails locked in. Significant UI overhaul: renamed to Scry, full typography pass (Inter only), landing page hero with fire glow and coal line divider, three-column layout (history / teardown / chat), chat streaming, mobile tab fallback, shareable teardowns.

**Next: qualitative testing with 3-5 PMs** — mix of working and aspiring PMs. Share via link, observe cold. Key questions: does the teardown feel credible and sharp? Is Generate vs Critique mode distinction clear? Does the share flow work end to end? Collect feedback before prioritizing Beta work.

---

## Beta — Post-Feedback, Pre-LinkedIn
*Goal: act on alpha feedback, sharpen teardown quality and reading UX, add feedback mechanisms, fix rough edges before broader public release. Priority order TBD based on feedback received.*

### Output Quality & Prompt Engineering
- [ ] Master Rubric implementation — add explicit evaluation pillars to the system prompt (Business Model & Strategy, GTM / Growth Loops, Pricing & Packaging, UX Friction & Value Delivery). Model currently follows section structure without an internal rubric guiding what to look for. This sharpens analysis meaningfully.
- [ ] Saliency detection — feature vs company submission adjusts teardown depth automatically. Feature-level input narrows to UX/Value Proposition; company-level expands to full Strategy/Growth analysis.
- [ ] Conflicting perspectives surfacing — structurally instruct the model to look for disagreement across guests and flag it explicitly rather than flattening to consensus. Format: "The archive contains differing perspectives here — [Expert A] emphasizes X while [Expert B] argues Y."
- [ ] Evals — run 10-15 teardowns on well-known products, score against Master Rubric. Check: are citations accurate, is Lenny's Lens using Lenny's voice only, are sections appropriately scoped?
  **Status as of 2026-09-13** (supersedes the 2026-09-06 note below, kept for history): the full LLM-judge comparison finished — 224/224 cells across 8 products, 2 arm-pairs, 2 independent judge families (Claude + Gemini), 4 dimensions, position-swapped throughout. **Verdict: the thesis holds, with a real asterisk.** Scry wins framework application 32/32 (clean sweep) and groundedness 25/32 (the standout — doesn't collapse on zero-coverage products), is weaker on coherence/actionability (14/32, honest soft spot), and the citation-precision gate technically still fires: archive-only attribution sits at 47.9% against the 90% gate, even though the underlying analysis is demonstrably strong. Decision: ship anyway (Option A), disclose the citation-attribution caveat rather than delay for a full fix. Full verdict tables and the two diagnosed-not-fixed root causes in `docs/scry-eval-status.md`'s 2026-09-13 and 2026-09-10 sections.
  **Status as of 2026-09-06** (kept for history): Phase 2 (citation verification + pairwise Claude+Gemini judging) is built and has real data across all 12 products, but **do not treat any current number as final** — full detail and the exact next steps in `docs/scry-eval-status.md`'s "September 2026 update" section. Short version: a real cost incident ($62.27 in one day from unbounded claim volume) got root-caused and fixed with a hard spend ceiling, a claim cap, and batched fact-checking. The insight-scoring dimension was renamed `grounded_insight_value` and redesigned (validity is now checked against real evidence, not judge-guessed) after reading real losing rows surfaced two rubric bugs, both fixed. A parallel investigation then found the citation-verification pipeline itself had two real, now-fixed bugs (a speaker-misattribution bug, a decimal-number regex bug) — but also found a genuine ceiling on the plain word-overlap archive matcher: a real, reproducible case where a correct match (0.43 confidence) scores lower than a wrong one (0.538), which no threshold can separate. That's the concrete, evidence-based trigger for the semantic-search decision below, not an assumption. An unknown-product query fix (bootstrapping archive queries from web-search-discovered context for zero-coverage products) is built and deployed live to production but not yet merged to `main`, pending a retest against a fixed matcher. Citation precision currently sits around 51-77% depending on tier, versus a 90% gate set before any of this ran — the gate has not been cleared.
  **Status as of 2026-08-29** (history): the raw 3-arm comparison is live — `scripts/eval/run-eval.mjs` runs `scry` / `claude_vanilla` / `claude_web` for the same product and writes each to `eval_runs`. 12 products × 3 arms = 36 rows landed (8 well-known: Notion, Slack, Figma, Linear, Duolingo, Loom, Calendly, Webflow; 4 lesser-known/zero-coverage: Nuvo, Arena Physica, Resolve AI, AirOps — chosen to span the coverage spectrum). **Judging is not wired up yet** — `scripts/eval/judge-prompts.mjs` has prompt templates only (framework application depth, competitive positioning depth, insight novelty, coherence/actionability — a separate eval-specific rubric, not the Master Rubric above), `scripts/eval/orchestration-design.md` is pseudocode ("Nothing here is wired up or executable"), and `eval_judgments`/`eval_citations` are staged in `pending_eval_judgments.sql`, explicitly not yet promoted to a real migration. No Gemini API call exists anywhere in the codebase despite `judge-prompts.mjs`'s header comment describing Claude+Gemini as dual judges — don't represent judged scoring as running until `run-judgments.mjs` actually exists.
- [x] **Semantic/lexical-matching upgrade for archive lookup** — done 2026-09-09. The predicted ceiling was real (correct match 0.43 vs. wrong match 0.538, no threshold separated them) — replaced word-overlap matching with real embedding cosine similarity (Gemini `gemini-embedding-2`, 3072-dim, full corpus re-embedded: 46,053 chunks). Validated against the exact case that broke the old system (0.43/0.538 → 0.84/0.77, clean separation). Ported into live generation as a self-correcting citation mechanism the same week. Details in `docs/scry-eval-status.md`'s 2026-09-09/10 sections.
- [ ] **Real web-citation content verification** — currently format-checked only (`classifyWebCitation` in `scripts/eval/run-citation-verification.mjs`), inflating precision on any product leaning on web citations. `scripts/eval/lib/web-fact-check.mjs`'s batched fact-checker already exists for this exact purpose (built for `grounded_insight_value`) — mostly wiring, not new design.
- [ ] **Generation-side fix: fabricated/generic "recognizable expert" citations** — confirmed 2026-09-10 as one of two named root causes still blocking the citation-precision gate (the other, bounded-retrieval misattribution, has a proposed fix — see `docs/scry-eval-status.md`'s 2026-09-10 section). All 16 sampled fabricated citations show zero archive candidate found even at 15-document search width — the model states a plausible-sounding fact and wears an archive-citation badge that doesn't belong. Confirmed unrelated to the embedding-matcher fix above, untouched by it. Open question, not resolved: hallucinated vs. true-but-mislabeled — needs a live fact-check against the real world (the same `web-fact-check.mjs` machinery above), not just against the archive. Not yet scoped.
- [ ] **Swap eval judge calls to a cheap open-weight model** — the tool-free calls (claim extraction, usefulness scoring, the three pairwise comparison dimensions) are the bulk of eval token volume and cleanly swappable via any inference provider; real cost reduction plus a genuine third judge family (strengthens the existing anti-self-preference-bias design, not just cheaper). Does not cleanly cover the live web fact-check (rides on Claude's built-in search tool) — would need real search wired up manually. Not scoped yet.
- [ ] Consider: Lead with strategic tension — prompt instruction to identify single highest-stakes unresolved paradox before writing any section, use every section as evidence for or against resolving it.

### Reading & UX
- [ ] Collapsible sections with summary line — each section shows a Claude-generated one-sentence sharp takeaway when collapsed. Expand to see full analysis. Requires prompt engineering change (add `summary` field per section) + UI toggle update.
- [ ] Substack-inspired reading UX — progressive disclosure, content feels written for someone specific. Each section summary is a sharp arguable claim, not a description.
- [ ] Full streaming via NDJSON — teardown/critique sections reveal one by one. Requires prompt format change + new frontend parsing logic. Replaces existing JSON salvage path.
- [ ] Download dark aesthetic — currently renders white/gray. Should preserve full Scry dark style.

### Intelligence & Corpus
- [ ] Product URL disambiguation — when product name is obscure, surface best-guess URL or confirm before generating
- [ ] Source bibliography — collect LennyData source URLs, render Sources section at bottom of teardown with links to episodes and newsletters

### Feedback & Product Loops
- [ ] Adversarial self-refinement loop — experiment first by running silent self-critique before output, no UI change. If quality improves, consider "Push Deeper" button as user-triggered second pass. Natural monetization gate. May slip to Phase 3 depending on complexity.

### UI & Polish
- [ ] Cursor haze effect — radial amber light follows cursor across hero, references Profound (tryprofound.com/careers). Film grain texture overlay. Proximity brightness falloff toward center. High-impression touch — transforms current fire glow into a live scrying pool.
- [ ] Add loading button state on signup/login
- [ ] Chat panel width tuning — 340px is starting point, revisit after real usage data

### Infrastructure
- [ ] **Security: `generate-teardown` trusts unverified JWTs** — `getUserFromJwt` only base64-decodes the token payload, it never verifies the signature. Any 3-part token with an arbitrary `email`/`sub` claim is accepted (this is exactly what the eval script's dev-bypass JWT relies on, see `scripts/eval/run-eval.mjs`). Need to check whether the function trusts the token's claimed `user_id` for writes or rate-limit checks without confirming it came from a real Supabase session — if so, anyone can forge a token to write as another user or dodge rate limits. Must fix (verify signature against Supabase's JWT secret/JWKS, or drop `verify_jwt = false` in `supabase/config.toml` for this function) before any wider beta release. Flagged during eval work on 2026-08-23, not fixed yet — do not treat as resolved. Note: fixing this will break the eval script's current auth method (the dev-bypass JWT), so `run-eval.mjs` will need a real replacement (most likely the Supabase service role key directly) when this gets fixed.
- [ ] **Silent citation-scrubbing substitution** — when a citation is rejected, the attributed name gets replaced with generic "the team" in the prose, with no indication to the reader that grounding was removed. Originally confirmed Aug 29 (Loom `growth_model`: "the team shared in the archive that Loom deliberately delayed monetization"). **Partially addressed 2026-09-10**: `stripMalformedTeamCitations` was added as a categorical safety net for the parenthetical form ("(the team, ROLE · Lenny's Archive)"), after a live malformed instance couldn't be reproduced on demand. **New instance found 2026-09-13** (Duolingo, Growth-lens test): a bare prose form — "the team explains the strategic communication approach..." — used as a sentence subject rather than a trailing parenthetical, which the existing safety net doesn't catch since it only strips the parenthetical shape. Same root cause class as the fabrication item above (system has no way to say "this is general knowledge, not archive-derived"), still open. Still needs the underlying decision: mark visibly when this fires, or drop the sentence entirely rather than misattribute to an anonymous "team."
- [ ] **Model IDs are hard-coded in 6 places with no retirement alarm** — `claude-sonnet-4-5` was retired 2026-11-30 and every teardown failed from that date until it was noticed on 2026-12-14. Nothing alerted: the last good teardown was Ramp on 11/17, and the next attempt (Listen Labs) rendered as a titled blank page because the client ignored the 500. Swapped to `claude-opus-5-5` on 2026-12-14 in `generate-teardown/index.ts` (3 sites, main call + Lenny's Lens + chat), `run-eval.mjs`, `lib/claude-judge.mjs`, `lib/web-fact-check.mjs`. The three `claude-haiku-4-5-20251001` calls were unaffected and left alone. Worth doing: hoist the IDs to one constant per surface, and add something that fails loudly — a scheduled synthetic teardown, or a deploy-time check against the models endpoint. A two-week silent outage on a hard-coded string should not need a human to spot a blank page.
- [ ] **Eval baselines predate the model swap** — `claude_vanilla` / `claude_web` arms and the Claude judge all moved from `claude-sonnet-4-5` to `claude-opus-5-5` on 2026-12-14 because the old model no longer exists. Judgments stored before that date were produced by a different model on both sides; rows carry `model` / `judge_model` so the split is recoverable, but any pre/post comparison needs re-baselining before it means anything. The self-grading caveat at the top of `lib/claude-judge.mjs` still applies — judge and baseline arms remain the same family.
- [ ] **Eval web_search tool variant not revisited after the swap** — `run-eval.mjs` and `lib/web-fact-check.mjs` still declare `web_search_20250305`, the basic variant, with a comment that explained it as a limitation of the now-retired model. `claude-opus-5-5` also supports the newer dynamic-filtering variant. Left unchanged and untested: no Anthropic call was exercised during the swap, so switching it blind would have been a guess.
- [ ] Code quality pass — separate agent reviews Edge Functions, prompt logic, RLS policies, rate limiting edge cases
- [ ] Google OAuth — nice-to-have, non-blocking
- [ ] Custom domain — currently the-shard-five.vercel.app
- [ ] Monetization model decision — freemium (5 teardowns/day free, unlimited paid) vs subscription. Decision needed before LinkedIn launch.
- [ ] Show what they're missing on limit hit — sales moment for paid tier upgrade
- [ ] Analytics and usage tracking

---

## Phase 3 — Later
*Goal: differentiation, delight, and scale. Nothing here is needed for feedback or LinkedIn launch.*

### Design & Experience
- [ ] Logo mark / scrying pool animation — dark crystalline vessel with living interior (fog, embers). Continuously animated, intensifies on cursor proximity. Needs real designer.
- [ ] Wordmark animation — slow cycle, hero only
- [ ] Thick coal line (3px) variant — hold until tested on large screen
- [ ] Visuals in teardowns — positioning map, growth loop diagram, feature matrix (Recharts or D3)
- [ ] Audio/listening feature — TTS via ElevenLabs or OpenAI TTS API
- [ ] Micro-animations — spark effect on submit, staggered section fade-in

### Intelligence
- [x] Guest persona lenses (lighter version) — shipped 2026-09-13 as a single optional free-text "anything specific you'd like to focus on?" field (`Generate.tsx` + `generate-teardown`'s search-query/prompt steps), not full persona reframing. An earlier 4-button lens (General/Pricing/Growth/Retention) version was built same day, then collapsed to free text after review surfaced the buttons didn't map onto the 6 output sections or the 6 retrieval dimensions. The fuller "reframe through a different expert's worldview" version remains unbuilt if wanted later.
- [ ] Configurable teardown depth — user-selectable
- [ ] Master Rubric visibility — consider whether to expose to users
- [ ] Smart scope narrowing — post-generation, surface 2-3 drill-down angles using Exa results in parallel
- [x] Local corpus mirror — archive synced from the ZIP export into `public.lenny_corpus`, searched via `search_lenny_corpus()` FTS RPC. Kills the expiring-MCP-token dependency; `generate-teardown` no longer calls `mcp.lennysdata.com`. Refresh runbook: `scripts/sync-lenny-corpus.md`. Quarterly manual sync.
- [x] Semantic retrieval — done 2026-09-09, ahead of schedule (built as part of the citation-matcher fix, not a separate later pass). Chunk-level table (`lenny_corpus_chunks`, real speaker metadata) embedded via Gemini `gemini-embedding-2` (46,053 chunks, 683/683 docs), ranked by cosine similarity — both for citation verification and live in `generate-teardown`'s retrieval.
- [ ] Knowledge Graph layer — nodes: experts, frameworks, companies; edges: relationships

### Product
- [ ] User profiles — personalize teardowns based on role or interests over time
- [ ] Weekly newsletter pipeline — cron job + Resend or Loops. One AI-generated teardown per week based on trending product news. Decision needed: separate product or integrated?
- [ ] Rating per section — granular feedback on which teardown sections land vs miss

---

## Open Questions

- How to handle products not covered in Lenny's corpus? Reason by analogy, or surface a warning?
- Should the Master Rubric be visible to users?
- Newsletter: separate product or integrated?
- Monetization model: freemium / subscription / one-time?
- User profiles: personalize teardowns based on role or interests?
- New domain for Scry — what's available?

---

## Completed (full history)

- [x] Teardown feedback bar — Not useful / Useful / Excellent rating stored per teardown. Basic quality signal live before broader release
- [x] Scope hint on generate and critique input pages — clarifies expected input scope, reduces off-topic submissions
- [x] Citation compliance overhaul — full speaker names required, bare archive refs only, Lenny's Lens heading corrected, cross-attribution between adjacent excerpts prevented
- [x] Lenny's Lens speaker isolation — restricted to Lenny's own synthesis, pattern recognition across guests, and direct opinions; facilitation and paraphrase turns excluded
- [x] Query architecture overhaul — tightened grounding constraints, web relevance scoring, training-knowledge verifier added to cross-check cited claims against injected corpus
- [x] Chat: mid-stream submission prevention, max_tokens raised to 2000, send button dimmed during streaming
- [x] Output page polish — Teardown label above product name on generate page, product name promoted to hero heading on critique page, history sidebar language aligned with output page labels
- [x] Lovable prototype — full UI, both modes, history sidebar, chat panel, download button
- [x] Cursor dev environment set up — project running locally
- [x] Supabase project created — auth, Postgres DB, pgvector enabled
- [x] Real Supabase auth — login and signup functional with real users
- [x] Auth-aware session state — sidebar and routes hidden for logged-out users
- [x] Supabase DB persistence — teardowns and history saving to real database
- [x] Claude API connection — Edge Function deployed, real teardowns generating
- [x] Prompt engineering guardrails — no em dashes, no sycophancy, no AI filler, factual tone
- [x] Wire Critique mode to Edge Function
- [x] Wire real chat Q&A to Claude API
- [x] LennyData MCP connected — SSE parsing working, pipe-delimited queries
- [x] Exa web search integrated — teardowns grounded in current facts
- [x] Two-step query pipeline — Haiku generates queries, Sonnet generates teardown
- [x] Pipe-delimited query format — corpus jumped from 10k to 36k+ characters
- [x] Critique query generation — extracts product name from teardown text automatically
- [x] PDF extraction in Critique upload — pdfjs-dist@4.4.168 working in browser
- [x] Input validation in Critique mode — frontend + Edge Function guards against gibberish
- [x] Product name required in Critique mode — improves Query 1 retrieval
- [x] Critique input label updated — "What are you analyzing?" with flexible examples
- [x] Vercel deployment — live at the-shard-five.vercel.app
- [x] Dev branch setup — main deploys to Vercel, dev is working branch
- [x] Product URL — "Visit product →" amber-gold link under product name in generate mode
- [x] Chat loading indicator — animated dots while waiting for response
- [x] Chat streaming — word-by-word response in chat panel
- [x] Password reset flow — forgot password link, Supabase email reset, /reset-password page
- [x] Signup inline message — replaced alert() with inline success message
- [x] Collapsible sections — chevron toggle on each section
- [x] Tighten output length — 3-5 sentences per section prompt constraint
- [x] Loading messages — 5 thematic messages, 8s each, stops on last
- [x] Usage counter — RLS fix, moved inline to generate/critique pages, right-aligned
- [x] Timezone-aware counter reset — resets at user's local midnight, not UTC
- [x] Rate limiting — 5 teardowns/day, 10 chat messages/teardown
- [x] vercel.json — SPA routing config so React Router paths work on Vercel
- [x] JSON parse resilience — salvage attempt if Claude response has syntax error
- [x] Git email fix — resolved Vercel deployment blocking due to local machine email
- [x] Product URL — prefer URLs on product's own domain over third-party sites
- [x] Dev bypass — skip rate limiting for owner account
- [x] Rename The Shard → Scry — repo, GitHub, Vercel, Supabase, frontend, docs
- [x] Global typography — Inter everywhere, citations at #A09A92
- [x] Landing page hero — fire glow, coal line, mode cards, centered layout, 100vh viewport fix
- [x] Chat panel — right-aligned user bubbles, Scry label, same font both sides
- [x] Footer — landing page only, "Powered by Lenny's Podcast & Newsletter"
- [x] History sidebar — scrollable, full height, collapsed state clean
- [x] Debug console.log statements removed
- [x] Trash icon delete fixed
- [x] Login error inline message
- [x] Mobile QA — full pass on iPhone Safari
- [x] Shareable teardowns — public read-only link, no account needed to view. Full Scry dark aesthetic. "Analyzed with Scry" attribution links to landing page. TEARDOWN/CRITIQUE badge with descriptor. Supabase anon GRANT + RLS policy for public reads.
