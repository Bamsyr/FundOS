/**
 * Shared copilot contract — used by both the streaming API route
 * (`/api/copilot`) and the client page (`/ai`, as mock fallback).
 *
 * The chunk shape mirrors `AgentStreamChunk` from
 * `@fundos/ai` (packages/ai/src/adk/runner.ts), so swapping the mock
 * for the real `streamAgent` output is a drop-in change.
 */

export const RESOURCE_META = {
  portfolio: { name: 'Portfolio', desc: 'Holdings, balances & P&L' },
  market: { name: 'Market Data', desc: 'Live sector & momentum signals' },
  confidence: { name: 'Confidence Engine', desc: 'Real-time investor signals' },
  vault: { name: 'Document Vault', desc: 'Deal rooms & filings' },
  onchain: { name: 'On-chain', desc: 'Polygon / Ethereum settlement' },
  compliance: { name: 'Compliance', desc: 'KYC & accreditation' },
} as const;

export type ResourceKey = keyof typeof RESOURCE_META;

export interface ScenarioStep {
  /** Agent tool that performs the import. */
  tool: string;
  /** Resource the tool reads from. */
  resource: ResourceKey;
  /** Human-readable activity label. */
  label: string;
}

export interface Scenario {
  steps: ScenarioStep[];
  answer: string;
}

/** Streaming chunk contract (superset of AgentStreamChunk). */
export type CopilotChunk =
  | { type: 'tool_call'; tool: string; resource: ResourceKey; label: string }
  | { type: 'tool_result'; tool: string }
  | { type: 'token'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

/**
 * Maps an investor question to the agent's tool plan + synthesized answer.
 * In production this is the agent's own reasoning; here it is a deterministic
 * stand-in so the stream is realistic with no backend.
 */
export function pickScenario(input: string): Scenario {
  const q = input.toLowerCase();

  if (/(fintech|exposure|sector|risk)/.test(q)) {
    return {
      steps: [
        { tool: 'getPortfolio', resource: 'portfolio', label: 'Importing your holdings & weights' },
        { tool: 'getMarketData', resource: 'market', label: 'Pulling live fintech momentum' },
        {
          tool: 'getConfidenceSignals',
          resource: 'confidence',
          label: 'Reading current confidence signals',
        },
      ],
      answer:
        'Your fintech exposure is **38% of the portfolio** (€242K), concentrated in Stripe and two seed positions. Live market data shows fintech momentum **+12% over 48h**, and the Confidence Engine reports your weighted signal at **84/100 (+5)**. Risk note: 3 holdings now compete for the same seed round — consider trimming overlap before the Anthropic round closes Friday.',
    };
  }

  if (/(confidence|signal|why|changed|stripe)/.test(q)) {
    return {
      steps: [
        {
          tool: 'getConfidenceSignals',
          resource: 'confidence',
          label: 'Fetching signal change history',
        },
        { tool: 'getMarketData', resource: 'market', label: 'Correlating with market events' },
        { tool: 'searchDocuments', resource: 'vault', label: 'Scanning latest deal-room updates' },
      ],
      answer:
        "Stripe's confidence moved **83 → 88 (+5)** in the last 24h. The Confidence Engine attributes it to a **new tier-1 lead investor** confirmed in the deal room, plus a **+€12M capital-band expansion**. Market data shows stable sector sentiment, so the move is driven by deal-specific signals rather than noise.",
    };
  }

  if (/(match|opportun|recommend|new|find|thesis)/.test(q)) {
    return {
      steps: [
        { tool: 'getPortfolio', resource: 'portfolio', label: 'Reading your thesis & past tickets' },
        { tool: 'getMarketData', resource: 'market', label: 'Screening live funding rounds' },
        {
          tool: 'getConfidenceSignals',
          resource: 'confidence',
          label: 'Ranking by confidence signal',
        },
      ],
      answer:
        'Found **3 live rounds** matching your thesis (AI infra + fintech, seed–Series A):\n• **NeuraMesh** — 84/100, Series A, 40% raised\n• **CyberVault** — 89/100, Series A, 62% raised\n• **GreenNode** — 79/100, Seed, 90% raised\nCyberVault best fits your average ticket and confidence threshold. Want me to prepare an AI memo?',
    };
  }

  if (/(kyc|complian|accredit|withdraw|payment|cleared|invest)/.test(q)) {
    return {
      steps: [
        {
          tool: 'getComplianceStatus',
          resource: 'compliance',
          label: 'Checking KYC & accreditation status',
        },
        { tool: 'getWalletStatus', resource: 'onchain', label: 'Verifying connected wallets' },
      ],
      answer:
        'You are **KYC-verified** and **accredited**. One item is pending: **Source of Funds** for tickets above €100K. Your SEPA and USDC (Polygon) rails are verified; MetaMask needs a signature to confirm ownership before on-chain settlement.',
    };
  }

  return {
    steps: [
      { tool: 'getPortfolio', resource: 'portfolio', label: 'Importing your portfolio context' },
      {
        tool: 'getConfidenceSignals',
        resource: 'confidence',
        label: 'Reading live confidence signals',
      },
    ],
    answer:
      "I'm connected to your portfolio, live market data, the confidence engine, your documents and on-chain wallets. Ask me about your exposure, why a signal changed, new matching opportunities, or your compliance status.",
  };
}

/** Tokenize an answer for streaming (keeps separators on the tokens). */
export function tokenize(answer: string): string[] {
  return answer.split(' ').map((w, i) => (i === 0 ? w : ` ${w}`));
}
