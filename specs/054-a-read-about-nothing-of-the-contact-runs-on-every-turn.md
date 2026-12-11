---
status: implemented
implemented: 2026-12-10
pr: 337
constitution: [C4, C5, C6, C7, C8]
---

# 054 — A Read That Looks Up Nothing About the Contact Is Offered on Every Turn

Defines a read tool that declares it reads nothing about the contact, and is
then offered on every turn, a contact's first included, and never given the
subscriber. It amends `039 § A read tool is performed when called, as
get_contact is` and `039 § A read is given what a write is given`. It leaves
out everything else of `039`: the query, the result, the budget, the timeout,
the fence and the turn's record hold unchanged.

## The rule that keeps a contact's data safe also hides public data

`039` offers a read tool only on a turn that reads history, because a read is
given the subscriber ID, and a request without the contact's token may not
have the agent look anything up about the contact it claims to be (`024`).

That is right for a read of the contact's own order or booking. It is wrong
for a read of public data that names nobody: a course page, a timetable that
is the same for everyone, an FAQ. Those are what a business publishes, and the
turn they matter most on is a contact's first, which never reads history: a
new contact has no token yet (`019`), and a first message is where people ask
what a page they came from offers. A tenant who needs that data on the first
turn today has to copy it into `catalog.json`, which `039` set out to make
unnecessary.

Rejected: turning `CONTACT_TOKENS_ENFORCED` off. It reopens every contact's
history to a request without their token, to reach data that was never theirs.

Rejected: offering every read tool on every turn. A read that takes the
subscriber can look the contact up, and the declaration is the only place the
agent learns which kind a tool is.

So the rule is:

> **A read tool that declares `contact: false` is offered on every turn and is
> never given the subscriber; every other read tool keeps `039`'s rule.**

## `contact: false` is declared, and it takes the subscriber away

A read tool may declare `contact`, a boolean. Absent, or `true`, it is `039`'s
read tool, unchanged. `false` declares that the read looks up nothing about the
contact, and the agent then:

- offers the tool on every turn of a tool-using model, whether or not the turn
  reads history;
- calls `read` with the validated parameters, the logger and the signal, and
  **without** `subscriberId`: the key is absent from what `read` receives, so a
  tool that declared it needs no contact cannot learn which contact it serves.

The redacting logger still removes the subscriber ID from what the plugin
writes, as it did, though a contact-free read is never given it.

A `contact` that is not a boolean, or one declared on a write tool, stops
startup (`036 § A plugin that does not load stops the server`). A write is
always about the contact.

In TypeScript, `defineReadTool` types `read`'s argument from the declaration:
with `contact: false` it has no `subscriberId`.

## Nothing else of `039` changes

A contact-free read spends the turn's two reads with `get_contact` and every
other read, has 1500 ms, has its query cleaned, its result validated, bounded
and fenced (C4), is logged without its query or result (C5), and is recorded on
the turn without them. A failed one gives `{ available: false }` and is not an
escalation (C6). On a turn that does not read history, the turn's other read
tools and `get_contact` are still not offered.

A turn that cannot read history keeps no history, so its record of reads is
the turn's own, as on any other turn.

## A plugin API addition, not a break

`contact` is optional and a plugin that does not declare it loads under
`apiVersion: 2` exactly as before, so this is not
`036 § A plugin API change is a breaking change`. A plugin that declares it
needs an agent that knows the key: an older agent refuses it as an unknown key
at startup, which is that spec's failure for a plugin the agent cannot serve.
The plugin's `peerDependencies` say which agent.

## Verification

1. Unit tests assert that a read tool with `contact: false` loads, and that a
   `contact` that is not a boolean, or one on a write tool, stops startup.
2. An integration test asserts that, on a turn that does not read history, a
   `contact: false` read tool is offered and performed while a read tool
   without it is not, and that the turn records the read.
3. Unit tests assert that `read` of a `contact: false` tool receives the
   parameters, the logger and the signal and no `subscriberId` key, and that
   a tool without it still receives the subscriber.
4. A unit test asserts that a `contact: false` read spends the turn's shared
   budget of two reads.
5. A type test asserts that `defineReadTool` with `contact: false` gives `read`
   an argument with no `subscriberId`, and that `definePlugin` takes such a
   tool beside one that reads the contact.

**What this does not catch.** The declaration is the plugin's word: a plugin
that declares `contact: false` and then looks the contact up by a parameter
the model fills from the conversation is not stopped by the agent. It cannot
be given the subscriber ID, and the query is cleaned of phone numbers and
emails, which is what the agent can enforce.
