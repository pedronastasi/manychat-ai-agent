import { describe, it, expect, afterEach } from 'vitest';
import type { AgentTools } from '../../src/agent/tools/define.ts';
import { definePlugin, defineReadTool } from '../../src/index.ts';
import { loadPlugins, PluginError } from '../../src/plugins/loader.ts';
import { Plugins } from '../../src/plugins/plugins.ts';
import type { HostLogger } from '../../src/plugins/plugins.ts';
import { PluginReads } from '../../src/plugins/reads.ts';
import type { AnyReadTool } from '../../src/plugins/api.ts';
import { MAX_READS_PER_TURN, ReadBudget } from '../../src/agent/contact.ts';
import { ActionStage, buildTools } from '../../src/agent/tools.ts';
import { NO_TOOLS } from '../../src/contracts/config.ts';
import { readPluginSource, tenantProject } from '../helpers/plugins.ts';
import { execute } from '../helpers/tools.ts';

/**
 * specs/054-a-read-about-nothing-of-the-contact-runs-on-every-turn.md §
 * Verification. Every plugin, tool and value here is invented (C1).
 */

let cleanup: (() => void)[] = [];
afterEach(() => {
  for (const remove of cleanup) remove();
  cleanup = [];
});

function project(...args: Parameters<typeof tenantProject>) {
  const made = tenantProject(...args);
  cleanup.push(made.remove);
  return made;
}

const logger: HostLogger = { info: () => {}, warn: () => {}, error: () => {} };

const SUBSCRIBER = '5550000000054';

/** A read tool kept in memory, recording what each call was given. */
function readingTool(name: string, contact?: boolean) {
  const calls: Record<string, unknown>[] = [];
  const tool: AnyReadTool = {
    name,
    description: 'An invented public lookup.',
    parameters: { query: { type: 'query', maxLength: 80 } },
    result: { found: { type: 'boolean' } },
    ...(contact === undefined ? {} : { contact }),
    read: call => {
      calls.push(call as unknown as Record<string, unknown>);
      return { found: true };
    },
  };
  return { tool, calls };
}

function turn(tools: AnyReadTool[], readsContact: boolean, budget = new ReadBudget()) {
  const plugins = new Plugins(
    tools.map(tool => ({ plugin: 'example-pages', tool })),
    ['example-pages'],
  );
  const reads = new PluginReads({ subscriberId: SUBSCRIBER, readsContact, logger, budget });
  const built = buildTools(NO_TOOLS, new ActionStage(), undefined, undefined, {
    plugins,
    pluginReads: reads,
  });
  return { tools: built ?? {}, reads };
}

async function call(tools: AgentTools, name: string, input: unknown): Promise<unknown> {
  const declared = tools[name]!;
  const parsed = (declared.schema as { parse: (value: unknown) => unknown }).parse(input);
  return execute(declared, parsed);
}

describe('a read tool declares contact, and only as a boolean (specs/054 V1)', () => {
  it('loads a read tool with contact: false', async () => {
    const { configDir } = project(['agent-plugin-example-pages'], {
      'agent-plugin-example-pages': readPluginSource(
        {},
        { parameters: "{ query: { type: 'query', maxLength: 80 } }", extra: 'contact: false,' },
      ),
    });
    const plugins = await loadPlugins(configDir);
    expect(plugins.hasContactFreeReadTools).toBe(true);
  });

  it('stops startup on a contact that is not a boolean', async () => {
    const { configDir } = project(['agent-plugin-example-pages'], {
      'agent-plugin-example-pages': readPluginSource({}, { extra: "contact: 'no'," }),
    });
    await expect(loadPlugins(configDir)).rejects.toThrow(PluginError);
    await expect(loadPlugins(configDir)).rejects.toThrow(/contact must be true or false/);
  });

  it('stops startup on a write tool that declares contact', async () => {
    const { configDir } = project(['agent-plugin-example-writes'], {
      'agent-plugin-example-writes': `export default {
  name: 'invented', apiVersion: 2,
  tools: [{ name: 'invented_tool', description: 'An invented tool.', parameters: {}, contact: false, perform() {} }],
};
`,
    });
    await expect(loadPlugins(configDir)).rejects.toThrow(/contact is declared only by a read tool/);
  });
});

describe('a contact-free read is offered on a turn that does not read history (specs/054 V2)', () => {
  it('offers and performs only the contact-free tool when the turn may not read the contact', async () => {
    const free = readingTool('page_lookup', false);
    const bound = readingTool('order_lookup');
    const { tools, reads } = turn([free.tool, bound.tool], false);
    expect(Object.keys(tools)).toEqual(['page_lookup']);
    expect(await call(tools, 'page_lookup', { query: 'invented page' })).toEqual({
      fields: { found: true },
    });
    expect(free.calls).toHaveLength(1);
    // Never offered, so never performed, even if a call reached it.
    expect(await reads.read({ plugin: 'example-pages', tool: bound.tool }, { query: 'x' })).toEqual(
      { available: false },
    );
    expect(bound.calls).toHaveLength(0);
  });

  it('offers both on a turn that reads history', () => {
    const { tools } = turn(
      [readingTool('page_lookup', false).tool, readingTool('order_lookup').tool],
      true,
    );
    expect(Object.keys(tools).sort()).toEqual(['order_lookup', 'page_lookup']);
  });
});

describe('a contact-free read is never given the subscriber (specs/054 V3)', () => {
  it('receives the parameters, the logger and the signal, and no subscriberId key', async () => {
    const free = readingTool('page_lookup', false);
    await call(turn([free.tool], true).tools, 'page_lookup', { query: 'invented page' });
    expect(Object.keys(free.calls[0]!).sort()).toEqual(['logger', 'params', 'signal']);
    expect(JSON.stringify(free.calls[0]!.params)).not.toContain(SUBSCRIBER);
  });

  it('still gives the subscriber to a read tool that does not declare it', async () => {
    const bound = readingTool('order_lookup');
    await call(turn([bound.tool], true).tools, 'order_lookup', { query: 'invented order' });
    expect(bound.calls[0]!.subscriberId).toBe(SUBSCRIBER);
  });
});

describe('a contact-free read spends the shared budget (specs/054 V4)', () => {
  it('makes no call past the turn’s reads', async () => {
    const free = readingTool('page_lookup', false);
    const { tools } = turn([free.tool], false);
    for (let index = 0; index <= MAX_READS_PER_TURN; index++) {
      await call(tools, 'page_lookup', { query: `invented page ${index}` });
    }
    expect(free.calls).toHaveLength(MAX_READS_PER_TURN);
  });
});

describe('defineReadTool types read from contact (specs/054 V5)', () => {
  it('gives read no subscriberId with contact: false, and the subscriber otherwise', () => {
    defineReadTool({
      name: 'page_lookup',
      description: 'An invented public lookup.',
      parameters: { query: { type: 'query', maxLength: 80 } },
      result: { found: { type: 'boolean' } },
      contact: false,
      read: call => {
        // @ts-expect-error a contact-free read has no subscriber to read.
        void call.subscriberId;
        const query: string = call.params.query;
        return { found: query.length > 0 };
      },
    });
    defineReadTool({
      name: 'order_lookup',
      description: 'An invented contact lookup.',
      parameters: { query: { type: 'query', maxLength: 80 } },
      result: { found: { type: 'boolean' } },
      read: call => {
        const subscriber: string = call.subscriberId;
        return { found: subscriber.length > 0 };
      },
    });
  });
  it('lets definePlugin take a contact-free read tool beside one that reads the contact', () => {
    const plugin = definePlugin({
      name: 'example-pages',
      apiVersion: 2,
      tools: [
        defineReadTool({
          name: 'page_lookup',
          description: 'An invented public lookup.',
          parameters: { query: { type: 'query', maxLength: 80 } },
          result: { found: { type: 'boolean' } },
          contact: false,
          read: () => ({ found: true }),
        }),
        defineReadTool({
          name: 'order_lookup',
          description: 'An invented contact lookup.',
          parameters: { query: { type: 'query', maxLength: 80 } },
          result: { found: { type: 'boolean' } },
          read: () => ({ found: true }),
        }),
      ],
    });
    expect(plugin.tools).toHaveLength(2);
  });
});
