'use client';

import { AppShell } from '@/components/layout/app-shell';
import {
  type CopilotChunk,
  RESOURCE_META,
  type ResourceKey,
  pickScenario,
  tokenize,
} from '@/lib/copilot';
import { Badge, Button, Card, cn } from '@fundos/ui';
import {
  Bot,
  Brain,
  Check,
  FileText,
  Globe,
  Loader2,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const RESOURCE_ICONS: Record<ResourceKey, typeof Wallet> = {
  portfolio: Wallet,
  market: TrendingUp,
  confidence: Brain,
  vault: FileText,
  onchain: Globe,
  compliance: ShieldCheck,
};

const AGENTS = [
  { name: 'Investor Copilot', role: 'Orchestrates your requests', online: true },
  { name: 'Confidence Agent', role: 'Live signal scoring', online: true },
  { name: 'Matching Agent', role: 'Thesis ↔ deal matching', online: true },
  { name: 'Recommendation Agent', role: 'Portfolio guidance', online: true },
  { name: 'Market Research', role: 'Sector intelligence', online: false },
];

interface ToolStep {
  resource: ResourceKey;
  label: string;
  status: 'running' | 'done';
}

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  steps?: ToolStep[];
  streaming?: boolean;
  source?: 'live' | 'mock';
}

interface FeedEvent {
  id: string;
  tone: string;
  text: string;
  when: string;
}

const SUGGESTIONS = [
  'Analyze my fintech exposure',
  "Why did Stripe's confidence change?",
  'Find new opportunities matching my thesis',
  'Am I cleared to invest €150K?',
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2);

export default function AiCopilotPage() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Hi Valentino — I'm your FundOS Copilot. I bridge you to the agents and import data **in real time** from your connected resources. What would you like to know?",
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [transport, setTransport] = useState<'live' | 'mock' | null>(null);
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // ---- Live event feed via real SSE (EventSource), mock interval fallback ----
  useEffect(() => {
    let es: EventSource | null = null;
    let mockTimer: ReturnType<typeof setInterval> | null = null;

    const push = (tone: string, text: string) =>
      setEvents((prev) => [{ id: uid(), tone, text, when: 'now' }, ...prev].slice(0, 6));

    const startMock = () => {
      if (mockTimer) return;
      const samples = [
        ['confidence', 'Anthropic confidence +3 → 85'],
        ['settlement', 'USDC settlement confirmed on Polygon'],
        ['match', 'New Series A match: CyberVault (89/100)'],
        ['confidence', 'Mistral AI signal −2 → 72'],
      ] as const;
      push('confidence', 'Stripe confidence +5 → 88');
      mockTimer = setInterval(() => {
        const s = samples[Math.floor(Math.random() * samples.length)];
        if (s) push(s[0], s[1]);
      }, 9000);
    };

    try {
      es = new EventSource('/api/events');
      es.onmessage = (e) => {
        try {
          const ev = JSON.parse(e.data) as { tone: string; text: string };
          push(ev.tone, ev.text);
        } catch {
          // ignore malformed event
        }
      };
      es.onerror = () => {
        es?.close();
        startMock();
      };
    } catch {
      startMock();
    }

    return () => {
      es?.close();
      if (mockTimer) clearInterval(mockTimer);
    };
  }, []);

  // Apply a CopilotChunk to the in-flight assistant message.
  function makeDispatch(assistantId: string) {
    return (chunk: CopilotChunk) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          switch (chunk.type) {
            case 'tool_call':
              return {
                ...m,
                steps: [
                  ...(m.steps ?? []),
                  { resource: chunk.resource, label: chunk.label, status: 'running' as const },
                ],
              };
            case 'tool_result': {
              const steps = (m.steps ?? []).map((s, i, a) =>
                i === a.length - 1 ? { ...s, status: 'done' as const } : s,
              );
              return { ...m, steps };
            }
            case 'token':
              return { ...m, content: m.content + chunk.content };
            case 'error':
              return {
                ...m,
                content: m.content || `⚠️ ${chunk.message}`,
                streaming: false,
              };
            default:
              return m;
          }
        }),
      );
    };
  }

  // Real transport: POST /api/copilot, consume the NDJSON ReadableStream.
  async function streamFromAgent(message: string, dispatch: (c: CopilotChunk) => void) {
    let res: Response;
    try {
      res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
      });
    } catch {
      return false; // endpoint unreachable → caller runs mock
    }
    // Access rule: investor data denied to founders — terminal, no mock fallback.
    if (res.status === 403) {
      dispatch({ type: 'token', content: 'This copilot is investor-only. Founder accounts manage projects in the Studio.' });
      return true;
    }
    if (!res.ok || !res.body) return false;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        // biome-ignore lint/suspicious/noAssignInExpressions: stream line scan
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) dispatch(JSON.parse(line) as CopilotChunk);
        }
      }
    } catch {
      // mid-stream drop — keep whatever streamed so far
    }
    return true;
  }

  // Client mock — same chunk sequence, used when the endpoint is unavailable.
  async function runMock(message: string, dispatch: (c: CopilotChunk) => void) {
    const scenario = pickScenario(message);
    for (const step of scenario.steps) {
      dispatch({ type: 'tool_call', tool: step.tool, resource: step.resource, label: step.label });
      await sleep(650 + Math.random() * 400);
      dispatch({ type: 'tool_result', tool: step.tool });
    }
    await sleep(250);
    for (const token of tokenize(scenario.answer)) {
      dispatch({ type: 'token', content: token });
      await sleep(22);
    }
  }

  async function handleSend(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setInput('');

    const aId = uid();
    setMessages((prev) => [
      ...prev,
      { id: uid(), role: 'user', content: q },
      { id: aId, role: 'assistant', content: '', steps: [], streaming: true },
    ]);

    const dispatch = makeDispatch(aId);
    const live = await streamFromAgent(q, dispatch);
    if (!live) {
      setTransport('mock');
      await runMock(q, dispatch);
    } else {
      setTransport('live');
    }

    setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, streaming: false } : m)));
    setBusy(false);
  }

  return (
    <AppShell breadcrumbs={[{ label: 'AI Copilot' }]}>
      <div className="flex flex-col gap-6 animate-fade-up">
        <header className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-h1 font-display font-semibold text-text-primary">
              AI <span className="text-gradient">Copilot</span>
            </h1>
            <p className="text-body-l text-text-secondary mt-2">
              Your real-time bridge to the FundOS agents — grounded in your live resources.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {transport && (
              <Badge variant={transport === 'live' ? 'verified' : 'medium'}>
                {transport === 'live' ? 'Streaming · live' : 'Streaming · mock'}
              </Badge>
            )}
            <Badge variant="verified" className="gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-accent-success opacity-60 animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-accent-success" />
              </span>
              Agents online
            </Badge>
          </div>
        </header>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Conversation */}
          <section className="xl:col-span-8">
            <Card variant="glass" padding="none" className="flex flex-col h-[640px]">
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-6">
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="flex justify-end">
                      <div className="max-w-[80%] rounded-large rounded-tr-sm bg-gradient-primary text-white px-4 py-3 text-body-s shadow-glow-primary">
                        {m.content}
                      </div>
                    </div>
                  ) : (
                    <div key={m.id} className="flex gap-3">
                      <div className="h-9 w-9 rounded-default bg-gradient-primary-soft flex items-center justify-center shrink-0">
                        <Sparkles className="h-4 w-4 text-accent-primary" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-3">
                        {!!m.steps?.length && <ResourceTrace steps={m.steps} />}
                        {m.content && (
                          <div className="rounded-large rounded-tl-sm bg-white/70 border border-border-default/60 px-4 py-3 text-body-s text-text-primary leading-relaxed whitespace-pre-line">
                            <RichText text={m.content} />
                            {m.streaming && (
                              <span className="inline-block w-1.5 h-4 align-middle ml-0.5 bg-accent-primary/70 animate-pulse rounded-sm" />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                )}
              </div>

              {/* Composer */}
              <div className="border-t border-border-default/60 p-4 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy}
                      onClick={() => handleSend(s)}
                      className="text-caption font-medium px-3 py-1.5 rounded-full border border-border-default text-text-secondary hover:text-accent-primary hover:border-accent-primary/40 hover:bg-accent-primary-subtle transition-colors disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend(input);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask the agents anything about your investments…"
                    className="flex-1 h-12 px-4 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary transition-all"
                  />
                  <Button type="submit" size="md" disabled={busy || !input.trim()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send
                  </Button>
                </form>
              </div>
            </Card>
          </section>

          {/* Side rail: agents + resources + live feed */}
          <aside className="xl:col-span-4 space-y-6">
            <Card variant="glass" className="space-y-4">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-accent-primary" />
                <h3 className="text-body font-display font-semibold text-text-primary">Agents</h3>
              </div>
              <div className="space-y-2">
                {AGENTS.map((a) => (
                  <div key={a.name} className="flex items-center gap-3">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full shrink-0',
                        a.online ? 'bg-accent-success' : 'bg-border-strong',
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-body-s font-semibold text-text-primary truncate">{a.name}</p>
                      <p className="text-caption text-text-tertiary truncate">{a.role}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card variant="glass" className="space-y-4">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-accent-primary" />
                <h3 className="text-body font-display font-semibold text-text-primary">
                  Connected Resources
                </h3>
              </div>
              <p className="text-caption text-text-secondary -mt-2">
                Agents import from these in real time.
              </p>
              <div className="grid grid-cols-1 gap-2">
                {(Object.keys(RESOURCE_META) as ResourceKey[]).map((k) => {
                  const r = RESOURCE_META[k];
                  const Icon = RESOURCE_ICONS[k];
                  return (
                    <div
                      key={k}
                      className="flex items-center gap-3 rounded-default border border-border-default/60 bg-white/50 px-3 py-2"
                    >
                      <div className="h-8 w-8 rounded-default bg-gradient-primary-soft flex items-center justify-center shrink-0">
                        <Icon className="h-4 w-4 text-accent-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-body-s font-semibold text-text-primary truncate">
                          {r.name}
                        </p>
                        <p className="text-caption text-text-tertiary truncate">{r.desc}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-accent-success">
                        <span className="h-1.5 w-1.5 rounded-full bg-accent-success" />
                        live
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card variant="glass" className="space-y-3">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-accent-primary" />
                <h3 className="text-body font-display font-semibold text-text-primary">Live Feed</h3>
                <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-accent-secondary">
                  SSE
                </span>
              </div>
              <div className="space-y-2">
                {events.length === 0 && (
                  <p className="text-caption text-text-tertiary">Connecting to event stream…</p>
                )}
                {events.map((e) => (
                  <div key={e.id} className="flex items-start gap-2 animate-fade-up">
                    <span
                      className={cn(
                        'mt-1.5 h-1.5 w-1.5 rounded-full shrink-0',
                        e.tone === 'confidence' && 'bg-accent-primary',
                        e.tone === 'match' && 'bg-accent-secondary',
                        e.tone === 'settlement' && 'bg-accent-success',
                      )}
                    />
                    <p className="text-caption text-text-secondary flex-1">{e.text}</p>
                    <span className="text-[10px] text-text-tertiary shrink-0">{e.when}</span>
                  </div>
                ))}
              </div>
            </Card>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}

function ResourceTrace({ steps }: { steps: ToolStep[] }) {
  return (
    <div className="rounded-large border border-accent-primary/15 bg-accent-primary-subtle/50 px-3 py-2.5 space-y-1.5">
      {steps.map((s, i) => {
        const r = RESOURCE_META[s.resource];
        const Icon = RESOURCE_ICONS[s.resource];
        return (
          <div key={`${s.resource}-${i}`} className="flex items-center gap-2 text-caption">
            {s.status === 'running' ? (
              <Loader2 className="h-3.5 w-3.5 text-accent-primary animate-spin shrink-0" />
            ) : (
              <Check className="h-3.5 w-3.5 text-accent-success shrink-0" />
            )}
            <Icon className="h-3.5 w-3.5 text-text-tertiary shrink-0" />
            <span
              className={cn(
                'truncate',
                s.status === 'running' ? 'text-text-primary font-medium' : 'text-text-secondary',
              )}
            >
              {s.label}
            </span>
            <span className="ml-auto text-[10px] uppercase tracking-wide text-text-tertiary shrink-0">
              {r.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => (
        <span key={i} className="block">
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith('**') && part.endsWith('**') ? (
              <strong key={j} className="font-semibold text-text-primary">
                {part.slice(2, -2)}
              </strong>
            ) : (
              <span key={j}>{part}</span>
            ),
          )}
        </span>
      ))}
    </>
  );
}
