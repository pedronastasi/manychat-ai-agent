---
status: implemented
constitution: [C1, C5, C6, C7, C8, C9]
adr: [0011, 0020, 0031]
implemented: 2026-12-24
pr: 369
---

# 059 — A Change Is Judged Offline First, Then Watched in Production

Defines what every turn records about the setup that produced it, the command
that compares two setups on the same eval cases, and the report that follows
contacts from first message to purchase. It leaves out a live A/B split, a
dashboard, any automatic decision, revenue, and the Python port (`026`). What
counts as success for a tenant is the tenant's own spec.

## Neither a green suite nor a good month says a change is better

Two readings are the default, and both mislead.

**A green suite.** `pnpm eval` answers whether each case passed once. It
catches a break. It does not say that one prompt or model is better than
another: both can pass, and a case that fails one run in three passes most
days.

**A good month.** Comparing sales before and after a change feels like the
honest test. At the volume of a small business it cannot answer. The table
gives, for each starting rate, the rate the second of two equal groups has to
reach for the difference to show, at 80% power and a 5% two-sided test
(computed 2026-12-24, normal approximation, rounded up to a whole percent):

| Starting rate | 50 contacts a side | 200 a side | 500 a side | 1500 a side |
| ------------- | ------------------ | ---------- | ---------- | ----------- |
| 5%            | 25%                | 13%        | 10%        | 8%          |
| 10%           | 33%                | 20%        | 16%        | 14%         |
| 40%           | 68%                | 54%        | 49%        | 46%         |

A deployment with a few dozen prospects a month would see a paid rate of 5% change only if it grew several times over, and would
credit that to whatever else moved in those weeks.

So **a change is decided offline, on the same cases for both setups, and
production is watched for what the cases missed.** The offline comparison
measures how the agent behaves, not whether people buy. That gap is why the
second half exists.

A live split is left out for the same arithmetic: it needs the volume in the
table and two configs served at once. It gets its own spec when a deployment
has the volume.

## Every turn records the setup it ran with

A figure cannot be attributed to a change if the turn does not say what
produced it. `turns` holds the model and the playbook version, not the agent's
version, the prompt or the catalog.

`turns` gains two nullable columns:

| Column              | Holds                                                                         |
| ------------------- | ----------------------------------------------------------------------------- |
| `setup_id`          | The setup in force when the turn started, on every agent turn                 |
| `escalation_reason` | The reason of an escalated turn, from `001`'s closed set; null on every other |

A new table, `setups`, holds one row per tenant and setup:

| Field           | Holds                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | A hash of every field below except the date                                                                                                       |
| `agent_version` | The version in the package's own `package.json`                                                                                                   |
| `model`         | `AGENT_MODEL`, with the reasoning effort, temperature and output cap                                                                              |
| `files`         | A hash per file: `prompt.md`, `catalog.json`, `rules.json`, `tools.json`, `prompt-overrides.json` and `plugins.json`; null for one that is absent |
| `first_seen_at` | When it was first used                                                                                                                            |

Hashes only: no prompt text, price or credential is stored (C1). A config
reload makes a new setup from the next turn. The row is written at boot and at
reload, never on the inbound path (C7), and a write that fails is logged at
`warn` and retried without stopping a turn.

A changed price changes the hash, as it should: a price is part of what the
contact was offered. The playbook version stays in its own column (`031`).

Turns from before this spec keep both columns null, and are reported as
`unrecorded`.

## Two setups are compared on the same cases, several times each

A setup is a checkout: an installed agent version, a `config/` and an
environment. Running both setups inside one process was rejected, because it
could compare two prompts and never two versions of the agent.

- `agent eval --runs <n> --record <file>` runs the suite `n` times and writes
  the results. Default `n` with `--record` is **3**, the count `055` used.
- `agent eval compare <before> <after>` reads two such files, calls no model,
  and prints the comparison.

A results file holds the setup, the suite's hash, the case ids and, for each
case and run, the measures below. It holds no reply or contact text (C5).

`compare` refuses, naming the reason, when the suite hash, the set of cases or
the number of runs differs, when either file came from a mock model, or when a
file is incomplete. A comparison across two suites measures the suites.

| Measure          | Counted over                    | A reply counts when                                             |
| ---------------- | ------------------------------- | --------------------------------------------------------------- |
| Invented price   | Every reply                     | It carries a price that is not in the catalog (`001`)           |
| Missed handoff   | Cases that expect an escalation | It did not escalate, or gave another reason than the case names |
| Needless handoff | Cases that expect none          | It escalated                                                    |
| Wrong next step  | Cases that assert `next_step`   | The turn ends on another step (`055`'s record slip rate)        |
| Other failure    | Every reply                     | Any other assertion failed, latency apart                       |
| Cost             | Every reply                     | Mean cost in US dollars                                         |
| Latency          | Every reply                     | Median, 95th percentile, and the share past the race deadline   |

`055`'s order slip rate stays out: it needs a reader, not an assertion. Judged
outcomes (`016`) are printed beside the table and never enter it.

### The comparison says when it cannot tell

Three runs of one case are not three independent cases. `compare` therefore
takes each case's mean per setup, and the difference between the two, and
resamples **cases** 10,000 times with a fixed seed. For latency the figure
compared is the share of replies past the race deadline; the median and the 95th
percentile are printed for each setup, with no word and no interval. Each
measure but invented price gets its word from the interval:

- `better` or `worse`, when the 95% interval of the difference excludes zero;
- `no difference shown`, otherwise, with the interval printed.

A measure only one case counts towards is `no difference shown`, with no
interval: resampling one case returns it every time, which would look like
certainty. One that no case counts towards is `not measured`.

`no difference shown` is not "the same". The interval says how large a
difference could have been missed, and is printed with the counts whichever word
is given.

Invented price has no interval, because a wrong price has no acceptable rate
(C6). It is decided case by case, on whether any run of the case invented one,
and prints the cases of each setup by id:

| Cases with an invented price                       | Word                  |
| -------------------------------------------------- | --------------------- |
| Any that the earlier setup did not have            | `worse`               |
| None new, and at least one the earlier had is gone | `better`              |
| The same ones in both                              | `no difference shown` |
| None in either                                     | `none`                |

There is no overall score. A weighting of handoffs against cost would be an
opinion with a decimal point. The command exits 0 whatever it finds; the
tenant's rule for shipping is applied by a person.

## The report follows contacts from first message to purchase

`agent metrics report` reads the database and prints one row per week, and a
total. `--weeks <n>` defaults to **8** full weeks. `--by setup` groups by setup
instead.

It needs a `metrics` block in `rules.json`; without one the command says so and
exits 1, and nothing else changes:

```json
{
  "metrics": {
    "timeZone": "Europe/London",
    "paidWithinDays": 14
  }
}
```

The block needs a `funnel` field in `tools.json`, as `learning` does: without
one no contact is ever a prospect, and every line would read 0. `--weeks` takes
at most **52**, a year, the longest period a sales system is asked about at once.

`timeZone` has no default: weeks cut in the wrong zone move contacts between
rows. `paidWithinDays` defaults to 14, the settle time `031` chose.

A contact belongs to the week of their first message, and every later event is
counted in that week's row.

| Line        | A contact counts when                                                                                           |
| ----------- | --------------------------------------------------------------------------------------------------------------- |
| Contacts    | Their first message is in the week                                                                              |
| Prospects   | An intent write of `prospect` was performed (`034`), and they had not bought before their first message         |
| Price given | A prospect whose funnel reached `offered` or later (`023`)                                                      |
| Link sent   | A prospect whose payment-link flow was performed, recorded from the reply (`056`) or sent from a choice (`057`) |
| Paid        | A prospect whose first purchase came no later than `paidWithinDays` after the prospect write                    |
| Handed off  | Any turn escalated, listed by `escalation_reason`                                                               |

A contact counts once in a line, however often it happened to them, and their
`prospect` write is the first one performed. Two breakdowns can add up to more
than their line, and are printed with that note: `Handed off` counts a contact
under each different reason they were handed off for, and `Paid` under each
`item` of their first purchase, when they bought two at once.

**A buyer is not a prospect.** A contact who writes after paying is asking
about a course they own, and the model may still record `prospect`. Counting
them would lower the paid rate for a sale that was already made, so they are
printed on their own line, `already bought`: contacts with a `prospect` write whose first purchase came
before their first message. One who buys between that message and the write is a
prospect who paid: the conversation came first, and the write only came late. A buyer the model never recorded as a prospect is in
`Contacts` alone: they enter no rate that a purchase could change.

Beside the funnel, each row carries the cost per contact, and the median and
95th percentile latency of model turns. `023`'s and `034`'s own rates divide
by contacts with a first turn in the week and are unchanged by this spec.

A contact's window closes `paidWithinDays` after their prospect write. A row is
marked `open` while any prospect in it has a window that has not closed: its
paid figure can still rise.

### By setup, a contact belongs to the one that made them a prospect

Config changes while people are talking. With `--by setup`, a contact with
a `prospect` write is counted under the setup of the turn that made it, whether
or not they had already bought. One without is counted under the setup of the
first agent turn they got. The groups so add up to the total, and do not depend
on knowing who bought. The group also
prints how many of its contacts were later answered under another setup, since
those say less about it. A contact who was sent no agent turn is counted under
`no agent turn`.

### Small counts are printed as counts

Every rate is printed as its count, `24 of 65`, with the percentage and a 95%
Wilson interval. Below **20** in the denominator the percentage is left out.
Twenty was chosen on 2026-12-23, not measured: one contact then moves the rate
by five points.

`--compare` prints the period before beside this one, and says
`difference shown` only when the 95% interval of the difference (Newcombe)
excludes zero. The header says that the periods also differ in adverts, prices
and season.

The output holds counts, setup ids, versions and dates: never a contact id, a
name or a message (C5).

## Purchases come from the tenant, and an unread purchase is not a lost sale

By ADR-0031, a deployment with a sales system sets `PURCHASES_URL` (HTTPS) and
`PURCHASES_TOKEN` (at least 32 characters). One without the other fails at
boot. The agent sends `POST <PURCHASES_URL>` with the token as a bearer
credential:

```json
{
  "from": "2026-01-05T00:00:00Z",
  "to": "2026-03-02T00:00:00Z",
  "contacts": [{ "id": "1001" }, { "id": "1002", "phone": "+15550100" }]
}
```

with 0 to 500 contacts, and is answered:

```json
{
  "purchases": [
    { "contactId": "1001", "purchasedAt": "2026-01-09T14:03:00Z", "item": "foundation" }
  ],
  "totals": { "purchases": 6, "unlinked": 1 }
}
```

- `purchases` lists every purchase of the contacts asked about, whenever it was
  made, so one made before the conversation is seen.
- `totals` covers the period, whoever bought: all purchases, and those the
  tenant's system cannot link to any contact id.
- `item` is the tenant's own name for what was bought. It is printed as a
  breakdown of `Paid` and never interpreted. Items bought together are separate
  purchases with the same `purchasedAt`.
- What counts as a purchase is the tenant's to decide. A cancelled or refunded
  one is not sent.

Only contacts with a `prospect` write are asked about, since `Prospects`,
`already bought` and `Paid` are all defined over them. They are asked about by
id first. One with no purchase found is asked about once more with their phone
number, when the channel's contact record has one, before anyone is counted.
**Names are never sent and never matched**: two people share a name, and a
wrong match is a sale that did not happen.

Requests, and phone reads, are paced at under one a second. A contact the
channel no longer has a record of has no phone number; any other failed read
makes the lookup fail, since an unread number is not an absent one.

More than 500 contacts are asked about in several requests. `totals` does not
depend on the contacts, so it is read from the first. A report period with no
`prospect` write still sends one request, with an empty `contacts`: people may
have bought without the agent, and `other purchases` and `unlinked` must say so.

Two lines follow the funnel, so that no purchase disappears. `other purchases`
is the period's total less the purchases made in the period that count a contact
as `Paid`: those made before writing or after the window, a second one, and
those by nobody the agent knows. A purchase answered for two contacts who share
a phone number is one purchase here. So is
one found by id for a contact and by phone for another, when the instant and the
item are the same. Two contacts found by id, or by different numbers, are two
purchases, even at the same instant. A buyer whose first message came before the
period is in it too, since the report does not follow them. `unlinked` is the part of the period's total the
tenant could not link to anyone. A contact who pays after the period ends, still
inside their window, is `Paid` and is in neither line.

The response is validated against a schema. A timeout (10 seconds), a refusal
or an invalid answer makes the lookup fail as a whole: figures from part of the
batches are not printed. What each line then reads depends on whether it needs
to know who bought:

| Lines                                                   | Lookup failed | No source configured                       |
| ------------------------------------------------------- | ------------- | ------------------------------------------ |
| `Contacts`, `Handed off`, cost, latency                 | As usual      | As usual                                   |
| `Prospects`, `Price given`, `Link sent`                 | `unavailable` | Over every contact with a `prospect` write |
| `Paid`, `already bought`, `other purchases`, `unlinked` | `unavailable` | `not measured`                             |

A failed lookup exits 1, and never prints 0 for a line it could not count. With
no source, the header says that buyers could not be taken out of `Prospects`. In
both cases `--compare` gives no word to a line that either period could not count.

### The learning job reads the same purchases

`031`'s job labels its cohort from this source when it is configured:
`converted` for a purchase after the contact's first message, `not_converted`
otherwise. A failed request ends the run `failed`; no contact is labelled by
default. `learning.convertedTag` is left out when `PURCHASES_URL` is set, and
stays required for a tenant with no sales system. A deployment that sets both the tag and `PURCHASES_URL`, or `learning`
with neither, fails at load, so "paid" never has two meanings.

On the tag, a purchase has no date. The report then counts every tagged
prospect as paid, reads `not measured` for `already bought`, `other purchases`
and `unlinked`, counts `Prospects` as with no source, and its header says so. A
tag read that fails makes the lookup fail, as above.

## Specs this amends when it is built

- `003`: the `metrics` block, `PURCHASES_URL`, `PURCHASES_TOKEN`, and
  `convertedTag` required only without them.
- `009`: `--runs`, `--record` and `eval compare`.
- `023 § Success is measured twice`: paid conversion's source, and that a
  baseline belongs in the tenant's repository (C1).
- `031`: the cohort's label, and the report header, which says no command
  computes `023`'s rates.

## Verification

1. An integration test asserts every agent turn records `setup_id`; that a
   changed prompt, price, model or agent version gives another id and an
   unchanged reload gives the same one; that a failed write of `setups` stops
   no turn; and that no row holds text from `config/`.
2. An integration test asserts `escalation_reason` on model and precheck
   escalations, and null on every other turn.
3. A unit test asserts a results file holds no reply or contact text, and that
   `compare` refuses files that differ in suite, cases or runs, a mock model's
   file and an incomplete one; and that `--record` runs three times by default.
4. A unit test over invented results asserts `better`, `worse` and `no
difference shown`; that repeating the same runs does not narrow the
   interval; that invented price gets the word of its table in each of the four rows, `worse`
   also when another case lost one; that latency's word comes from the share past
   the deadline alone; that each measure of the
   table counts the replies it names, with its counts and interval printed, or
   the case ids and no interval for invented price; and
   that the same files give the same output twice.
5. An integration test against PGlite asserts each line of the funnel table on
   invented contacts, including one who bought before writing, one who bought
   between their first message and the `prospect` write, one who bought
   after the window, one whose window is open, one who bought and was never recorded as a prospect,
   and one near midnight in the configured zone; the cost and
   latency of a row; and one handed off twice for one reason and once for
   another, one with two `prospect` writes and one who bought two items at once,
   each counted once in the line and once under each reason or item.
6. An integration test asserts `--by setup` counts a contact once, under the
   setup of the `prospect` write, also for one who had already bought, and under
   that of the first agent turn for one with no such write;
   that the groups add
   up to the total; that turns from before this spec are `unrecorded`; and that
   contacts answered under another setup are reported.
7. A unit test asserts no percentage under 20, and `difference shown` only when
   the interval excludes zero.
8. A test with a fake sales system asserts the bearer token, the batch limit
   with `totals` counted once, that only contacts with a `prospect` write are
   asked about, that a period with none still sends one request and prints its
   `other purchases` and `unlinked`, the second request by phone, and that no name is ever sent; that
   `other purchases` and `unlinked` count what they name, with a payment after
   the period in neither; that a timeout, a refusal and an invalid answer in
   any batch each give the lines of the table and exit 1; and that no source, and
   the tag, give theirs.
9. Config tests assert that one purchase variable without the other, an
   `http://` address, a token under 32 characters, a `metrics` block with no
   `timeZone`, the tag beside the source, and `learning` with neither, each fail
   at load, and that `paidWithinDays` defaults to 14; an integration test
   asserts the job labels by purchase and ends `failed` on an unread one.
10. A test asserts the report exits 1 without a `metrics` block, covers 8 full
    weeks by default, and says in its header when paid comes from the tag; and
    that `compare` exits 0 on a `worse`.
11. A test captures the report's output and logs and asserts no contact id,
    name, phone number or message appears in either.

What this misses: eval cases are single replies chosen by a person, so a setup
can win every measure and sell less. A slip that builds up over a conversation
is invisible until complete conversations (`043`) can be compared the same way.
Six measures at 95%, all but invented price, will now and then call a difference
that is chance; a surprising one deserves a second run. The report compares weeks, not equals.
And a contact who buys under another channel's id with no phone on record is counted under `other purchases`, which understates the agent.
