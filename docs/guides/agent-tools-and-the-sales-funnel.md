# Agent tools and the sales funnel

What the agent can do beyond answering: act on the contact in ManyChat, read
what is recorded on them, follow up when they go quiet, and take a lead to the
payment link. Each is optional and configured in
[config/README.md](../../config/README.md#toolsjson-actions-the-agent-can-take-optional).

## Acting on the contact

With an optional `config/tools.json`, the agent can also act on the contact in
ManyChat: send one of the tenant's flows, add or remove a tag, or record one of a
field's allowed values ([spec 012](../../specs/012-agent-tools.md)). It can also read
what is recorded on the contact and write short notes for the team
([spec 024](../../specs/024-contact-read-and-notes.md)).

A turn where the contact asks for something to read, answered inside the
deadline ([spec 029](../../specs/029-flows-before-the-reply.md)):

```mermaid
sequenceDiagram
    autonumber
    participant C as Contact
    participant M as ManyChat
    participant A as Agent
    participant L as Model

    C->>M: "Can you send me something to read?"
    M->>A: Dynamic Block request
    A->>L: Step 1, tools offered
    L-->>A: Calls send_flow foundation_brochure
    A->>M: sendFlow, during the turn
    M->>C: The brochure flow
    A->>L: Result: sent. Last step, no tools
    L-->>A: Reply that follows the brochure, question last
    Note over A: Guardrails run. A handoff cannot recall the flow
    Note over A: Waits for the flow's settleSeconds (spec 030)
    A-->>M: Dynamic Block response with the reply
    M->>C: Reply, then its closing question
    Note over A: turns.actions records the flow as performed
```

When the model misses the deadline, the contact gets the holding message; the
flow has already gone out, and the outbox worker delivers the reply after it.

- **A flow goes out when the model sends it** (ADR-0019). The model is told
  whether ManyChat accepted it and writes its reply after, so the contact reads
  the flow, then the reply, then its question. A handoff later in the turn
  cannot recall it. A payment link takes the turn's stage writes with it, so
  `link_sent` is the last stage ManyChat is given. A nudge turn keeps its flows
  staged.
- **Every other tool call only stages the action.** Tags, fields, notes and
  nudges reach ManyChat after the reply has gone out, either as the Dynamic
  Block response or through the outbox, and a turn that ends in a handoff
  discards them. A turn has at most four model steps and eight actions, and
  each action gets one attempt.
- **The model only picks from the config.** It names entries by `id`, never a
  ManyChat name or free text, and every action lands on the contact whose
  message it is answering.
- **A flow is authored per channel.** Each flow names its ManyChat flow for
  WhatsApp, Instagram and Messenger separately, and a turn is offered and sent
  only the flows its own channel has. A flow already sent on one channel is not
  sent again on another
  ([spec 049](../../specs/049-a-flow-is-authored-per-channel.md)).
- **A value can need a name in the chat.** A field with `namedBy` lists the words
  that name each of its values. A write is then refused as `not_named` unless the
  contact wrote one of them, or the agent's message they are answering did
  ([spec 060](../../specs/060-a-choice-is-recorded-only-when-the-chat-shows-it.md)).
- **A stage can need proof in the chat.** With `provenBy`, a stage is recorded,
  and its flow sent, only if the agent's own messages show it: a word of the
  offering's explanation, or its price. A reply that claimed a stage it did not
  show is written again once
  ([spec 061](../../specs/061-a-stage-is-recorded-only-when-the-chat-shows-it.md)).
- **Every action is recorded** on its turn with what became of it, and the next
  turn's history tells the model what it already sent.
- **A refused call is only in the log.** When a reply announces something the
  contact never got, search the logs for `tool call refused`: the line names the
  conversation, the tool, the flow or field, and the `reason`
  ([spec 012](../../specs/012-agent-tools.md)).

### Reading the contact and writing notes

`get_contact` is the one tool performed while the model runs (ADR-0016): reading
changes nothing on the contact, so there is nothing for a handoff to undo.
`write_note` stages free text like any other write (ADR-0017).

- **A read returns a whitelist.** The client parses ManyChat's `getInfo` down to
  tag names and field values, so the contact's name, phone and email never
  reach the model. It returns only the tags, fields and notes `tools.json`
  lists, by id. A field holding a value outside its list reads as `other`.
- **Notes come back fenced.** A note summarises the contact's words, so it is
  returned inside the same fence as their messages and treated as data (C4).
- **A read never blocks the reply.** It gives up after 1.5 seconds and returns
  `{ available: false }`, and the turn goes on. A turn reads at most twice, and
  only when it carries the contact's token (specs/019).
- **Notes are bounded and cleaned.** A note field must be declared
  `"neverRendered": true` and capped at 500 characters. Links, emails, phone
  numbers and long numbers are replaced by `[removed]` before it is staged. The
  turn record holds the note's length, never its text, and so do the logs.
- **A handoff summary survives the handoff.** A note marked `onEscalation` is
  still written after the escalation message, but only when the model or the
  confidence threshold escalated. On a leak, an invalid reply or a failed call
  it is discarded with everything else.

```mermaid
sequenceDiagram
    autonumber
    participant M as ManyChat
    participant A as Agent
    participant L as Model

    A->>L: Step 1, tools offered
    L-->>A: Calls get_contact
    A->>M: getInfo, 1.5 s timeout
    M-->>A: Whole subscriber record
    Note over A: Cut to configured ids, notes fenced
    A-->>L: { tags, fields, notes }
    L-->>A: Calls write_note handoff_summary, escalates
    Note over A: Guardrails: a model escalation keeps onEscalation notes
    A-->>M: Escalation message
    A-)M: setCustomFieldByName for the note, after the message
    Note over A: turns.actions records write_note with its length only
```

### Following up on a quiet contact

With a `nudge` section, the agent can also schedule one follow-up for a contact
who goes quiet ([spec 025](../../specs/025-in-window-nudge.md)). A worker checks at
due time that the contact has not written, no person has taken over, the sale
is not closed and the 24-hour window on the nudge's channel is still open. Only then does it
run a model turn on a system note in place of a message. The model may decline,
and then nothing is sent. Otherwise the follow-up goes out through the outbox,
and it never schedules another.

How to configure tools and follow-ups, read the record, and what to check before
enabling them is in
[config/README.md](../../config/README.md#toolsjson-actions-the-agent-can-take-optional).

## Sales funnel

With a funnel field and a payment-link flow in `tools.json`, the agent takes a
new lead from their first reply to the payment link instead of only answering
questions ([spec 023](../../specs/023-sales-funnel.md),
[ADR-0015](../adr/0015-the-agent-closes-the-sale.md)). It replaces a drip
sequence: each piece the drip used to send on a timer becomes a flow the agent
sends when the conversation calls for it.

The agent records where the sale stands in a ManyChat field, one stage at a time:

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new: first reply
    new --> qualifying: agent asks what it needs
    qualifying --> nurturing: fit known, content sent
    nurturing --> offered: offering and catalog price put
    offered --> link_sent: payment-link flow performed
    new --> link_sent: contact asks for the link
    qualifying --> link_sent
    nurturing --> link_sent
    link_sent --> converted: a person confirms payment
    note right of link_sent: Written by the server, never by the model
    note right of converted: Set in ManyChat by a person, not by this service
```

- **The stage only moves forward.** A write to an earlier stage than the last
  one performed is refused, so a confused turn cannot send a lead back to
  `qualifying` after the offer. The model is told the contact's current stage
  on every turn.
- **The agent qualifies before it sends content**, one question per turn, and
  records each answer with `set_field`. A direct question is answered first,
  and a contact who asks for the link gets it, qualified or not.
- **Each flow is sent at most once per contact** within the history window. A
  flow already performed is removed from the model's choices on the next turn,
  unless it is marked `repeatable`, as the payment link usually is.
- **The server, not the model, writes `link_sent`.** It is a follow-on of the
  payment-link flow: it runs only once ManyChat accepted the flow, and a failed
  flow writes no stage. It does not count against the eight-action cap.
- **A link in the reply is recorded even if the model forgets.** With a `silent`
  payment-link flow, a reply that carries an offering's `url` makes the server
  send the flow itself, after the reply, once per contact
  ([spec 056](../../specs/056-a-link-in-the-reply-is-recorded-by-the-server.md)).
- **The server can write the payment message.** With `paymentMethods` in the
  catalog and a `paymentMessage` template in `rules.json`, the terms, totals,
  links and question come from configuration, and the model writes only the line
  that opens them. When the agent records that the contact chose a method with a
  link, the server sends that link even if the model forgot to
  ([spec 057](../../specs/057-the-payment-message-is-built-from-the-catalog.md)).
- **Objections are answered from the catalog.** "Too expensive" or "can I pay
  in parts?" gets the catalog's `paymentOptions`; "I don't have time" gets the
  content flow that addresses it. A discount request that no payment option
  answers still escalates as `price_negotiation`.
- **It asks for the sale, and never invents a reason to buy now.** Once the
  stage is `offered`, the closing question asks for the purchase plainly. No
  invented scarcity or deadline, no promised job outcome, no price absent from
  the catalog: a deposit or instalment figure is allowed only because it is in
  `paymentOptions`.
- **Payment is a person's job.** A contact who says they have paid, or sends a
  receipt, is escalated as `payment_reported`. The agent cannot see the payment
  and never confirms it.

### Declaring the steps of the sale

By default the prompt describes the order of a sale, and the model works out
where each contact is in it. A tenant can declare the order instead, as `steps`
in `tools.json` ([spec 055](../../specs/055-the-server-decides-the-next-step-of-the-sale.md)):

- **Each step names the fact that finishes it**: a flow sent, a field written or
  a stage reached. The server picks the first unfinished step from what it
  recorded, never from the text of a reply, and tells the model that one only.
- **A direct question is still answered first.** The step decides what the
  closing question proposes, so a step the contact jumped over is the one
  proposed next.
- **A step proposed twice is passed over**, so a contact who ignores one is not
  asked again within the history window. They can still ask for it.
- **Reaching the payment step opens the payment link**, with or without
  `prepared` in the order.

Without `steps` nothing changes. How to write them is in
[config/README.md](../../config/README.md#the-steps-of-the-sale-optional).

The stage rules are system instructions, the same for every tenant. How the
agent sounds while selling is the tenant's, in `config/prompt.md` and each
flow's `description`. Setup, the rollout checklist and how to measure the
result are in
[config/README.md](../../config/README.md#the-sales-funnel-optional).
