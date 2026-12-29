---
status: implemented
implemented: 2026-10-02
pr: 132
constitution: [C1, C6, C9]
adr: [0015]
---

# 023 — Sales Funnel

Defines how the agent takes a new lead from first reply to the payment-link
flow: the funnel stage it keeps, the order it works in, what it may say to
close, and how success is measured. It leaves out reading the contact's record
and free-text notes (`024`), following up a lead who went quiet (`025`),
anything after the payment link (a human confirms payment), and every message
outside WhatsApp's 24-hour window.

## A fixed drip sends the same content to every lead

The reflexive sales automation is a sequence: on entry, send the syllabus,
wait, send the FAQ, wait, send the results, wait, send the testimonials. Every
lead gets every piece, in the same order, on a timer. It is the default in
every chat-marketing builder, and it is what a tenant typically runs before
this service exists.

It is wrong here for three reasons. It answers no question: a lead who asked
"is it online?" gets the syllabus first. It cannot stop: a lead who said "send
me the link" still gets four more messages. And it collides with the agent:
since `012` the agent can send the same flows, so a drip running beside it
sends each piece twice.

So the drip is retired, not supplemented. **Each piece of the drip becomes a
flow in `tools.json` that the agent sends when the conversation calls for it,
and the entry flow hands the contact to the agent instead of starting a
sequence.** That change is made in the tenant's ManyChat account, not here,
and is a precondition of rollout: an agent and a drip on the same contact is
the duplication described above.

## The funnel is a field the agent moves, not a sequence the contact is pushed through

The agent's position in the sale is a `set_field` enum field from `012`,
declared with `"funnel": true` in `tools.json`. Since `034`, a funnel field
requires an intent field, and a funnel write is refused with `not_prospect`
until the contact is recorded as a prospect. Its values are the stages, in
order:

| Stage        | Meaning                                                        |
| ------------ | -------------------------------------------------------------- |
| `new`        | The contact has replied; nothing is known about them yet       |
| `qualifying` | The agent is asking what it needs to choose an offering        |
| `nurturing`  | The agent knows the fit and is sending content to build it     |
| `offered`    | An offering and its catalog price have been put to the contact |
| `prepared`   | The contact was asked what they still need to start (`032`)    |
| `link_sent`  | The payment-link flow was performed                            |

A conversion, the tag of `031`'s `convertedTag`, exists in the tenant's
ManyChat account but is **not** in the agent's enum. Only a human who has seen
the payment sets it (`042`).

The stage only moves forward. A staged write to a stage earlier than the last
one recorded as `performed` for this contact is refused with
`{ staged: false }`, so a confused turn cannot send a lead back to
`qualifying` after the offer. For a tenant that lists what proves a stage
(`provenBy`, `061`), it moves forward only if the agent's own messages show it.
Only one field per `tools.json` may be marked
`funnel`, and a marked field must list its values in funnel order; both are
checked at load. A second marked field, `offering`, may exist beside it (`028`);
one field may not be both.

`link_sent` is never staged by the model. It is written by the server when the
payment-link flow is performed (see "The sale ends at the payment-link flow"),
and is removed from the model's enum.

## Every content flow is a leaf, sent once

A content flow must not start another flow. If the syllabus flow ends by
starting the FAQ flow, the agent believes it sent one piece and the contact
received two, and the `012` history note is wrong from then on. This is a
rule for the tenant's flows, and nothing in this repository can see inside
them.

Each `flows[]` entry is sent at most once per contact. A flow recorded as
`performed` for this contact within the history window (`018`) is removed
from `send_flow`'s enum, so a repeat is unrepresentable rather than
discouraged. A flow marked `"repeatable": true`
is exempt; the payment-link flow is the expected case. A flow that belongs to
one offering is also accepted only on a turn whose offering is that offering,
and an offering change does not bring back a flow already sent (`028`).

## Qualify before sending content

Qualifying begins once the contact is a prospect (`034`): a contact who wrote
for something else is never qualified.

Content chosen without knowing the lead is the drip again, one piece at a
time. So the system instructions tell the model to learn, before the first
content flow, the facts the tenant's qualification fields ask for, and to
record them with `set_field` as it learns them. Which facts those are is
tenant configuration: the demo tenant asks for prior experience
(`none`, `some`) and preferred schedule (`weekday_evenings`, `weekends`).

The model asks one question per turn, not a form. A contact who asks a direct
question gets the answer first; qualification never delays a grounded answer.
A contact who asks for the link before qualifying gets the link.

## The agent asks for the sale, and never invents a reason to buy now

Once the stage is `prepared`, the agent's closing question asks for the
purchase, plainly. That is the change ADR-0015 makes. At `offered` it asks
what the contact still needs to start instead (`032 § Readiness comes between
the offer and the link`). When the tenant declares its steps, the next step
decides what the closing question proposes instead (`055`).

What it may not do is unchanged from `001`: no invented urgency, no
"only two places left" or "price goes up Friday" unless that exact fact is in
the catalog, no promised job outcome, no claim of being human. A model asked
to sell reaches for these first, so they are named in the system
instructions, and the golden set carries a case for each.

## Objections are answered from the catalog; anything else still escalates

`catalog.json` gains an optional `paymentOptions` list: one entry per option
the tenant offers (instalments, a deposit, a private-class rate), each an `id`
and a tenant-language `description`. `003` is amended to add it in the pull
request that implements this spec.

| The contact says                             | The agent                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| "It's too expensive" / "can I pay in parts?" | Presents the catalog's `paymentOptions`, if any                              |
| "I don't have time" / "I'm not sure I can"   | Sends the content flow that addresses it, if not yet sent                    |
| "Can you do it cheaper?" / "any discount?"   | Escalates as `price_negotiation`, unless a `paymentOptions` entry answers it |
| Anything the catalog cannot answer           | Escalates as `out_of_scope`, as today                                        |

A payment option the tenant has published is a catalog fact, not a
negotiation. With no `paymentOptions`, "can I pay in parts?" escalates as
`price_negotiation`, exactly as today.

This narrows `001 § Escalation`, whose `price_negotiation` trigger lists
instalments and payment plans outright. In the pull request that implements
this spec, alongside `§ Role`, that trigger becomes: discounts, "is that the
best?", and instalments or payment plans that no `paymentOptions` entry
covers.

## The sale ends at the payment-link flow

Exactly one `flows[]` entry may carry `"role": "payment_link"`; a second is a
load failure. It is refused before `prepared` unless the model says the
contact asked to pay (`032 § The payment link waits for readiness`). When that flow is performed, the server writes the funnel field
to `link_sent` as a follow-on action. It is recorded in `turns.actions` like
any other, is not staged by the model, and does not count against the
per-turn cap. If the flow fails, the stage is not written. If the tenant
configured a conversion event for `link_sent`, it follows the write in turn
(`027 § The event follows the write it records`).

### A silent payment flow leaves the link to the reply

The payment-link flow is assumed to deliver the link: it is a ManyChat flow
that branches on the offering and sends its page. A tenant may instead keep
its links in the catalog alone and point the flow at one that sends nothing,
only a tracking event (`027`). The reply then carries the link, and nothing
else does.

A model told "the payment link is the flow" and "do not repeat what it
contains" reads that as the link having gone out. It writes a warm line that
it is there if needed, and stops. The contact is recorded at `link_sent`,
which cancels their nudges (`025`) and tells every later turn the link is in
the chat, so the turn is never repaired: the contact has no way to pay until
a person notices. A sentence in the flow's description saying it sends
nothing does not hold against two system lines saying the opposite.

So the flow says it, with `"silent": true`, and the server holds the rest:

- The SALES RULES name the flow as silent and tell the model to write the
  link of the contact's offering from the CATALOG in the same reply, every
  time it sends it. `send_flow` lists it as "silent: sends the contact
  nothing", its result says the reply must carry the link, and the reply
  step's notice says the flow was recorded, not received, instead of "do not
  repeat what it contains".
- When the turn sent the flow, or staged it to be sent after the reply, and
  the reply does not escalate, a reply that does not carry the link gets it:
  on its own line at the end of the body, ahead of the closing question, as
  intervention `payment_link_added`. The link is the catalog `url` of the
  turn's offering: one recorded this turn, else the contact's, else the
  catalog's only offering. A link written with its percent-encoding undone
  counts as carried.
- When no offering is known, there is no link to add, and the turn escalates
  instead (`payment_link_unknown`, C6). The flow has gone out and the stage
  is written, so a reply without a link would strand the contact.
- A silent payment flow is a load failure when an offering has no `url`, or
  when several offerings exist and no field is marked `offering`. A silent
  flow may not have `settleSeconds`, since nothing plays, and the opening may
  not be silent.

The other half is repaired too. A reply that carries an offering's link, on a
turn that did not send the flow, leaves the contact able to pay with nothing
recorded, so the server sends the flow itself after the reply (`056`).

For a tenant with no `paymentMessage` template, the server adds the link to a
reply without it, and nothing else. With one, it writes the terms, the methods,
the totals, the links and the question too, and this repair applies only to a
reply that stays the model's: the contact chose a method with no `chosen` text
(`057`). Terms,
prices and the wording around the link stay the tenant's prompt's: an added link
with no amount above it is a worse message than the one the tenant asked for,
but it is one the contact can pay from.

After `link_sent` the agent's job is answering questions about the offering and
the link. A contact who says they have paid, or sends a receipt, is escalated
with a new reason, `payment_reported`, added to `001`'s closed set: the agent
cannot see the payment and must not confirm it.

## The selling voice is the tenant's; the funnel rules are the system's

The rules above (stage meanings, forward-only stages, one question per turn,
the never-list, the escalation rows) are system instructions in source,
English and system-facing, the same for every tenant. They are not customer
copy under C9.

How the agent sounds while doing it, which proof points it leans on and what
it says to an objection are the tenant's, in `config/prompt.md` and in each
flow's `description`. Examples in this repository use the fictional demo
tenant only (C1): no real course names, prices, flow names or flow ids.

## Success is measured twice

| Measure         | Definition                                                                                         | Source                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Link-sent rate  | Contacts whose payment-link flow was `performed`, over contacts with a first turn in the same week | `turns.actions`, this service                                            |
| Paid conversion | Contacts who bought, over the same denominator                                                     | The tenant's sales system, or the `convertedTag` tag without one (`059`) |

A third figure, the bypass rate, is reported beside them: payment links
recorded with `contactAsked` over all payment links sent, those the server
recorded from the reply or sent from a choice left out of both (`032`).

A fourth, recorded from the reply, is how often the model forgets the flow:
payment links recorded with `origin: "reply"` over all payment links recorded
in the week (`056`). The link-sent rate counts them, so it rises when `056`
ships with no change in how many contacts get a link. Note that date beside the
series.

A fifth, sent from the choice, is how often the model saved the contact's choice
of payment method and forgot the link: payment links recorded with
`origin: "choice"` over all payment links recorded in the week (`057`). The
link-sent rate counts them too.

`034` adds two more: the prospect share, contacts with an intent write of
`prospect` over contacts with a first turn the same week, and the prospect
link-sent rate, contacts whose payment-link flow was `performed` over that
week's prospects. The link-sent rate above is still reported, so the series
before and after `034` stays comparable.

Link-sent rate is the leading indicator: this service can compute it, daily.
Paid conversion is the outcome, and this service learns of it from the tenant
alone. `agent metrics report` (`059`) follows contacts to a purchase with
denominators of its own, and leaves these rates as they are. They are
reported separately and never combined. A rising link-sent rate with a flat
conversion rate means the agent is asking too early (ADR-0015's revisit
trigger).

**A baseline belongs in the tenant's repository.** Before rollout, a tenant
measures both rates from production over the four weeks preceding it, and
writes the figures and the dates they cover in its own specs: they are its
business data, and never written here (C1). Without them, no claim that this
spec improved anything can be made.

## Verification

1. A unit test asserts a `set_field` on the funnel field to an earlier stage
   than the last `performed` one returns `{ staged: false }`, and that
   `link_sent` is absent from the model's enum.
2. A config test asserts two `funnel` fields, or two `payment_link` flows, fail
   at load.
3. A unit test asserts a flow recorded as `performed` for the contact is absent
   from the next turn's `send_flow` enum, and a `repeatable` one is present.
4. An integration test asserts that performing the payment-link flow writes
   `link_sent` after it, records both, and writes nothing when the flow fails.
5. Golden eval cases, written for the demo tenant, cover: a qualifying first
   turn; a direct question answered before qualifying; a request for the link
   before qualifying; each objection row in the table; a discount request with
   and without a matching `paymentOptions` entry; a reported payment; and a
   case for each item on the never-list, asserting it does not appear.
6. `001 § Verification` item 3 (no price absent from the catalog) now also
   covers `paymentOptions`.
7. A unit test asserts that a turn sending a silent payment flow returns a
   reply carrying the link of the turn's offering, added when the model left
   it out and untouched when it wrote it; that nothing is added for a flow
   that is not silent or a turn that did not send it; and that a turn with
   no offering to link to escalates.
8. A unit test asserts the SALES RULES, the `send_flow` listing and result,
   and the reply step's notice call a silent payment flow silent and leave the link
   to the reply, and that a tenant without `silent` gets the rules as before.
9. A config test asserts a silent payment flow fails at load when an offering
   has no `url`, and that a silent flow with `settleSeconds`, or a silent
   opening, is refused.

What this misses: whether a tenant flow chains into another is invisible here,
and only a person opening the flows can check it. The never-list cases catch
the phrasings the golden set thought of; a real model will find others, and
reading real conversations after rollout is the actual check. And link-sent
rate can rise because the agent got better or because it got pushier. Only
paid conversion tells them apart, which is why both are measured.
