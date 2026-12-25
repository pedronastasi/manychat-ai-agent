import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyGuardrails, findUngroundedPrices } from '../../src/agent/guardrails.ts';
import { createMockModel } from '../../src/agent/mock-provider.ts';
import { LangGraphRunner } from '../../src/agent/langgraph-runner.ts';
import { buildPaymentMessage, openedBy } from '../../src/agent/payment-message.ts';
import { buildSystemPrompt } from '../../src/agent/prompt.ts';
import {
  ActionStage,
  contactActionsFrom,
  describeAction,
  MAX_ACTIONS_PER_TURN,
  PAYMENT_NOTES,
} from '../../src/agent/tools.ts';
import { ConfigStore, loadTenantConfig } from '../../src/config/loader.ts';
import type { TenantConfig } from '../../src/config/loader.ts';
import { writeAmount } from '../../src/contracts/config.ts';
import { caseContact, checkCase, loadCases } from '../../src/evals/cases.ts';
import {
  ASKED,
  at,
  CHOOSES_STORE,
  CHOOSES_TRANSFER,
  PAYMENT,
  PAYMENT_FIXTURE,
  paymentTenant,
  paymentTurn,
  saying,
  SENDS_LINK,
  withTools,
} from '../helpers/payment-turns.ts';
import type { Call, Scripted } from '../helpers/payment-turns.ts';
import { silentPaymentTurns, silentTenant } from '../helpers/silent-payment-turns.ts';

/**
 * specs/057-the-payment-message-is-built-from-the-catalog.md § Verification,
 * all but items 11 and 13, which are in test/integration. The demo tenant with
 * invented payment methods and an invented template.
 */

const { catalog } = paymentTenant;
const template = paymentTenant.rules.paymentMessage!;
const setup = { catalog, template };
const offering = (id: string) => catalog.offerings.find(entry => entry.id === id)!;

const INTRO = 'Please read the terms first:\nhttps://example.com/terms';
const STORE = '1. Online store: $405.50, in one payment.\nhttps://example.com/enrol/foundation';
const TRANSFER =
  '2. Bank transfer: $450.\nYou can start with $120 (non-refundable), and pay $330 later.';
const CHOSEN =
  'At the online store it is $405.50, in one payment.\nhttps://example.com/enrol/foundation';
const CLOSING = "I'm here if you need anything.";
const QUESTION = 'Which one suits you?';

/** Edits a file of the fixture, as far as a test needs to know its shape. */
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('a payment message with a hole in it fails at load (specs/057 V1)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-payment-'));
    cpSync(PAYMENT_FIXTURE, dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const edit = (file: 'catalog' | 'rules' | 'tools', change: (raw: Json) => unknown) => {
    const path = join(dir, `${file}.json`);
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Json;
    change(raw);
    writeFileSync(path, JSON.stringify(raw));
  };
  const store = (raw: Json) => raw.paymentMessage.methods.online_store as Json;
  const transfer = (raw: Json) => raw.paymentMessage.methods.bank_transfer as Json;
  const methods = (raw: Json, index = 0) => raw.offerings[index].paymentMethods as Json[];

  it('loads the fixture, and a tenant with none of the new keys', () => {
    expect(() => loadTenantConfig(dir)).not.toThrow();
    const without = loadTenantConfig('test/fixtures/config');
    expect(without.rules.paymentMessage).toBeUndefined();
    expect(without.catalog.offerings[0]!.paymentMethods).toBeUndefined();
  });

  it('loads payment methods with no template and no field', () => {
    edit('rules', raw => delete raw.paymentMessage);
    edit('tools', raw => (raw.fields = raw.fields.filter((field: Json) => !field.paymentMethod)));
    expect(() => loadTenantConfig(dir)).not.toThrow();
  });

  const failures: [string, 'catalog' | 'rules' | 'tools', (raw: Json) => unknown, string][] = [
    [
      'the payment flow is not silent',
      'tools',
      raw => delete raw.flows.find((flow: Json) => flow.role === 'payment_link').silent,
      'marked "silent"',
    ],
    [
      'an offering lists no methods',
      'catalog',
      raw => delete raw.offerings[1].paymentMethods,
      `offering 'advanced' has no "paymentMethods"`,
    ],
    ['the list is empty', 'catalog', raw => (raw.offerings[0].paymentMethods = []), '>=1 items'],
    [
      'an offering has three methods',
      'catalog',
      raw => methods(raw).push({ ...methods(raw)[1], id: 'cash' }),
      '<=2 items',
    ],
    [
      'a method id is repeated',
      'catalog',
      raw => (methods(raw)[1]!.id = 'online_store'),
      'payment method ids must be unique',
    ],
    [
      'a method has no texts',
      'rules',
      raw => delete raw.paymentMessage.methods.bank_transfer,
      'has no entry in "methods"',
    ],
    [
      '`option` leaves out the total',
      'rules',
      raw => (store(raw).option = 'Online store: {{url}}'),
      '"option" leaves out {{total}}',
    ],
    [
      '`option` leaves out the url',
      'rules',
      raw => (store(raw).option = 'Online store: {{total}}'),
      '"option" leaves out {{url}}',
    ],
    [
      '`chosen` leaves out the total',
      'rules',
      raw => (store(raw).chosen = 'Here: {{url}}'),
      '"chosen" leaves out {{total}}',
    ],
    [
      '`chosen` leaves out the url',
      'rules',
      raw => (store(raw).chosen = 'It is {{total}}'),
      '"chosen" leaves out {{url}}',
    ],
    [
      'an offering cannot fill a placeholder',
      'rules',
      // The advanced course is not split, so it has no deposit.
      raw => (transfer(raw).option = 'Transfer {{total}}, from {{deposit}}'),
      'offering \'advanced\': "option" has {{deposit}}, which cannot be filled',
    ],
    [
      '`chosenClosing` has an unknown placeholder',
      'rules',
      raw => (store(raw).chosenClosing = 'Bye {{name}}'),
      '"chosenClosing" has {{name}}',
    ],
    [
      'a placeholder is not closed',
      'rules',
      raw => (store(raw).option += ' {{total}'),
      'a placeholder that is not closed',
    ],
    [
      'the intro has a placeholder',
      'rules',
      raw => (raw.paymentMessage.intro = 'Read {{url}}'),
      '"intro" may not have a placeholder',
    ],
    [
      'a method has parts and no text for them',
      'rules',
      raw => delete transfer(raw).parts,
      'has parts, but no "parts" text',
    ],
    [
      'the parts text leaves one out',
      'rules',
      raw => (transfer(raw).parts = 'Start with {{deposit}}.'),
      '"parts" leaves out {{balance}}',
    ],
    [
      'a parts text belongs to a method no offering splits',
      'rules',
      raw => (store(raw).parts = 'Start with {{nope}}.'),
      `method 'online_store' has a "parts" text, but no offering splits it`,
    ],
    [
      'the texts are for a method no offering has',
      'rules',
      raw => (raw.paymentMessage.methods.cash = { option: 'Cash: {{nope}}' }),
      `method 'cash' is in "methods", but no offering has it`,
    ],
    [
      'the parts do not add up',
      'catalog',
      raw => (methods(raw)[1]!.parts[0].amount = 1),
      'parts that do not add up to its total',
    ],
    [
      'a part takes the name of a placeholder',
      'catalog',
      raw => (methods(raw)[1]!.parts[0].id = 'total'),
      "the method's own placeholders",
    ],
    [
      'a total is in another currency',
      'catalog',
      raw => (methods(raw)[0]!.total.currency = 'EUR'),
      'a total in another currency',
    ],
    [
      'no method charges the price',
      'catalog',
      raw => (raw.offerings[0].price.amount = 1),
      "the price of offering 'foundation' is not the total of any",
    ],
    [
      'no method has a url',
      'catalog',
      raw => delete methods(raw)[0]!.url,
      "offering 'foundation' has no payment method with a url",
    ],
    [
      "a url is not the offering's",
      'catalog',
      raw => (methods(raw)[0]!.url = 'https://example.com/other'),
      "a url that is not the offering's own url",
    ],
    [
      'two fields are marked',
      'tools',
      raw =>
        (raw.fields.find((field: Json) => field.id === 'preferred_schedule').paymentMethod = true),
      'only one field may be marked "paymentMethod"',
    ],
    [
      'the offering field is marked too',
      'tools',
      raw => {
        delete raw.fields.at(-1).paymentMethod;
        raw.fields.find((field: Json) => field.offering === true).paymentMethod = true;
      },
      'may not be marked both "paymentMethod"',
    ],
    [
      'the field leaves a method out',
      'tools',
      raw => (raw.fields.at(-1).values = ['online_store']),
      "must list exactly the catalog's payment method ids: online_store, bank_transfer",
    ],
    [
      'the field has a value no offering uses',
      'tools',
      raw => void raw.fields.at(-1).values.push('cash'),
      "must list exactly the catalog's payment method ids",
    ],
    [
      'the intro is too long',
      'rules',
      raw => (raw.paymentMessage.intro = 'x'.repeat(1001)),
      '"intro" is longer than one message',
    ],
    [
      'an option is too long only once filled',
      'rules',
      raw => (store(raw).option = `{{total}} {{url}} ${'x'.repeat(970)}`),
      '"option" is longer than one message once filled',
    ],
    ['a text is blank', 'rules', raw => (raw.paymentMessage.question = ' '), 'may not be blank'],
    ['a key is misspelled', 'rules', raw => (transfer(raw).part = 'x'), 'Unrecognized key'],
  ];

  it.each(failures)('when %s', (_name, file, change, message) => {
    edit(file, change);
    expect(() => loadTenantConfig(dir)).toThrow(message);
  });

  it('keeps the previous config when a reload introduces one', () => {
    const config = new ConfigStore(dir);
    const before = config.get();
    edit('rules', raw => (store(raw).option = 'Online store'));
    expect(config.reload()).toMatchObject({ ok: false });
    expect(config.get()).toBe(before);
  });
});

describe('the built message (specs/057 V2)', () => {
  it('gives every method when none was chosen, with the question apart', () => {
    expect(buildPaymentMessage(setup, offering('foundation'), undefined)).toEqual({
      messages: [INTRO, STORE, TRANSFER],
      question: QUESTION,
    });
  });

  it('gives the chosen method alone, its closing, and no question', () => {
    expect(buildPaymentMessage(setup, offering('foundation'), 'online_store')).toEqual({
      messages: [INTRO, CHOSEN, CLOSING],
      question: null,
    });
  });

  it('is not built for a chosen method with no `chosen` text', () => {
    expect(buildPaymentMessage(setup, offering('foundation'), 'bank_transfer')).toBeUndefined();
  });

  it('leaves the parts out for an offering that has none, from the same template', () => {
    const built = buildPaymentMessage(setup, offering('advanced'), undefined)!;
    expect(built.messages.at(-1)).toBe('2. Bank transfer: $680.');
  });

  it('adds the parts under `chosen` too', () => {
    const withChosen = structuredClone(template);
    withChosen.methods.bank_transfer!.chosen = 'By transfer it is {{ total }}.';
    const built = buildPaymentMessage(
      { catalog, template: withChosen },
      offering('foundation'),
      'bank_transfer',
    );
    expect(built?.messages).toEqual([
      INTRO,
      'By transfer it is $450.\nYou can start with $120 (non-refundable), and pay $330 later.',
    ]);
  });

  it('gives every method for a choice the offering does not have', () => {
    const built = buildPaymentMessage(setup, offering('weekend-intensive'), 'bank_transfer');
    expect(built?.question).toBe(QUESTION);
    expect(built?.messages).toHaveLength(2);
  });

  it.each([
    [40550, '$405.50'],
    [40505, '$405.05'],
    [45000, '$450'],
    [123456700, '$1,234,567'],
    [0, '$0'],
  ])('writes %i as %s', (amount, written) => {
    expect(writeAmount(amount, template.money)).toBe(written);
  });

  it('writes a separator that a replacement would read as a pattern', () => {
    const money = { prefix: "$& $' ", thousands: '$1', decimal: ',' };
    expect(writeAmount(100000050, money)).toBe("$& $' 1$1000$1000,50");
  });
});

describe("the model's first message (specs/057 V3)", () => {
  const built = buildPaymentMessage(setup, offering('foundation'), 'online_store')!;
  const opened = (first: string) => openedBy(first, built, setup).opened;

  it('opens the terms, and the rest of what it wrote is dropped', async () => {
    const { result } = await paymentTurn({
      contact: at('prepared'),
      steps: [[SENDS_LINK]],
      reply: saying(['Great choice!', 'It costs a lot less online.', 'See you there.'], {
        closing_question: 'Shall we settle the date?',
      }),
    });
    expect(result.reply.messages).toEqual([`Great choice!\n\n${INTRO}`, STORE, TRANSFER, QUESTION]);
    expect(result.reply.closing_question).toBe(QUESTION);
    expect(result.interventions).toEqual(['payment_message_built: 3 dropped']);
  });

  it.each([
    'Pay at https://example.com/enrol/foundation',
    'It is all on www.example.net',
    'See shop.example.net/courses for it',
    'You can pay on example.com today',
    'It is $1 only',
    'That is 99 dollars',
    'That is USD 77',
    'That is 77 USD',
    'The total is 450',
    'It comes to 405.50 for you',
    'The first part is 120',
  ])('is dropped when it states a link or an amount: %s', first => {
    expect(opened(first)).toBe(false);
  });

  it.each([
    'Great choice!',
    'It runs for 24 hours, over 4 weeks.',
    'The class is at 6 p.m. and/or on Saturday',
  ])('is kept otherwise: %s', first => {
    expect(opened(first)).toBe(true);
  });

  it('is dropped, never cut, when the terms would not fit beside it', async () => {
    expect(opened('x'.repeat(1000 - INTRO.length - 2))).toBe(true);
    expect(opened('x'.repeat(1000 - INTRO.length - 1))).toBe(false);
    const long = 'x'.repeat(990);
    const { result } = await paymentTurn({
      contact: at('prepared'),
      steps: [[SENDS_LINK]],
      reply: saying([long]),
    });
    expect(result.reply.messages[0]).toBe(INTRO);
    expect(result.interventions).toEqual(['payment_message_built: 1 dropped']);
  });

  it('keeps a template line that looks like a reply field, and is not a repetition', () => {
    const odd = { ...built, messages: ['Notes: read the terms', ...built.messages.slice(1)] };
    const rules = paymentTenant.rules;
    const raw = saying(['Here it is.']);
    const once = applyGuardrails(raw, rules, [], { payment: { built: odd, setup } });
    expect(once.reply.messages[0]).toBe('Here it is.\n\nNotes: read the terms');
    const again = applyGuardrails(raw, rules, [once.reply.messages.join('\n')], {
      payment: { built: odd, setup },
    });
    expect(again.reply).toEqual(once.reply);
  });

  it('leaves the figures of the methods grounded for the eval suite', () => {
    expect(findUngroundedPrices([STORE, TRANSFER], catalog)).toEqual([]);
    expect(findUngroundedPrices(['It is $999'], catalog)).toEqual(['999']);
  });
});

describe('when nothing is built (specs/057 V4)', () => {
  const own = saying(['Classes are on Tuesdays.', 'And Thursdays.'], {
    closing_question: 'Does that suit you?',
  });

  it('on a turn where nobody sent the payment flow', async () => {
    const { result } = await paymentTurn({ contact: at('prepared'), reply: own });
    expect(result.reply.messages).toEqual([
      'Classes are on Tuesdays.',
      'And Thursdays.',
      'Does that suit you?',
    ]);
    expect(result.interventions).toEqual([]);
  });

  it("on a turn whose flow ManyChat refused: the reply is the model's", async () => {
    const { result } = await paymentTurn({
      contact: at('prepared'),
      steps: [[SENDS_LINK]],
      reply: own,
      failing: true,
    });
    expect(result.reply.messages[0]).toBe('Classes are on Tuesdays.');
  });

  it.each([
    ['the model', { escalate: true, escalation_reason: 'explicit_request' }],
    ['low confidence', { confidence: 0 }],
  ])('on an escalation by %s', async (_name, extra) => {
    const { result } = await paymentTurn({
      contact: at('prepared'),
      steps: [[SENDS_LINK]],
      reply: saying(['A person will help.'], extra),
    });
    expect(result.reply.escalate).toBe(true);
    expect(result.reply.messages.join()).not.toContain(INTRO);
    expect(result.interventions.join()).not.toContain('payment_message_built');
  });

  it('and a flow the model sent for an unknown offering still escalates', async () => {
    const { result } = await paymentTurn({
      contact: at('prepared', { offering: undefined }),
      steps: [[SENDS_LINK, CHOOSES_STORE]],
    });
    expect(result.reply.escalate).toBe(true);
    expect(result.interventions).toContain('payment_link_unknown');
  });

  it('not when the model wrote the link and sent no flow: specs/056 records what it wrote', async () => {
    const reply = saying(['Enrol at https://example.com/enrol/foundation']);
    const { result, recorded } = await paymentTurn({ contact: at('offered'), reply });
    expect(result.reply.messages).toEqual(reply.messages);
    expect(recorded).toHaveLength(1);
  });
});

describe('which form it takes (specs/057 V5)', () => {
  const chosenForm = [`Of course!\n\n${INTRO}`, CHOSEN, CLOSING];

  it('is the chosen one for a choice made on this turn', async () => {
    const { result } = await paymentTurn({
      contact: at('offered'),
      steps: [[ASKED], [CHOOSES_STORE]],
    });
    expect(result.reply.messages).toEqual(chosenForm);
  });

  it('is the chosen one for a choice performed on an earlier turn', async () => {
    const { result } = await paymentTurn({
      contact: at('prepared', { paymentMethod: 'online_store' }),
      steps: [[SENDS_LINK]],
    });
    expect(result.reply.messages).toEqual(chosenForm);
  });

  it('reads the earlier choice from the last performed write, however old', () => {
    const write = (value: string, status: 'performed' | 'failed' | 'discarded') => ({
      createdAt: new Date('2025-01-01'),
      actions: [{ tool: 'set_field' as const, id: 'payment_method', value, status }],
    });
    const facts = (turns: ReturnType<typeof write>[], config = paymentTenant) =>
      contactActionsFrom(turns, config.tools!, new Date('2026-01-01')).paymentMethod;
    expect(
      facts([
        write('online_store', 'performed'),
        write('bank_transfer', 'performed'),
        write('online_store', 'failed'),
        write('online_store', 'discarded'),
      ]),
    ).toBe('bank_transfer');
    expect(facts([])).toBeUndefined();
    expect(facts([write('online_store', 'performed')], silentTenant())).toBeUndefined();
  });

  it('uses the choice of this turn over an earlier one', async () => {
    const { result } = await paymentTurn({
      contact: at('prepared', { paymentMethod: 'bank_transfer' }),
      steps: [[CHOOSES_STORE, SENDS_LINK]],
    });
    expect(result.reply.messages).toEqual(chosenForm);
  });

  describe('for a method with no `chosen` text', () => {
    const own = saying(['By transfer it is $450 in all.', 'https://example.com/enrol/foundation'], {
      closing_question: 'Shall I send you the details?',
    });

    it.each<[string, Call[][]]>([
      ['before the flow is sent', [[CHOOSES_TRANSFER], [SENDS_LINK]]],
      ['after it', [[SENDS_LINK], [CHOOSES_TRANSFER]]],
    ])("sends the model's reply whole when it is recorded %s", async (_name, steps) => {
      const { result, told } = await paymentTurn({ contact: at('prepared'), steps, reply: own });
      expect(result.reply.messages).toEqual([...own.messages, 'Shall I send you the details?']);
      expect(result.interventions).toEqual([]);
      expect(told.at(-1)).toMatchObject({ paymentMessage: PAYMENT_NOTES.own });
    });

    it('and the reply step is told to write it in full', async () => {
      const { notice } = await paymentTurn({
        contact: at('prepared'),
        steps: [[SENDS_LINK], [CHOOSES_TRANSFER], [CHOOSES_TRANSFER]],
        reply: own,
      });
      expect(notice).toContain('The payment link is yours to write');
      expect(notice).not.toContain('one line that opens it');
    });
  });

  it('tells the reply step to open the message otherwise, and names no next step', async () => {
    const { notice, told } = await paymentTurn({
      contact: at('prepared'),
      steps: [
        [SENDS_LINK],
        [['set_field', { field: 'prior_experience', value: 'none' }]],
        [SENDS_LINK],
      ],
      config: withSteps(),
    });
    expect(told[0]).toMatchObject({ sent: true, paymentMessage: PAYMENT_NOTES.built });
    expect(notice).toContain(PAYMENT_NOTES.built);
    expect(notice).not.toContain('Write your reply in full');
    expect(notice).not.toContain('yours to write');
    expect(notice).not.toContain('NEXT STEP');
  });
});

/** The payment tenant with its sale's steps declared (specs/055). */
function withSteps(): TenantConfig {
  const { steps } = loadTenantConfig('test/fixtures/config-steps').tools!;
  return withTools(tools => ({ ...tools, steps }));
}

describe('without a template, nothing changes (specs/057 V6)', () => {
  it('sends the model what it sent before the spec', async () => {
    const before: unknown = JSON.parse(
      readFileSync('test/fixtures/silent-payment/before-the-reply-is-recorded.json', 'utf8'),
    );
    expect(JSON.parse(JSON.stringify(await silentPaymentTurns()))).toEqual(before);
  });

  it('delivers the reply whole, with the link specs/023 adds, whatever was chosen', async () => {
    const { rules } = paymentTenant;
    const config = { ...paymentTenant, rules: { ...rules, paymentMessage: undefined } };
    const { result, told, chosen } = await paymentTurn({
      contact: at('prepared'),
      config,
      steps: [[SENDS_LINK, CHOOSES_STORE]],
      reply: saying(['One.', 'Two.']),
    });
    expect(result.reply.messages).toEqual(['One.', 'Two.\nhttps://example.com/enrol/foundation']);
    expect(result.interventions).toEqual(['payment_link_added']);
    expect(told[0]).toEqual({ sent: true, silent: PAYMENT_NOTES.own });
    expect(told[1]).toEqual({ staged: true });
    expect(chosen).toEqual([]);
  });

  it('adds the methods to the CATALOG, and the rule to a tenant with the template', () => {
    const prompt = ({ persona, catalog: given, rules, tools }: TenantConfig) =>
      buildSystemPrompt(persona, given, rules, tools);
    const withTemplate = prompt(paymentTenant);
    expect(withTemplate.catalogBlock).toContain(
      [
        '  payment_methods:',
        '  - online_store: 405.50 USD in all, at https://example.com/enrol/foundation',
        '  - bank_transfer: 450.00 USD in all, which can be split into deposit 120.00 USD and balance 330.00 USD',
      ].join('\n'),
    );
    expect(withTemplate.staticPrefix).toContain('carries paymentMessage');
    const before = prompt(silentTenant());
    expect(before.catalogBlock).not.toContain('payment_methods');
    expect(before.staticPrefix).not.toContain('paymentMessage');
  });
});

describe('the eval cases of the payment tenant (specs/057 V7)', () => {
  it.each(loadCases('evals/payment').map(testCase => [testCase.id, testCase] as const))(
    '%s holds with the mock model',
    async (_id, testCase) => {
      const stage = new ActionStage();
      const result = await new LangGraphRunner({
        model: createMockModel('demo'),
        modelSpec: 'mock:demo',
        config: () => paymentTenant,
        maxOutputTokens: 500,
        temperature: 0,
      }).run({
        text: testCase.text,
        history: testCase.history,
        contact: caseContact(testCase),
        stage,
      });
      const failures = checkCase({
        testCase,
        reply: result.reply,
        catalog,
        latencyMs: 0,
        latencyBudgetMs: 1,
        actions: stage.staged.map(describeAction),
      });
      expect(failures).toEqual([]);
    },
  );
});

const CHOICE_FLOW = {
  tool: 'send_flow',
  id: PAYMENT,
  flowNs: 'content00000000000000_000004',
  followOn: { tool: 'set_field', id: 'funnel_stage', field: 'funnel_stage', value: 'link_sent' },
  origin: 'choice',
};

describe('choosing a method with a link sends the link (specs/057 V8)', () => {
  const NOTES = Array.from({ length: MAX_ACTIONS_PER_TURN - 1 }, (_item, index): Call => [
    'write_note',
    { note: 'goal', text: `Reason ${'x'.repeat(index + 1)}` },
  ]);
  const turns: Record<string, Scripted> = {
    'before prepared': { contact: at('offered'), steps: [[CHOOSES_STORE]] },
    'with declared steps still open': {
      contact: at('nurturing'),
      steps: [[CHOOSES_STORE]],
      config: withSteps(),
    },
    'at the per-turn cap': { contact: at('offered'), steps: [[CHOOSES_STORE, ...NOTES]] },
    'after the model’s own call was refused': {
      contact: at('offered'),
      steps: [[SENDS_LINK], [CHOOSES_STORE]],
    },
  };

  it.each(Object.entries(turns))('%s', async (_name, given) => {
    const { result, stage, chosen, recorded, warnings } = await paymentTurn(given);
    expect(chosen).toEqual([CHOICE_FLOW]);
    expect(stage.staged.at(-1)).toEqual(CHOICE_FLOW);
    expect(stage.sent).toEqual([]);
    expect(stage.dropped).toEqual([]);
    // Its link is in the built reply, and is not recorded again.
    expect(recorded).toEqual([]);
    expect(result.reply.messages).toEqual([`Of course!\n\n${INTRO}`, CHOSEN, CLOSING]);
    expect(warnings).toEqual([]);
  });

  it('leaves the turn with no next step', async () => {
    const { result } = await paymentTurn(turns['with declared steps still open']!);
    expect(result.step).toBeNull();
  });
});

describe('a choice that sends nothing (specs/057 V9)', () => {
  const chooses = { steps: [[CHOOSES_STORE]] };
  const rulesWith = (change: (raw: typeof template) => void): TenantConfig => {
    const paymentMessage = structuredClone(template);
    change(paymentMessage);
    return { ...paymentTenant, rules: { ...paymentTenant.rules, paymentMessage } };
  };
  const cases: Record<string, Scripted> = {
    'the method has no url': {
      contact: at('offered'),
      steps: [[CHOOSES_TRANSFER]],
      config: rulesWith(raw => (raw.methods.bank_transfer!.chosen = 'It is {{total}}.')),
    },
    'the method has no chosen text': {
      contact: at('offered'),
      ...chooses,
      config: rulesWith(raw => delete raw.methods.online_store!.chosen),
    },
    'the offering does not have the method': {
      contact: at('offered', { offering: 'weekend-intensive' }),
      steps: [[CHOOSES_TRANSFER]],
      config: rulesWith(raw => (raw.methods.bank_transfer!.chosen = 'It is {{total}}.')),
    },
    'nobody named it, so the write was refused (specs/060)': {
      contact: at('offered'),
      ...chooses,
      input: { text: 'ok, thanks' },
      config: withTools(tools => ({
        ...tools,
        fields: tools.fields.map(field =>
          field.paymentMethod
            ? { ...field, namedBy: { online_store: ['online'], bank_transfer: ['transfer'] } }
            : field,
        ),
      })),
    },
    'it was performed on an earlier turn': {
      contact: at('offered', { paymentMethod: 'online_store' }),
    },
    'the reply escalates': {
      contact: at('offered'),
      ...chooses,
      reply: saying(['A person will help.'], {
        escalate: true,
        escalation_reason: 'explicit_request',
      }),
    },
    'low confidence escalates it': {
      contact: at('offered'),
      ...chooses,
      reply: saying(['Of course!'], { confidence: 0 }),
    },
    'the turn is a nudge': {
      contact: at('offered'),
      ...chooses,
      nudge: true,
    },
    'the contact is not a prospect': {
      contact: at('new', { intent: 'not_prospect' }),
      ...chooses,
    },
    'the stage is link_sent': { contact: at('link_sent'), ...chooses },
    'the flow was performed before': {
      contact: at('offered', { sentFlows: new Set([PAYMENT]) }),
      ...chooses,
    },
    'the model sent it': { contact: at('prepared'), steps: [[SENDS_LINK, CHOOSES_STORE]] },
    'the model staged it': {
      contact: at('prepared'),
      steps: [[SENDS_LINK, CHOOSES_STORE]],
      input: { flows: undefined },
    },
    'the model’s send failed': {
      contact: at('prepared'),
      steps: [[SENDS_LINK, CHOOSES_STORE]],
      failing: true,
    },
    'the channel has no flow': {
      contact: at('offered'),
      ...chooses,
      input: { channel: 'instagram' },
    },
    'there is no template': {
      contact: at('offered'),
      ...chooses,
      config: { ...paymentTenant, rules: { ...paymentTenant.rules, paymentMessage: undefined } },
    },
  };

  it.each(Object.entries(cases))('when %s', async (_name, given) => {
    const { chosen, warnings } = await paymentTurn(given);
    expect(chosen).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('is told not_named, and nothing of a payment message, for a value nobody named', async () => {
    const { told, stage } = await paymentTurn(
      cases['nobody named it, so the write was refused (specs/060)']!,
    );
    expect(told).toEqual([{ staged: false, reason: 'not_named' }]);
    expect(stage.staged).toEqual([]);
  });

  it('is sent by the same tenant once the contact names it', async () => {
    const given = cases['nobody named it, so the write was refused (specs/060)']!;
    const { chosen } = await paymentTurn({ ...given, input: { text: 'online then' } });
    expect(chosen).toEqual([CHOICE_FLOW]);
  });

  it('a chosen text without a url gets no other method’s link added', async () => {
    const { result } = await paymentTurn({
      ...cases['the method has no url']!,
      contact: at('prepared'),
      steps: [[SENDS_LINK, CHOOSES_TRANSFER]],
    });
    expect(result.reply.messages.join('\n')).not.toContain('/enrol/');
    expect(result.interventions).toEqual(['payment_message_built: 0 dropped']);
  });
});

describe('a choice with no offering known (specs/057 V10)', () => {
  it('sends nothing, leaves the reply, and logs the method alone', async () => {
    const reply = saying(['Which course is it for?', 'I can tell you more.']);
    const { result, stage, warnings, told } = await paymentTurn({
      contact: at('offered', { offering: undefined }),
      steps: [[CHOOSES_STORE]],
      reply,
    });
    expect(stage.staged.map(action => action.tool)).toEqual(['set_field']);
    expect(result.reply.escalate).toBe(false);
    expect(result.reply.messages).toEqual(reply.messages);
    expect(result.interventions).toEqual([]);
    expect(told).toEqual([{ staged: true }]);
    expect(warnings).toEqual([
      {
        fields: { method: 'online_store' },
        message: 'payment method chosen with no offering known, link not sent',
      },
    ]);
  });

  it('logs nothing for a method no offering has a link for', async () => {
    const { warnings } = await paymentTurn({
      contact: at('offered', { offering: undefined }),
      steps: [[CHOOSES_TRANSFER]],
    });
    expect(warnings).toEqual([]);
  });
});

describe('what the model is told when a choice sends the link (specs/057 V12)', () => {
  const config = withSteps();
  /** The furthest step but one, which this write finishes. */
  const PREPARES: Call = ['set_field', { field: 'funnel_stage', value: 'prepared' }];

  it('says so in the result of the write, in place of the next step', async () => {
    const { told, notice } = await paymentTurn({
      contact: at('offered'),
      config,
      steps: [[CHOOSES_STORE], [PREPARES], [PREPARES]],
    });
    expect(told).toEqual([
      { staged: true, paymentMessage: PAYMENT_NOTES.choice },
      { staged: true },
    ]);
    expect(PAYMENT_NOTES.choice).toContain('Offer no other step');
    expect(notice).toContain(PAYMENT_NOTES.choice);
    expect(notice).not.toContain('NEXT STEP: ');
  });

  it('says it when the offering that makes it known is recorded after the choice', async () => {
    const { told } = await paymentTurn({
      contact: at('nurturing', { offering: undefined }),
      steps: [[CHOOSES_STORE, ['set_field', { field: 'course', value: 'foundation' }]]],
    });
    expect(told[0]).toEqual({ staged: true });
    expect(told[1]).toMatchObject({ paymentMessage: PAYMENT_NOTES.choice });
  });

  it('says it again when the model’s own call is refused after the choice', async () => {
    const { told, chosen } = await paymentTurn({
      contact: at('offered'),
      steps: [[CHOOSES_STORE, SENDS_LINK]],
    });
    expect(told[1]).toEqual({
      sent: false,
      reason: 'not_prepared',
      paymentMessage: PAYMENT_NOTES.choice,
    });
    expect(chosen).toEqual([CHOICE_FLOW]);
  });

  it('gives the next step back when a later choice sends nothing', async () => {
    const { told, chosen } = await paymentTurn({
      contact: at('offered'),
      config,
      steps: [[CHOOSES_STORE, CHOOSES_TRANSFER]],
    });
    expect(chosen).toEqual([]);
    expect(told[1]).toEqual({ staged: true, nextStep: expect.any(Object) as object });
  });
});
