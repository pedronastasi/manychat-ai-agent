---
status: implemented
implemented: 2026-12-22
pr: 359
constitution: [C1, C6, C8]
adr: [0015]
---

# 056 — A Link in the Reply Is Recorded by the Server

Defines what the server does when a reply carries a payment link and the model
did not send the silent payment-link flow that records it. It applies only to a
tenant whose payment-link flow is `silent` (`023`). It leaves out tenants whose
flow delivers the link itself, what the reply says around the link, whether the
contact opened it or paid, and the Python port.

## The model writes the link and forgets to record it

With a silent payment flow, one fact takes two acts from the model: it writes
the link in the reply, and it sends the flow that records the link and fires
the tenant's checkout event. `023 § A silent payment flow leaves the link to the
reply` already repairs one half: a turn that sent the flow and left the link out
gets the link. Nothing repairs the other. A reply with the link and no flow
leaves the contact able to pay, while the stage stays behind, their nudge is not
cancelled (`025`), and the ad platform hears of no checkout.

The gate makes it worse. Before `prepared` the flow is refused unless the model
says the contact asked to pay (`032`). A contact who only answers "on the
website" to the question of how to pay has chosen, and has not asked in those
words.

The reflexive fix is a better `description` on the flow. It was tried on the
live deployment on 2026-12-22, with two eval cases that replay that answer:

| The flow's description                              | Replies with the link | Also sent the flow |
| --------------------------------------------------- | --------------------- | ------------------ |
| As it was                                           | 4                     | 0                  |
| Says that choosing the website is asking how to pay | 40                    | 36                 |

Better, and still a count that varies with phrasing and model version. That is
the noise `027 § An event is a measurement, so the model never chooses it`
rejects. Whether a reply carries a link is not a judgement: the server can read
it. So **when a reply carries a payment link, the server records it, whether or
not the model did.**

| Other way to close the gap                        | Why not                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| More words in the description                     | Measured above                                                                                                |
| Open the gate at `offered`                        | The model must still remember the flow, and `032` loses the readiness step                                    |
| Take the flow away from the model                 | Its call is what tells the server that a reply without a link needs one (`023`). That repair would go with it |
| Remove the link from a reply that did not send it | It punishes the contact, who is ready to pay, for a missing record                                            |

## The reply that would be delivered is what counts

The check runs once per turn, on the final reply, after every guardrail. The
server records the link when all of these hold:

- the tenant has a `funnel` field and a `payment_link` flow marked `silent`,
  with a flow for the turn's channel (`049`);
- the reply does not escalate;
- a message carries the catalog `url` of an offering, matched as `023` matches
  it: percent-encoding undone counts, and a longer URL that starts with it does
  not;
- the contact is one `send_flow` would accept under `034`, so a contact
  recorded as `not_prospect` is not recorded as buying;
- the contact's stage is not `link_sent`, and the flow has no `performed` record
  for the contact in the history window;
- the turn did not already send, stage or try the flow and have it fail. A
  failed send is not tried twice in one turn. A call the server refused, as
  `not_prepared` or over the per-turn limit, made no request and does not count
  as a try.

The check runs after the server has decided on a payment method chosen on this
turn (`057`). A flow it staged from that choice counts as one the turn already
staged, so the link in the built message is not recorded twice.

A `repeatable` flow is held to the same rule. The model may send it again; the
server records a link by itself once.

**Any offering's link counts**, not only the link of the offering on record. The
fact recorded is that the contact has a way to pay in the chat. The server does
not write the offering field from the link: which offering a contact chose is
still the model's to record (`028`), and a wrong guess there would fire the
offering's own event.

**The record means that the contact was given a way to pay, not that they chose
it.** A reply that offers the website and a direct transfer side by side carries
the link, so it is recorded, even if the contact then pays by transfer. A reply
that gives only the transfer details carries no link, so the server records
nothing from it. A tenant that reads the event as "chose the website" reads it
wrong.

**A reply that escalates is not recorded, even when it carries the link.** When
the model hands off an inbound turn, its own text is still delivered, and the
link may be in it. The turn's staged actions are discarded all the same, apart
from the handoff notes (`024`), and this one is no exception: a person takes the
sale from there. The cost is a contact who has the link with no stage and no
event. That is accepted. A flow the model already sent during the turn (`029`)
stays sent.

## The server sends the same flow, after the reply

The server stages the tenant's payment-link flow, with the follow-ons it has
when the model sends it: the `link_sent` write, then that stage's event if there
is one (`023`, `027`). The rest follows from staging it:

- It is performed after the reply is delivered, with the turn's other staged
  actions, and it is the last of them. So `link_sent` is the last stage
  written, and an offering picked on the same turn fires its event before the
  checkout does.
- It is discarded with them if the turn does not deliver (`012`).
- It does not count against the per-turn cap, as the opening does not (`032`).
- If it fails, the stage is not written and the reply is unaffected.

A nudge turn follows the same rule.

## The readiness gate does not apply to a link already written

`032` refuses the flow before `prepared` to keep the model from closing too
early. By the time this check runs, the link is in the reply. Refusing to record
it would not take it back, and would only hide that it went out. So the stage is
not checked.

The gate itself does not change. The model's own call is still refused before
`prepared` without `contactAsked`, and `055`'s way through it is as before.

This also shows what the gate could not: a model that writes the link early
without sending the flow leaves no trace today.

## The record says that the server made it

The entry in `turns.actions` carries `origin: "reply"`, beside `opening` and
`stage` (`032`). It never carries `contactAsked`, which is the model's claim.

- **Link-sent rate** (`023`) counts it. The rate rises when this ships, with no
  change in how many contacts get a link. The date is noted beside the series.
- **Bypass rate** (`032`) leaves it out of both sides, since the gate never
  judged it.
- **Recorded from the reply** is a new figure: entries with this origin over all
  payment links recorded in a week. It is how often the model forgets.

The eval runner prints the flow among a reply's actions and `expect.actions`
sees it, so a case can assert that the link was recorded. It is marked as the
server's, so a run still shows what the model did.

## Nothing changes for a tenant without a silent payment flow

No new setting is needed. `silent` already says that the reply carries the link
and the flow only records it. A tenant with no payment-link flow, or with one
that delivers the link, gets the same behaviour as before.

The system prompt, the tool descriptions and the tool results do not change for
any tenant. The model is still told to send the flow, because its call is what
repairs a reply that has no link.

## What this changes elsewhere

- `012 § Every staged action is recorded on its turn`: `origin` gains `reply`.
- `023 § A silent payment flow leaves the link to the reply`: gains the other
  half of the repair, and `§ Success is measured twice` the new figure.
- `032 § The payment link waits for readiness`: the bypass rate leaves out
  entries with `origin: "reply"`.

These are edited in the pull request that implements this spec.

## Verification

1. Unit tests assert that the flow is staged with `origin: "reply"` and its
   `link_sent` follow-on when the reply carries an offering's `url`, before
   `prepared` and at it, and also when the model's call was refused in the same
   turn.
2. Unit tests assert that nothing is staged when: the reply carries no
   offering's `url`, or a longer URL that starts with one; the reply escalates,
   with the link or without it; the model sent or staged the flow; its send
   failed; the flow was performed for the contact before; the stage is
   `link_sent`; the contact is `not_prospect`; or the channel has no flow.
3. A unit test asserts that a link to an offering other than the one on record
   is recorded, and that the offering field is not written.
4. A unit test asserts that a turn already at the per-turn cap still records the
   link.
5. An integration test over the ManyChat HTTP boundary asserts the order of
   requests: the reply, the turn's other staged actions, the flow, then
   `link_sent`; that a failed flow writes no stage; and that a second reply with
   the link sends nothing more.
6. A unit test asserts that a tenant whose payment-link flow is not `silent`, or
   that has none, stages nothing, and that the prompt and tools built for a
   silent one equal those from before this spec.
7. A test of the eval runner asserts that the action is printed as the server's
   and satisfies `expect.actions`.

**What this does not prove.** The check knows the link as the catalog writes it.
A shortened link, or one to another page that also sells the offering, is not
recorded. The record says that the link was delivered to ManyChat, not that the
contact saw it. And no test here shows that the ad platform received the event:
the tenant checks that once in the platform's own tools.
