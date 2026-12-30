# CLAUDE.md

## Project overview

Provider-agnostic conversational AI agent that answers customer questions on WhatsApp, Instagram and Messenger through ManyChat (one deployment, the channel named per request; specs/048). Acts as a "front desk" for a training academy — answers grounded questions about courses and escalates everything else to a human. ManyChat terminates external requests after 10 seconds, so the system uses a hybrid race (`Promise.race`) between the model and an 8-second deadline; if the model loses the race, its reply completes into a Postgres outbox for deferred delivery.

## Quick start

```sh
pnpm install && pnpm bootstrap && pnpm dev
```

Runs with no API key and no database (mock model + embedded PGlite).

## Commands

| Command                              | Purpose                                                    |
| ------------------------------------ | ---------------------------------------------------------- |
| `pnpm dev`                           | Local dev server (watch mode, `.env` loaded)               |
| `pnpm build`                         | TypeScript compilation                                     |
| `pnpm typecheck`                     | `tsc --noEmit`                                             |
| `pnpm lint`                          | ESLint                                                     |
| `pnpm format`                        | Prettier write                                             |
| `pnpm format:check`                  | Prettier check                                             |
| `pnpm test`                          | `vitest run`                                               |
| `pnpm test:coverage`                 | Vitest with coverage thresholds enforced                   |
| `pnpm test:watch`                    | Vitest watch mode                                          |
| `pnpm eval:mock`                     | Golden-set eval with mock model (free, deterministic)      |
| `pnpm eval:conversations`            | Scripted conversations, twice each, real model (specs/043) |
| `pnpm eval:conversations:validate`   | Check the conversation suite without a model call          |
| `pnpm eval`                          | Golden-set eval with real model (costs money)              |
| `pnpm simulate "msg"`                | Send a Dynamic Block request to a running local server     |
| `pnpm db:generate`                   | Drizzle migration generation                               |
| `pnpm db:migrate`                    | Run Drizzle migrations                                     |
| `pnpm tokens:backfill`               | Issue contact tokens to existing contacts (`--check`)      |
| `pnpm insights:run`                  | Run this week's learning job now (`--force` again)         |
| `pnpm insights:review`               | Approve, edit or reject proposed playbook tactics          |
| `pnpm insights:activate`             | Put a reviewed playbook version live, behind the eval gate |
| `pnpm insights:report`               | Conversion rate per playbook version                       |
| `pnpm eval:compare <before> <after>` | Compare two `pnpm eval --record` files (specs/059)         |
| `pnpm metrics:report`                | Contacts from first message to purchase, by week or setup  |
| `pnpm spec:index`                    | Regenerate `specs/README.md` from spec frontmatter         |
| `pnpm demo:record`                   | Re-record the README demo against the fixture tenant       |
| `pnpm docs:build`                    | Build the docs site (specs/014); fails on dead links       |
| `pnpm docs:dev`                      | Docs site dev server                                       |

`pnpm eval --file <name>` or `--case <text>` runs part of a suite while tuning;
only a whole run writes a record. `EVAL_DIR` selects the eval suite (default
`evals/golden`) and `CONFIG_DIR` the tenant it runs against — see
`specs/009-tenant-eval-suites.md`. `PLAYBOOK_VERSION` runs it with a playbook
version that is not live yet, which `insights:activate` needs a real-model record
of — see `specs/031-learning-from-outcomes.md`. `EVAL_JUDGE_MODEL` names a judge
that grades `review` criteria and the rubric, only in the groups that pass
calibration on that run — see `specs/016-model-graded-evals.md`. `pnpm eval
--record <file>` runs it three times and keeps the measures `eval:compare` reads —
see `specs/059-a-change-is-judged-offline-then-watched.md`.

## Tech stack

- **Runtime:** Node.js >= 22, TypeScript ~6.0 (strict, ESM, `verbatimModuleSyntax`)
- **Server:** Fastify 5 with Zod type provider
- **AI:** LangChain.js + LangGraph.js for the turn, the tools, the judges, the analyst, the `mock:` model and the test fakes (specs/050, 053); the `openai` client for `openai:`/`ollama:` transcription, through the registry. No Vercel AI SDK: lint refuses it
- **Database:** PostgreSQL via `postgres` + Drizzle ORM; PGlite for dev/test
- **Validation:** Zod 4 (single source of truth for types, validation, and OpenAPI)
- **Testing:** Vitest 5, V8 coverage
- **Linting:** ESLint 10 (type-aware), Prettier (100 chars, single quotes)
- **Package manager:** pnpm

## Architecture

Ports-and-adapters (hexagonal). Key boundaries:

- **AgentRunner** (`src/agent/runner.ts`) — port for LLM calls. Impl: `LangGraphRunner` (`src/agent/langgraph-runner.ts`, LangChain.js + LangGraph.js; specs/050). It extends `PromptedRunner`, which owns the prompt, tools and guardrails. The AI SDK runner was removed; `AGENT_RUNNER=ai-sdk` stops boot.
- **ChannelAdapter** (`src/channels/port.ts`) — port for chat platforms. Impl: `ManyChatAdapter`.
- **ManyChatClient** (`src/channels/manychat/client.ts`) — port for outbound delivery. Impl: `ManyChatHttpClient`, the ONLY file that imports `manychat-sdk`; one instance per process (specs/022).
- **ContactReader** (`src/channels/manychat/client.ts`) — port for `get_contact` (specs/024). `ManyChatHttpClient` implements it; `ContactReads` (`src/agent/contact.ts`) bounds it to two reads a turn, 1.5 s each.
- **FlowSends** (`src/agent/flows.ts`) — sends a flow when the model calls `send_flow` on an inbound turn, so the reply follows it (specs/029, ADR-0019), and keeps when the last one finishes playing, which the reply waits for (specs/030). Every other write is staged on `ActionStage` and performed after the reply (ADR-0010).
- **Steps of the sale** (`src/agent/tools/steps.ts`) — picks the next step a tenant's `steps` declare from recorded facts, never from a reply's text; `ToolTurn` gathers the facts, the runner tells the model the step, `TurnRecorder` keeps the one proposed in `turns.step` (specs/055).
- **Claimed stages** (`src/agent/tools/claims.ts`, `src/contracts/config/proven-by.ts`) — a stage listed in the funnel field's `provenBy` is kept, and its tied flow sent, only when the agent's own messages show it. `ActionStage` holds the claim, `settleClaims` settles it on the guarded reply, and `answer()` in the runner writes a reply built on a dropped one again, once (specs/061).
- **Payment message** (`src/agent/payment-message.ts`, `src/contracts/config/payment-message.ts`) — the message that asks for money, built from the offering's `paymentMethods` and the tenant's `paymentMessage` template. `ToolTurn` says who writes it, `applyGuardrails` puts it in place of all but the model's first message, and a recorded choice of a method with a link sends the payment flow (specs/057).
- **Registry** (`src/agent/registry.ts`) — the ONLY file that imports provider packages.
- **Contracts** (`src/contracts/`) — Zod schemas are the source of truth; types are inferred.
- **TurnHandler** (`src/turn/handler.ts`) — runs one turn (the race, ADR-0001) and delegates each job: `TurnOrder` (one turn at a time per contact, folding; specs/037, 046, 047), `TurnAdmission` (binding, the turn, the user message; specs/019), `Prechecks` (opening sentinel, guards; C6), `MediaReader` (specs/020), `TurnRecorder` (how the turn ended), `ReplyDelivery` (inline or outbox; specs/030, 037), `DeferredSettlement` (a lost race). `TurnScope` builds the collaborators that need the admitted turn, so `run()` only sequences (ADR-0023); every ending records and delivers through the same two (ADR-0024).
- **Outbox** (`src/outbox/`) — Postgres outbox with `FOR UPDATE SKIP LOCKED` for deferred delivery.
- **Nudges** (`src/nudge/`) — follow-ups the agent schedules, run by a worker at due time (specs/025). `NudgeChecks` decides whether a due nudge may still run; its turn records through `TurnRecorder` and queues through `ContactOutbox`, as an inbound turn does (ADR-0024).

Ports are implemented as classes; pure functions stay as functions (ADR-0008).

## Code layout

```
src/
  main.ts              # Process entrypoint
  server.ts            # Fastify composition root
  agent/               # LLM interaction: runner, prompt, guardrails, registry, mock chat model, transcriber, structured output (specs/053)
  channels/            # Channel adapters (ManyChat + local simulator)
  cli/                 # The `agent` CLI a tenant project runs (`agent config check`; specs/033)
  config/              # Env + tenant config loading (SIGHUP reload)
  contracts/           # Zod schemas (agent, config, manychat)
  conversation/        # Budget enforcement, conversation/turn persistence
  db/                  # DB client factory, migrations, Drizzle schema
  evals/               # Eval runner, judge (specs/016) and conversation harness (specs/043)
  learning/            # Learning from outcomes: weekly job, playbook, insights CLI (specs/031)
  media/               # Inbound voice notes, images, videos: resolver, ffmpeg splitter
  metrics/             # The setup each turn records, purchases from the sales system, the report (specs/059)
  nudge/               # In-window follow-ups: store, performer, due-time worker (specs/025)
  observability/       # PII redaction, turn traces (specs/052)
  outbox/              # Deferred reply queue + polling worker
  plugins/             # Plugin API, loader, plugin tools and reads (specs/036, 038, 039)
  routes/              # Auth middleware
  testing/             # The public `manychat-ai-agent/testing` export: model helpers, buildTools, ActionStage
  turn/                # TurnHandler (the race) and the classes it delegates to
test/
  unit/                # Pure logic tests
  integration/         # Tests hitting PGlite
  helpers/             # db.ts (PGlite factory), model.ts (mock models), runners.ts, conversations.ts, manychat.ts, ffmpeg.ts
  fixtures/            # Tenant config fixtures, invented media clips
config/                # Tenant config (gitignored; *.example committed)
.vitepress/            # Docs site config: allowlist, derived sidebar, link rewriting (specs/014)
docs/adr/              # Architecture Decision Records (0001–0031)
specs/                 # Specification documents (000–061)
evals/golden/          # Golden eval cases (cases.jsonl), conversations (conversations.jsonl, branches.json, conversation-calibration.jsonl)
packages/create/       # create-manychat-ai-agent: scaffolds a tenant project (specs/035)
```

## Testing conventions

- Mock only at three seams: the model, the ManyChat HTTP boundary and the
  tenant's sales system's (specs/059). The
  transcription model is a model; the media download is the ManyChat boundary.
  ffmpeg is run, never faked: its tests skip without it locally and fail under CI.
- Database tests run against PGlite (real Postgres in WASM — no container needed).
- Tests cite the spec clause they enforce.
- A fake must honour the contract it stands in for.
- Mock the model with `fakeChatModel` (`test/helpers/model.ts`): a LangChain.js chat model that records each call and reports `usage_metadata` from the nested `usage` its answer gives (specs/053).
- Coverage thresholds: 85% statements, 75% branches, 85% functions, 85% lines.
- **Fixtures are English and invented.** Every string a test or eval case
  contains — persona, catalog, schedule, FAQ, message text, price — is written
  in English and made up. Never paste a real deployment's copy into this
  repository, and never reach into a tenant's `config/` for a realistic value.
  This is C1 and C9 together, and test data is where both get broken, because a
  fixture copied from a live tenant is the quickest way to make one.
- **Prices in fixtures are invented too.** A price is tenant data. Pick figures
  that match no real deployment; if a test needs several tiers, invent the
  spread rather than reproducing one.

## Code style

- `.ts` extensions required in imports (`allowImportingTsExtensions`).
- `import type` enforced for type-only imports.
- `no-console` is an error — use the redacting logger.
- Conventional commit prefixes: `feat:`, `test:`, `refactor:`, `docs:`, `chore:`, `ci:`.
- PRs must open with `## Why` (not Summary/Changes).
- English throughout (Constitution C9).

## Constitution (specs/000)

Nine non-negotiable clauses:

1. **C1** — No tenant data in VCS (config/ gitignored, examples committed).
   Covers tests, fixtures, eval cases, comments and PR descriptions, not just
   `config/`: a real business name, person, price, schedule or URL must not
   reach this repository through any of them.
2. **C2** — Provider isolation: only `registry.ts` imports provider packages.
3. **C3** — Schema validation on every external boundary (Zod).
4. **C4** — Input fencing: user text injected inside fences, never raw.
5. **C5** — PII redaction in logs.
6. **C6** — Fail closed: unknown errors escalate to human, never hallucinate.
7. **C7** — 10-second budget: race deadline + model abort.
8. **C8** — Tests cite the spec clause they enforce.
9. **C9** — English only in source, docs, and logs. Test fixtures, eval cases
   and PR descriptions included. A tenant's own `config/` is the one carve-out
   (specs/005), and it lives outside this repository.

## CI

GitHub Actions (`ci.yml`): `standard` calls dev-standards' `node-ci.yml`, which runs typecheck → lint → format:check → test:coverage → build (with ffmpeg), the spec metadata check, the Renovate config validator, Gitleaks, Semgrep and CodeQL; `evals` runs the mock evals and the conversation suite validation, `image` builds the runtime image and runs `scripts/check-image.sh` on it (no dev package, and it boots; specs/033), and `docs` runs docs:build, beside it. `docs.yml` deploys the docs site to GitHub Pages on every push to `main`.

## Environment

All env vars documented in `.env.example`. Key variables:

- `AGENT_MODEL` — `provider:model` format (default: `anthropic:claude-haiku-4-5`)
- `DATABASE_URL` — Postgres connection string or `pglite` for embedded
- `MANYCHAT_SHARED_SECRET` — min 16 chars, comma-separated for rotation
- `RACE_DEADLINE_MS` — race timeout (default: 8000)
- `CONTACT_TOKENS_ENFORCED` — `false` only during the specs/019 rollout (default: `true`)
- `TRANSCRIPTION_MODEL` — `provider:model` for voice notes and video soundtracks
  (specs/020); unset sends them to `rules.messages.mediaFallback`
- `TRACE_TURNS` — `langsmith` sends the tenant's own LangSmith workspace the
  shape of each turn, never its text (specs/052); needs `LANGSMITH_API_KEY` and
  `LANGSMITH_PROJECT`. Default `off`

Tenant config (`config/prompt.md`, `catalog.json`, `rules.json`, optional `tools.json`) reloads on `SIGHUP` without restart.

## Conventions

Read by the `sdlc` plugin's skills
([pedronastasi/dev-standards](https://github.com/pedronastasi/dev-standards)).
Keep the keys exactly as written; change only the values. A value of `none`
means the repository does not have that thing.

| Key               | Value                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Specs             | `specs/`                                                                                                                                                                                                           |
| Constitution      | `specs/000-constitution.md`                                                                                                                                                                                        |
| ADRs              | `docs/adr/`                                                                                                                                                                                                        |
| ADR index         | `docs/guides/how-it-works.md` § Design decisions                                                                                                                                                                   |
| Tests             | `test/unit/` and `test/integration/` (Vitest, PGlite); eval cases in `evals/golden/`                                                                                                                               |
| Spec citation     | `(specs/NNN Vn)` in the `describe` name; a header comment citing `specs/NNN-slug.md` where a file covers a whole spec                                                                                              |
| Bootstrap         | `pnpm install --frozen-lockfile && pnpm bootstrap`                                                                                                                                                                 |
| Checks (CI order) | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test:coverage && pnpm build && pnpm eval:mock && pnpm eval:conversations:validate && pnpm docs:build`                                                    |
| Checks env        | The evals: `AGENT_MODEL=mock:demo PUBLIC_BASE_URL=https://ci.example.com MANYCHAT_SHARED_SECRET=ci-secret-ci-secret-ci-secret-xx DATABASE_URL=pglite CONFIG_DIR=test/fixtures/config`; the video tests need ffmpeg |
| Build             | `pnpm build`                                                                                                                                                                                                       |
| Private data      | Any tenant's data: business names, people, prices, schedules, URLs, prompts and catalogues (C1); contacts' names, phone numbers, email addresses and messages; API keys, tokens and `.env` values                  |
| Leak words        | Ask the user for the real business names, people and prices to search for; none are stored on disk                                                                                                                 |
| Language          | English for everything in the repository, fixtures and eval cases included (C9). A tenant's copy lives in its own `config/`, outside this repository                                                               |
| Worktrees         | `.claude/worktrees/`                                                                                                                                                                                               |
| Merge style       | merge commits                                                                                                                                                                                                      |
| Example spec      | `specs/008-spec-metadata.md`                                                                                                                                                                                       |
| Example ADR       | `docs/adr/0001-hybrid-race-reply-path.md`                                                                                                                                                                          |
| Example PR        | none yet                                                                                                                                                                                                           |
