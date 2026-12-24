# ADR-0031 — Purchases come from the tenant's sales system, not a ManyChat tag

**Status:** accepted · **Date:** 2026-12-23

## Context

Paid conversion is the outcome every other measure answers to (`023 § Success
is measured twice`), and it is what the learning job learns from (`031`). Both
read it from a ManyChat tag, `learning.convertedTag`, that a person adds on
seeing a payment.

The reflexive choice is to keep the tag and ask the tenant to add it more
carefully, or to have their store add it. The case for it is real: the agent
already reads tags, every tenant has ManyChat, and nothing new has to be built
or trusted. It is turned down for what a tag cannot say.

- **A missing tag reads as a lost sale.** Nothing separates a contact who did
  not pay from one nobody tagged, so the error always runs one way and has no
  visible size.
- **A tag has no date.** Whether a contact bought because of the conversation
  depends on which came first. On a live deployment in December 2026, contacts
  were found who first wrote minutes after paying. A tag would have counted
  them as sales the agent made.
- **A tag does not go away.** A cancelled or refunded order leaves it in place
  unless a person remembers to remove it.

A tenant that sells through a store or an enrolment system already holds the
date and the current state of every purchase.

## Decision

The agent asks the tenant's sales system which contacts bought and when, over
a small HTTP contract the tenant implements; a tenant without one keeps the
tag, and no deployment uses both.

## Consequences

- "Paid" has one meaning in a deployment: the report (`059`) and the learning
  job (`031`) read the same source.
- A purchase carries a date, so one made before the conversation is not
  credited to the agent.
- The contract is generic. The agent knows no tenant's store, products or
  schema (C1), and the tenant decides what counts as a purchase.
- Cost: the tenant has to build and run an endpoint, and hold one more
  credential on each side.
- Cost: contact ids, and for some contacts a phone number, leave the agent for
  a system the tenant owns. They travel in a request body over HTTPS and are
  never logged (C5).
- Cost: two sources remain in the code, since the tag stays for tenants with
  no sales system. A deployment on the tag gets no date, so its figures keep
  the errors above, and the report says so.
- Cost: a sale the tenant never records is still invisible.
- Revisit if no tenant is left on the tag, and remove it; or if most tenants
  sell through the same store, which argues for reading that store directly.
