import { LINK_SENT, PROSPECT } from '../../contracts/config.ts';
import type { Step, Tools } from '../../contracts/config.ts';
import { isNamed } from '../../contracts/config/named-by.ts';
import type { StagedAction } from '../../contracts/agent.ts';
import type { Plugins } from '../../plugins/plugins.ts';
import type { PluginReads } from '../../plugins/reads.ts';
import type { FlowSends } from '../flows.ts';
import type { ContactActions } from './contact-actions.ts';
import {
  funnelField,
  intentField,
  offeringField,
  openingFlow,
  stageIndex,
  stagesProspect,
} from './lookups.ts';
import type { Intent } from './lookups.ts';
import { toolsOn } from './channel.ts';
import type { ChannelTools } from './channel.ts';
import type { ActionStage } from './stage.ts';
import { nextStep, paymentStepReached } from './steps.ts';
import type { StepFacts } from './steps.ts';

export interface BuildToolsOptions {
  /**
   * A nudge turn is offered no `schedule_nudge`, so a nudge never schedules
   * another (specs/025).
   */
  nudgeTurn?: boolean;
  /** Sends a flow when it is called instead of staging it (specs/029). */
  flows?: FlowSends | undefined;
  /**
   * Runs before the turn's first flow goes out: on the prospect turn it
   * sends the opening, so no content reaches the contact ahead of it
   * (specs/032 § The opening flow is the server's, not the model's).
   */
  beforeFlow?: (() => Promise<void>) | undefined;
  /** The tenant's plugin tools, staged as the built-in ones are (specs/036). */
  plugins?: Plugins | undefined;
  /**
   * The turn's plugin reads. Absent, no read tool is offered: as for
   * `get_contact`, only a turn that reads history may read (specs/039).
   */
  pluginReads?: PluginReads | undefined;
  /** The Meta channel the turn arrived on; `defaultChannel` when absent (specs/049). */
  channel?: string | undefined;
  /** The deployment's `CHANNEL`, the channel a string `flowNs` names; WhatsApp when absent. */
  defaultChannel?: string | undefined;
  /**
   * False on an unbound turn while tokens are enforced: it has no recorded
   * facts to work the next step out from (specs/055 § Some turns have no next
   * step).
   */
  namesStep?: boolean | undefined;
  /**
   * The texts that may name a field's value: the contact's messages the model
   * was given, and the agent turn they answer (specs/060). Absent, nothing is
   * named, so a field with `namedBy` accepts no new value.
   */
  namingTexts?: readonly string[] | undefined;
  /** Where a refused call is logged, never with the contact's words (specs/012, 060; C5). */
  logger?: RefusalLogger | undefined;
}

export interface RefusalLogger {
  info: (fields: object, message: string) => void;
}

/** `CHANNEL`'s default (specs/003), which a string `flowNs` names when nothing says otherwise. */
export const DEFAULT_CHANNEL = 'whatsapp';

/**
 * Why a call was refused, for the log only: the model is told less
 * (specs/012 § A refused call is logged).
 */
export type RefusalReason =
  | 'not_prospect'
  | 'other_offering'
  | 'not_prepared'
  | 'intent_final'
  | 'stage_backward'
  | 'offering_locked'
  | 'empty_note';

/** The call that was refused: configured ids and values, never text (C5). */
export interface RefusedCall {
  tool: string;
  id?: string | undefined;
  value?: string | undefined;
  plugin?: string | undefined;
}

/** What a sales tool returns while the contact is not a prospect (specs/034). */
export const NOT_PROSPECT = { staged: false, reason: 'not_prospect' } as const;

/** What `set_field` returns when nothing in the conversation named the value (specs/060). */
export const NOT_NAMED = { staged: false, reason: 'not_named' } as const;

/** Whether a flow serves the turn's offering: its own, or every one (specs/028). */
export const fitsOffering = (
  flow: { offering?: string | undefined },
  current: string | undefined,
) => flow.offering === undefined || flow.offering === current;

/** The next step as the model reads it: never what finishes it, nor the steps after it. */
export const stepForModel = (step: Step | undefined) =>
  step ? { id: step.id, description: step.description } : null;

/**
 * What every tool of one turn reads as it runs: the gate on intent, the
 * turn's offering and the floor under the funnel stage. Read from the stage
 * each time, so a write staged by one tool is seen by the next, in the same
 * step included.
 */
export class ToolTurn {
  /** Only the flows and events the turn's channel has (specs/049). */
  readonly config: ChannelTools;
  readonly stage: ActionStage;
  readonly contact: ContactActions;
  readonly options: BuildToolsOptions;
  readonly funnel: ReturnType<typeof funnelField>;
  readonly intent: ReturnType<typeof intentField>;
  readonly offering: ReturnType<typeof offeringField>;
  /**
   * A flow already sent to this contact is not offered again, so a repeat is
   * unrepresentable rather than discouraged (specs/023 § Every content flow
   * is a leaf, sent once). An offering change does not bring one back
   * (specs/028). The opening flow is the server's to send, never the model's
   * (specs/032).
   */
  readonly unsent: ChannelTools['flows'];
  /**
   * A payment link marked here before any await on its way out, so a call
   * beside it in the same step already sees it (specs/029, specs/032).
   */
  linkStarting = 0;

  constructor(
    config: Tools,
    stage: ActionStage,
    contact: ContactActions,
    options: BuildToolsOptions,
  ) {
    const defaultChannel = options.defaultChannel ?? DEFAULT_CHANNEL;
    this.config = toolsOn(config, options.channel ?? defaultChannel, defaultChannel);
    this.stage = stage;
    this.contact = contact;
    this.options = options;
    this.funnel = funnelField(config);
    this.intent = intentField(config);
    this.offering = offeringField(config);
    this.unsent = this.config.flows.filter(
      flow => flow.role !== 'opening' && (flow.repeatable || !contact.sentFlows.has(flow.id)),
    );
  }

  /**
   * The contact's intent as the server knows it, a write staged earlier this
   * turn included, so a first message can be recorded as a prospect and sold
   * to in one turn (specs/034 § Until intent is prospect, the sale's tools
   * refuse).
   */
  turnIntent(): Intent | undefined {
    const staged = this.stage.staged.findLast(
      (action): action is Extract<StagedAction, { tool: 'set_field' }> =>
        action.tool === 'set_field' && action.id === this.intent?.id,
    );
    return (staged?.value as Intent | undefined) ?? this.contact.intent;
  }

  /**
   * Refused rather than removed from the enums: removing them would rule out
   * the same-turn unlock. A refusal makes no request and takes no slot of the
   * cap (specs/034).
   */
  closed(): boolean {
    return this.intent !== undefined && this.turnIntent() !== PROSPECT;
  }

  /**
   * Logs a call the server refused, which leaves no other trace: it is not an
   * action, so `turns.actions` does not hold it (specs/012 § A refused call is
   * logged).
   */
  refused(call: RefusedCall, reason: RefusalReason): void {
    this.options.logger?.info({ ...call, reason }, 'tool call refused');
  }

  /**
   * The turn's offering: one staged on the offering field earlier in this
   * turn, or else the contact's (specs/028 § A flow belongs to one offering or
   * to all).
   */
  turnOffering(): string | undefined {
    const staged = this.stage.staged.findLast(
      (action): action is Extract<StagedAction, { tool: 'set_field' }> =>
        action.tool === 'set_field' && action.offering === true,
    );
    return staged?.value ?? this.contact.offering;
  }

  /**
   * Whether the conversation lets this value be recorded: always for a field
   * without `namedBy`, and for the offering the contact already has, whose
   * words may have left the window (specs/060 § A write is accepted when the
   * contact, or the message they answer, named it).
   */
  valueNamed(field: Tools['fields'][number], value: string): boolean {
    if (field.namedBy === undefined) return true;
    if (field.id === this.offering?.id && value === this.turnOffering()) return true;
    return isNamed(field.namedBy[value] ?? [], this.options.namingTexts ?? []);
  }

  /**
   * Whether the turn names a step at all: never to a contact who is not a
   * prospect, over an opening's own question, or once the link went out
   * (specs/055 § Some turns have no next step).
   */
  private namesStep(): boolean {
    const { config, contact, stage, options } = this;
    if (config.steps.length === 0 || options.namesStep === false || this.closed()) return false;
    const openingQueued =
      contact.openingDue === true &&
      openingFlow(config) !== undefined &&
      stagesProspect(stage, config);
    return !openingQueued && this.stageReached() < stageIndex(LINK_SENT);
  }

  /**
   * The stage as the steps count it: `stageFloor`, and `link_sent` once a
   * nudge turn has staged the link, whose stage write only follows it out.
   */
  private stageReached(): number {
    return Math.max(
      this.stageFloor(),
      ...this.stage.staged.map(action =>
        action.tool === 'send_flow' && action.followOn ? stageIndex(action.followOn.value) : -1,
      ),
    );
  }

  /**
   * Facts recorded before the turn, and the turn's own as they happen: a write
   * once staged, and a flow once ManyChat accepted it or, on a nudge turn,
   * once staged (specs/055 § A step is finished by a recorded fact).
   */
  private stepFacts(): StepFacts {
    const { stage, contact } = this;
    const flows = new Set(contact.sentFlows);
    const fields = new Set(contact.writtenFields);
    for (const action of stage.staged) {
      if (action.tool === 'send_flow') flows.add(action.id);
      if (action.tool === 'set_field') fields.add(action.id);
    }
    for (const { action, records } of stage.sent) {
      if (action.tool === 'send_flow' && records[0]?.status === 'performed') flows.add(action.id);
    }
    return {
      stage: this.stageReached(),
      offering: this.turnOffering(),
      flows,
      fields,
      proposed: contact.stepsProposed ?? new Map(),
    };
  }

  /** The step the reply proposes as things stand now, if the turn has one. */
  nextStep(): Step | undefined {
    return this.namesStep() ? nextStep(this.config, this.stepFacts()) : undefined;
  }

  /** Whether the turn could name a step and every one is finished or passed over. */
  stepsBehind(): boolean {
    return this.namesStep() && this.nextStep() === undefined;
  }

  /** Whether the steps before the payment one are behind the contact. */
  paymentStepReached(): boolean {
    return this.namesStep() && paymentStepReached(this.config, this.stepFacts());
  }

  /**
   * Runs a call and, when it changed the next step, adds the new one to its
   * result, or null when none is left (specs/055 § The model is told one step,
   * and told again when the turn finishes it).
   */
  async withNextStep(call: () => Promise<object>): Promise<object> {
    const before = this.nextStep();
    const result = await call();
    const after = this.nextStep();
    return after?.id === before?.id ? result : { ...result, nextStep: stepForModel(after) };
  }

  /**
   * The earliest stage a write may name: the last one performed for this
   * contact, or a later one already staged this turn. Parallel calls in one
   * step must not walk a lead back any more than a later turn may.
   */
  stageFloor(): number {
    const { stage, contact, funnel } = this;
    return Math.max(
      stageIndex(contact.funnelStage),
      this.linkStarting > 0 ? stageIndex(LINK_SENT) : -1,
      ...stage.staged.map(action =>
        action.tool === 'set_field' && action.id === funnel?.id ? stageIndex(action.value) : -1,
      ),
      // Writes already made this turn, a payment link's `link_sent` among
      // them (specs/029), so nothing staged after can walk the stage back.
      ...stage.sent.flatMap(sent =>
        sent.records.map(record =>
          record.tool === 'set_field' && record.id === funnel?.id && record.status === 'performed'
            ? stageIndex(record.value)
            : -1,
        ),
      ),
      // A payment link still in flight counts at the stage it is about to
      // write: a call in the same step runs while it waits (the SDK starts a
      // step's calls together), and would otherwise stage a lower write
      // that lands after `link_sent`. If the link then fails, the turn has
      // at most one step left.
      ...stage.sent.map(sent =>
        sent.pending && sent.action.tool === 'send_flow' && sent.action.followOn?.id === funnel?.id
          ? stageIndex(sent.action.followOn?.value)
          : -1,
      ),
    );
  }
}
