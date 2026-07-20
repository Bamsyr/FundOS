'use client';

import { Badge, cn } from '@fundos/ui';
import { useState } from 'react';

export interface PlannedAction {
  id: string;
  tool: string;
  resource: string;
  label: string;
  summary: string;
  // biome-ignore lint/suspicious/noExplicitAny: heterogeneous editable fields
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

/** Read an NDJSON CopilotChunk stream, calling onToken for each token chunk. */
export async function readStream(res: Response, onToken: (t: string) => void): Promise<void> {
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
        else if (c.type === 'error') onToken(`\n⚠️ ${c.message}`);
      } catch {
        /* ignore malformed line */
      }
    }
  }
}

/**
 * Editable review of the proposed actions — the founder verifies and changes
 * fields before confirming. Shared by the Copilot hub and the PDF-import flow.
 */
export function ActionsEditor({
  actions,
  setActions,
}: {
  actions: PlannedAction[];
  setActions: React.Dispatch<React.SetStateAction<PlannedAction[]>>;
}) {
  return (
    <div className="space-y-4">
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
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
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
