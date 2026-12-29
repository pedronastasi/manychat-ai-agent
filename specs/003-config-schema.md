---
status: implemented
implemented: 2026-09-14
pr: 1
constitution: [C1, C2]
adr: [0025]
---

# 003 — Tenant Configuration

Everything business-specific is configuration, not code. A new tenant means new
config files, never a new branch (Constitution C1).

## Layout

```
config/
  prompt.md        persona, tone, rules      (gitignored)
  catalog.json     offerings, prices, schedule (gitignored)
  rules.json       thresholds, escalation    (gitignored)
  tools.json       optional agent actions    (gitignored)
  prompt-overrides.json  optional section replacements (gitignored, 044)
  plugins.json     optional plugin packages  (gitignored, 036)
  *.example        committed scaffolds for the fictional demo tenant
.env               credentials and model selection (gitignored)
```

Config is loaded once at boot and validated against Zod. **Invalid config is a
startup failure, not a runtime surprise** — a malformed price must not become a
customer-facing error hours later.

## `catalog.json`

`offerings`, at least one, each with id, name, description and price (amount +
currency), and optionally `durationHours`, `schedule` and `url`, absent meaning
`null` (`042`). Prices are integers in minor units (cents) to avoid float
drift, with an explicit currency code. A catalog that still says `courses` or
`enrollmentUrl` fails at load naming the key and `agent upgrade`.

`paymentOptions` is optional: one entry per way to pay the tenant offers
(instalments, a deposit, a private-class rate), each an `id`, unique, and a
tenant-language `description`. It defaults to empty. An option listed here is a
catalog fact the agent may present; a payment arrangement it does not cover
still escalates as `price_negotiation` (`023`).

An offering may list its `paymentMethods`, one or two: each an `id`, unique
within the offering, a `total`, an optional `url` and optional `parts` (`id` and
`amount`). Each total is in the currency of the offering's `price`, and one of
them equals it. The parts of a method add up to its total, and are never named
`total` or `url`. At least one method has a `url`, and it is the offering's own.
These hold with or without the template below, and an unknown key in a method is
refused (`057`).

The catalog is interpolated into the system prompt at boot. A price change is a
JSON edit and a restart — no prompt editing, no deploy.

## `rules.json`

- `messages.acknowledgement` — sent when the reply is deferred to the outbox
- `messages.escalation` — sent on every handoff
- `messages.mediaFallback` — sent when media cannot be read; optional, falls back to `escalation` (`020`)
- `messages.closer` — sent in place of a reply that repeats an earlier one; optional, without it the repetition is sent (`013`)
- `confidence_threshold` — below this, force escalation
- `max_turns_per_conversation` — after which every turn escalates, counted since
  the contact's last gap of `idleResetHours` (`018`)
- `escalation_keywords` — immediate handoff, checked before the model runs
- `workingNoteMarkers` — phrases only the model's working notes contain, matched
  as case-insensitive substrings; a reply carrying one is written again once,
  then handed off; default none (`001`)
- `replyLanguages` — the languages the tenant replies in, as BCP 47 tags; when
  none is English, an English sentence in a reply is treated as a working note;
  default none, which turns that check off (`001`)
- `budget` — daily token and cost caps per tenant
- `rate_limit` — per-subscriber turns per window
- `historyDays` — how far back the model's history reaches, default 30
- `idleResetHours` — hours of silence after which the turn cap resets, default 24 (`018`)
- `learning` — optional: `language` and `maxRunCostUsd`, both required within
  it, and `convertedTag`, required unless `PURCHASES_URL` is set and refused
  when it is (`059`); turns on learning from outcomes and needs a `funnel` field
  (`031`)
- `metrics` — optional: `timeZone`, an IANA zone, required within it, and
  `paidWithinDays`, default 14; what `agent metrics report` needs. It needs a
  `funnel` field, since without one no contact is ever a prospect (`059`)
- `paymentMessage` — optional: the words of the message that asks for money,
  which the server builds from the offerings' `paymentMethods` (`057`). `money`
  (`prefix`, `thousands`, `decimal`), `intro`, `methods` (by method id: `option`,
  and optionally `chosen`, `chosenClosing` and `parts`) and `question`. It needs
  a `silent` `payment_link` flow, `paymentMethods` on every offering and an entry
  for every method used, and for no other. `option` and `chosen` hold
  `{{total}}`, and `{{url}}` when the method has one; `parts` holds every part
  of the method, and is absent when no offering splits it; no text has a
  placeholder an offering cannot fill, nor is longer than one message once
  filled. An unknown key is refused

## `tools.json`

Optional. The flows, tags and field values the agent may act with (`012`). Absent,
the agent is offered no tools and behaves as it did before `012`.

- `flows[]` — `id`, `flowNs` (a string, the flow for `CHANNEL`, or a map of
  `whatsapp`, `instagram` and `messenger` to that channel's flow; `049`),
  `description`, optional `repeatable` and
  `role`, `"payment_link"` (`023`) or `"opening"` (`032`), optional `offering`,
  a catalog offering id (`028`), optional `settleSeconds`, an integer from 0 to
  30: how long the flow plays, which a reply sent after it waits for (`030`),
  optional `onStage`, a funnel stage other than `new` and `link_sent` at which
  the server sends the flow (`032`)
- `tags[]` — `id`, `tag`, `description`
- `fields[]` — `id`, `field`, `values` (at least one, unique), `description`,
  optional `funnel` (`023`), `offering` (`028`), `switchable` (`045`),
  `intent` (`034`), `paymentMethod` (`057`), `namedBy`, a list of terms for
  each of the values (`060`), and `provenBy`, what the agent's messages must
  hold before a stage is recorded (`061`)
- `readable` — `tags[]` and `fields[]` in the shapes above, which `get_contact`
  returns but no tool writes (`024`)
- `notes[]` — `id`, `field`, `maxLength` (at most 500), `neverRendered` (must be
  the literal `true`), `description`, optional `onEscalation` (default `false`)
  (`024`)
- `nudge` — optional: `delays[]` (`id`, `minutes`, at most 1380) and
  `humanActiveTag`, a non-empty ManyChat tag name that is no `tags[].tag`
  (`025`). Absent, `schedule_nudge` is not offered.
- `events[]` — `id`, `flowNs` (a string or a map, as a flow's; `049`), and
  exactly one of `stage` (a funnel stage other than `new`) or
  `onOffering: true`: the tracking flow the server sends when a funnel write
  advances to `stage`, or when the contact's first offering is written (`027`). Never shown to the model.
- `steps[]` — `id`, `doneWhen` (exactly one of `flow`, `field` or `stage`),
  `description`, optional `offerings`, a non-empty list of catalog offering
  ids: the steps of the sale, in order. The model is shown only the next one
  (`055`)

Every list defaults to empty, and an empty list offers no tool. An `id` is
lowercase letters, digits, `_` and `-`, unique within its list, because it
becomes an enum value in a tool's parameter schema. The model sees `id` and
`description` only. `flowNs`, `tag` and `field` name objects in the tenant's
ManyChat account and stay server-side.

A tag id is unique across `tags` and `readable.tags`, and a field id across
`fields` and `readable.fields`, because `get_contact` returns them side by side.
At most one flow may have `role: "payment_link"`, and at most one field may be
marked `funnel`. A `funnel` field's `values` must be the stages of `023` in
order: `new`, `qualifying`, `nurturing`, `offered`, `prepared`, `link_sent`.
At most one flow may have `role: "opening"`, and it carries no `offering` and is
not `repeatable`. At most one flow may be tied to each `onStage`, never the
`opening` or `payment_link` flow, and only when a field is marked `funnel`
(`032`).
An event with a `stage` needs a `funnel` field, and one with `onOffering` an
`offering` field. There is at most one entry per `stage` and at most one
`onOffering`, and an event's `flowNs` is one no `flows[]` entry or other event
uses (`027`).

`steps` needs a `funnel` field. A `doneWhen` names a configured flow other than
the `opening` and `payment_link` ones, a configured field not marked `funnel` or
`intent`, or a stage other than `new`. A step finished by a flow with an
`offering` lists exactly that offering. Stages never go back down the list, and
nothing follows a step finished by `link_sent`. `offerings` needs an `offering`
field, and a step takes no other key (`055 § A tenant declares its steps in
order`).

At most one field may be marked `intent`, not the `funnel` or `offering` field,
and its `values` must be exactly `not_prospect`, `prospect`, in that order. A
`funnel` field and an `opening` flow each require an `intent` field (`034`).

At most one field may be marked `offering`, and not the `funnel` field. Its
`values` must be exactly the `catalog.json` offering ids, in any order. A flow's
`offering` must be one of those ids, and a flow may carry one only when a field
is marked `offering`; the `payment_link` flow carries none (`028`). Only the
`offering` field may be `switchable`, which lifts the lock at `offered` (`045`). These are
checked against `catalog.json` when both load, so a catalog edit that drops an
offering fails the reload until `tools.json` drops it too. A field or flow that
still carries `course`, or a `learning` block with `enrolledTag`, fails at load
naming the key and `agent upgrade` (`042`).

At most one field may be marked `paymentMethod`, not the `funnel`, `intent` or
`offering` field, and its `values` must be exactly the payment method ids of all
the catalog's offerings together, in any order (`057`).

A field's `namedBy` has at least one term for every one of its values and no
other key, no term is blank, and none names two values once case, accents,
percent-encoding and white space are ignored. The `funnel` and `intent` fields
may not carry it. The terms are never shown to the model (`060`).

Only the `funnel` field may carry `provenBy`, and only when a field is marked
`offering`. Its keys are stages other than `new` and `link_sent`, and each entry
holds either `price: true` or `terms`, not both. `terms` lists at least one term
for every catalog offering and names no other; no term is blank, and none is
under two offerings, compared as `namedBy` terms are. The offerings are checked
against `catalog.json` when both load. The terms are never shown to the model
(`061`).

Loading also refuses a flow or event whose `flowNs`, or any value of its map,
is `MANYCHAT_REPLY_FLOW_NS` or a channel's own reply flow (`048`), a
field whose `field` is `MANYCHAT_REPLY_FIELD` or `MANYCHAT_TOKEN_FIELD`, and a
note whose `field` is either of those, any `fields[].field`, or another note's.
Firing the reply flow or writing either field as an action would resend a stale
reply, overwrite one in flight, or replace the contact's token, and a note that
shares a field would overwrite what that field holds with free text. Like any other invalid
config, this fails the boot, and a reload that introduces it is refused.

## `prompt-overrides.json`

Optional. Replaces the body of a named conversational section of the system
prompt — `operating`, `format`, `closing`, `actions`, `intent`, `sales`,
`offerings` or `followUps` — with the tenant's own text. Unknown keys, blank or
non-string values and malformed JSON fail the boot and are refused on reload.
Security, grounding, the output schema and each section's rules stay the
framework's. The contract is `044-tenant-prompt-section-overrides.md`.

## `.env`

| Variable                  | Purpose                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `AGENT_MODEL`             | `provider:model`, e.g. `anthropic:claude-haiku-4-5`                                  |
| `ANTHROPIC_API_KEY` etc.  | Only the active provider's key is required                                           |
| `MANYCHAT_SHARED_SECRET`  | Validates inbound Dynamic Block requests                                             |
| `MANYCHAT_API_TOKEN`      | Deferred delivery, for both calls in `002`                                           |
| `PURCHASES_URL`           | The tenant's sales system, over HTTPS; which contacts bought and when (`059`)        |
| `PURCHASES_TOKEN`         | Its bearer credential, 32 characters or more; set with the URL or not at all (`059`) |
| `MANYCHAT_REPLY_FIELD`    | Custom field the reply text is written to                                            |
| `MANYCHAT_REPLY_FLOW_NS`  | Flow triggered to render that field                                                  |
| `PUBLIC_BASE_URL`         | HTTPS base for `external_message_callback`; boot refuses `http://`                   |
| `MANYCHAT_TOKEN_FIELD`    | Contact field holding the token (`019`)                                              |
| `CONTACT_TOKENS_ENFORCED` | Rollout flag for contact tokens (`019`); default `true`                              |
| `TRANSCRIPTION_MODEL`     | `provider:model` for voice notes and video soundtracks (`020`)                       |
| `TRUST_PROXY`             | Proxies whose `X-Forwarded-For` is believed (`017`)                                  |
| `DATABASE_URL`            | Postgres                                                                             |
| `CHANNEL`                 | Capability profile, e.g. `whatsapp`                                                  |

`AGENT_MODEL` is the whole model-agnosticism story: changing provider is an env
edit and a restart, with no code change (Constitution C2). Model IDs carry no
date suffix.

`MANYCHAT_REPLY_FIELD` and `MANYCHAT_REPLY_FLOW_NS` name objects that live in the
tenant's ManyChat account, not in this repository. They are environment rather
than tenant config because they identify infrastructure, not customer-facing
content: nothing in either value is ever shown to a contact. Renaming the field
or flow in ManyChat without updating these breaks delivery at runtime, and no
test can catch it — see `002-channel-contract.md § Verification`.

## Reload

Config reloads on `SIGHUP` as well as restart. The first two weeks of a deployment
are dominated by prompt edits; requiring a full restart for each one is friction
that leads to editing prompts in production by hand.
