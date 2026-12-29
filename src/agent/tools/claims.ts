import type { SendFlowAction } from '../flows.ts';
import type { StageClaim } from './stage.ts';
import { fitsOffering } from './turn.ts';
import type { ToolTurn } from './turn.ts';

/**
 * The flow tied to a stage, and the stage that waits for the reply to show it
 * (specs/032 § A stage move can carry a flow, specs/061).
 */

const overCap = (id: string) => ({ flowDropped: id, reason: 'over the per-turn limit' });

/** What the model is told of a flow that waits for its reply (specs/061). */
export const HELD_NOTE =
  'The flow is not sent yet. It goes out before your reply, and only if your reply does what this stage says.';

/**
 * The flow the server sends with a move to `stage`: once per contact and only
 * for the turn's offering.
 */
export function tiedFlow(turn: ToolTurn, stage: string): SendFlowAction | undefined {
  const tied = turn.config.flows.find(flow => flow.onStage === stage);
  if (!tied || !fitsOffering(tied, turn.turnOffering())) return undefined;
  if (!tied.repeatable && turn.contact.sentFlows.has(tied.id)) return undefined;
  if (turn.stage.sent.some(({ action }) => action.tool === 'send_flow' && action.id === tied.id)) {
    return undefined;
  }
  return { tool: 'send_flow', id: tied.id, flowNs: tied.flowNs, origin: 'stage' };
}

/** Sends the tied flow, or stages it on a turn whose flows wait for the reply. */
export async function sendTied(turn: ToolTurn, action: SendFlowAction): Promise<object> {
  const { stage, options } = turn;
  if (!options.flows) {
    // `stage` refuses only over the cap; a repeat is reported as staged.
    return stage.stage(action) ? { flowStaged: action.id } : overCap(action.id);
  }
  if (options.beforeFlow) await options.beforeFlow();
  const sent = await stage.send(action, options.flows);
  // Dropped over the cap is not refused by ManyChat: the model may still
  // send the flow itself on a later turn (specs/032).
  if (sent === undefined) return overCap(action.id);
  return sent ? { flowSent: action.id } : { flowRefused: action.id };
}

/** Holds the flow tied to the stage just claimed, and says so to the model. */
export function holdTied(turn: ToolTurn, action: SendFlowAction): object {
  return turn.stage.hold(action) ? { flowHeld: action.id, note: HELD_NOTE } : overCap(action.id);
}

export interface Settled {
  /** The claims the reply does not show, dropped from the turn. */
  dropped: readonly Readonly<StageClaim>[];
  /** Whether dropping them changed the next step or kept a flow back, which the reply may count on. */
  misled: boolean;
}

/**
 * Settles the turn's claims on the reply about to be delivered, which the
 * caller has checked does not escalate: a claim it shows stays staged and its
 * flow goes out, any other is dropped (specs/061 § A claimed stage waits for
 * the reply). Called again on a rewritten reply, it settles only the ones
 * dropped before.
 */
export async function settleClaims(
  turn: ToolTurn,
  reply: readonly string[],
  claims: readonly Readonly<StageClaim>[] = turn.stage.claims,
): Promise<Settled> {
  const { stage } = turn;
  const before = turn.nextStep();
  // A claim the payment link took ahead of it was proven then.
  const gone = (claim: Readonly<StageClaim>) =>
    stage.sent.some(({ action }) => action === claim.action);
  const isShown = (claim: Readonly<StageClaim>) =>
    gone(claim) || turn.shown(claim.action.value, reply);
  const shown = claims.filter(isShown);
  const dropped = claims.filter(claim => !shown.includes(claim));
  for (const { action } of dropped) stage.withhold(action);
  // `link_sent` has been written: a stage performed after it would take the
  // contact back, so a claim proven only now is not written (specs/023).
  const late = turn.paymentLinkSent();
  for (const claim of shown) stage.withhold(claim.action, late && !gone(claim));
  const misled =
    dropped.length > 0 &&
    (turn.nextStep()?.id !== before?.id ||
      dropped.some(({ held }) => held && !stage.hasFlow(held.id)));
  for (const claim of shown) {
    const held = claim.held;
    // Not written, so its flow is not spent either.
    if (!held || (late && !gone(claim))) continue;
    stage.releaseHeld(claim);
    // Read again: the offering may have changed, or the model sent it itself.
    if (tiedFlow(turn, claim.action.value)) await sendTied(turn, held);
  }
  return { dropped, misled };
}
