---
status: implemented
implemented: 2026-12-24
pr: 376
constitution: [C3, C4, C5, C8]
---

# 060 — A Choice Is Recorded Only When the Chat Shows It

Defines how a tenant lists the words that name each value of a field, and how
the server refuses a `set_field` whose value nothing in the conversation named.
It leaves out correcting values already saved or events already sent, judging
what the contact meant, and the Python port. It amends the specs listed at the
end.

## A choice the contact never made is recorded some of the time

The offering field holds what the contact chose. Writing it narrows the flows
(`028`), finishes a step of the sale (`055`) and fires the `onOffering` event,
which an ad platform reads as a contact who picked something (`027`). A wrong
write misreports all three, and nobody sees it: the reply can be right while the
record is not.

The reflexive fix is another sentence in the prompt: "this page does not choose
an offering, so record nothing". It helps, and it does not hold. On a live
deployment on 2026-12-24, one eval case, a contact who sent a link that names
no offering, had one recorded in 5 of 6 runs. With a sentence about that link in
the prompt it was 2 of 20. Then a paragraph on another subject was added
elsewhere in the prompt, and it was 4 of 10; a second sentence against recording
it left it at 9 of 20.

What the contact meant is a judgement, and stays the model's. Whether anyone
**named** the value is not: the server has the conversation and can look. In the
same deployment's full suite that day, 41 of 163 cases recorded an offering.
Read by hand, two had nothing in the conversation that named it, and both were
wrong. Every other one would have passed the rule below.

| Other way to stop it                             | Why not                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| More prompt rules, or a stronger model           | The figures above: each rule holds until the next edit moves it                         |
| Ask the model to quote the words that chose it   | The same guess in a second field, and a quote still has to be checked against the chat  |
| A second model that judges each write            | Another call inside the 10-second budget (C7), and another guess                        |
| Record the value and hold back only the event    | The flows and the steps would still follow a choice nobody made                         |
| Take the words from the catalog's offering names | Offerings of one course share most of their name, and contacts shorten it in other ways |

## A tenant lists the words that name each value

A `fields[]` entry in `tools.json` gains an optional `namedBy`: for each of its
values, the words and link fragments that name it.

```jsonc
{
  "fields": [
    {
      "id": "course",
      "field": "course",
      "offering": true,
      "values": ["foundation", "weekend-intensive"],
      "namedBy": {
        "foundation": ["foundation", "beginners course"],
        "weekend-intensive": ["weekend", "intensive", "/courses/two-days"],
      },
      "description": "The course this contact is buying.",
    },
  ],
}
```

**Without `namedBy` a field works as it does today.** The words are the tenant's
to know, so no default can be right, and an upgrade must not start refusing
writes for a tenant that has listed nothing.

Any enum field may carry it, a time slot as well as the offering. These fail at
load, and on reload keep the previous config (C3):

- `namedBy` on the field marked `funnel` or `intent`. Those have rules of their
  own (`023`, `034`), and no contact names a stage;
- a value of the field with no entry, or an empty one: it could never be
  written;
- a key that is not one of the field's values;
- an empty or blank term;
- one term under two values, compared as they are matched. It would prove
  neither.

The terms stay on the server. The model reads the field's `description`, as
before, and never the list.

## A write is accepted when the contact, or the message they answer, named it

With `namedBy`, a `set_field` on that field is accepted only if a term of the
value appears in one of these:

1. **Any message of the contact's** that the model was given: the current one,
   with every bubble of a burst (`046`), or one in the history window (`018`).
2. **The agent's last turn before the current message**, every message of it.
   "Yes", "that one" and "the second" name nothing, and are how contacts
   answer.

A follow-up turn (`025`) has no current message, so its rule 2 is the agent's
last turn before the contact's latest message. What the agent wrote after that
has not been answered, and proves nothing.

An older agent message proves nothing. The agent presents every offering sooner
or later, so counting all of its messages would accept any write from then on.
Neither does what the model is writing on this turn, what a page read returned
(`039`), or a flow that was sent: none of them is the contact choosing.

**Recording the offering the contact already has is always accepted**, whether
it came from an earlier write or on the inbound request (`028`). It changes
nothing, and the words that chose it may have left the window. The other fields
have no such rule, because the server does not keep their values: a repeat that
nothing names is refused, and the field keeps the value it had.

The rule applies on top of those already there, not in place of them. An
offering locked from `offered` stays locked however clearly it is named (`028`,
`045`), and a contact who is not a prospect is refused first (`034`).

### How a term is matched

- Case and accents are ignored, on both sides.
- Percent-encoded text is decoded first, so a term matches inside a link that
  was pasted encoded.
- Runs of white space count as one space.
- A term matches only as whole words. On each side where the term itself begins
  or ends with a letter or digit, the character next to it in the text must not
  be one. `intensive` matches in `/courses/intensive-2027` and not in
  `intensively`; `/courses/two-days` begins with a slash, so it matches straight
  after a host name, in `https://example.com/courses/two-days`.

Only text is searched. A photo that shows the name proves nothing by itself, and
the value can be recorded once either side writes it.

The contact's text is searched and never obeyed (C4). A contact who writes a
term can get that value recorded, which is what naming it means.

## A refused write says why, and changes nothing else

The call returns `{ "staged": false, "reason": "not_named" }`. As with
`not_prospect` (`034`), no request is made and no slot of the per-turn cap is
taken. So:

- the value is not recorded, and `flowsAvailable` opens nothing;
- no `onOffering` event is sent, and the event is not spent: the first write
  that is performed still carries it (`027`);
- a step finished by that field stays open, so the next step may still be to ask
  (`055`).

The tool's description says what `not_named` means: nobody has named that value,
so carry on without it, and ask only if the reply needs the answer. The reply
goes out as usual. A refusal is not a reason to escalate, nor to tell the
contact that anything failed.

Each refusal is logged with the field `id` and the value, and never the
contact's words (C5). A tenant whose list is missing a word finds out there:
real choices refused look like a value that is often logged and seldom recorded.

## Naming a value is not choosing it

The rule removes the writes that rest on nothing. It does not make the others
right:

- "I don't want the intensive" and "how is the intensive different?" both name
  it. Refusing a message that names two values would not fix this, and would
  break "move me from the foundation to the intensive".
- After a turn that presented every offering, any of them passes, whatever the
  contact answered.
- A word that also means something else proves too much. A course named by
  `online` is proved by a question about paying online. The tenant chooses
  words that do not collide, or longer ones.

In those cases the model decides, guided by the field's `description`, exactly
as it does today. That is why the prompt's rules about when to record a choice
stay useful.

## What this changes in other specs

Amended in the pull request that implemented this one:

- `003`: `fields[]` gains `namedBy`, with its load failures.
- `012`: a `set_field` may be refused with `not_named`.
- `027`: a refused write does not spend the `onOffering` event.
- `028`: "once the contact chooses or the fit is clear" also needs the offering
  to be named, for a tenant that lists `namedBy`.

## Verification

| Item | What the test shows                                                                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V1   | A field without `namedBy` accepts every write it accepts today                                                                                                                 |
| V2   | A write is staged when a term of its value is in the current message, in an earlier contact message in the window, or in any message of the agent's last turn                  |
| V3   | A write is refused with `not_named` when the term is nowhere, only in an older agent message, only in a page read on this turn, or belongs to another value                    |
| V4   | A refused write takes no slot of the cap, sends no request and no `onOffering` event, and leaves the step open; a later accepted write carries the event                       |
| V5   | Recording the contact's current offering again is accepted with nothing naming it; the same repeat on another field is refused                                                 |
| V6   | Case, accents, percent-encoding and white space do not prevent a match, a term inside a longer word does not match, and one that begins with a slash matches after a host name |
| V7   | Each load failure listed above is refused, naming the field                                                                                                                    |
| V8   | A locked offering is refused although it is named, and a contact who is not a prospect gets `not_prospect`                                                                     |
| V9   | The log line of a refusal carries the field `id` and the value, and no text of the contact's; the model is never shown the terms                                               |

What these cannot catch:

- **A named value the contact did not choose.** Only reading replies, or a
  tenant's own eval cases, shows that.
- **A list that is missing a word contacts use.** The log line is the only sign.
- **What the model does after a refusal.** Whether it carries on well, or asks a
  question the reply did not need, is measured on a tenant's suite with a real
  model, before and after the list is added.
