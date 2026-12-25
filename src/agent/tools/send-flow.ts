import { agentTool, type AgentTools } from './define.ts';
import { z } from 'zod';
import { isPaymentStep, LINK_SENT, PREPARED } from '../../contracts/config.ts';
import type { SendFlowAction } from '../flows.ts';
import { eventFor } from './contact-actions.ts';
import {
  catalogOf,
  CONTACT_ASKED,
  CONTACT_ASKED_STEPS,
  idsOf,
  SENT_NOW,
  SILENT,
  silentResult,
  STAGED,
} from './copy.ts';
import { paymentLinkFlow, stageIndex } from './lookups.ts';
import { fitsOffering, NOT_PROSPECT } from './turn.ts';
import type { ToolTurn } from './turn.ts';

interface SendInput {
  flow: string;
  contactAsked?: boolean | undefined;
}

/**
 * What follows a performed payment-link flow. The server, not the model,
 * records that the link went out, and only once the flow itself has
 * (specs/023 § The sale ends at the payment-link flow). Its event, if any,
 * follows the write in turn (specs/027).
 */
function linkSentWrite({ config, contact, funnel }: ToolTurn): SendFlowAction['followOn'] {
  if (!funnel) return undefined;
  const event = eventFor(config, contact, LINK_SENT);
  return {
    tool: 'set_field',
    id: funnel.id,
    field: funnel.field,
    value: LINK_SENT,
    ...(event ? { followOn: event } : {}),
  };
}

/**
 * Stages the silent payment-link flow for a reply that carries a payment link
 * nothing has recorded (specs/056). The caller has checked that the final
 * reply does not escalate and carries an offering's link; everything else that
 * rules the record out is here. The readiness gate is not: the link is
 * already written. Staged last and outside the cap, so `link_sent` is the
 * last stage written.
 */
export function recordReplyLink(turn: ToolTurn): void {
  const { config, stage, contact } = turn;
  const link = paymentLinkFlow(config);
  const followOn = linkSentWrite(turn);
  if (!link?.silent || !followOn || turn.closed()) return;
  // Once by itself, a `repeatable` flow included: only the model repeats it.
  if (contact.funnelStage === LINK_SENT || contact.sentFlows.has(link.id)) return;
  // Sent, failed or staged by the model. A refused or dropped call is in
  // neither list: it made no request, so it was not a try.
  const tried = [...stage.sent.map(sent => sent.action), ...stage.staged].some(
    action => action.tool === 'send_flow' && action.id === link.id,
  );
  if (tried) return;
  stage.stage(
    { tool: 'send_flow', id: link.id, flowNs: link.flowNs, followOn, origin: 'reply' },
    { uncapped: true },
  );
}

/** `send_flow`: the content flows not yet sent to the contact (specs/023, 028, 029, 032). */
export function addSendFlow(turn: ToolTurn, tools: AgentTools) {
  const { config, stage, options, funnel } = turn;
  if (turn.unsent.length > 0) {
    const flows = new Map(turn.unsent.map(flow => [flow.id, flow]));
    // The enum holds every unsent flow, so one the agent makes available by
    // setting the offering this turn can still be named; the description lists
    // only those it can accept now.
    const available = turn.unsent.filter(flow => fitsOffering(flow, turn.turnOffering()));
    // With an offering known, an empty list means its content was all sent:
    // told to set the offering, the model could switch it just to have something to
    // send, or try a write the lock refuses.
    const listing =
      available.length > 0
        ? catalogOf(available)
        : turn.turnOffering() === undefined
          ? 'None yet: record the contact’s offering with set_field first.'
          : 'None: everything for this contact’s offering has been sent.';
    const sends = options.flows;
    // The payment link waits for readiness unless the contact asked to pay
    // (specs/032 § The payment link waits for readiness).
    const gated = funnel !== undefined && turn.unsent.some(flow => flow.role === 'payment_link');
    const send = async (input: SendInput) => {
      const { flow } = input;
      if (turn.closed()) {
        turn.refused({ tool: 'send_flow', id: flow }, 'not_prospect');
        return sends ? { sent: false, reason: 'not_prospect' } : NOT_PROSPECT;
      }
      const entry = flows.get(flow)!;
      // Another offering's content is refused, whatever the model names.
      if (!fitsOffering(entry, turn.turnOffering())) {
        turn.refused({ tool: 'send_flow', id: flow }, 'other_offering');
        return sends ? { sent: false } : { staged: false };
      }
      // The link waits for `prepared`, or for the tenant's own payment step
      // (specs/055 § Reaching the payment step opens the payment link).
      const early =
        entry.role === 'payment_link' &&
        funnel !== undefined &&
        turn.stageFloor() < stageIndex(PREPARED) &&
        !turn.paymentStepReached();
      // Recorded only when it opened the gate, so the bypass rate counts
      // bypasses, not every claim the model makes (specs/032).
      const asked = early && input.contactAsked === true;
      if (early && !asked) {
        turn.refused({ tool: 'send_flow', id: flow }, 'not_prepared');
        return sends
          ? { sent: false, reason: 'not_prepared' }
          : { staged: false, reason: 'not_prepared' };
      }
      const followOn = entry.role === 'payment_link' ? linkSentWrite(turn) : undefined;
      const action: SendFlowAction = {
        tool: 'send_flow',
        id: flow,
        flowNs: entry.flowNs,
        ...(followOn ? { followOn } : {}),
        ...(asked ? { contactAsked: true as const } : {}),
      };
      // What a silent flow leaves to the reply, said where the model reads
      // the outcome (specs/023 § A silent payment flow leaves the link to
      // the reply).
      const silent = entry.silent ? { silent: silentResult(entry.role) } : {};
      if (!sends) {
        const staged = stage.stage(action);
        return staged ? { staged, ...silent } : { staged };
      }
      // The opening goes first on the prospect turn (specs/034). A payment
      // link is counted at link_sent before the await, so a funnel or offering
      // write made beside it is refused rather than landing after it (specs/029).
      const link = entry.role === 'payment_link' && funnel !== undefined;
      if (link) turn.linkStarting += 1;
      try {
        if (options.beforeFlow) await options.beforeFlow();
      } finally {
        // From here the reserved entry counts while the link is in flight.
        if (link) turn.linkStarting -= 1;
      }
      // Sent now, so the reply written after it follows it (specs/029). A
      // payment link takes the turn's staged stage writes ahead of it, so
      // its `link_sent` is the last stage ManyChat is given.
      const first =
        entry.role === 'payment_link' && funnel
          ? stage.staged.filter(staged => staged.tool === 'set_field' && staged.id === funnel.id)
          : [];
      const sent = await stage.send(action, sends, first);
      if (sent === undefined) return { sent: false, reason: 'over the per-turn limit' };
      return sent ? { sent, ...silent } : { sent };
    };

    tools.send_flow = agentTool('send_flow', {
      description:
        `Send the contact one of these flows.\n${listing}\n${sends ? SENT_NOW : STAGED}` +
        (turn.unsent.some(flow => flow.silent) ? `\n${SILENT}` : '') +
        (gated
          ? `\n${config.steps.some(isPaymentStep) ? CONTACT_ASKED_STEPS : CONTACT_ASKED}`
          : ''),
      inputSchema: gated
        ? z.object({ flow: z.enum(idsOf(turn.unsent)), contactAsked: z.boolean().optional() })
        : z.object({ flow: z.enum(idsOf(turn.unsent)) }),
      execute: (input: SendInput) => turn.withNextStep(() => send(input)),
    });
  }
}
