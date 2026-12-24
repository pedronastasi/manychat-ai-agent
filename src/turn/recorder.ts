import type { AgentResult } from '../agent/runner.ts';
import type { ActionStage } from '../agent/tools.ts';
import type {
  ActionRecord,
  AgentReply,
  EscalationReason,
  StagedAction,
  TurnOutcome,
} from '../contracts/agent.ts';
import type { BudgetGuard } from '../conversation/budget.ts';
import type { ConversationStore, TurnUsage } from '../conversation/store.ts';
import type { NudgeStore } from '../nudge/store.ts';
import type { PluginReads } from '../plugins/reads.ts';
import type { TurnTrace } from '../observability/tracing.ts';
import type { TurnLogger } from './logger.ts';

export interface TurnRecorderDeps {
  store: ConversationStore;
  budget: BudgetGuard;
  nudges: NudgeStore;
}

/** The turn whose agent reply is recorded. */
export interface RecordedTurn {
  conversationId: string;
  tenantId: string;
  /** Only a bound turn may change the contact's own state (specs/019). */
  bound: boolean;
  logger: TurnLogger;
  /** What the model stages this turn, read when its reply is recorded (specs/012). */
  stage: ActionStage;
  /** The turn's plugin reads. Absent when no read tool is offered (specs/039). */
  pluginReads?: PluginReads | undefined;
  /** The turn's trace, told how the turn ended once it is recorded (specs/052). */
  trace?: TurnTrace | undefined;
  /** The setup in force when the turn started (specs/059). */
  setupId?: string | undefined;
}

/**
 * Writes how a turn ended: its agent reply row, with usage, spend, what was
 * staged and what was read, and the escalation it made. One per turn; the
 * inline and the deferred path record through the same one, so the two cannot
 * drift apart (ADR-0024).
 */
export class TurnRecorder {
  private readonly deps: TurnRecorderDeps;
  private readonly turn: RecordedTurn;

  constructor(deps: TurnRecorderDeps, turn: RecordedTurn) {
    this.deps = deps;
    this.turn = turn;
  }

  /**
   * An unbound request must not change the contact's own state. Any
   * escalation cancels a waiting nudge, though: it can only err toward
   * sending nothing (specs/025).
   */
  async escalated(): Promise<void> {
    const { conversationId, bound } = this.turn;
    await this.deps.nudges.cancel(conversationId, 'escalated');
    if (bound) await this.deps.store.markEscalated(conversationId);
  }

  /**
   * Records a reply decided without the model: the scripted opening, a
   * precheck's handoff, a media fallback. Its own outcome is kept even when
   * it lands after the deadline: `deferred` describes a slow model, and a
   * fallback recorded as one could not be counted as a fallback.
   */
  async decided(reply: AgentReply, outcome: TurnOutcome): Promise<void> {
    await this.deps.store.recordAgentReply(
      this.turn.conversationId,
      reply.messages.join('\n'),
      outcome,
      {
        bound: this.turn.bound,
        setupId: this.turn.setupId,
        escalationReason: reply.escalation_reason,
      },
    );
    if (reply.escalate) await this.escalated();
  }

  /**
   * Staged actions are performed only when the final reply, after the
   * guardrails, does not escalate. Every other ending lands here (specs/012
   * § Guardrails run before any action is performed), except the
   * `onEscalation` notes in `kept` (specs/024).
   */
  discard(kept: readonly StagedAction[] = []): ActionRecord[] | undefined {
    const { stage, logger } = this.turn;
    const discarded = stage.staged.length - kept.length;
    if (discarded > 0) logger.info({ discarded }, 'staged actions discarded');
    return stage.staged.length + stage.dropped.length + stage.sent.length > 0
      ? stage.records('discarded', kept)
      : undefined;
  }

  /**
   * Records a model call that failed, with what it had staged, as `error`.
   * `message` is what the contact was actually given, and `escalationReason`
   * why it handed them off, absent when it was a holding line.
   */
  async failed(
    message: string,
    actions: ActionRecord[] | undefined,
    escalationReason: EscalationReason | null = null,
  ): Promise<void> {
    await this.deps.store.recordAgentReply(this.turn.conversationId, message, 'error', {
      bound: this.turn.bound,
      actions,
      reads: this.reads(),
      setupId: this.turn.setupId,
      escalationReason,
    });
    this.turn.trace?.outcome('error');
  }

  /**
   * What a settled turn performs once its text is delivered: everything
   * staged when it did not escalate, and on an escalation the model or the
   * confidence threshold made, the notes that outlive it (specs/024 § A
   * handoff summary survives the escalation it describes).
   */
  performable(result: AgentResult): readonly StagedAction[] {
    const { stage } = this.turn;
    return result.reply.escalate
      ? stage.survivors(result.escalatedBy === 'model' || result.escalatedBy === 'confidence')
      : stage.staged;
  }

  /**
   * Persists a model reply's usage, spend and what was staged, and the
   * escalation it made. Returns the agent turn's id.
   */
  async settle(result: AgentResult, outcome: TurnOutcome): Promise<string> {
    const turnId = await this.recordReply(result, outcome);
    await this.spend(result);
    if (result.reply.escalate) await this.escalated();
    return turnId;
  }

  /**
   * Writes a model reply's row, with its usage, what was staged and what was
   * read, and nothing else: no spend and no escalation. Returns its id.
   */
  async recordReply(result: AgentResult, outcome: TurnOutcome): Promise<string> {
    const turnId = await this.deps.store.recordAgentReply(
      this.turn.conversationId,
      result.reply.messages.join('\n'),
      outcome,
      {
        bound: this.turn.bound,
        usage: usageOf(result),
        actions: this.actionsOf(result, outcome),
        reads: this.reads(),
        step: proposedStep(result, outcome),
        setupId: this.turn.setupId,
        escalationReason: result.reply.escalation_reason,
      },
    );
    // One per turn whose model ran, in the background (specs/052 § How the
    // turn ended is feedback added after the graph returns).
    this.turn.trace?.outcome(outcome);
    return turnId;
  }

  /** Counts a model call's tokens and cost against the tenant's daily cap. */
  async spend(result: AgentResult, now?: Date): Promise<void> {
    const tokens = (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0);
    await this.deps.budget.recordSpend(this.turn.tenantId, tokens, result.usage.costUsd, now);
  }

  /**
   * A nudge the model declined by escalating. The contact asked nothing, so
   * this is not a handoff: nothing is marked escalated, and everything staged
   * is dropped, notes included (specs/025 § A nudge is recorded like a turn).
   */
  async declined(result: AgentResult): Promise<void> {
    const { conversationId, bound, stage } = this.turn;
    await this.deps.store.recordAgentReply(
      conversationId,
      result.reply.messages.join('\n'),
      'nudge_skipped',
      {
        bound,
        usage: usageOf(result),
        actions: result.toolsOffered ? stage.records('discarded') : null,
        reads: this.reads(),
        // No reason: the model escalated to decline, and handed nobody off.
        setupId: this.turn.setupId,
      },
    );
    this.turn.trace?.outcome('nudge_skipped');
  }

  /**
   * Null when no tool was offered, so it reads apart from "offered, none
   * chosen" (specs/012 § Every staged action is recorded on its turn). A flow
   * the server sent is recorded even when the model was offered no tool: the
   * opening may be a tenant's only flow (specs/032).
   */
  private actionsOf(result: AgentResult, outcome: TurnOutcome): ActionRecord[] | null {
    const { stage } = this.turn;
    if (!result.toolsOffered && stage.sent.length === 0) return null;
    if (outcome === 'superseded') return this.discard() ?? [];
    if (result.reply.escalate) return this.discard(this.performable(result)) ?? [];
    return stage.records('staged');
  }

  /**
   * Every row an agent turn writes carries its reads, an errored one too:
   * null only when no read tool was offered (specs/039 § The turn records
   * that a read happened, never what it returned).
   */
  private reads() {
    const { pluginReads } = this.turn;
    return pluginReads ? [...pluginReads.records] : null;
  }
}

/**
 * The step the reply put to the contact: the one the turn ended on, when the
 * reply did not escalate and carried a closing question. A superseded reply
 * never reached them, so it proposed nothing (specs/055 § A step proposed
 * twice is passed over).
 */
function proposedStep({ reply, step }: AgentResult, outcome: TurnOutcome): string | null {
  if (outcome === 'superseded' || reply.escalate || reply.closing_question === null) return null;
  return step ?? null;
}

/** What a model reply cost and which playbook wrote it, as its row records it. */
function usageOf(result: AgentResult): TurnUsage {
  return {
    model: result.model,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    cacheReadTokens: result.usage.cacheReadTokens,
    costUsd: result.usage.costUsd,
    latencyMs: result.latencyMs,
    playbookVersion: result.playbookVersion,
  };
}
