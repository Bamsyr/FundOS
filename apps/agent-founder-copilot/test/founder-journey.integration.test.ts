/**
 * End-to-end test of the founder journey and the investor-targeting guarantee.
 *
 * Covers the indispensable, aligned founder actions:
 *   describe → qualify → generate → present (create) → publish → match → share.
 *
 * The hard guarantee under test (the product requirement): when a founder
 * validates their project and picks investors, ONLY the chosen investors —
 * and only ids that are real investors — ever receive the project. The
 * `@fundos/database` client is mocked with an in-memory store so the test runs
 * without a live Postgres while exercising the real agent logic.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** In-memory Prisma stand-in, shared with the tests via vi.hoisted. */
const h = vi.hoisted(() => {
  const state = {
    seq: 1,
    // biome-ignore lint/suspicious/noExplicitAny: test rows
    campaigns: [] as any[],
    // biome-ignore lint/suspicious/noExplicitAny: test rows
    investors: [] as any[],
    // biome-ignore lint/suspicious/noExplicitAny: test rows
    notifications: [] as any[],
  };
  const id = (p: string) => `${p}${state.seq++}`;
  const prisma = {
    campaign: {
      // biome-ignore lint/suspicious/noExplicitAny: test
      create: async ({ data }: any) => {
        const row = {
          id: id('c'),
          status: 'DRAFT',
          keywords: [],
          raisedAmount: 0,
          targetAmount: 0,
          createdAt: new Date(),
          deletedAt: null,
          ...data,
        };
        state.campaigns.push(row);
        return row;
      },
      // biome-ignore lint/suspicious/noExplicitAny: test
      update: async ({ where, data }: any) => {
        const row = state.campaigns.find((c) => c.id === where.id);
        if (!row) throw new Error('campaign not found');
        Object.assign(row, data);
        return row;
      },
      // biome-ignore lint/suspicious/noExplicitAny: test
      findUnique: async ({ where }: any) =>
        state.campaigns.find((c) => c.id === where.id && !c.deletedAt) ?? null,
      // biome-ignore lint/suspicious/noExplicitAny: test
      findFirst: async ({ where }: any) => {
        const rows = state.campaigns.filter(
          (c) =>
            !c.deletedAt &&
            (!where?.founderId || c.founderId === where.founderId) &&
            (!where?.status || c.status === where.status),
        );
        return rows.at(-1) ?? null;
      },
      // biome-ignore lint/suspicious/noExplicitAny: test
      findMany: async ({ where }: any) =>
        state.campaigns.filter(
          (c) => !c.deletedAt && (!where?.founderId || c.founderId === where.founderId),
        ),
      // biome-ignore lint/suspicious/noExplicitAny: test
      delete: async ({ where }: any) => {
        const row = state.campaigns.find((c) => c.id === where.id);
        if (row) row.deletedAt = new Date(); // soft-delete extension behaviour
        return row;
      },
    },
    investor: {
      // biome-ignore lint/suspicious/noExplicitAny: test
      findMany: async ({ where }: any) => {
        let rows = state.investors;
        if (where?.userId?.in) rows = rows.filter((inv) => where.userId.in.includes(inv.userId));
        return rows;
      },
    },
    notification: {
      // biome-ignore lint/suspicious/noExplicitAny: test
      create: async ({ data }: any) => {
        const n = { id: id('n'), isRead: false, ...data };
        state.notifications.push(n);
        return n;
      },
    },
    // biome-ignore lint/suspicious/noExplicitAny: test
    campaignUpdate: { create: async ({ data }: any) => ({ id: id('u'), ...data }) },
    // biome-ignore lint/suspicious/noExplicitAny: test
    document: { create: async ({ data }: any) => ({ id: id('d'), ...data }) },
  };
  return { state, prisma };
});

vi.mock('@fundos/database', () => ({ prisma: h.prisma }));

import {
  type CopilotChunk,
  type PlannedAction,
  applyPlan,
  buildPlan,
  findMatchingInvestors,
} from '../src/agent/founder-copilot';

const FOUNDER = 'founder-1';

/** Seed three investors + one non-investor user, all candidates for sharing. */
function seedInvestors() {
  h.state.investors.push(
    {
      id: 'inv-a',
      userId: 'user-a',
      sectors: ['fintech', 'saas'],
      user: { id: 'user-a', firstName: 'Alice', lastName: 'Angel', email: 'a@x.io' },
    },
    {
      id: 'inv-b',
      userId: 'user-b',
      sectors: ['fintech'],
      user: { id: 'user-b', firstName: 'Bob', lastName: 'Backer', email: 'b@x.io' },
    },
    {
      id: 'inv-c',
      userId: 'user-c',
      sectors: ['climate'],
      user: { id: 'user-c', firstName: 'Carol', lastName: 'Capital', email: 'c@x.io' },
    },
  );
}

/** Seed an ACTIVE campaign owned by `founderId` (the thing being shared). */
function seedCampaign(founderId: string) {
  h.state.campaigns.push({
    id: `camp-${founderId}`,
    founderId,
    title: 'NovaPay',
    slug: `novapay-${founderId}`,
    description: 'A fintech for cross-border SMB payments.',
    status: 'ACTIVE',
    keywords: ['fintech', 'payments'],
    raisedAmount: 0,
    targetAmount: 600000,
    createdAt: new Date(),
    deletedAt: null,
  });
}

async function drain(actions: PlannedAction[], founderId?: string): Promise<CopilotChunk[]> {
  const out: CopilotChunk[] = [];
  for await (const chunk of applyPlan(actions, { founderId, pace: 0 })) out.push(chunk);
  return out;
}

beforeEach(() => {
  h.state.seq = 1;
  h.state.campaigns.length = 0;
  h.state.investors.length = 0;
  h.state.notifications.length = 0;
});
afterEach(() => vi.clearAllMocks());

describe('founder journey — plan → apply contract', () => {
  it('presents and publishes a project, streaming an ordered chunk contract', async () => {
    const plan = await buildPlan(
      'Present my project "NovaPay": a fintech for cross-border SMB payments at Seed raising 600000. Publish it.',
      { founderId: FOUNDER },
    );
    const tools = plan.actions.map((a) => a.tool);
    expect(tools).toContain('createProject');
    expect(tools).toContain('publishProject');

    const chunks = await drain(plan.actions, FOUNDER);
    const types = chunks.map((c) => c.type);
    expect(types).toContain('tool_call');
    expect(types).toContain('tool_result');
    expect(types.at(-1)).toBe('done');
    expect(types).not.toContain('error');

    // Every tool_call has a matching tool_result.
    const calls = chunks.filter((c) => c.type === 'tool_call');
    const results = chunks.filter((c) => c.type === 'tool_result');
    expect(results.length).toBe(calls.length);

    // The project really landed as ACTIVE for this founder.
    const campaign = h.state.campaigns.at(-1);
    expect(campaign?.founderId).toBe(FOUNDER);
    expect(campaign?.status).toBe('ACTIVE');
    expect(campaign?.title).toBe('NovaPay');
    expect(campaign?.keywords?.length).toBeGreaterThan(0);
  });

  it('makes sharing a first-class planned action from a free-form prompt', async () => {
    const plan = await buildPlan('Share my project with investors', { founderId: FOUNDER });
    const share = plan.actions.find((a) => a.tool === 'shareWithInvestors');
    expect(share).toBeTruthy();
    expect(share?.editable).toContain('investorUserIds');
  });
});

describe('investor matching', () => {
  it('returns only investors whose sectors overlap the project', async () => {
    seedInvestors();
    const { ok, investors } = await findMatchingInvestors({ sectors: ['fintech'] });
    expect(ok).toBe(true);
    const ids = investors.map((i) => i.userId).sort();
    expect(ids).toEqual(['user-a', 'user-b']); // not Carol (climate)
    for (const inv of investors) expect(inv.matched).toContain('fintech');
  });
});

describe('share — only the chosen investors receive the profile', () => {
  /** Helper: build the share action exactly as the Studio injects it. */
  const shareAction = (investorUserIds: string[]): PlannedAction => ({
    id: 'share',
    tool: 'shareWithInvestors',
    resource: 'share',
    label: 'Share with investors',
    summary: '',
    fields: { investorUserIds },
    editable: ['investorUserIds'],
  });

  it('notifies ONLY the two chosen investors — not the third, not a non-investor', async () => {
    seedInvestors();
    // The founder owns an ACTIVE campaign.
    seedCampaign(FOUNDER);

    // Founder validates and chooses 2 of the 3 investors, plus (defensively) a
    // bogus non-investor user id that must never receive the profile.
    const chosen = ['user-a', 'user-b', 'not-an-investor'];
    const chunks = await drain([shareAction(chosen)], FOUNDER);
    expect(chunks.at(-1)?.type).toBe('done');

    const notified = h.state.notifications.map((n) => n.userId).sort();
    expect(notified).toEqual(['user-a', 'user-b']);
    // Carol (not chosen) and the bogus id received nothing.
    expect(notified).not.toContain('user-c');
    expect(notified).not.toContain('not-an-investor');

    // The profile pointer (founderId) rides along for the investor to open it.
    expect(h.state.notifications[0]?.metadata?.founderId).toBe(FOUNDER);
    expect(h.state.notifications[0]?.metadata?.kind).toBe('project_shared');
  });

  it('refuses to share a campaign the founder does not own', async () => {
    seedInvestors();
    seedCampaign('other-founder');
    // applyPlan resolves the founder's OWN latest campaign; with none owned,
    // there is no campaign to share → the tool reports an error, nobody notified.
    const chunks = await drain([shareAction(['user-a'])], FOUNDER);
    expect(chunks.some((c) => c.type === 'error')).toBe(false); // surfaced as a token line, not a stream error
    expect(h.state.notifications).toHaveLength(0);
  });

  it('is idempotent on duplicate ids (one notification per investor)', async () => {
    seedInvestors();
    seedCampaign(FOUNDER);
    await drain([shareAction(['user-a', 'user-a', 'user-a'])], FOUNDER);
    expect(h.state.notifications).toHaveLength(1);
    expect(h.state.notifications[0]?.userId).toBe('user-a');
  });
});
