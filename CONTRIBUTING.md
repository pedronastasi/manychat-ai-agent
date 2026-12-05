# Contributing

```bash
pnpm install && pnpm bootstrap && pnpm dev
```

Runs offline by default — a mock model and an embedded Postgres, so no API key or
database is needed to work on it.

## Changes that need no spec and no ADR

Open a pull request directly for any of these:

- **Documentation fixes**: a wrong command, a stale path, an unclear sentence.
- **New or stronger tests**, including ones that pin behaviour a spec already
  describes.
- **New eval cases** in [`evals/golden/`](evals/golden/), written against the
  fixture tenant.
- **Bug fixes that restore specified behaviour**: the spec says one thing, the
  code does another, and the fix makes the code agree.

A spec is required when a change adds behaviour or changes what existing
behaviour is: write it in [`specs/`](specs/) first. An ADR is required when a
change picks between defensible options that a later reader would question:
record it in [`docs/adr/`](docs/adr/). Either way, the pull request template and
CI apply to every pull request; this section changes what you write first, not
which rules apply.

To report a bug instead of fixing it, the issue form asks for a reproduction
with `pnpm simulate` against the fixture tenant (`CONFIG_DIR=test/fixtures/config`)
and the mock model, never a transcript from a real deployment.

## Before opening a PR

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm eval:mock
```

CI runs exactly these, plus a build, secret scanning and CodeQL.

The PR template opens with `## Why`. Write that part first: the problem or the
decision, not a summary of the diff. See
[`specs/006-pull-requests.md`](specs/006-pull-requests.md).

## How this project is organized

Behavior is specified in [`specs/`](specs/) before it is implemented, and
decisions are recorded in [`docs/adr/`](docs/adr/).

[`specs/README.md`](specs/README.md) is the index: which specs describe code that
exists, and which describe code that does not. It is generated - run
`pnpm spec:index` after changing any spec's frontmatter, or CI will fail.

- [`specs/000-constitution.md`](specs/000-constitution.md) holds non-negotiables.
  A change there needs an ADR that supersedes the clause.
- [`specs/008-spec-metadata.md`](specs/008-spec-metadata.md) defines that
  frontmatter. `status: implemented` is only permitted where a test cites the
  spec, so the index cannot quietly claim more than the suite proves.
- [`specs/004-testing.md`](specs/004-testing.md) defines what must be tested,
  what deliberately is not, and the rules a test here follows.
- [`specs/005-language.md`](specs/005-language.md) requires English throughout,
  and that no customer-facing copy lives in source at all - it belongs to the
  tenant, in configuration.
- [`specs/009-tenant-eval-suites.md`](specs/009-tenant-eval-suites.md) explains
  why `evals/golden/` holds framework cases against the demo tenant only, and how
  a tenant points the runner at a suite of its own.
- [`specs/016-model-graded-evals.md`](specs/016-model-graded-evals.md) defines
  when a judge model may grade an eval reply: only after agreeing with a
  hand-labelled calibration set in the same run, and counted apart from asserted
  results.
- [`specs/043-complete-conversation-evals.md`](specs/043-complete-conversation-evals.md)
  specifies scripted conversations with evolving state, two independent runs,
  executed branch witnesses, and a calibrated whole-conversation judge. It is
  not implemented yet; existing single-turn evals remain the available runner.
- [`specs/044-tenant-prompt-section-overrides.md`](specs/044-tenant-prompt-section-overrides.md)
  specifies optional tenant replacements for individual system prompt sections,
  keeping mandatory framework instructions and runtime constraints. It is not
  implemented yet.
- [`specs/006-pull-requests.md`](specs/006-pull-requests.md) defines what a pull
  request must say. The first heading is always `## Why` - the diff already says
  what changed.
- [`specs/010-release-workflow.md`](specs/010-release-workflow.md) explains why a
  release is cut by merging a Release PR rather than by pushing to `main`: the
  changelog is generated from commit subjects, so it gets read as a diff before
  it is published.
- [`specs/011-dependency-updates.md`](specs/011-dependency-updates.md) explains
  how dependency PRs are batched, and which ones merge without review. Patches
  auto-merge on green CI; minors and majors do not.
- [`specs/014-docs-site.md`](specs/014-docs-site.md) explains how these
  documents are published as a site: rendered where they live, from an
  allowlist, never copied into a separate docs tree.
- [`specs/015-test-service.md`](specs/015-test-service.md) defines the
  browser test page: off unless `DEMO_UI=true`, mock model only, and it drives
  the real ManyChat route rather than a shortcut around it.
- [`specs/021-contributor-surface.md`](specs/021-contributor-surface.md)
  defines how issues and questions are taken in: forms only, no blank issues,
  and the same no-tenant-data acknowledgement a pull request carries.
- Tests cite the spec clause they enforce. If a spec change breaks a test, that
  is a real finding — not a test to update mechanically.
- New non-obvious decisions get an ADR. "Why not Redis" is more useful to the
  next reader than the code that avoided it.

## Repository skills

The workflow skills come from the `sdlc` plugin of
[`pedronastasi/dev-standards`](https://github.com/pedronastasi/dev-standards),
which [`.claude/settings.json`](.claude/settings.json) offers to everyone who opens
this repository. They read the Conventions table in `CLAUDE.md` for this
repository's paths and checks, so one copy serves every repository.

| Skill                  | Use it to                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `/sdlc:adr`            | Pressure-test a decision, then record it in `docs/adr/`.                           |
| `/sdlc:spec`           | Settle what a spec must say, then write it in `specs/`.                            |
| `/sdlc:implement-spec` | Build a `specified` spec in its own worktree, tests citing each Verification item. |
| `/sdlc:open-pr`        | Open a PR whose body follows the template and 006, after a leak check.             |
| `/sdlc:new-skill`      | Add a skill to this repository.                                                    |

[`.claude/skills/`](.claude/skills/) keeps the one skill only this repository
has: `eval-review`, which grades `pnpm eval` replies against `review` criteria
and the 016 rubric, quoting the reply.

`adr` and `spec` both open by asking questions, and will stop rather than write
if the answers are not there - an ADR whose rejected alternative nobody can
argue, or a spec claiming behaviour no test covers, is worse than the missing
document, because both read as authoritative.

## Things worth knowing

**Zod schemas are the source of truth.** Types are inferred and the OpenAPI
document is generated from them. Do not hand-write a parallel interface.

**Only `src/agent/registry.ts` may import a provider package.** Everything else
depends on the `AgentRunner` port. This is what keeps the model swappable.

**Channel differences are data.** Add a row to `CHANNEL_CAPABILITIES`, do not add
a branch to the renderer.

**Timeouts have an ordering invariant.** `MODEL_ABORT_MS` must exceed
`RACE_DEADLINE_MS`; losing the race must not cancel the model call, or the
deferred path can never run. `EnvSchema` enforces this and a regression test
covers it.

**Local models run via Ollama.** `docker compose --profile local-model up` starts
the container; set `AGENT_MODEL=ollama:llama3.1:8b`. Ollama models price at zero
so the budget cap does not fire on free turns. The token cap still applies.

**Mock at the provider boundary carefully.** `doGenerate` returns the nested
provider-facing usage shape (`{ total, noCache, cacheRead, cacheWrite }`), which
the SDK flattens for callers. Using the flattened shape in a mock silently yields
undefined token counts and makes the budget cap a no-op. Use the helpers in
`test/helpers/model.ts`.

**The README's images are made from the fixture tenant.** `pnpm demo:record`
regenerates `docs/assets/demo.svg` by running the simulator against the fixture
tenant and the mock model; it cannot be pointed at anything else.
`docs/assets/social-preview.svg` is the source of the repository's social
preview, uploaded by hand as a 1280x640 PNG. No test can read an image, so a
reviewer checks both for real tenant copy (specs/021).

## Adding a channel

Implement `ChannelAdapter` in `src/channels/<name>/`, add a capability row, and
write the renderer tests first — the capability profile is the specification.
