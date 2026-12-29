---
status: implemented
implemented: 2026-12-30
pr: 390
constitution: [C3, C4, C5, C6, C7]
---

# 061 — A Stage Is Recorded Only When the Chat Shows It

Defines how the server checks that the agent did what a funnel stage says before
recording it, and what happens to the reply when it did not. It leaves out
stages the model forgets to record, stages already saved, and judging how well
something was explained. It amends the specs listed at the end.

## A stage is a claim, and today nothing checks it

With declared steps (`055`), the server decides the next step of the sale from
recorded facts. For a step finished by a `stage`, the fact is the model's own
write. The server refuses a stage that moves backward and accepts any other, so
the model can finish a step by saying it did.

On a live deployment on 2026-12-25, one eval case, a contact who asks about a
course through a link, was run 40 times. In 2 replies the model sent the
brochure, recorded `nurturing` and explained nothing. The server then did
everything right from a wrong fact: it sent the flow tied to that stage, and
named the step after the explanation as the next one. The stage only moves
forward, so the skipped explanation would not have been proposed again.

The reflexive fix is a sentence in the prompt. That deployment already had it in
two places, the prompt and the field's `description`: sending the brochure is
not `nurturing`. What an explanation means is a judgement, and stays the
model's. Whether the chat holds one of the words any explanation must use is
not: the server can look, as it does for a choice (`060`) and a payment link
(`056`).

| Other way to stop it                               | Why not                                                                    |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| More prompt rules                                  | Already there, twice, in the replies above                                 |
| Refuse the stage on a turn that sends the brochure | A contact may ask for both at once, and the write can come before the flow |
| Check the stage when the tool is called            | The reply that would prove it has not been written yet                     |
| A second model that judges each reply              | A call on every turn inside the 10-second budget (C7), and another guess   |
| Let the stage move back when it turns out wrong    | Its flow and its event have already gone out                               |

## The tenant says what proves a stage

The field marked `funnel` gains an optional `provenBy`: for a stage, what the
chat must hold before the stage is recorded.

```jsonc
{
  "fields": [
    {
      "id": "stage",
      "field": "stage",
      "funnel": true,
      "values": ["new", "qualifying", "nurturing", "offered", "prepared", "link_sent"],
      "provenBy": {
        "nurturing": {
          "terms": {
            "foundation": ["recorded", "at your own pace"],
            "weekend-intensive": ["live", "in person"],
          },
        },
        "offered": { "price": true },
      },
      "description": "Where this contact is in the sale.",
    },
  ],
}
```

- **`terms`** lists, for each catalog offering, words that an explanation of it
  uses. The stage is proven when a term is found for the turn's offering
  (`028`), or for **every** offering when the contact has none. A contact who
  has not chosen has to hear about all of them before being asked to choose.
- **`price`** is proven by a price of the turn's offering: its `price`, the
  total of one of its `paymentMethods` (`057`), or an amount in its
  `description`. One is enough. A `parts` amount is not a price: a deposit does
  not say what the course costs. With no offering recorded nothing proves it,
  since `offered` means that one offering was put to the contact (`023`).

**A stage without an entry is recorded as it is today**, and so is every stage
of a tenant with no `provenBy`. The words are the tenant's to know, and an
upgrade must not start refusing writes.

These fail at load, and on reload keep the previous config (C3):

- `provenBy` on a field not marked `funnel`;
- a key that is not one of the field's values, or is `new` or `link_sent`, which
  the model does not claim;
- an entry with neither `terms` nor `price`, or with both;
- `price` other than `true`;
- either kind of entry with no field marked `offering`;
- under `terms`, a catalog offering with no terms, an id the catalog does not
  have, or an empty or blank term;
- one term under two offerings, compared as they are matched. One sentence
  would prove both.

The terms stay on the server. The model reads the field's `description`, as
before, and never the list.

## The agent's own messages are the proof

The server looks in the reply that would be delivered, after every guardrail,
its `closing_question` included, and in the agent's messages within the history
window (`018`). The proof may be spread over several of them.

An earlier message counts because the stage may be recorded a turn late: what
matters is that the contact was told. This differs from `060`, where an old
agent message proves nothing. There the question is what the contact chose; here
it is what the agent said.

These prove nothing:

- **the contact's messages.** Asking whether a course is recorded is not being
  told that it is. It also means a contact cannot write a stage into being (C4);
- **a flow that was sent.** The server cannot see inside it (`023`);
- **a page read** (`039`), or the model's `notes`.

Terms are matched as in `060 § How a term is matched`. Amounts are read as
`findUngroundedPrices` reads them, so `1,200` and `$ 1200.00` are the same price.

## A claimed stage waits for the reply

A `set_field` to a stage with an entry in `provenBy` is accepted as a **claim**,
under every rule there is today. The server settles it once, when the reply is
written and before anything is delivered. Until then:

- the claim counts as this turn's stage, so the next step the model is told is
  the one after it (`055`). The reply that carries the explanation has to
  propose what follows it;
- the flow tied to the stage (`032`) is **not sent**. The tool result says
  `flowHeld` with the flow's id, and that it goes out before the reply if the
  reply does what the stage says. It says after the reply on a nudge turn, and
  leaves the condition out when an earlier message already proves the stage;
- the stage's event (`027`) stays attached to the write.

A stage the contact is already at, or past, is not a claim: writing it again says
nothing new, and its proof may have left the window. The claim and the held flow
keep their places under the per-turn cap until they are settled.

**A payment link sent in the same turn does not wait.** It takes the turn's stage
writes ahead of it (`029`), and the reply that would prove a claim does not exist
yet. So a claim goes with it only if an earlier message already proves it. One
that only the reply proves is not written, because it would land after
`link_sent` and take the contact back. It is not logged as dropped, and its flow
and its event are not sent, as for any stage skipped (`027`).

If the claim is proven, the write is staged, and the tied flow is sent, or
staged on a nudge turn. On an inbound turn the reply waits for it, so the contact
receives the flow first, as today.

If it is not proven, the write is dropped. No flow, no event, no slot of the
per-turn cap, and the step stays open. The contact's stage is the last one
recorded. The model may claim it again on a later turn.

**The cost is that the reply is written before the flow is known to have gone
out.** Today `flowRefused` reaches the model in time. With a held flow, a
refusal by ManyChat leaves a reply that may mention photos the contact did not
get. That is accepted: a refused flow is rare and visible in the logs, while a
flow sent on a false claim is spent for good.

A reply that escalates settles nothing. Its staged actions are discarded as
today (`024`), the claim with them.

## A reply built on a false claim is written again, once

Dropping the claim repairs the record and not the reply, which may already ask
the question of a later step. So when a claim is dropped and it had **changed
the next step or held a flow**, the reply is written again before it is
delivered:

- it is one model call with no tools, as `001`'s rewrite is, shown the notice of
  what the turn really did: no such stage, no such flow, and the right next step.
  It is told that the draft claimed something it did not say, and is shown
  nothing from the draft;
- the new reply goes through the guardrails, and every claim of the turn is
  settled again on it: one that only the discarded draft showed is dropped. No
  held flow goes out before the reply to deliver is known. A
  rewrite that does explain the course proves the stage, which is then recorded
  and its flow sent. Otherwise the claim is dropped for good;
- its tokens are added to the turn's.

**A rewrite that fails is not a handoff.** If the call fails, or its output
does not match the schema or carries working notes, the first reply is delivered
and the claim stays dropped. So it is when the rewrite escalates, by the model's
choice or a guardrail's: the first call, which had the tools and their results,
saw no reason to. An abort is rethrown, as in `001` (C7).

This is within C6, which hands off when the agent has no answer it can stand
behind. Here it has one. The first reply came from a call that succeeded, matched
the schema and passed every guardrail, and it is the reply that goes out today
with nothing checked. The rewrite is a help to it, not a precondition of it, as
the contact read is in `024`. No unproven fact survives the failure: the stage,
its flow and its event are all dropped. `001` hands off in the same place
because its draft holds the model's working notes and cannot be trusted.

What the contact may get is a question asked too early, or a line that announces
the flow that was not sent. Both are accepted. A person called in for either
would stop a sale that the next turn puts back in order.

There is no rewrite, and the claim is only dropped:

- when the turn already had one for working notes. A turn is rewritten at most
  once;
- when the payment-link flow was sent or staged on this turn. The contact is
  paying, the server writes that message (`057`), and `link_sent` is recorded
  whatever came before it (`023`).

The rewrite takes the time of a model call. A turn that passes the race deadline
is delivered as any late one is (`002`).

## The record shows what was dropped, never the words

- A dropped claim is logged once, by the first reply that does not show it, as `stage not shown`, with the conversation, the
  field `id` and the stage, and never any text of the chat (C5).
- The turn's interventions gain `stage_not_shown` at the same moment, and `stage_reply_rewritten`
  when the rewrite is the reply delivered.
- `turns.actions` holds only what was staged, as today. A dropped claim is not
  an action.

A word missing from the list shows up here: good explanations refused look like
a stage that is often logged and seldom recorded.

## What it does not check

- **A price the reader does not recognise.** `findUngroundedPrices` reads a
  figure of three characters or more after `$`, or before `pesos`, `ARS` or
  `USD`. An offering whose price is written any other way, as `€300` or `$45`,
  would never be recorded at a stage with `price`: leave that entry out.
- **Whether the explanation is good.** A term shows that the subject came up.
  "It is not recorded" holds the word too.
- **A stage that was skipped.** A later stage still finishes the steps of the
  earlier ones (`055`). A contact who asks the price of the course they chose is
  recorded at `offered`, and the explanation counts as done. A model that jumps
  to a stage with no entry, as `prepared` in the example, is not checked.
- **A stage the model forgot.** The server drops claims and never adds one. On
  2026-12-25 no step was carried out and left unrecorded in 75 replies of the
  same deployment.

## What this changes in other specs

Amended in the pull request that implements this one:

- `001`: a draft is also written again for a stage it did not show, and that
  rewrite does not hand off when it fails.
- `003`: the funnel field gains `provenBy`, with its load failures.
- `012`: `set_field` may answer `flowHeld`, and a claimed stage may be dropped
  after the reply.
- `023`: a stage moves forward only if the chat shows it, for a tenant that
  lists `provenBy`.
- `027`: a dropped stage sends no event and does not spend it.
- `032`: a flow tied to a stage in `provenBy` waits for the reply to be written.
- `055`: "the server never reads the text of a reply to decide that a step was
  done" gains this exception. It still never finishes a step from the text
  alone: the model has to claim it.

## Verification

| Item | What the test shows                                                                                                                                                                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1   | With no `provenBy`, or for a stage without an entry, the write, its flow and its event go out as they do today                                                                                |
| V2   | With an offering recorded, one of its terms proves the stage and another offering's does not; with none, a term of every offering is needed                                                   |
| V3   | `offered` is proven by the offering's price, a payment method's total or an amount in its description, and not by a part, another offering's price, or any price when no offering is recorded |
| V4   | Proof is found in the reply, its closing question, an earlier agent message in the window, or spread over them; not in the contact's messages, a page read, a flow or `notes`                 |
| V5   | A proven stage sends its tied flow before the reply is delivered, and carries its event                                                                                                       |
| V6   | A dropped claim writes no stage, sends no flow and no event, takes no slot of the cap and leaves the step open; a later proven claim sends both                                               |
| V7   | A dropped claim that changed the next step or held a flow causes one rewrite with no tools, whose notice names the right step; one that did neither causes none                               |
| V8   | A rewrite that proves the stage records it and sends its flow; one that does not is delivered with the claim dropped                                                                          |
| V9   | A rewrite that fails, breaks the schema or carries working notes delivers the first reply, with no handoff; an abort is rethrown                                                              |
| V10  | No second rewrite after one for working notes, none on a turn that sends the payment link, and nothing settled on a reply that escalates                                                      |
| V11  | Each load failure listed above is refused, naming the field                                                                                                                                   |
| V12  | The log line carries the conversation, the field `id` and the stage, and no text of the chat; the model is never shown the terms                                                              |

What these cannot catch:

- **A term used without explaining anything.** Only reading replies, or a
  tenant's own eval cases, shows that.
- **A list that misses a word the agent uses.** The log line is the only sign.
- **Whether the rewrite reads well and how often it happens.** That is measured
  on a tenant's suite with a real model, before and after the list is added: the
  case above, the replies that ask a later step's question, and the time added.
