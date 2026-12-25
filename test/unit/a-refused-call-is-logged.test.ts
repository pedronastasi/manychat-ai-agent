import { describe, expect, it } from 'vitest';
import { ActionStage, buildTools } from '../../src/agent/tools.ts';
import type { ContactActions } from '../../src/agent/tools.ts';
import { loadTenantConfig } from '../../src/config/loader.ts';
import type { PluginTool } from '../../src/plugins/api.ts';
import { Plugins } from '../../src/plugins/plugins.ts';
import { execute } from '../helpers/tools.ts';

/**
 * specs/012-agent-tools.md § A refused call is logged, and is not an action,
 * § Verification item 11, against the fictional demo tenant.
 */

const tools = loadTenantConfig('test/fixtures/config').tools!;

const unknown: ContactActions = { sentFlows: new Set() };
const prospect: ContactActions = { sentFlows: new Set(), intent: 'prospect' };

const crm: PluginTool = {
  name: 'crm_log_lead',
  description: 'Log the contact as a lead.',
  parameters: { summary: { type: 'note', maxLength: 200 } },
  perform: () => Promise.resolve(),
};

/** Makes one call and returns what it answered, logged and left on the record. */
async function call(contact: ContactActions, name: string, input: object) {
  const lines: { fields: object; message: string }[] = [];
  const stage = new ActionStage();
  const built = buildTools(tools, stage, contact, undefined, {
    plugins: new Plugins([{ plugin: 'example-crm', tool: crm }], ['example-crm']),
    logger: { info: (fields, message) => lines.push({ fields, message }) },
  })!;
  const answer = await execute(built[name], input);
  return { answer, lines, records: stage.records('staged') };
}

const setField = (field: string, value: string) => ({ field, value });

describe('a refused call is logged, and is not an action (specs/012 V11)', () => {
  it.each<[string, ContactActions, string, object, object]>([
    [
      'not_prospect',
      unknown,
      'send_flow',
      { flow: 'student_results' },
      { tool: 'send_flow', id: 'student_results' },
    ],
    [
      'not_prospect',
      unknown,
      'add_tag',
      { tag: 'interested_foundation' },
      { tool: 'add_tag', id: 'interested_foundation' },
    ],
    [
      'not_prospect',
      unknown,
      'remove_tag',
      { tag: 'interested_foundation' },
      { tool: 'remove_tag', id: 'interested_foundation' },
    ],
    [
      'not_prospect',
      unknown,
      'schedule_nudge',
      { delay: 'tomorrow' },
      { tool: 'schedule_nudge', id: 'tomorrow' },
    ],
    [
      'not_prospect',
      unknown,
      'set_field',
      setField('prior_experience', 'none'),
      { tool: 'set_field', id: 'prior_experience', value: 'none' },
    ],
    [
      'not_prospect',
      unknown,
      'crm_log_lead',
      { summary: 'Asked about evenings.' },
      { tool: 'crm_log_lead', plugin: 'example-crm' },
    ],
    [
      'other_offering',
      { ...prospect, offering: 'foundation' },
      'send_flow',
      { flow: 'advanced_brochure' },
      { tool: 'send_flow', id: 'advanced_brochure' },
    ],
    [
      'not_prepared',
      { ...prospect, funnelStage: 'offered' },
      'send_flow',
      { flow: 'enrolment_link' },
      { tool: 'send_flow', id: 'enrolment_link' },
    ],
    [
      'intent_final',
      prospect,
      'set_field',
      setField('intent', 'not_prospect'),
      { tool: 'set_field', id: 'intent', value: 'not_prospect' },
    ],
    [
      'stage_backward',
      { ...prospect, funnelStage: 'offered' },
      'set_field',
      setField('funnel_stage', 'qualifying'),
      { tool: 'set_field', id: 'funnel_stage', value: 'qualifying' },
    ],
    [
      'offering_locked',
      { ...prospect, funnelStage: 'offered', offering: 'foundation' },
      'set_field',
      setField('course', 'advanced'),
      { tool: 'set_field', id: 'course', value: 'advanced' },
    ],
    [
      'empty_note',
      prospect,
      'write_note',
      { note: 'goal', text: '   ' },
      { tool: 'write_note', id: 'goal' },
    ],
    [
      'empty_note',
      prospect,
      'crm_log_lead',
      { summary: '   ' },
      { tool: 'crm_log_lead', plugin: 'example-crm' },
    ],
  ])('logs %s once and records nothing (case %#)', async (reason, contact, name, input, named) => {
    const { answer, lines, records } = await call(contact, name, input);
    expect(answer).toMatchObject({ staged: false });
    // Compared whole, so a line that gained any text would fail here (C5).
    expect(lines).toEqual([{ fields: { ...named, reason }, message: 'tool call refused' }]);
    expect(records).toEqual([]);
  });

  it('logs nothing for a call that is accepted', async () => {
    const { answer, lines, records } = await call(prospect, 'send_flow', {
      flow: 'student_results',
    });
    expect(answer).toMatchObject({ staged: true });
    expect(lines).toEqual([]);
    expect(records).toHaveLength(1);
  });

  it('refuses the same without a logger', async () => {
    const built = buildTools(tools, new ActionStage(), unknown)!;
    expect(await execute(built.send_flow, { flow: 'student_results' })).toEqual({
      staged: false,
      reason: 'not_prospect',
    });
  });
});
