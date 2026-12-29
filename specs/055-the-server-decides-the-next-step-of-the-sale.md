---
status: implemented
implemented: 2026-12-22
pr: 357
constitution: [C1, C6, C8, C9]
adr: [0015]
---

# 055 — The Server Decides the Next Step of the Sale

Defines how a tenant declares the steps of its sale, how the server works out
which one comes next for a contact, and how the model is told. It leaves out
loading parts of the prompt by situation, writing the payment message from a
template, the Python port, and running several server processes. It amends the
specs listed at the end.

## An order written in the prompt is followed only some of the time

The reflexive fix for a reply that skips a step is a sentence in the prompt:
"after the syllabus, offer the price". The next slip gets another sentence, and
then an exception to the first. Each is reasonable alone. Together they ask the
model to read the whole history on every turn, work out which steps are done,
apply the exceptions, and then write the reply.

It holds most of the time, at a price that grows. On the live deployment's
eval cases on 2026-12-22, with the order of the sale written out in a prompt of
about 14,000 words, 4 of 75 replies proposed the wrong step and 12 ended on a
step the case did not expect (§ Success is measured on the order of the sale).
It does not scale. Every new offering adds its own exceptions to rules that
every contact's turn then carries, and each new sentence can break an order
that worked.

Which step comes next is not a judgement. It follows from what has already
happened, and the server records that. So **the tenant declares the steps, the
server picks the next one from recorded facts, and the model decides only how
to say it.**

| Other way to keep the order               | Why not                                                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| More prompt rules, or a stronger model    | The order stays a guess, and nothing can test it without a model                              |
| Ask the model which step comes next       | The same guess, made in a separate field                                                      |
| Send each step's content on a fixed order | The drip `023` retired: it answers no question and cannot stop                                |
| Use the funnel stages as the steps        | The stages are the system's and the same for every tenant (`023`); the order of a sale is not |

## A tenant declares its steps in order, each with the fact that finishes it

`tools.json` gains an optional `steps` list. Its order is the order of the sale.

```jsonc
{
  "steps": [
    {
      "id": "choose_course",
      "doneWhen": { "field": "course" },
      "description": "Say how the courses differ and ask which one suits them.",
    },
    {
      "id": "brochure",
      "doneWhen": { "flow": "foundation_brochure" },
      "offerings": ["foundation"],
      "description": "Offer the brochure.",
    },
    {
      "id": "price",
      "doneWhen": { "stage": "offered" },
      "description": "Offer the price of the course they chose.",
    },
    {
      "id": "starter_kit",
      "doneWhen": { "stage": "prepared" },
      "description": "Ask whether they already have the practice kit.",
    },
    {
      "id": "enrol",
      "doneWhen": { "stage": "link_sent" },
      "description": "Offer to send the ways to pay.",
    },
  ],
}
```

- `id` follows the rule every `tools.json` id follows (`003`).
- `doneWhen` names exactly one fact: a `flow`, a `field` or a `stage`.
- `offerings` is optional: the catalog offering ids the step applies to. A step
  without it applies to every offering, and also while none is known.
- `description` is the tenant's, in the tenant's language. It says what the
  step is and how to propose it. The model reads it only when the step is
  next.

A course that needs one more step is one more entry. No rule about the other
courses changes.

These fail at load, and on reload keep the previous config:

- `steps` with no `funnel` field, or a repeated step `id`;
- a `doneWhen` with no key, more than one, or a name that is not configured;
- a `flow` that is the `opening` or the `payment_link` flow. The first is the
  server's (`032`), and the second is finished by `link_sent`;
- a `flow` that belongs to an offering, on a step whose `offerings` is not
  exactly that offering: for any other contact the step could never finish;
- a `field` marked `funnel` or `intent`. The first is written as a `stage`, and
  no step runs before the second is `prospect`;
- the stage `new`, which every contact has already reached;
- stages out of funnel order down the list. A step is finished by its stage or
  any later one, so an earlier stage placed after a later one would always
  look finished;
- a step after one finished by `link_sent`, which would never be reached;
- `offerings` with no field marked `offering`, an empty list, or an id the
  catalog does not have;
- a key a step does not have. A flow says `offering`, so that is an easy slip
  here, and ignoring it would propose the step to every contact.

## A step is finished by a recorded fact, never by the model's memory

| `doneWhen` | The step is finished when                                                                            |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `flow`     | The flow was `performed` for the contact within the history window (`018`), whoever sent it          |
| `field`    | A write to the field was `performed`, with any value. For the `offering` field, one is known (`028`) |
| `stage`    | The contact's stage is that one or a later one                                                       |

The facts are the ones the service already keeps in `turns.actions` and on the
conversation. The server never reads the text of a reply to decide that a step
was done, nor the contact's ManyChat fields (`034`).

There is one exception, for a tenant that lists what proves a stage (`061`): the
server reads the agent's messages to decide whether a stage the model recorded
is kept. It still never finishes a step from the text alone, since the model has
to claim the stage first. Until the reply is written the claim counts as staged.

**The next step is the first one, in the declared order, that applies to the
turn's offering, is not finished, and has not been passed over.** Nothing else
decides it: the same facts give the same step, whatever model is running.

Facts from the current turn count as they happen: a write once it is staged,
and a flow once ManyChat accepted it, or once it is staged on a nudge turn. A
flow ManyChat refused and an action dropped over the cap finish nothing. If a
staged write fails after the reply, the next turn reads only what was
`performed`, so the step comes back.

A step whose flow has no version for the turn's channel (`049`) is left out on
that channel, because nothing there could finish it.

## The model is told one step, and told again when the turn finishes it

The next step reaches the model as a `NEXT STEP:` notice with the step's `id`
and `description`, beside `FUNNEL:` and `OFFERING:`. It is written by the
server, so it sits outside the fence. It changes per contact, so it never
enters the cached prompt. The model is not shown the other steps.

A contact who says "yes, send it" finishes a step inside the turn, and the
reply must then propose the one after it. So:

- when a `set_field` or `send_flow` call changes the next step, its result
  carries the new one as `nextStep`, or `null` when none is left;
- the notice the reply step reads in place of the tool results carries it too.

On a turn where the contact's choice of payment method sends the link, neither
names a step: they say that the server writes the payment message, and that the
reply is the line that opens it (`057`). The reply step's notice names none
either once the payment flow is sent and the server writes that message.

With steps declared, the SALES RULES gain what to do with it:

- If the contact accepts the step or asks for it, do it now, record it, and
  propose the step the result names.
- Otherwise answer what they wrote, and let `closing_question` propose the
  step.
- Never propose a different step.

The default SALES guidance describes an order of its own (`032`). With steps
declared those lines are left out, so the prompt holds one order. A tenant
that replaced `sales` (`044`), or wrote an order in `config/prompt.md`, must
remove it there: the RULES win a conflict, but the model still reads both.

## A direct question is answered first, and the skipped step is resumed

The step decides what is proposed, never what may be answered. A contact who
asks the price while the next step is the brochure gets the price in that
reply. The model records `offered`, which finishes `price`. The next step is
still `brochure`, because it is still the first one unfinished, so the reply
closes by offering it.

Nobody is held back from paying either. A contact who asks how to pay gets the
link whatever step is next, through `contactAsked` (`032`).

The step also does not force a question. When a question belongs is still the
CLOSING QUESTION section's to say, and `null` stays a valid answer after a
refusal, on a delicate matter or on a handoff.

## A step proposed twice is passed over

A contact who ignores the brochure, or does not want it, never finishes that
step. Without a limit the agent would offer it on every turn.

So a step is proposed at most twice to a contact within the history window
(`018`), and is then passed over: it
is no longer the next step, though the contact can still ask for it. Two is
chosen, not measured. It allows for one proposal lost under another question,
and no third request. Change it when real conversations show a need, and
record the date here.

A proposal is a turn whose reply did not escalate, carried a
`closing_question`, and ended with that step as the next one. The turn records
the step's id, and only the id, in a new nullable `turns.step`. A contact back
after the window starts clean, as they do for flows, so a step they passed over
may be proposed again. A nudge turn (`025`) is
given the step and counts like any other. A reply superseded because the
contact kept writing (`046`) never reached them, so it proposes nothing.

When every step is finished or passed over there is no next step. The notice
says so, and the reply closes as the persona directs.

## Some turns have no next step

No step is named to the model:

- while the contact is not a prospect (`034`). When the turn records
  `prospect`, that result carries the first step;
- on a turn whose opening is queued, since the opening's own question is the
  one the contact answers (`034`);
- once the stage is `link_sent`, whatever is unfinished: from there the agent
  answers questions (`023`);
- on an unbound turn while tokens are enforced (`019`), which has no recorded
  facts to read.

If the next step cannot be worked out because recorded facts cannot be read,
the turn fails as it does today and goes to a person (C6). It never falls back
to the first step.

## Reaching the payment step opens the payment link

`032` refuses the payment-link flow before `prepared`, unless the contact asked
to pay. That gate stands in for "the contact has been through what comes
before paying". A tenant with steps has said exactly what that is, and its order
may have no place for `prepared`: one that asks about materials before giving
the price records that answer in a field of its own.

So the payment link is also accepted when the next step is the one finished by
`link_sent`. Every earlier step that applies to the contact's offering, on the
turn's channel, is then finished or was proposed twice. The payment step's own
two proposals do not close the gate again: the contact may be answering the
second. The server knows this, so the link is not recorded as `contactAsked` and does not
raise the bypass rate.

This adds a way through the gate and removes none. `contactAsked` keeps working
before that point, and so does `prepared`: a contact recorded at `prepared` can
be sent the link even if an earlier step is next, as when the tenant adds a
step after they got there. The step order decides what is proposed; it never
takes back a link the contact could already have.

Open steps do not hold back a link the server sends from a recorded choice of
payment method (`057`).

## Without steps, nothing changes

`steps` is optional and defaults to empty. A deployment without it gets the
same system prompt, notices, tool results and payment gate as before, byte for
byte. Adding steps is a config edit and a reload.

For contacts already in a sale when a tenant adds steps, facts recorded before
count. A step finished by a field the tenant has just added looks unfinished to
them, so they may be asked something they already answered, at most twice.

## Success is measured on the order of the sale

An eval case's `contact` (`009`) gains what a step depends on: `fields`,
`sent_flows` and `steps_proposed`. Its `expect` gains `next_step`, the step the
turn ends on, or `null`. That assertion needs no judge. It fails when the model
did a step and did not record it.

| Measure          | Definition                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Order slip rate  | Replies whose closing question proposes another step, over replies that were given a step |
| Record slip rate | Turns that end on another step than `expect.next_step`, over turns whose case asserts it  |

Both are measured on the same cases, three runs each, with the same model,
before and after. A tenant's cases stay in the tenant's repository (C1).

**Baseline, measured on 2026-12-22**, with no `steps`, on the live deployment's
own prompt and cases: 25 cases that each name one next step, three runs each,
75 replies, `openai:gpt-6-luna` at medium reasoning effort. The agent was
0.37.0, which gives the model the same prompt and tools as `main` did that day.
A model read the replies against each case's criteria, not a person.

| What was counted                                       | Baseline | Target       |
| ------------------------------------------------------ | -------- | ------------ |
| Closing question proposes another step (order slip)    | 4 of 75  | 1 at most    |
| Turn ends on another step than the case expects        | 12 of 75 | 4 at most    |
| Step carried out and not recorded                      | 0        | 0            |
| No usable closing question where the case asks for one | 2 of 75  | not a target |

- **The targets are met with the order rules deleted from the tenant's
  prompt.** That is the point of this spec: the same order or better, from a
  prompt that no longer states it. Meeting them with the rules still there
  shows little.
- Of the 12, 7 carried out a step nobody had asked for and moved on to the
  next, 3 offered a step the contact had in effect asked for, and 2 failed in
  other ways.
- No case ends a step on an answer that has no field yet, so the third row
  says nothing about a field a tenant adds for its steps.
- An earlier count, 5 of 15, came from five cases picked because they had
  slipped before. It is not a rate, and an earlier version of this spec used it
  as one.
- These are single replies with a supplied history. Slips that build up over a
  whole conversation are for `043`'s suite to show.

With 75 replies, the gap between 4 and 1 can be chance. A result near a target
is run again before it is claimed.

## What this changes elsewhere

- `003 § tools.json`: gains `steps[]` and the load checks above.
- `009`: a case's `contact` and `expect` gain the keys above.
- `012`: results of `set_field` and `send_flow` may carry `nextStep`.
- `023 § The agent asks for the sale` and `032 § Readiness comes between the
offer and the link`: with steps declared, the next step decides what the
  closing question proposes. The meanings of the stages do not change, and the
  model still records them.
- `032 § The payment link waits for readiness`: the gate also opens at the
  payment step.
- `044`: the SALES default has a second form, without its order, used when
  steps are declared.

These are edited in the pull request that implements this spec.

## Verification

1. Config tests assert each load failure listed above, and that a file without
   `steps` loads.
2. Unit tests of the function that picks the step assert: the first unfinished
   step in order; each kind of `doneWhen`; a later stage finishing an earlier
   stage's step; a step of another offering left out, and one with `offerings`
   left out while the offering is unknown; a flow outside the history window
   finishing nothing; and a flow with no version for the channel leaving its
   step out.
3. A unit test asserts that a contact at `brochure` whose turn records
   `offered` still has `brochure` as the next step.
4. A unit test asserts that `set_field` and `send_flow` return `nextStep` when
   the call changes it, that the reply step's notice carries the same step, and
   that a refused flow and an action over the cap change nothing.
5. An integration test asserts that a step proposed on two turns is passed over
   on the third, that it can be proposed again once those turns are outside the
   history window, and that a turn which escalated or closed with `null` does
   not count as a proposal.
6. A unit test asserts no step is named for a contact who is not a prospect, on
   a turn whose opening is queued, at `link_sent`, or on an unbound turn while
   tokens are enforced.
7. A unit test asserts the payment-link flow is accepted before `prepared` when
   the payment step is next, without `contactAsked` on its record; refused
   before `prepared` when an earlier step is next and the contact did not ask;
   and accepted at `prepared` whatever step is next. An earlier step of another
   offering, or with no flow for the channel, does not hold the link back.
8. A unit test asserts that, without `steps`, the system prompt, the notices,
   the tool results and the payment-link gate equal those from before this
   spec, and that with
   `steps` the SALES default carries no order of its own.
9. Eval cases, demo tenant with steps declared (`evals/steps`, a suite of its own
   so the golden set keeps running without steps), assert `next_step` and are
   reviewed for the closing question: a step accepted; a price asked early, then the skipped
   step proposed; a request to pay before the payment step; and two offerings
   with different steps.

What this misses: no code checks that the closing question proposes the step
it was given. The words are the model's, so only a judge or a person reading
the reply sees a slip there, and a wrong question still counts as a proposal.
A step the model carries out and does not record is proposed again; `next_step`
catches that in evals, and nothing catches it live. A contact who switches
offering after `offered` keeps the stage (`045`), so a price step counts as
finished for the new offering too. And a sale can follow the order perfectly
and still sound scripted: reading real conversations is the check for that.
