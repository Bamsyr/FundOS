'use client';

import { Badge, Button, Card, cn } from '@fundos/ui';
import { AlertTriangle, Loader2, Send, Sparkles, Wand2, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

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
  readonly?: boolean;
}

const FIELD_LABEL: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  targetAmount: 'Target (€)',
  stage: 'Stage',
  keywords: 'Keywords (shown to investors)',
  content: 'Pitch content',
  email: 'Email',
  firstName: 'First name',
  lastName: 'Last name',
  companyName: 'Company',
  url: 'URL',
};

const EXAMPLES = [
  'Present my project "NovaPay" in fintech at Seed, raising €500k: a real-time cross-border payments API for SMB merchants.',
  'Publish my latest project and post an update to attract investors.',
  'Edit my project description and re-tag its keywords.',
  'Share my project with matching investors.',
  'List my projects with their status and funding.',
];

/** Read an NDJSON CopilotChunk stream: onToken for tokens, onSession when a
 *  founder account was just created (carries the JWT for auto sign-in). */
async function readStream(
  res: Response,
  onToken: (t: string) => void,
  onSession?: (s: { token: string }) => void,
): Promise<void> {
  if (!res.body) return;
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
      try {
        const c = JSON.parse(line);
        if (c.type === 'token') onToken(c.content);
        else if (c.type === 'session' && c.token) onSession?.(c);
        else if (c.type === 'error') onToken(`\n⚠️ ${c.message}`);
      } catch {
        /* ignore malformed line */
      }
    }
  }
}

export default function CopilotPage() {
  const [prompt, setPrompt] = useState('');
  const [planning, setPlanning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [actions, setActions] = useState<PlannedAction[]>([]);
  const [note, setNote] = useState('');
  const [log, setLog] = useState('');
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSignedIn(!!d?.authenticated && d.user?.role === 'founder'))
      .catch(() => setSignedIn(false));
  }, []);

  async function onPlan() {
    if (!prompt.trim() || planning) return;
    setPlanning(true);
    setActions([]);
    setNote('');
    setLog('');
    try {
      const res = await fetch('/api/founder/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: prompt }),
      });
      const data = await res.json();
      setActions(data.actions ?? []);
      if (data.note) setNote(data.note);
      if (!data.actions?.length && !data.note) setNote('No actions proposed — try rephrasing.');
    } catch {
      setNote('⚠️ Could not reach the founder agent.');
    }
    setPlanning(false);
  }

  async function onApply() {
    if (!actions.length || applying) return;
    setApplying(true);
    setLog('');
    let text = '';
    let sessionToken = '';
    try {
      const res = await fetch('/api/founder/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ actions }),
      });
      if (!res.ok) {
        setLog('⚠️ Apply failed — is the founder agent running on port 8090?');
      } else {
        await readStream(
          res,
          (t) => {
            text += t;
            setLog(text);
          },
          (s) => {
            sessionToken = s.token;
          },
        );
      }
    } catch {
      setLog('⚠️ Network error.');
    }
    setApplying(false);

    // Account just created → sign the founder in (set the session cookie) and
    // send them to their projects, no manual step.
    if (sessionToken) {
      try {
        await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: sessionToken }),
        });
      } catch {
        /* non-fatal: they can still sign in manually */
      }
    }
    const madeProject = actions.some((a) =>
      ['createProject', 'publishProject', 'editProject'].includes(a.tool),
    );
    if (sessionToken || madeProject) {
      setLog(`${text}\n\n➡️ Signing you in and opening your projects…`);
      setTimeout(() => {
        window.location.href = '/projects';
      }, 1500);
    }
  }

  async function onOneShot() {
    if (!prompt.trim() || applying || planning) return;
    setApplying(true);
    setActions([]);
    setNote('');
    setLog('');
    let text = '';
    try {
      const res = await fetch('/api/founder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: prompt }),
      });
      await readStream(res, (t) => {
        text += t;
        setLog(text);
      });
    } catch {
      setLog('⚠️ Network error.');
    }
    setApplying(false);
  }

  return (
    <main className="px-6 py-8 max-w-[1080px] mx-auto animate-fade-up space-y-6">
      <header>
        <h1 className="text-h1 font-display font-semibold text-text-primary">
          Founder <span className="text-gradient">Copilot</span>
        </h1>
        <p className="text-body-l text-text-secondary mt-2">
          Tell the agent what you want — create a project, publish it, post updates, tag keywords,
          or share with matching investors. It proposes the actions;{' '}
          <strong>you review & confirm</strong> before anything is saved.
        </p>
      </header>

      {signedIn === false && (
        <Card variant="glass" className="flex items-start gap-3 border-gradient">
          <AlertTriangle className="h-4 w-4 text-accent-primary mt-0.5 shrink-0" />
          <p className="text-caption text-text-secondary">
            You're not signed in as a founder. Write actions (create/publish/share) need an account
            so they attach to the right founder.{' '}
            <Link href="/signup" className="text-accent-primary font-semibold hover:underline">
              Create one
            </Link>{' '}
            or{' '}
            <Link href="/login" className="text-accent-primary font-semibold hover:underline">
              sign in
            </Link>
            . You can still plan & preview actions below.
          </p>
        </Card>
      )}

      <Card variant="glass" className="space-y-3">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          placeholder="e.g. Present my project NovaPay in fintech at Seed raising €500k, then publish it and share with matching investors."
          className="w-full px-4 py-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary resize-none"
        />
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setPrompt(ex)}
              className="text-[11px] px-2.5 py-1 rounded-full bg-surface-muted text-text-secondary hover:text-accent-primary hover:bg-accent-primary-subtle transition-colors text-left"
            >
              {ex.length > 54 ? `${ex.slice(0, 54)}…` : ex}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button size="md" onClick={onPlan} disabled={planning || applying || !prompt.trim()}>
            {planning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            Plan & review
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={onOneShot}
            disabled={planning || applying || !prompt.trim()}
          >
            {applying && !actions.length ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Zap className="h-4 w-4" />
            )}
            Run now
          </Button>
        </div>
      </Card>

      {note && (
        <Card variant="glass" className="text-body-s text-text-secondary">
          {note}
        </Card>
      )}

      {actions.length > 0 && (
        <Card variant="glass" className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-primary" />
            <h2 className="text-h3 font-display font-semibold text-text-primary">
              Proposed actions ({actions.length})
            </h2>
          </div>
          <p className="text-caption text-text-secondary -mt-2">
            Review and edit before confirming —{' '}
            <strong>keywords are exactly what investors see</strong>.
          </p>
          {actions.map((a) => (
            <div
              key={a.id}
              className={cn(
                'rounded-large border bg-white/50 p-4 space-y-3',
                a.destructive ? 'border-accent-danger/40' : 'border-border-default/60',
              )}
            >
              <div className="flex items-center gap-2">
                <p className="font-semibold text-text-primary">{a.label}</p>
                {a.destructive && <Badge variant="low">destructive</Badge>}
                {a.readonly && <Badge variant="outline">read-only</Badge>}
              </div>
              {a.summary && <p className="text-caption text-text-tertiary -mt-1">{a.summary}</p>}
              {a.editable.length > 0 && (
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
              )}
            </div>
          ))}
          <div className="flex items-center gap-3">
            <Button size="md" onClick={onApply} disabled={applying}>
              {applying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Confirm & run
            </Button>
            <Button variant="ghost" size="md" onClick={() => setActions([])} disabled={applying}>
              Discard
            </Button>
          </div>
        </Card>
      )}

      {(applying || log) && (
        <Card variant="glass" className="space-y-1.5">
          <h3 className="text-body font-display font-semibold text-text-primary">Result</h3>
          <div className="rounded-default bg-white/60 border border-border-default/60 p-3 text-body-s text-text-primary whitespace-pre-line min-h-10">
            {log || 'Working…'}
          </div>
        </Card>
      )}
    </main>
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
              ×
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
