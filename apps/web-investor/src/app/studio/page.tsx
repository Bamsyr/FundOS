'use client';

import { Badge, Button, Card, cn } from '@fundos/ui';
import { ArrowRight, Check, Loader2, Lock, Send, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

/* ---- shapes mirrored from the founder agent ---- */
interface Completeness {
  blocks: Record<string, number>;
  overall: number;
  ready: boolean;
}
interface Question {
  path: string;
  block: string;
  question: string;
}
interface InvestorSummary {
  problem: string;
  solution: string;
  market: string;
  traction: string;
  team: string;
  ask: string;
}
interface Deliverables {
  founderSheet: string;
  projectSheet: string;
  shortDescription: string;
  longDescription: string;
  keywords: { business: string[]; investor: string[] };
  elevatorPitch30: string;
  speech60_90: string;
  investorSummary: InvestorSummary;
}
interface Readiness {
  ready: boolean;
  score: number;
  missingBlocks: string[];
  warnings: string[];
  estimatedFields: string[];
}
interface PlannedAction {
  id: string;
  tool: string;
  resource: string;
  label: string;
  summary: string;
  // biome-ignore lint/suspicious/noExplicitAny: editable fields
  fields: Record<string, any>;
  editable: string[];
  destructive?: boolean;
}
interface MatchedInvestor {
  investorId: string;
  userId: string;
  name: string;
  sectors: string[];
  matched: string[];
}
// biome-ignore lint/suspicious/noExplicitAny: dossier blob
type Dossier = any;

const BLOCK_LABEL: Record<string, string> = {
  founder: 'Founder',
  project: 'Project',
  problemSolution: 'Problem & Solution',
  market: 'Market',
  business: 'Business',
  investment: 'Investment',
};
const FIELD_LABEL: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  targetAmount: 'Target (€)',
  stage: 'Stage',
  keywords: 'Keywords (shown to investors)',
  content: 'Pitch content',
};

export default function StudioPage() {
  const [step, setStep] = useState(1);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [completeness, setCompleteness] = useState<Completeness | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [deliverables, setDeliverables] = useState<Deliverables | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [actions, setActions] = useState<PlannedAction[]>([]);
  const [applying, setApplying] = useState(false);
  const [log, setLog] = useState('');
  const [matches, setMatches] = useState<MatchedInvestor[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sharing, setSharing] = useState(false);
  const [shareResult, setShareResult] = useState('');

  async function qualify(body: object): Promise<boolean> {
    const res = await fetch('/api/founder/qualify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) return false;
    const d = await res.json();
    setDossier(d.dossier);
    setCompleteness(d.completeness);
    setQuestions(d.questions);
    return true;
  }

  async function onQualify() {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    const ok = await qualify({ message: prompt });
    setBusy(false);
    if (ok) setStep(2);
  }

  async function onRefine() {
    setBusy(true);
    await qualify({ dossier, answers });
    setAnswers({});
    setBusy(false);
  }

  async function onGenerate() {
    setBusy(true);
    // fold any pending answers into the dossier first
    await qualify({ dossier, answers });
    const res = await fetch('/api/founder/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dossier: { ...dossier, ...foldAnswers(dossier, answers) } }),
    });
    setBusy(false);
    if (!res.ok) return;
    const g = await res.json();
    setDeliverables(g.deliverables);
    setReadiness(g.readiness);
    if (g.completeness) setCompleteness(g.completeness);
    setActions(g.actions ?? []);
    setAnswers({});
    setStep(3);
  }

  async function apply() {
    if (!actions.length || applying) return;
    setApplying(true);
    setLog('');
    try {
      const res = await fetch('/api/founder/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ actions }),
      });
      if (!res.ok || !res.body) {
        setLog('⚠️ Apply failed (founder agent running & signed in?).');
      } else {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        let text = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          // biome-ignore lint/suspicious/noAssignInExpressions: stream scan
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const c = JSON.parse(line);
            if (c.type === 'token') {
              text += c.content;
              setLog(text);
            } else if (c.type === 'error') {
              text += `\n⚠️ ${c.message}`;
              setLog(text);
            }
          }
        }
      }
    } catch {
      setLog('⚠️ Network error.');
    }
    setApplying(false);
    // After publishing, propose sector-matched investors to share with.
    await loadMatches();
  }

  async function loadMatches() {
    try {
      const res = await fetch('/api/founder/match', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: MatchedInvestor[] = data.investors ?? [];
      setMatches(list);
      setSelected(new Set(list.map((m) => m.userId))); // pre-select all
    } catch {
      /* ignore */
    }
  }

  async function shareNow() {
    const ids = [...selected];
    if (!ids.length || sharing) return;
    setSharing(true);
    setShareResult('');
    try {
      const res = await fetch('/api/founder/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          actions: [
            {
              id: 'share',
              tool: 'shareWithInvestors',
              resource: 'share',
              label: 'Share with investors',
              summary: '',
              fields: { investorUserIds: ids },
              editable: [],
            },
          ],
        }),
      });
      let text = '';
      if (res.ok && res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          // biome-ignore lint/suspicious/noAssignInExpressions: stream scan
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const c = JSON.parse(line);
            if (c.type === 'token') text += c.content;
          }
        }
      } else {
        text = '⚠️ Share failed.';
      }
      setShareResult(text);
      setMatches(null); // collapse panel after sharing
    } catch {
      setShareResult('⚠️ Network error.');
    }
    setSharing(false);
  }

  return (
    <main className="min-h-screen px-6 py-8 max-w-[1080px] mx-auto animate-fade-up">
      <header className="mb-6">
        <h1 className="text-h1 font-display font-semibold text-text-primary">
          Founder <span className="text-gradient">Studio</span>
        </h1>
        <p className="text-body-l text-text-secondary mt-2">
          A qualification & dossier agent: it collects a reliable core, fills the gaps with you,
          then generates investor-ready deliverables —{' '}
          <strong>you review & confirm everything</strong>.
        </p>
        <Stepper step={step} />
      </header>

      {/* STEP 1 — intake */}
      {step === 1 && (
        <Card variant="glass" className="space-y-3">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder="Describe yourself and your project freely — e.g. I'm Maya, CEO of NovaPay, a fintech at Seed. We help cross-border SMB merchants who face slow, costly payments with a real-time API and instant FX. Raising €600k."
            className="w-full px-4 py-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary resize-none"
          />
          <div className="flex justify-end">
            <Button size="md" onClick={onQualify} disabled={busy || !prompt.trim()}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Qualify
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 2 — completeness + questions */}
      {step === 2 && completeness && (
        <div className="space-y-6">
          <Card variant="glass" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-h3 font-display font-semibold text-text-primary">Completeness</h2>
              <Badge variant={completeness.ready ? 'verified' : 'medium'}>
                {Math.round(completeness.overall * 100)}%{' '}
                {completeness.ready ? '· investor-ready' : ''}
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
              {Object.entries(completeness.blocks).map(([b, score]) => (
                <div key={b} className="flex items-center gap-3">
                  <span className="text-caption text-text-secondary w-36 shrink-0">
                    {BLOCK_LABEL[b] ?? b}
                  </span>
                  <div className="track h-1.5 flex-1">
                    <div className="track-fill" style={{ width: `${Math.round(score * 100)}%` }} />
                  </div>
                  <span className="text-caption text-text-tertiary numeric w-10 text-right">
                    {Math.round(score * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card variant="glass" className="space-y-4">
            <h2 className="text-h3 font-display font-semibold text-text-primary">
              {questions.length ? `Fill the gaps (${questions.length})` : 'No critical gaps 🎉'}
            </h2>
            <div className="grid grid-cols-1 gap-3">
              {questions.map((q) => (
                <label key={q.path} className="flex flex-col gap-1">
                  <span className="text-caption font-semibold text-text-secondary">
                    <Badge variant="outline" className="mr-2">
                      {BLOCK_LABEL[q.block] ?? q.block}
                    </Badge>
                    {q.question}
                  </span>
                  <input
                    value={answers[q.path] ?? ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q.path]: e.target.value }))}
                    className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
                  />
                </label>
              ))}
            </div>
            <div className="flex items-center gap-3">
              {questions.length > 0 && (
                <Button variant="secondary" size="md" onClick={onRefine} disabled={busy}>
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Save answers
                </Button>
              )}
              <Button size="md" onClick={onGenerate} disabled={busy}>
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                Generate dossier
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* STEP 3 — deliverables + export */}
      {step === 3 && deliverables && (
        <div className="space-y-6">
          {completeness && (
            <Card variant="glass" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-h3 font-display font-semibold text-text-primary">Progress</h2>
                <Badge variant={completeness.ready ? 'verified' : 'medium'}>
                  {Math.round(completeness.overall * 100)}% complete
                  {completeness.ready ? ' · investor-ready' : ''}
                </Badge>
              </div>
              <div className="track h-2">
                <div
                  className="track-fill"
                  style={{ width: `${Math.round(completeness.overall * 100)}%` }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {Object.entries(completeness.blocks).map(([b, score]) => (
                  <div key={b} className="flex items-center gap-3">
                    <span className="text-caption text-text-secondary w-36 shrink-0">
                      {BLOCK_LABEL[b] ?? b}
                    </span>
                    <div className="track h-1.5 flex-1">
                      <div
                        className="track-fill"
                        style={{ width: `${Math.round(score * 100)}%` }}
                      />
                    </div>
                    <span className="text-caption text-text-tertiary numeric w-10 text-right">
                      {Math.round(score * 100)}%
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-caption text-text-tertiary">
                You can publish now or{' '}
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-accent-primary hover:underline"
                >
                  go back to the questions
                </button>{' '}
                to raise your score.
              </p>
            </Card>
          )}

          {readiness && (
            <Card variant="glass" className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-h3 font-display font-semibold text-text-primary">
                  Investor readiness
                </h2>
                <Badge variant={readiness.ready ? 'verified' : 'medium'}>
                  {Math.round(readiness.score * 100)}%{' '}
                  {readiness.ready ? '· ready' : '· needs work'}
                </Badge>
              </div>
              {readiness.warnings.length > 0 && (
                <ul className="text-caption text-text-secondary list-disc pl-5 space-y-0.5">
                  {readiness.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              {readiness.estimatedFields.length > 0 && (
                <p className="text-caption text-text-tertiary">
                  To validate (agent-estimated): {readiness.estimatedFields.join(', ')}
                </p>
              )}
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Deliverable
              title="Short description"
              body={deliverables.shortDescription}
              meta={`${deliverables.shortDescription.length} chars`}
            />
            <Deliverable title="Elevator pitch (30s)" body={deliverables.elevatorPitch30} />
            <Deliverable title="Long description" body={deliverables.longDescription} />
            <Deliverable title="Oral speech (60–90s)" body={deliverables.speech60_90} />
          </div>

          <Card variant="glass" className="space-y-3">
            <h3 className="text-body font-display font-semibold text-text-primary">
              Investor summary
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Object.entries(deliverables.investorSummary).map(([k, val]) => (
                <div
                  key={k}
                  className="rounded-default border border-border-default/60 bg-white/50 px-3 py-2"
                >
                  <p className="text-[10px] uppercase tracking-wider text-text-tertiary">{k}</p>
                  <p className="text-body-s text-text-primary mt-0.5">{val}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <KwList title="Business keywords" items={deliverables.keywords.business} />
              <KwList title="Investor keywords" items={deliverables.keywords.investor} />
            </div>
          </Card>

          {/* Export = reviewable apply actions */}
          <Card variant="glass" className="space-y-4">
            <h3 className="text-body font-display font-semibold text-text-primary">
              Export to your founder account & investor space
            </h3>
            <p className="text-caption text-text-secondary -mt-2">
              Review & edit before saving — the{' '}
              <strong>keywords here are exactly what investors will see</strong>.
            </p>
            {actions.map((a) => (
              <div
                key={a.id}
                className="rounded-large border border-border-default/60 bg-white/50 p-4 space-y-3"
              >
                <p className="font-semibold text-text-primary">{a.label}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {a.editable.map((key) => (
                    <Field
                      key={key}
                      label={FIELD_LABEL[key] ?? key}
                      fieldKey={key}
                      value={a.fields[key]}
                      full={key === 'description' || key === 'content' || key === 'keywords'}
                      onChange={(val) =>
                        setActions((prev) =>
                          prev.map((x) =>
                            x.id === a.id ? { ...x, fields: { ...x.fields, [key]: val } } : x,
                          ),
                        )
                      }
                    />
                  ))}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-3">
              <Button size="md" onClick={apply} disabled={applying}>
                {applying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Confirm & publish
              </Button>
              <Button variant="ghost" size="md" onClick={() => setStep(2)} disabled={applying}>
                Back to questions
              </Button>
            </div>
            {(applying || log) && (
              <div className="rounded-default bg-white/60 border border-border-default/60 p-3 text-body-s text-text-primary whitespace-pre-line">
                {log || 'Publishing…'}
              </div>
            )}
          </Card>

          {/* Share with sector-matched investors (after publish) */}
          {matches && (
            <Card variant="glass" className="space-y-3 border-gradient">
              <div className="flex items-center gap-2">
                <Send className="h-4 w-4 text-accent-primary" />
                <h3 className="text-body font-display font-semibold text-text-primary">
                  Share directly with matching investors
                </h3>
              </div>
              {matches.length === 0 ? (
                <p className="text-caption text-text-secondary">
                  No investors match this project's sector yet. Publish & sign in as a founder
                  first, or broaden your keywords.
                </p>
              ) : (
                <>
                  <p className="text-caption text-text-secondary -mt-1">
                    These investors operate in your project's sector(s). Selected investors get an
                    instant in-app notification with your project.
                  </p>
                  <div className="space-y-2">
                    {matches.map((m) => (
                      <label
                        key={m.userId}
                        className="flex items-center gap-3 rounded-default border border-border-default/60 bg-white/50 px-3 py-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selected.has(m.userId)}
                          onChange={() =>
                            setSelected((s) => {
                              const n = new Set(s);
                              n.has(m.userId) ? n.delete(m.userId) : n.add(m.userId);
                              return n;
                            })
                          }
                          className="accent-[--color-accent-primary]"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-body-s font-semibold text-text-primary">{m.name}</p>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {m.sectors.map((s) => (
                              <span
                                key={s}
                                className={cn(
                                  'text-[10px] px-2 py-0.5 rounded-full',
                                  m.matched.includes(s.toLowerCase())
                                    ? 'bg-accent-primary-subtle text-accent-primary font-semibold'
                                    : 'bg-surface-muted text-text-tertiary',
                                )}
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-3">
                    <Button size="md" onClick={shareNow} disabled={sharing || selected.size === 0}>
                      {sharing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Share with {selected.size} investor{selected.size === 1 ? '' : 's'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => setMatches(null)}
                      disabled={sharing}
                    >
                      Skip
                    </Button>
                  </div>
                </>
              )}
            </Card>
          )}
          {shareResult && (
            <Card variant="glass" className="text-body-s text-text-primary whitespace-pre-line">
              {shareResult}
            </Card>
          )}
        </div>
      )}

      <Card variant="glass" className="mt-6 flex items-start gap-3">
        <Lock className="h-4 w-4 text-accent-primary mt-0.5 shrink-0" />
        <p className="text-caption text-text-secondary leading-relaxed">
          The agent separates what you <strong>stated</strong>, what it <strong>estimated</strong>,
          and what's
          <strong> to validate</strong> — no unproven claims. You confirm before anything is saved.
          Published projects & your founder profile are visible to investors; as a founder you have
          no access to investor data.
        </p>
      </Card>
    </main>
  );
}

function Stepper({ step }: { step: number }) {
  const labels = ['Describe', 'Qualify & fill gaps', 'Review & publish'];
  return (
    <div className="flex items-center gap-2 mt-4">
      {labels.map((l, i) => (
        <div key={l} className="flex items-center gap-2">
          <span
            className={cn(
              'h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold',
              i + 1 <= step
                ? 'bg-gradient-primary text-white'
                : 'bg-surface-muted text-text-tertiary',
            )}
          >
            {i + 1}
          </span>
          <span
            className={cn(
              'text-caption',
              i + 1 === step ? 'text-text-primary font-semibold' : 'text-text-tertiary',
            )}
          >
            {l}
          </span>
          {i < labels.length - 1 && <span className="w-6 h-px bg-border-default" />}
        </div>
      ))}
    </div>
  );
}

function Deliverable({ title, body, meta }: { title: string; body: string; meta?: string }) {
  return (
    <Card variant="glass" className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h3 className="text-body font-display font-semibold text-text-primary">{title}</h3>
        {meta && <span className="text-[10px] text-text-tertiary">{meta}</span>}
      </div>
      <p className="text-body-s text-text-secondary whitespace-pre-line leading-relaxed">{body}</p>
    </Card>
  );
}

function KwList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-text-tertiary mb-1">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((k) => (
          <span
            key={k}
            className="text-caption px-2 py-0.5 rounded-full bg-accent-secondary-subtle text-accent-secondary"
          >
            {k}
          </span>
        ))}
      </div>
    </div>
  );
}

function Field({
  label,
  fieldKey,
  value,
  full,
  onChange,
}: {
  label: string;
  fieldKey: string;
  // biome-ignore lint/suspicious/noExplicitAny: editable value
  value: any;
  full?: boolean;
  onChange: (v: unknown) => void;
}) {
  if (fieldKey === 'keywords')
    return (
      <KeywordEditor label={label} value={Array.isArray(value) ? value : []} onChange={onChange} />
    );
  const isLong = fieldKey === 'description' || fieldKey === 'content';
  const isNum = fieldKey === 'targetAmount';
  return (
    <div className={cn('flex flex-col gap-1', full && 'sm:col-span-2')}>
      <span className="text-caption font-semibold text-text-secondary">{label}</span>
      {isLong ? (
        <textarea
          value={value ?? ''}
          rows={4}
          onChange={(e) => onChange(e.target.value)}
          className="px-3 py-2 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 resize-none"
        />
      ) : (
        <input
          type={isNum ? 'number' : 'text'}
          value={value ?? ''}
          onChange={(e) => onChange(isNum ? Number(e.target.value) : e.target.value)}
          className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
        />
      )}
    </div>
  );
}

function KeywordEditor({
  label,
  value,
  onChange,
}: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim().toLowerCase();
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft('');
  };
  return (
    <label className="flex flex-col gap-1 sm:col-span-2">
      <span className="text-caption font-semibold text-text-secondary">{label}</span>
      <div className="flex flex-wrap gap-1.5 p-2 rounded-default border border-border-default bg-white/70 min-h-10">
        {value.map((k) => (
          <span
            key={k}
            className="inline-flex items-center gap-1 text-caption px-2 py-0.5 rounded-full bg-accent-secondary-subtle text-accent-secondary"
          >
            {k}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== k))}
              className="hover:text-accent-danger"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder="add…"
          className="flex-1 min-w-[100px] bg-transparent text-body-s focus:outline-none"
        />
      </div>
    </label>
  );
}

/** Locally fold answers into the dossier so /generate sees them immediately. */
// biome-ignore lint/suspicious/noExplicitAny: dossier blob
function foldAnswers(dossier: any, answers: Record<string, string>): any {
  if (!dossier) return {};
  const next = structuredClone(dossier);
  for (const [path, val] of Object.entries(answers)) {
    const [b, f] = path.split('.');
    if (b && f && next[b] && val.trim()) {
      next[b][f] = val.trim();
      next.provenance = next.provenance ?? {};
      next.provenance[path] = 'stated';
    }
  }
  return next;
}
