---
status: specified
constitution: [C1, C3, C6, C9]
adr: [0015]
---

# 057 — The Payment Message Is Built From the Catalog

Defines how a tenant states its payment methods in the catalog, and how the
server writes the message that gives them to the contact. It leaves out bank
details, receipts, confirming a transfer before its details are sent, and the
Python port. It amends the specs listed at the end.

## A message that asks for money cannot be right most of the time

The payment message carries the terms, each way to pay, its total, the link and
the question. When one goes missing, the reflexive fix is another line in the
tenant's prompt: never leave out the second option, write the link alone on its
line, do not name the deposit beside the store price. On the live deployment
that section had grown to about 1,150 words by 2026-12-22.

The model follows it most of the time. In two runs of that deployment's eval
suite the same day, one payment reply gave the deposit without saying it is
non-refundable, and another sent both methods to a contact who had only asked
about the transfer. Each is a small slip in the one message where a contact
decides whether to trust the business with money.

`023` already repairs the worst slip: a reply without the link gets it added.
Extending that repair is the other obvious step, and it does not go far. The
server can tell that a link is absent. It cannot tell that a total is beside the
wrong method without knowing what the message should have been, and once it
knows that, it can write it.

Nothing in this message is a judgement. So **the catalog holds the methods, the
tenant's template holds the words, the server puts them together, and the model
writes only the line that opens it.**

## Each offering lists its payment methods

A catalog offering gains an optional `paymentMethods`. The figures here are
invented:

```jsonc
{
  "id": "foundation",
  "price": { "amount": 20000, "currency": "USD" },
  "paymentMethods": [
    {
      "id": "online_store",
      "total": { "amount": 16000, "currency": "USD" },
      "url": "https://shop.example.com/foundation",
    },
    {
      "id": "bank_transfer",
      "total": { "amount": 20000, "currency": "USD" },
      "parts": [
        { "id": "deposit", "amount": 5000 },
        { "id": "balance", "amount": 15000 },
      ],
    },
  ],
}
```

- `total` is what the contact pays in all by that method.
- `url` is optional: a transfer has no page.
- `parts` is optional. The parts are inside the total, never on top of it.
- `price` stays the offering's list price, and equals the total of one of the
  methods.

The methods are rendered in the CATALOG block with the offering, so the model
answers a price question from the same figures the message will use. A discount
that lived only in an FAQ sentence becomes a figure the server can read.

`paymentOptions` (`023`) does not change. It is prose the agent may present
when someone objects to the price; `paymentMethods` is what the message is
built from.

## The words are the tenant's, in a template

No sentence of this message is in source (C9). `rules.json` gains an optional
`paymentMessage`:

```jsonc
{
  "paymentMessage": {
    "money": { "prefix": "$", "thousands": ",", "decimal": "." },
    "intro": "Please read the terms first:\nhttps://shop.example.com/terms",
    "methods": {
      "online_store": {
        "option": "1. *Online store: {{total}}*, in one payment.\n{{url}}",
        "chosen": "At the online store it is *{{total}}*, in one payment.\n{{url}}",
        "chosenClosing": "I'm here if you need anything.",
      },
      "bank_transfer": {
        "option": "2. *Bank transfer: {{total}}*.",
        "parts": "You can start with {{deposit}} (non-refundable), and {{balance}} later.",
      },
    },
    "question": "Which one suits you?",
  },
}
```

- `{{total}}` and `{{url}}` come from the method. Every other placeholder is the
  id of one of its parts.
- `parts` is added on a new line under `option` or `chosen`, only for an
  offering whose method has parts. The same template serves an offering that can
  be split and one that cannot.
- `money` is how amounts are written. Minor units are written only when they
  are not zero.

The parts are shown whenever the method has them, even if the contact has
already read them. Leaving them out would mean reading earlier replies to decide
what was said, and the server does not do that (`055`). Reading the split twice
costs a line.

## The server writes it when the payment link is recorded

The message is built on a turn that sent the silent payment-link flow
(`023 § A silent payment flow leaves the link to the reply`), or staged it to be
sent after the reply, when the reply does not escalate and the offering is
known. The gate on that flow does not change (`032`, `055`).

`056` covers the opposite slip, a link in the reply and no flow sent. It decides
on the final reply, so it records that link and the message is not built: the
contact reads what the model wrote. A built message always has its flow, so the
two never record the same link twice.

Which form it takes depends on whether the contact has chosen a method. An enum
field in `tools.json` may carry `"paymentMethod": true`. Its values are
every method id used by any offering, each once. The choice is the last
`performed` write to it, or one staged this turn. A choice the turn's offering
does not have counts as no choice:

| The contact                              | The message                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Has not chosen, or no such field exists  | `intro`, the `option` of every method of the offering, in catalog order, and `question` |
| Chose a method that has a `chosen` text  | `intro`, that method's `chosen`, its `chosenClosing`, and no question                   |
| Chose a method that has no `chosen` text | Not built. The reply is the model's, under `023`'s rule for the link                    |

The last row is for a method whose next step is not a link. A tenant that
confirms the amount before giving bank details keeps that exchange in its
prompt, and leaves `chosen` out.

If the model does not record the choice, the contact gets every method. They
read an option they did not need, and can still pay.

## The model's first message opens it, and nothing else it wrote goes out

The reply is the model's first message, then the built one. `intro` joins the
first message, and each method is a message of its own. With two methods that is
the three `messages` a reply may have. `question` goes in `closing_question`, not
in `messages`, so it is sent after them as a fourth, as any closing question is
(`001`). A chosen method takes one message, and its `chosenClosing` the next.

- Every other message of the model's, and its `closing_question`, is dropped. It
  was written without the final text in view, and would repeat it or contradict
  it. The intervention is `payment_message_built`, and it records how many
  messages were dropped, never their text (C5).
- A first message that carries a link or an amount of money is dropped too. The
  built message is the only place for both. `intro` then opens the reply.
- A first message that would push its own over the length limit is dropped,
  never cut.
- When a message will be built, the result of `send_flow` and the reply step's
  notice tell the model that the server writes the terms, methods, totals, links
  and question, and that its reply is one line to open them.
- When none will be, because the chosen method has no `chosen` text, both say
  what `023` says today: the reply is the model's to write in full. The choice
  may be recorded after the flow is sent, so the notice is worked out last, from
  everything the turn staged, and is the one that holds.

The built message goes through the same checks as any reply (C3). It is made
from configuration that was validated at load, so it cannot fail the schema.

## A payment message with a hole in it fails at load

These fail at load, and on reload keep the previous config (C6):

- `paymentMessage` with no silent `payment_link` flow, or with an offering that
  has no `paymentMethods`;
- an offering with no methods, more than two, or a repeated method id. Two is
  what fits in a reply;
- a method id with no entry in `paymentMessage.methods`;
- an `option` or `chosen` without `{{total}}`, or without `{{url}}` when a
  method that uses it has a `url`;
- a placeholder that some offering using that text cannot fill, or `parts` on a
  method with no `parts` text, or a `parts` text that omits one of the parts;
- parts that do not add up to the total, or a `total` in another currency than
  the offering's `price`;
- a `price` that is not the total of any method;
- an offering whose methods have no `url` at all, or a method `url` that is not
  the offering's own `url`, which is the link `023` and `056` look for;
- more than one field marked `paymentMethod`, or one whose values are not
  exactly the method ids of all the offerings together;
- a text that, once filled, is longer than one message.

## Without a template, nothing changes

`paymentMethods` and `paymentMessage` are optional. A deployment with neither
gets the same prompt, tool results and replies as before, and `023`'s added link
still protects it. A deployment may add `paymentMethods` first, for the figures,
and the template later.

A tenant that adds the template removes its own instructions for this message
from `config/prompt.md`. They would ask the model for text the server drops.

## What this changes elsewhere

- `003 § catalog.json`, `§ rules.json` and `§ tools.json`: the new keys and
  their load checks.
- `023 § A silent payment flow leaves the link to the reply`: "the server adds
  the link and nothing else" holds only without a template.
- `001`: the reply contract gains the case where the server writes part of it.
- `026`: the Python port does not build the message yet.

These are edited in the pull request that implements this spec.

## Verification

1. Config tests assert each load failure listed above, and that a catalog and
   rules without the new keys load.
2. Unit tests of the function that builds the message assert the three rows of
   the table; parts present for one offering and absent for another with the
   same template; amounts with and without minor units; two methods giving three
   messages with the question in `closing_question`; and a choice the offering
   does not have giving every method.
3. A unit test asserts that the model's first message is kept, that its other
   messages and question are dropped, that a first message with a link, with an
   amount, or too long is dropped, and that the intervention carries a count and
   no text.
4. A unit test asserts that nothing is built on an escalation or on a turn that
   did not send the payment flow, and that an unknown offering still escalates
   with `payment_link_unknown`.
5. A unit test asserts that a method chosen on this turn, and one recorded on an
   earlier turn, both select the `chosen` form. Another asserts that, for a
   method with no `chosen` text, the notice does not ask for one opening line and
   the model's reply is sent whole, also when the choice is recorded after the
   flow is sent.
6. A unit test asserts that, without `paymentMessage`, the prompt, tool results
   and replies equal those from before this spec.
7. Golden eval cases, demo tenant: a contact who asks how to pay, one who has
   chosen the store, and one who chose the transfer.

What this misses: a model that writes the link and does not send the flow gets
no built message, only `056`'s record. How often that happens is `056`'s
"recorded from the reply" figure. A contact who asks something else in the
message that asks to pay may lose the answer, if the model put it after its
first message. The count in `payment_message_built` shows how often text is
dropped, not whether it mattered. The server also cannot tell that a figure in
the catalog is wrong: a typo there reaches every contact, in a message that
looks certain. And a built message reads the same every time, which is accepted
for this one.
