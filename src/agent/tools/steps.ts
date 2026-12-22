import { isPaymentStep } from '../../contracts/config.ts';
import type { Step } from '../../contracts/config.ts';
import type { ChannelTools } from './channel.ts';
import { stageIndex } from './lookups.ts';

/**
 * How many times a step is proposed to a contact within the history window
 * before it is passed over: one proposal lost under another question, and no
 * third request. Chosen, not measured (specs/055 § A step proposed twice is
 * passed over).
 */
export const MAX_STEP_PROPOSALS = 2;

/** What has happened with the contact, as far as the steps depend on it. */
export interface StepFacts {
  /** The place in the funnel of the furthest stage reached; -1 for none. */
  stage: number;
  offering: string | undefined;
  /** Flows performed within the history window, this turn's included. */
  flows: ReadonlySet<string>;
  /** Fields written, however long ago, this turn's included. */
  fields: ReadonlySet<string>;
  /** Times each step was proposed within the history window. */
  proposed: ReadonlyMap<string, number>;
}

type StepConfig = Pick<ChannelTools, 'steps' | 'flows' | 'fields'>;

/** Whether the step is one of this contact's, on this turn's channel. */
function applies(step: Step, config: StepConfig, facts: StepFacts): boolean {
  const { offerings, doneWhen } = step;
  if (offerings && (facts.offering === undefined || !offerings.includes(facts.offering))) {
    return false;
  }
  // `config` holds the channel's flows only: without this one, nothing on the
  // channel could finish the step (specs/049).
  return doneWhen.flow === undefined || config.flows.some(flow => flow.id === doneWhen.flow);
}

function finished({ doneWhen }: Step, config: StepConfig, facts: StepFacts): boolean {
  if (doneWhen.flow !== undefined) return facts.flows.has(doneWhen.flow);
  if (doneWhen.stage !== undefined) return facts.stage >= stageIndex(doneWhen.stage);
  // The contact's offering can be known without a write: a request carries it
  // (specs/028).
  const field = config.fields.find(entry => entry.id === doneWhen.field);
  return field?.offering ? facts.offering !== undefined : facts.fields.has(doneWhen.field!);
}

const passedOver = (step: Step, facts: StepFacts) =>
  (facts.proposed.get(step.id) ?? 0) >= MAX_STEP_PROPOSALS;

/**
 * The next step of the sale: the first, in the declared order, that applies,
 * is not finished and has not been passed over. Decided by the facts alone
 * (specs/055 § A step is finished by a recorded fact).
 */
export function nextStep(config: StepConfig, facts: StepFacts): Step | undefined {
  return config.steps.find(
    step =>
      applies(step, config, facts) && !finished(step, config, facts) && !passedOver(step, facts),
  );
}

/**
 * Whether every step before the payment one is behind the contact, which opens
 * the payment link (specs/055 § Reaching the payment step opens the payment
 * link). The payment step having been proposed twice does not close it again:
 * the contact may be answering the second proposal.
 */
export function paymentStepReached(config: StepConfig, facts: StepFacts): boolean {
  const first = config.steps.find(
    step =>
      applies(step, config, facts) &&
      !finished(step, config, facts) &&
      (isPaymentStep(step) || !passedOver(step, facts)),
  );
  return first !== undefined && isPaymentStep(first);
}
