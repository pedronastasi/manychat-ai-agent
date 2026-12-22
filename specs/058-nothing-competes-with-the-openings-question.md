---
status: specified
constitution: [C3, C8]
---

# 058 — Nothing Competes With the Opening's Question

Defines what may reach a contact on the turn their opening flow goes out. It
covers the other flows and the reply's own question. It leaves out how long the
reply is, and the Python port. It amends `032` and `034`, listed at the end.

## A question buried on arrival is not answered

The opening introduces the agent and usually asks one thing. The contact's
answer to it starts the conversation. On the same turn `034` lets every other
flow follow it: the model records the contact as a prospect, then the stage, and
the stage's tied flow goes out at once (`032 § A stage move can carry a flow`).
The contact opens the chat to a voice note, a question, a set of photos, and a
reply that may end on a question of its own. The first question is now three
messages up.

The reflexive fix is to tell the model to keep that turn short. The live
deployment's prompt says so at length: one line, no flows, no question. In two
runs of its eval suite on 2026-12-22, 5 of the 20 replies written on such a turn
still sent another flow. The model was not careless. It recorded a stage that
was true, and the server sent the photos.

A rule the server breaks on the model's behalf cannot be kept by the model. So
**on the turn that queues the opening, the server holds every other content flow
back, and drops the reply's question while the opening's is unanswered.**

## Other content flows wait for a later turn

The rule applies from the write that queues the opening (`openingQueued`) to the
end of that turn. No flow can come before that write, since `034` refuses them
all until the contact is a prospect.

| What the model does                      | What happens on that turn                                                                           |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `send_flow` with a content flow          | `{ sent: false, reason: "opening_queued" }`. Nothing is sent, and it does not count against the cap |
| `set_field` to a stage with a tied flow  | The stage is recorded and its event fires (`027`). The flow is not sent: the result says `flowHeld` |
| `send_flow` with the payment-link flow   | Unchanged: the opening first, then the link (`034`), through the same gate as always (`032`)        |
| `send_flow` with any other `silent` flow | Unchanged: it sends the contact nothing, so it competes with nothing                                |

- **A held flow is still unsent.** It stays in `send_flow`'s list, and the model
  may send it on any later turn. The server does not send it by itself: the
  stage move that would have carried it is over.
- **Its listing says so.** Once the contact is at or past the stage a flow is
  tied to, its line in `send_flow` no longer says the system sends it at that
  stage. Otherwise the model would wait for a send that is not coming.
- **The stage is not refused.** What the model recorded is true, and the event
  is a measurement (`027`). Only the message waits.
- **Paying is never held back.** A contact whose first message asks how to pay
  gets the link on that turn.

## The reply's question is dropped only while the opening's is open

An opening flow may declare the field its question fills:

```jsonc
{
  "id": "welcome_note",
  "flowNs": "content00000000000000_000001",
  "role": "opening",
  "asks": "experience",
  "description": "A voice note that asks whether they are starting from zero.",
}
```

On the turn that queues it, if that field has no `performed` write and none
staged this turn, the reply's `closing_question` is dropped. The intervention is
`question_left_to_opening`.

- **An answered question is not protected.** A contact who writes "I have never
  done this" has answered before being asked. The model records the field, and
  the reply closes with the next step, as `032` already allows. The opening
  still asks, since a flow cannot be edited on the way out.
- **A payment turn keeps its question.** Someone choosing how to pay is past the
  opening.
- **An opening without `asks` changes no question.** It may ask nothing, and the
  server cannot hear a voice note to find out.
- **Only the field is dropped.** A question written inside `messages` stays, and
  is recorded as `question_beside_opening`. Cutting a sentence out of a message
  can leave text that makes no sense, which is worse than two questions.

`asks` on a flow that is not the opening, or naming a field that is not
configured or that is marked `funnel`, `intent` or `offering`, fails at load.

## A direct question still gets its answer

Only flows and one question are withheld. A contact who asks the price in their
first message reads the price in the reply. What they do not get on that turn is
the gallery.

Nor does the server shorten the reply. It can count lines, but it cannot tell an
answer from padding, and cutting an answer costs more than a long message. How
much the reply says stays with the tenant's prompt.

## An escalated turn now forfeits the opening more often

Under `034`, a flow on the prospect turn sent the opening just before it, so the
opening had gone out even if the turn escalated afterwards. With content flows
held, only the payment link does that. A prospect turn that escalates therefore
forfeits its opening, by the rule `034` already has for a turn with no flow.

This is accepted. A person has taken that conversation, and `034` gives the
reason an opening should not land in the middle of it.

## What this changes elsewhere

- `032 § A stage move can carry a flow`: not on the turn that queues the
  opening. `§ The opening flow is the server's, not the model's`: "that flow
  follows it" holds only for the payment link and silent flows.
- `034 § The opening waits for a prospect`: "before the first flow" is no longer
  the common case.
- `003 § tools.json`: an opening flow takes `asks`.
- `012`: `send_flow` may return `reason: "opening_queued"`, and `set_field` may
  return `flowHeld`.
- `026`: the Python port does not hold flows yet.

These are edited in the pull request that implements this spec. The change
applies to every deployment with an opening flow. Dropping the question applies
only to one that declares `asks`.

## Verification

1. A unit test asserts that, after a write that queues the opening, `send_flow`
   refuses a content flow with `opening_queued` and leaves the cap unchanged,
   and that the same call on the next turn sends it.
2. A unit test asserts that a stage write on that turn is staged with its event,
   sends no tied flow and returns `flowHeld`, and that on the next turn the flow
   is listed without the note that the system sends it.
3. A unit test asserts that the payment-link flow and any other silent flow go
   out on that turn, after the opening.
4. A unit test asserts the reply's question is dropped when the `asks` field is
   empty; kept when that field is staged this turn or was recorded earlier, when
   the turn sent the payment link, and when the opening has no `asks`; and that
   a question inside `messages` is left alone and recorded.
5. An integration test asserts the order on the wire for a first message that
   asks the price: the opening, then one reply, and no other flow; and that an
   escalated prospect turn sends neither.
6. Config tests assert each load failure of `asks`.
7. A golden eval case, demo tenant: a first message that asks the price is
   answered with the price, with no flow staged beside it.

What this misses: a held flow may never be sent. Nothing reminds the model of
it, and a contact who would have seen the student work at `nurturing` may reach
the price without it. `turns.actions` shows how many contacts at that stage
never received the flow. That count should be read after rollout, because if it
is high, the answer is for the server to send held flows on the next turn. A
long reply can still bury the opening's question, and only reading
conversations shows whether it does.
