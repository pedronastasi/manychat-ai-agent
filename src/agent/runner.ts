import { AIMessage, HumanMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import type { ActionRecord, AgentReply } from '../contracts/agent.ts';
import type { TenantConfig } from '../config/loader.ts';
import { NO_TOOLS, offersTools, type Tools } from '../contracts/config.ts';
import type { MediaImage } from '../media/port.ts';
import {
  actionsNote,
  buildSystemPrompt,
  offeringNotice,
  fenceUserText,
  funnelNotice,
  mediaNotice,
  intentNotice,
  nextStepNotice,
  nudgeNotice,
  stagedNotice,
} from './prompt.ts';
import {
  applyGuardrails,
  carriesLink,
  carriesWorkingNotes,
  escalationReply,
} from './guardrails.ts';
import type { EscalationCause, GuardedReply } from './guardrails.ts';
import type { ContactReads } from './contact.ts';
import type { PluginReads } from '../plugins/reads.ts';
import type { FlowSends } from './flows.ts';
import { estimateCostUsd } from './registry.ts';
import {
  ActionStage,
  buildTools,
  describeAction,
  offeringField,
  funnelField,
  intentField,
  openingFlow,
  PAYMENT_NOTES,
  recordReplyLink,
  sendChosenLink,
  sendHeld,
  settleClaims,
  silentPaymentLink,
  stepForModel,
  stagesProspect,
  NO_CONTACT_ACTIONS,
  ToolTurn,
} from './tools.ts';
import type { BuildToolsOptions, ContactActions, RefusalLogger } from './tools.ts';
import type { Plugins } from '../plugins/plugins.ts';
import { renderPlaybook } from '../learning/playbook.ts';
import type { ActivePlaybook } from '../learning/playbook.ts';
import type { Callbacks } from '@langchain/core/callbacks/manager';
import type { TurnTrace } from '../observability/tracing.ts';
import type { ChatModelHandle } from './registry.ts';

export interface AgentUsage {
  inputTokens: number | undefined;
  outputTokens: number | undefined;
  cacheReadTokens: number | undefined;
  costUsd: number;
}

type CallUsage = Omit<AgentUsage, 'costUsd'>;

/** Two calls' tokens: a count either call left unknown stays counted from the other. */
function addUsage(left: CallUsage, right: CallUsage): CallUsage {
  const add = (first: number | undefined, second: number | undefined) =>
    first === undefined && second === undefined ? undefined : (first ?? 0) + (second ?? 0);
  return {
    inputTokens: add(left.inputTokens, right.inputTokens),
    outputTokens: add(left.outputTokens, right.outputTokens),
    cacheReadTokens: add(left.cacheReadTokens, right.cacheReadTokens),
  };
}

export interface AgentResult {
  reply: AgentReply;
  usage: AgentUsage;
  interventions: string[];
  /**
   * The error name when the call failed and `reply` is the fail-closed
   * fallback, absent when the model actually answered.
   *
   * Without it a failed call is indistinguishable from a model that chose to
   * escalate: both carry `escalate: true` and the same tenant message, so the
   * turn was recorded as `escalated_model` and the only clue left was that
   * usage came back undefined.
   */
  modelError?: string;
  latencyMs: number;
  /**
   * The `provider:model` spec that produced this turn. Recorded per turn
   * because the active model is a runtime string (ADR-0002) — without it,
   * spend cannot be attributed after a model switch.
   */
  model: string;
  /**
   * Whether any tool was offered, so the turn can record "no tools" (null)
   * apart from "tools offered, none chosen" (specs/012). What was staged is
   * on the `ActionStage` the caller passed in. Absent means none were.
   */
  toolsOffered?: boolean;
  /**
   * What made `reply` an escalation, when it is one: the model, the
   * confidence threshold, or a failure. Decides whether an `onEscalation`
   * note is still written (specs/024).
   */
  escalatedBy?: EscalationCause | undefined;
  /**
   * The playbook version the prompt was built with, null when none was
   * active (specs/031). Recorded on the turn.
   */
  playbookVersion?: string | null;
  /**
   * The step of the sale the turn ended on, null when it had none (specs/055).
   * Absent when the tenant declares no steps, and when the call failed.
   */
  step?: string | null;
}

/** What the contact sent when it was not typed, as the model receives it (specs/020). */
export interface TurnMedia {
  kind: 'audio' | 'image' | 'video';
  /** A photo, or still frames from a video. Sent this turn only, never kept. */
  images: MediaImage[];
  /** Whether `text` is a transcript of what the contact said. */
  transcript: boolean;
}

/** A turn of history. An agent turn carries what the server did on it (specs/012). */
export interface HistoryTurn {
  role: 'user' | 'agent';
  text: string;
  actions?: ActionRecord[] | null | undefined;
}

export interface AgentTurnInput {
  /** The contact's message, or a transcript of it. Empty for an image alone. */
  text: string;
  history: HistoryTurn[];
  signal?: AbortSignal | undefined;
  media?: TurnMedia | undefined;
  /**
   * Where the tools record what they stage. Owned by the caller, so it still
   * knows what was staged when the call is aborted and never returns.
   */
  stage?: ActionStage | undefined;
  /**
   * What was already done for this contact: the flows sent and the stage of
   * the sale (specs/023). Absent, the contact is treated as new.
   */
  contact?: ContactActions | undefined;
  /**
   * The turn's reads of its own contact. Absent, `get_contact` is not offered:
   * a turn without the contact's token never reads their record (specs/024).
   */
  reads?: ContactReads | undefined;
  /**
   * The turn's plugin reads, sharing the budget of `reads`. Absent, no plugin
   * read tool is offered (specs/039).
   */
  pluginReads?: PluginReads | undefined;
  /**
   * Sends a flow when the model calls it, so the reply follows it (specs/029).
   * Absent, flows are staged and sent after the reply, as every write is.
   */
  flows?: FlowSends | undefined;
  /** Sends the opening before the turn's first flow, on the prospect turn (specs/034). */
  beforeFlow?: (() => Promise<void>) | undefined;
  /**
   * Set on a nudge turn: no contact wrote, and the model decides whether to
   * follow up on silence since this time (specs/025). `text` is then unused.
   */
  nudge?: { since: Date } | undefined;
  /**
   * False on a plugin channel's turn: `tools.json`'s tools write to ManyChat,
   * so neither they nor their prompt lines are offered there. Plugin tools
   * still are (specs/038).
   */
  builtInTools?: boolean | undefined;
  /**
   * The Meta channel the turn is on, so its tools offer and send only that
   * channel's flows (specs/049). Absent, the runner's `defaultChannel`.
   */
  channel?: string | undefined;
  /** False on an unbound turn while tokens are enforced: no step is named (specs/055). */
  namesStep?: boolean | undefined;
  /** Where a refused tool call is logged (specs/012, 060); absent, it is not. */
  logger?: RefusalLogger | undefined;
  /** The turn's trace, when tracing is on: its root run holds every model call (specs/052). */
  trace?: TurnTrace | undefined;
}

/**
 * An earlier turn as the model reads it. An agent turn is followed by the
 * server's note of what it performed, written from the `actions` column and
 * never from the model's own text. Outside the fence: it is the system's
 * account, not the contact's (C4).
 */
function historyMessage(turn: HistoryTurn): BaseMessage {
  if (turn.role === 'user') return new HumanMessage(fenceUserText(turn.text));
  const note = actionsNote(turn.actions);
  if (note === null) return new AIMessage(turn.text);
  return new AIMessage({
    content: [
      { type: 'text', text: turn.text },
      { type: 'text', text: note },
    ],
  });
}

/**
 * The texts that may name a field's value: every message of the contact's the
 * model was given, and the agent's last turn before the latest of them, which
 * is what "yes" answers (specs/060). A nudge turn has no message, so an agent
 * turn the contact has not answered proves nothing there.
 */
function namingTexts(text: string, history: HistoryTurn[], nudge: boolean): string[] {
  const said = history.filter(turn => turn.role === 'user').map(turn => turn.text);
  const end = nudge ? history.findLastIndex(turn => turn.role === 'user') : history.length;
  const answered = history.slice(0, Math.max(end, 0)).findLast(turn => turn.role === 'agent');
  return [...said, ...(nudge ? [] : [text]), ...(answered ? [answered.text] : [])];
}

/**
 * The turn's own message. A media turn adds a note saying what the model
 * received, and the images as bytes: never a URL, which some providers would
 * fetch themselves and all would keep in their logs. A tenant with a funnel
 * adds a note of the contact's stage (specs/023), and one with an offering
 * field a note of their offering (specs/028).
 */
function currentMessage(
  text: string,
  media: TurnMedia | undefined,
  contactNotices: string[],
): BaseMessage {
  if (!media && contactNotices.length === 0) return new HumanMessage(fenceUserText(text));
  const notices = [
    ...contactNotices,
    ...(media
      ? [
          mediaNotice({
            kind: media.kind,
            frames: media.images.length,
            transcript: media.transcript,
          }),
        ]
      : []),
  ];
  return new HumanMessage({
    content: [
      ...notices.map(notice => ({ type: 'text' as const, text: notice })),
      // Inline bytes as a data URL, never a link a provider would fetch.
      ...(media?.images ?? []).map(image => ({
        type: 'image_url' as const,
        image_url: {
          url: `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`,
        },
      })),
      ...(text.length > 0 ? [{ type: 'text' as const, text: fenceUserText(text) }] : []),
    ],
  });
}

/**
 * A nudge turn's message: the server's trigger note, after the funnel and
 * offering notes if there are any. All of it is the system's, so none of it is
 * fenced (C4).
 */
function nudgeMessage(since: Date, contactNotices: string[]): BaseMessage {
  return new HumanMessage({
    content: [...contactNotices, nudgeNotice(since)].map(text => ({
      type: 'text' as const,
      text,
    })),
  });
}

/**
 * The port every caller depends on: a single step when the tenant configures
 * no tools, and a loop of at most four when it does (ADR-0010, ADR-0016).
 * `LangGraphRunner` implements it with LangChain.js and LangGraph.js
 * (specs/050).
 */
export interface AgentRunner {
  run(input: AgentTurnInput): Promise<AgentResult>;
}

export interface RunnerOptions {
  /** The chat model the registry builds (`resolveChatModel`), or a test fake. */
  model: ChatModelHandle;
  modelSpec: string;
  /**
   * Read per turn rather than captured, so a SIGHUP reload reaches the prompt.
   * Passing the values directly froze the persona and catalog for the life of
   * the process: `rules` reloaded because turn.ts re-reads them, but the system
   * prompt did not, so prompt edits silently needed a restart (specs/003).
   */
  config: () => TenantConfig;
  maxOutputTokens: number;
  temperature: number;
  /** Reasoning models only; omitted from the request when unset. */
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high' | undefined;
  /** The tenant's plugin tools, loaded once at boot (specs/036). */
  plugins?: Plugins | undefined;
  /**
   * The active playbook version, read per turn and never waited on: its
   * source refreshes on a timer (specs/031).
   */
  playbook?: { current(): ActivePlaybook | undefined } | undefined;
  /** `CHANNEL`: the Meta channel a string `flowNs` names (specs/049). WhatsApp when absent. */
  defaultChannel?: string | undefined;
}

/**
 * A turn as the runner sends it: the system prompt, messages and tools, and
 * the note the reply step sees. Built once per turn by `PromptedRunner`
 * (specs/050 § The runner changes no behaviour a spec here fixes).
 */
export interface PreparedTurn {
  config: TenantConfig;
  /** `staticPrefix` and the catalog, as one system prompt. */
  system: string;
  /** LangChain.js messages, built as the model receives them (specs/053). */
  messages: BaseMessage[];
  /** Absent when the turn offers no tools: one model call. */
  tools: ReturnType<typeof buildTools> | undefined;
  /** The reply step's note of what was staged, read when that step starts. */
  replyNotice(
    /** Says the next step even when the turn did not change it (specs/061). */
    alwaysStep?: boolean,
  ): BaseMessage;
  signal: AbortSignal | undefined;
  /** The turn's root run, which every model call joins (specs/052). Absent untraced. */
  callbacks?: Callbacks | undefined;
}

/** Why a reply is written again: it held working notes (specs/001), or did not show a stage (specs/061). */
export type RewriteReason =
  { kind: 'working_notes' } | { kind: 'stage_not_shown'; stages: readonly string[] };

/** What a runner's model call produced: the reply before guardrails, and its tokens. */
export interface Generated {
  output: unknown;
  usage: Omit<AgentUsage, 'costUsd'>;
}

/**
 * Everything around the model call: the prompt, the tools, the guardrails and
 * the fail-closed handoff. A runner supplies only `generate` (specs/050).
 */
export abstract class PromptedRunner<
  TOptions extends Omit<RunnerOptions, 'model'> = RunnerOptions,
> implements AgentRunner {
  protected readonly opts: TOptions;
  /** One per kind of turn: with `tools.json`'s tools, and without them (specs/038). */
  private readonly cached = new Map<
    boolean,
    {
      config: TenantConfig;
      /** The version the source held when this was built, rendered or not. */
      loadedPlaybook: string | undefined;
      playbook: ActivePlaybook | undefined;
      staticPrefix: string;
      catalogBlock: string;
      withTools: boolean;
      /** The tools the turn is offered: `tools.json`'s, or none. */
      tools: Tools;
    }
  >();

  constructor(opts: TOptions) {
    this.opts = opts;
  }

  /**
   * The system prompt a turn is generated under, overrides and catalogue
   * included: what the eval judge reads a criterion against (specs/016 § A
   * criterion is read against the tenant's effective policy).
   */
  systemPrompt(builtInTools = true): string {
    const { staticPrefix, catalogBlock } = this.current(builtInTools);
    return `${staticPrefix}\n\n${catalogBlock}`;
  }

  /** Calls the model, looping over tools when the turn offers them. Throws on any failure. */
  protected abstract generate(turn: PreparedTurn): Promise<Generated>;

  /**
   * Writes the reply again with no tools offered: what the turn did stands,
   * and only the words are redone (specs/001 § Working notes never reach the
   * contact, specs/061). Throws on any failure.
   */
  protected abstract rewrite(turn: PreparedTurn, reason: RewriteReason): Promise<Generated>;

  /**
   * Rebuilds only when ConfigStore swaps in a new object, so the prefix stays
   * byte-identical between reloads and remains cacheable (see prompt.ts). A
   * failed reload keeps the previous object, so it correctly rebuilds nothing.
   * An activated playbook version rebuilds it once, not on every turn.
   */
  private current(builtInTools: boolean) {
    const config = this.opts.config();
    const playbook = this.opts.playbook?.current();
    const cached = this.cached.get(builtInTools);
    if (cached?.config === config && cached.loadedPlaybook === playbook?.id) return cached;
    const tools = builtInTools ? (config.tools ?? NO_TOOLS) : NO_TOOLS;
    // The staged-tool lines follow write tools only: a read is not staged
    // (specs/039 § The prompt changes only when a plugin adds a read tool).
    const pluginTools = this.opts.plugins?.hasWriteTools ?? false;
    const pluginReadTools = this.opts.plugins?.hasReadTools ?? false;
    const withTools = offersTools(tools) || pluginTools || pluginReadTools;
    const prompt = buildSystemPrompt(config.persona, config.catalog, config.rules, tools, {
      pluginTools,
      pluginReadTools,
      // The same resolved snapshot for live, follow-up and eval turns (specs/044).
      overrides: config.promptOverrides,
    });
    // After the catalog and before the cache breakpoint, so a version is
    // cached with the rest of the prefix (specs/031). Without `learning`
    // the prefix is what it was before that spec.
    const rendered = config.rules.learning ? renderPlaybook(playbook) : undefined;
    const built = {
      config,
      loadedPlaybook: playbook?.id,
      playbook: rendered ? playbook : undefined,
      withTools,
      tools,
      staticPrefix: prompt.staticPrefix,
      catalogBlock: rendered ? `${prompt.catalogBlock}\n\n${rendered}` : prompt.catalogBlock,
    };
    this.cached.set(builtInTools, built);
    return built;
  }

  async run({
    text,
    history,
    signal,
    media,
    stage = new ActionStage(),
    contact,
    reads,
    pluginReads,
    flows,
    beforeFlow,
    nudge,
    builtInTools = true,
    channel,
    namesStep,
    logger,
    trace,
  }: AgentTurnInput): Promise<AgentResult> {
    const started = Date.now();
    // Resolved once per turn: a reload landing mid-turn must not produce a
    // reply built from one config and guarded by another.
    const {
      config,
      playbook,
      staticPrefix,
      catalogBlock,
      withTools,
      tools: tenantTools,
    } = this.current(builtInTools);
    const playbookVersion = playbook?.id ?? null;
    const earlierReplies = history.filter(turn => turn.role === 'agent').map(turn => turn.text);
    const toolOptions: BuildToolsOptions = {
      nudgeTurn: nudge !== undefined,
      flows,
      beforeFlow,
      plugins: this.opts.plugins,
      pluginReads,
      channel,
      defaultChannel: this.opts.defaultChannel,
      namesStep,
      namingTexts: namingTexts(text, history, nudge !== undefined),
      logger,
      proof: { catalog: config.catalog, earlier: earlierReplies },
      // Read from the resolved config, so a reload cannot split a turn.
      payment: config.rules.paymentMessage && {
        catalog: config.catalog,
        template: config.rules.paymentMessage,
      },
    };
    const tools = withTools
      ? buildTools(tenantTools, stage, contact, reads, toolOptions)
      : undefined;
    // Read from the same stage the tools write to, so it answers for the turn
    // as it stands whenever it is asked (specs/055).
    const sale = new ToolTurn(tenantTools, stage, contact ?? NO_CONTACT_ACTIONS, toolOptions);
    const startStep = sale.nextStep();
    // The opening is no longer known before the loop runs: the prospect write
    // that queues it says so, and the reply step is told below (specs/034).
    const opening = contact?.openingDue ? openingFlow(tenantTools) : undefined;
    const contactNotices = [
      ...(intentField(tenantTools) ? [intentNotice(contact?.intent, contact?.advertOffering)] : []),
      ...(funnelField(tenantTools) ? [funnelNotice(contact?.funnelStage)] : []),
      ...(offeringField(tenantTools)
        ? [offeringNotice(contact?.offering, contact?.offeringChangedFrom)]
        : []),
      ...(startStep || sale.stepsBehind() ? [nextStepNotice(stepForModel(startStep))] : []),
    ];

    const messages: BaseMessage[] = [
      ...history.map(historyMessage),
      nudge
        ? nudgeMessage(nudge.since, contactNotices)
        : currentMessage(text, media, contactNotices),
    ];

    const turn: PreparedTurn = {
      config,
      system: `${staticPrefix}\n\n${catalogBlock}`,
      messages,
      tools,
      replyNotice: (alwaysStep = false) => {
        const step = sale.nextStep();
        const unchanged = alwaysStep ? !step && !sale.stepsBehind() : step?.id === startStep?.id;
        // Worked out here, last, from everything the turn staged. The payment
        // message takes the place of the next step (specs/057).
        const payment = sale.paymentOutlook();
        const serverWrites = payment === 'choice' || payment === 'built';
        return new HumanMessage(
          stagedNotice(
            stage,
            reads?.latest,
            opening && stagesProspect(stage, tenantTools) ? opening : undefined,
            pluginReads?.latest,
            tenantTools.flows,
            serverWrites || unchanged ? undefined : stepForModel(step),
            serverWrites ? PAYMENT_NOTES[payment] : undefined,
          ),
        );
      },
      signal,
      // One root run for the whole turn, rewrite included (specs/052 § One
      // traced turn is one root run). Opened before the first model call.
      callbacks: await trace?.open(tools ? Object.keys(tools) : []),
    };

    let failure: unknown;
    try {
      const result = await this.answer(turn, {
        started,
        config,
        playbookVersion,
        tools,
        tenantTools,
        earlierReplies,
        stage,
        contact,
        sale,
      });
      return tenantTools.steps.length > 0 && result.modelError === undefined
        ? { ...result, step: sale.nextStep()?.id ?? null }
        : result;
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      void trace?.close(failure);
    }
  }

  /** The turn's model calls and guardrails, from the prepared turn on. */
  private async answer(
    turn: PreparedTurn,
    {
      started,
      config,
      playbookVersion,
      tools,
      tenantTools,
      earlierReplies,
      stage,
      contact,
      sale,
    }: {
      started: number;
      config: TenantConfig;
      playbookVersion: string | null;
      tools: PreparedTurn['tools'];
      tenantTools: Tools;
      earlierReplies: string[];
      stage: ActionStage;
      contact: ContactActions | undefined;
      sale: ToolTurn;
    },
  ): Promise<AgentResult> {
    const { signal } = turn;
    let output: unknown;
    let usage: Omit<AgentUsage, 'costUsd'>;
    try {
      ({ output, usage } = await this.generate(turn));
    } catch (error) {
      // A reply that does not match the output schema throws, so this is the
      // common failure, not an exotic one. An abort (race deadline) is rethrown so the caller can tell "too slow"
      // apart from "model misbehaved"; everything else fails closed to a human
      // (Constitution C6).
      if (error instanceof Error && error.name === 'AbortError') throw error;
      if (signal?.aborted) throw error;
      const name = error instanceof Error ? error.name : 'unknown';
      return {
        reply: escalationReply('low_confidence', config.rules.messages.escalation),
        interventions: [`model_error: ${name}`],
        modelError: name,
        escalatedBy: 'error',
        // The scripted handoff, which no prompt produced (specs/031).
        playbookVersion: null,
        latencyMs: Date.now() - started,
        model: this.opts.modelSpec,
        toolsOffered: tools !== undefined,
        usage: {
          inputTokens: undefined,
          outputTokens: undefined,
          cacheReadTokens: undefined,
          costUsd: 0,
        },
      };
    }

    // Working notes in the reply are not cut out: the draft they sit in was
    // written while the model was still deciding, so the rest of it cannot be
    // trusted either. One rewrite, then a person (specs/001, C6).
    const notes: string[] = [];
    const hasNotes = (draft: unknown) =>
      carriesWorkingNotes(draft, config.rules.workingNoteMarkers, {
        replyLanguages: config.rules.replyLanguages,
        offeringNames: config.catalog.offerings.map(({ name }) => name),
      });
    if (hasNotes(output)) {
      notes.push('working_notes_detected');
      let rewritten: Generated | undefined;
      try {
        rewritten = await this.rewrite(turn, { kind: 'working_notes' });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') throw error;
        if (signal?.aborted) throw error;
      }
      if (rewritten) usage = addUsage(usage, rewritten.usage);
      if (!rewritten || hasNotes(rewritten.output)) {
        return {
          reply: escalationReply('low_confidence', config.rules.messages.escalation),
          interventions: [...notes, 'working_notes_handed_off'],
          escalatedBy: 'leak',
          playbookVersion,
          latencyMs: Date.now() - started,
          model: this.opts.modelSpec,
          toolsOffered: tools !== undefined,
          usage: { ...usage, costUsd: estimateCostUsd(this.opts.modelSpec, usage) },
        };
      }
      output = rewritten.output;
      notes.push('working_notes_rewritten');
    }

    // Before the reply is guarded for good, since a flow staged here decides
    // what it says, and only for a reply that is not a handoff (specs/057).
    if (sale.options.payment && !applyGuardrails(output, config.rules).reply.escalate) {
      sendChosenLink(sale);
    }
    const guard = (draft: unknown) =>
      this.guard(draft, { config, tenantTools, earlierReplies, stage, contact, sale });
    let guarded = guard(output);
    if (notes.length > 0)
      guarded = { ...guarded, interventions: [...notes, ...guarded.interventions] };
    // The other half: the link is in the reply and nothing recorded it. Read
    // from the reply that would be delivered, after every guardrail, whichever
    // offering's link it is (specs/056).
    const recordLink = ({ escalate, messages }: AgentReply) => {
      const carries = config.catalog.offerings.some(({ url }) => url && carriesLink(messages, url));
      if (!escalate && carries) recordReplyLink(sale);
    };
    recordLink(guarded.reply);

    // A stage the model recorded is kept only if the reply, or an earlier one,
    // shows it. An escalation settles nothing: its actions are discarded
    // (specs/061).
    if (!guarded.reply.escalate && stage.claims.length > 0) {
      const logged = new Set<object>();
      const logDropped = (claims: ReturnType<typeof settleClaims>['dropped']) => {
        for (const { action } of claims) {
          if (logged.has(action)) continue;
          logged.add(action);
          // The id and the stage only, never the chat's words (C5).
          sale.options.logger?.info({ field: action.id, stage: action.value }, 'stage not shown');
        }
      };
      const { dropped, misled } = settleClaims(sale, guarded.reply.messages);
      logDropped(dropped);
      if (dropped.length > 0) {
        guarded = { ...guarded, interventions: [...guarded.interventions, 'stage_not_shown'] };
      }
      // Written again once, and never on a turn already rewritten or paying.
      if (misled && notes.length === 0 && !sale.paymentLinkOut()) {
        let rewritten: Generated | undefined;
        try {
          const stages = dropped.map(({ action }) => describeAction(action));
          rewritten = await this.rewrite(turn, { kind: 'stage_not_shown', stages });
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') throw error;
          if (signal?.aborted) throw error;
        }
        if (rewritten) usage = addUsage(usage, rewritten.usage);
        // The first reply passed every check, so nothing wrong with the second
        // hands off: it is only not used (specs/061 § A rewrite that fails is
        // not a handoff).
        const second =
          rewritten && !hasNotes(rewritten.output) ? guard(rewritten.output) : undefined;
        if (second && !second.reply.escalate) {
          // All of them: what only the discarded draft showed was never said.
          logDropped(settleClaims(sale, second.reply.messages).dropped);
          recordLink(second.reply);
          guarded = {
            ...second,
            interventions: ['stage_not_shown', 'stage_reply_rewritten', ...second.interventions],
          };
        }
      }
      await sendHeld(sale);
    }

    return {
      reply: guarded.reply,
      interventions: guarded.interventions,
      escalatedBy: guarded.escalatedBy,
      playbookVersion,
      latencyMs: Date.now() - started,
      model: this.opts.modelSpec,
      toolsOffered: tools !== undefined,
      usage: { ...usage, costUsd: estimateCostUsd(this.opts.modelSpec, usage) },
    };
  }

  /** The reply that would be delivered, after every guardrail. */
  private guard(
    output: unknown,
    {
      config,
      tenantTools,
      earlierReplies,
      stage,
      contact,
      sale,
    }: {
      config: TenantConfig;
      tenantTools: Tools;
      earlierReplies: string[];
      stage: ActionStage;
      contact: ContactActions | undefined;
      sale: ToolTurn;
    },
  ): GuardedReply {
    const setup = sale.options.payment;
    const paymentLink = silentPaymentLink(tenantTools, config.catalog, stage, contact);
    const built = sale.paymentMessage();
    const guarded = applyGuardrails(output, config.rules, earlierReplies, {
      paymentLink: paymentLink ?? undefined,
      payment: setup && built ? { built, setup } : undefined,
    });
    // Sent, with no link to put in the reply: the loader's checks leave only a
    // contact with no offering recorded. A reply without the link would leave
    // them at link_sent with no way to pay, so a person finishes the turn
    // (specs/023 § A silent payment flow leaves the link to the reply, C6).
    if (paymentLink === null && !guarded.reply.escalate) {
      return {
        reply: escalationReply('low_confidence', config.rules.messages.escalation),
        interventions: [...guarded.interventions, 'payment_link_unknown'],
        escalatedBy: 'error',
      };
    }
    return guarded;
  }
}
