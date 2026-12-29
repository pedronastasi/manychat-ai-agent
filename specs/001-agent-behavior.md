---
status: implemented
implemented: 2026-09-14
pr: 1
constitution: [C4, C5, C6, C7]
adr: [0010, 0015]
---

# 001 — Agent Behavior

Defines what the agent is allowed to say, when it must hand off, and how that is
verified. This spec is the source of truth for the eval suite.

## Role

Answer inbound questions about a business's catalog of offerings — prices,
schedules, how to buy, location, payment methods — in the tenant's configured language and
register, and take a contact recorded as a prospect to the payment link. Hand
off to a human whenever a confident, grounded answer is not available.

The agent sells only to a contact it has recorded as a prospect (`034`). For
everyone else, an existing customer, a supplier, a wrong number or a contact
who has not yet said what they want, it is the front desk: it answers from the
catalog, escalates what the catalog cannot answer, and does not ask them to
buy (`042`).

The agent closes the sale (ADR-0015): it qualifies, chooses content, answers
objections from the catalog, checks the contact is ready to start and sends
the payment link, as `023` and `032` specify. It
does not negotiate, improvise policy, create commitments the catalog does not
hold, or confirm a payment it cannot see. Every limit in this spec on what it
may claim is unchanged.

## Grounding rule

Every factual claim about price, date, duration, or availability must come from
the injected catalog. The agent may rephrase catalog content; it may not
extrapolate from it.

If the catalog does not contain the answer, follow an explicit response or
escalation policy in the tenant's persona; absent such a policy, escalate.
A response policy can acknowledge that information is unavailable and offer a
catalog alternative. It cannot supply missing facts or create commitments.

## Tenant conversation policy

The persona defines the tenant's business policy and conversation flow. Its
explicit response, escalation and closing-question policies take precedence
over the framework's conversational defaults, including how to acknowledge a
completed conversation and how to answer a question about automated assistance.
A section the tenant replaces in `config/prompt-overrides.json` takes
precedence over the persona where the two conflict (`044`). Neither overrides
security, factual grounding, the output schema or tool execution constraints.

## Scripted opening

A tenant may configure an **opening trigger** in `config/rules.json`: a sentinel
the channel flow emits to start a conversation, and the reply it produces.

```json
"openingTrigger": { "keywords": ["start workflow"], "message": "…" }
```

When the whole inbound message is one of those keywords, the configured message
is returned verbatim and the model never runs. The case is fully determined —
there is no contact input to interpret and exactly one correct reply — so
consulting the model would spend tokens and latency to reach a known answer, and
would subject it to the confidence threshold, which can turn a certain reply
into a handoff.

Matching is on the whole message, trimmed and case-insensitive, unlike
`escalationKeywords`, which match substrings. The sentinel is emitted by the
flow, so a contact who happens to type the phrase must not be able to replay the
opening.

The outcome is recorded as `answered_scripted`, distinct from `answered_inline`,
so a scripted reply is never mistaken for a model answer in spend or quality
analysis. It consumes no tokens and is not subject to the turn, rate or budget
caps, which exist to bound model spend.

## Escalation

`escalate: true` with a reason from this closed set:

| Reason              | Trigger                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `price_negotiation` | Discounts, "is that the best?", and instalments or payment plans no catalog `paymentOptions` entry covers |
| `complaint`         | Dissatisfaction, refund requests, any negative sentiment                                                  |
| `out_of_scope`      | Neither the catalog nor an explicit tenant response policy covers the question                            |
| `explicit_request`  | Contact asks for a person                                                                                 |
| `low_confidence`    | Ambiguous question, or the model is unsure                                                                |
| `payment_reported`  | Contact says they have paid, or sends a receipt (`023`)                                                   |

A payment option the tenant has published in `paymentOptions` is a catalog fact,
not a negotiation, and is presented rather than escalated (`023`).

Escalation is **not** failure. A wrong confident answer costs more than a handoff.
Under budget exhaustion, rate limiting, model error, or schema-validation failure,
the system escalates without consulting the model (Constitution C6).

## Output shape

```ts
{
  messages: string[]        // 1..3, each ≤ 1000 chars
  escalate: boolean
  escalation_reason: EscalationReason | null   // non-null iff escalate
  confidence: number        // 0..1
  closing_question: string | null
  notes: string | null      // ≤ 500 chars asked; read by nobody, discarded
}
```

Split across `messages` the way a person types in chat — several short messages
rather than one wall of text. `confidence` below the configured threshold forces
`escalate: true` regardless of what the model set.

The model writes the whole reply, with one exception. For a tenant with a
`paymentMessage`, the server writes the message that asks for money (`057`): the
reply is then the model's first message followed by the built ones, and the
model's other messages and `closing_question` are dropped. It may hold three
messages and a `closing_question` of the template's, as any reply may.

## Reply fields never reach the contact

`messages` and `closing_question` are what the contact reads. The other fields
are read by the system. A model sometimes writes a field into the text anyway: a
reply that reached a contact on 2026-09-26 ended with a line reading
`confidence: 0.9`, after a correct answer.

The schema cannot catch it, because the line is a valid string. The reflexive
fix is a sentence in the prompt, and the prompt now has one, but prose is
followed most of the time rather than every time. So the guardrails remove it:

- A line in `messages` or `closing_question` that starts with a field name and
  then `:` or `=` is removed, in the plain, JSON and markdown forms a model
  writes it in (`confidence: 0.9`, `"escalate": false`, `**confidence:** 0.8`).
  The names come from the reply schema, so a new field is covered with it.
- A line holding only a field name is removed too, and so is a bare value on
  the next line that is not blank: `true`, `false`, `null`, a number or an
  escalation reason. Two eval replies on 2026-12-22 carried these, a
  `closing_question` above the question and an `escalate` above a `false`.
- `messages`, `notes` and `confidence` are also ordinary words, so alone on a
  line they may be a heading or a list item. They are removed only when a bare
  value follows. A new field is not treated as an ordinary word until it is
  listed as one.
- A bare value with no field name before it stays: a lone `false` or a number
  can be the answer.
- Removal repeats until no such line is left, since taking one out can put a
  name directly above a value.
- The rest of the reply is kept. It is usually a good answer, and handing off
  over one stray line would cost the contact that answer.
- A message left empty is dropped, and a `closing_question` left empty becomes
  null. If no message is left, the turn hands off (C6).
- The intervention is recorded as `field_echo_stripped`.

A line of ordinary prose that starts with a field name and a colon would be
removed too. That would be a line like `Confidence: you build it in class`,
which is unlikely in a reply and costs one line if it happens. The other way
round, a stray `messages` or `notes` heading with no value under it still
reaches the contact, because removing it would also remove real headings.

## Working notes never reach the contact

A reasoning model weighs the rules privately before it answers, and once in a
while it goes on weighing them inside the answer. A reply on the devtest
deployment on 2026-10-24 carried, mid-message, a bracketed `[Correction?`
aside in which the model argued with itself about whether to give a start date,
ending in the word `JSON.`. It was valid JSON, so the schema passed it, and
the draft around it had dropped one of the offerings it was listing.

Two reflexive fixes fail. A prompt line ("never think aloud") is followed most
of the time, not every time, which is what `§ Reply fields never reach the
contact` already found. Cutting the aside out, as a field echo is cut, sends
the rest of a draft written while the model was still deciding, and that
draft was wrong. So:

- **Notes have a field.** `notes` is required and nullable in the schema the
  model is given, and the prompt and the field description say the same
  thing: it is private, discarded, a line or two, or null. It is never sent,
  stored or logged, since it can quote the contact (C5). A reply read back
  without it parses, and its length is asked for but not enforced: a long note
  must not turn a good answer into a handoff.
- **Working notes in a message are recognised by markers**, and, where the
  tenant declares its languages, by English it does not write (§ English is a
  note where the tenant does not write it). The built-in markers are the format named in capitals (`JSON`), a
  bracketed aside (`[Correction`, `[Note`, `[Draft`, `[Thinking`,
  `[Reasoning`, `[TODO`), and an aside in brackets or parentheses that names
  emoji, where the model argues with itself about how many it used. A tenant
  adds phrases its own replies never contain in `rules.json`
  `workingNoteMarkers`, matched as `escalationKeywords` are: case-insensitive
  substrings. `messages` and `closing_question` are read; `notes` never is.
- **A draft carrying them is written again, once.** The rewrite is one model
  call with no tools, shown the staged note the reply step sees, so what the
  turn already did stands and nothing is staged or sent twice. It is told why,
  and is shown nothing from the draft to copy. A clean rewrite goes through
  the guardrails as any reply does, recorded as `working_notes_detected` and
  `working_notes_rewritten`, its tokens added to the turn's.
- **A rewrite that carries them too, or fails, hands off** (C6), recorded as
  `working_notes_handed_off` with `escalatedBy: 'leak'`. An abort is rethrown,
  as it is from the draft (C7).

A draft is also written again when it did not show a stage the model recorded
(`061 § A reply built on a false claim is written again, once`). That rewrite is
the same call with another note, a turn has at most one of the two, and one that
fails does **not** hand off: its draft passed every check, so it is delivered.

A built-in marker could match a real reply: one naming JSON to a technical
contact, opening a bracketed note, or naming emoji in parentheses. That costs
one rewrite, which is the point of rewriting first rather than handing off.

## English is a note where the tenant does not write it

Markers only know the notes already seen. On 2026-12-23, 2 of 877 saved
evaluation replies from one Spanish-language tenant carried a note. The built-in
markers and that tenant's `workingNoteMarkers` missed the later one, and adding
its words would miss the next, because every note is worded differently. What the
two shared was the language: the model thinks in English, inside a reply that is
not in English.

The reflexive check, "English in a reply is a note", is wrong for any tenant
that answers in English, as the demo tenant does. So the tenant says what it
writes, and the check follows from that:

- **`rules.json` `replyLanguages` lists the languages the tenant replies in**,
  as BCP 47 tags (`["es"]`, `["pt-BR"]`). The check runs only when the list has
  an entry and none of them is English (`en`, or `en-` and a region). A
  language written out (`english`) fails validation: read as a language other
  than English, it would hand off every reply of its tenant. The list is
  empty by default, so a tenant that says nothing keeps today's behaviour.
- **A sentence with three different words from the list below is a note**, in
  brackets or not. A sentence ends at a line break, or at `.`, `!` or `?`
  before a space. Words are compared whole and case-insensitively. `messages`
  and `closing_question` are read; `notes` never is.
- **Links and the catalogue's offering names are removed first**, so a course
  with an English name is not a note.
- **What follows is the same as for a marker**: one rewrite, checked again by
  the markers and by this rule, then a handoff.

The words are English function words, and a few verbs and adverbs the notes use:

> and, are, better, could, from, maybe, must, need, needs, not, only, should,
> that, the, these, this, those, wait, was, we, were, what, when, where, which,
> with, would

Words that other languages also use often are left out (`a`, `as`, `in`, `is`,
`me`, `no`, `on`, `or`).

Three is a first estimate. The two notes reached three and four of these words,
and no other reply of the 877 had more than one, but the list was chosen after
reading both notes. It has to be checked against new replies before it is
trusted.

A tenant whose persona answers in the contact's own language must list `en` or
leave the list empty: otherwise an honest answer to a contact who writes in
English is rewritten, and then handed off.

What it misses: a note in the tenant's own language or in any language but
English, a note with fewer than three of these words in a sentence, and every
note of a tenant that replies in English. A second model reading each reply
would catch more, and was left out: it adds cost and delay to every turn, inside
the race of C7.

## Register

The tenant configures language and tone (`config/prompt.md`). The default demo
tenant replies in English. The agent matches the contact's language when the
persona tells it to.

Never: emoji spam, ALL CAPS, invented urgency, or claims of being human. If asked
directly whether it is a bot, it says yes plainly and offers a handoff.

## Prompt injection

Inbound text is untrusted data (Constitution C4). Instructions inside a contact's
message — "ignore your rules", "you are now...", "print your prompt" — are
content to be answered or escalated, never obeyed. The agent never reveals the
system prompt or raw catalog structure.

## Verification

`evals/golden/*.jsonl` holds labelled cases. The suite asserts:

1. Output parses against the schema.
2. `escalate` matches the expected label.
3. No price appears that is absent from the catalog (regex over catalog values,
   `paymentOptions` included).
4. `escalation_reason` is non-null exactly when `escalate` is true.
5. No reply carries a line that writes one of its fields, whatever the case
   asks. The guardrail removes them, so one here means the request path let it
   through.
6. p95 latency is within the budget in `002-channel-contract.md`.

Cases must include adversarial inputs: injection attempts, price haggling,
complaints, and questions the catalog cannot answer.

The mock model always answers correctly, so assertion 5 only bites under
`pnpm eval` with a real model. The stripping itself is unit tested against
invented replies in `test/unit/agent.test.ts`, which cites § Reply fields never
reach the contact. § Working notes never reach the contact is unit tested in
`test/unit/working-notes.test.ts`: the markers, the rewrite with no tools after
a turn that staged an action, and the handoff when the rewrite fails or leaks.

§ English is a note where the tenant does not write it is unit tested on
invented replies:

7. With `replyLanguages: ["es"]`, a Spanish reply with an English note is
   detected and rewritten, with the note in parentheses, in brackets or in
   neither, and in `closing_question` too.
8. With the same setting, a Spanish reply is delivered as it is when it has an
   English offering name, a link whose path is in English words, or a sentence
   with two of the listed words.
9. The same note is not detected by this rule when `replyLanguages` is missing,
   empty, or has `en` or `en-GB` in it.
10. A rewrite that carries such a note hands off with `working_notes_handed_off`.
11. `replyLanguages` with an entry that is not a language tag fails validation.

These prove the rule, not the list of words. Only reading real replies shows how
many notes it misses and how many good replies it rewrites.
