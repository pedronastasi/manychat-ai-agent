import { z } from 'zod';
import { ToolDescription, ToolEntryId, uniqueIds } from './entries.ts';
import { FUNNEL_STAGES, LINK_SENT } from './funnel.ts';

/**
 * The one recorded fact that finishes a step (specs/055 § A step is finished by
 * a recorded fact, never by the model's memory): a flow performed, a field
 * written, or a funnel stage reached.
 */
const DoneWhen = z
  .strictObject({
    flow: z.string().optional(),
    field: z.string().optional(),
    stage: z
      .enum(FUNNEL_STAGES)
      .refine(stage => stage !== 'new', 'a step may not be finished by stage "new"')
      .optional(),
  })
  .refine(
    fact => Object.values(fact).filter(value => value !== undefined).length === 1,
    'name exactly one of "flow", "field" or "stage"',
  );

/**
 * One step of the tenant's sale. Strict, unlike the other entries: a flow says
 * `offering`, so `offering` here is an easy slip, and dropping it silently
 * would propose the step to every contact.
 */
const StepEntry = z.strictObject({
  id: ToolEntryId,
  doneWhen: DoneWhen,
  /** The catalog offerings the step applies to; absent, every one, and none known. */
  offerings: z.array(z.string().min(1)).min(1).optional(),
  description: ToolDescription,
});
export type Step = z.infer<typeof StepEntry>;

/** The steps of the sale, in the order they are proposed (specs/055). */
export const Steps = z.array(StepEntry).default([]).refine(uniqueIds, 'step ids must be unique');

/** The step the payment link finishes. Nothing may follow it, so it is the last. */
export const isPaymentStep = (step: Step) => step.doneWhen.stage === LINK_SENT;

interface StepContext {
  steps: Step[];
  flows: { id: string; role?: string | undefined; offering?: string | undefined }[];
  fields: {
    id: string;
    funnel?: boolean | undefined;
    intent?: boolean | undefined;
    offering?: boolean | undefined;
  }[];
}

/** Why a step's `doneWhen` could never finish it, or would finish it wrongly. */
function doneWhenMistakes(step: Step, { flows, fields }: StepContext): string[] {
  const { flow: flowId, field: fieldId } = step.doneWhen;
  if (flowId !== undefined) {
    const flow = flows.find(entry => entry.id === flowId);
    if (!flow) return [`step '${step.id}' names flow '${flowId}', which is not configured`];
    // The opening is the server's (specs/032), and `link_sent` is what says
    // the payment link went out.
    if (flow.role !== undefined) {
      return [`step '${step.id}' may not be finished by the "${flow.role}" flow`];
    }
    // For any other contact the flow is refused, so the step could never finish.
    if (flow.offering !== undefined && step.offerings?.join() !== flow.offering) {
      return [
        `step '${step.id}' is finished by a flow of offering '${flow.offering}', so its offerings must be exactly that one`,
      ];
    }
  }
  if (fieldId !== undefined) {
    const field = fields.find(entry => entry.id === fieldId);
    if (!field) return [`step '${step.id}' names field '${fieldId}', which is not configured`];
    if (field.funnel) return [`step '${step.id}' must name a "stage", not the funnel field`];
    // No step runs before the contact is a prospect.
    if (field.intent) return [`step '${step.id}' may not be finished by the intent field`];
  }
  return [];
}

/**
 * Everything the steps get wrong against the rest of `tools.json` (specs/055
 * § A tenant declares its steps in order). The catalog is checked where it is
 * loaded, beside every other offering id.
 */
export function stepMistakes(tools: StepContext): string[] {
  const { steps, fields } = tools;
  if (steps.length === 0) return [];
  const mistakes = steps.flatMap(step => doneWhenMistakes(step, tools));
  if (!fields.some(field => field.funnel)) mistakes.push('steps need a field marked "funnel"');
  if (!fields.some(field => field.offering)) {
    mistakes.push(
      ...steps
        .filter(step => step.offerings !== undefined)
        .map(step => `step '${step.id}' has offerings, but no field is marked "offering"`),
    );
  }
  // A stage finishes its step when it or a later one is reached, so an earlier
  // stage after a later one would always look finished.
  let reached = -1;
  for (const { id, doneWhen } of steps) {
    if (doneWhen.stage === undefined) continue;
    const index = FUNNEL_STAGES.indexOf(doneWhen.stage);
    if (index < reached) mistakes.push(`step '${id}' has a stage earlier than a step before it`);
    reached = Math.max(reached, index);
  }
  if (steps.slice(0, -1).some(isPaymentStep)) {
    mistakes.push(`a step finished by "${LINK_SENT}" must be the last`);
  }
  return mistakes;
}
