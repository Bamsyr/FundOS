'use client';

import { ActionsEditor, type PlannedAction, readStream } from '@/components/PlanEditor';
import { Button, Card, cn } from '@fundos/ui';
import { CheckCircle2, FileText, Loader2, Send, Sparkles, UploadCloud } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [actions, setActions] = useState<PlannedAction[]>([]);
  const [note, setNote] = useState('');
  const [log, setLog] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null | undefined) {
    if (!f) return;
    if (!f.type.includes('pdf') && !f.name.toLowerCase().endsWith('.pdf')) {
      setNote('⚠️ Please drop a PDF file.');
      return;
    }
    setFile(f);
    setNote('');
    setActions([]);
    setLog('');
  }

  async function onIngest() {
    if (!file || ingesting) return;
    setIngesting(true);
    setActions([]);
    setNote('');
    setLog('');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/founder/ingest', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) {
        setNote(`⚠️ ${data.error ?? data.note ?? 'Could not read the document.'}`);
      } else {
        setActions(data.actions ?? []);
        if (!data.actions?.length) {
          setNote(data.note ?? 'No project information could be extracted from this PDF.');
        }
      }
    } catch {
      setNote('⚠️ Could not reach the founder agent.');
    }
    setIngesting(false);
  }

  async function onApply() {
    if (!actions.length || applying) return;
    setApplying(true);
    setLog('');
    let text = '';
    try {
      const res = await fetch('/api/founder/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ actions }),
      });
      if (!res.ok) {
        setLog('⚠️ Submit failed — is the founder agent running on port 8090?');
      } else {
        await readStream(res, (t) => {
          text += t;
          setLog(text);
        });
      }
    } catch {
      setLog('⚠️ Network error.');
    }
    setApplying(false);
  }

  return (
    <main className="px-6 py-8 max-w-[1080px] mx-auto animate-fade-up space-y-6">
      <header>
        <h1 className="text-h1 font-display font-semibold text-text-primary">
          Import from a <span className="text-gradient">project PDF</span>
        </h1>
        <p className="text-body-l text-text-secondary mt-2">
          Drop a PDF with your project details. The agent extracts the information and prepares
          everything — your <strong>account</strong> (if you don't have one yet) and your{' '}
          <strong>project</strong>. You <strong>review &amp; edit</strong> everything before
          anything is saved.
        </p>
      </header>

      {/* 1 — Drop zone */}
      <Card variant="glass" className="space-y-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            'w-full flex flex-col items-center justify-center gap-2 rounded-large border-2 border-dashed px-6 py-10 transition-colors text-center',
            dragging
              ? 'border-accent-primary bg-accent-primary-subtle'
              : 'border-border-default hover:border-accent-primary/60 hover:bg-surface-muted',
          )}
        >
          {file ? (
            <>
              <FileText className="h-7 w-7 text-accent-primary" />
              <span className="text-body-s font-semibold text-text-primary">{file.name}</span>
              <span className="text-caption text-text-tertiary">
                {(file.size / 1024).toFixed(0)} KB — click to choose another
              </span>
            </>
          ) : (
            <>
              <UploadCloud className="h-7 w-7 text-accent-primary" />
              <span className="text-body-s font-semibold text-text-primary">
                Drop your project PDF here
              </span>
              <span className="text-caption text-text-tertiary">or click to browse</span>
            </>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <div className="flex items-center gap-3">
          <Button size="md" onClick={onIngest} disabled={!file || ingesting || applying}>
            {ingesting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            Extract &amp; prepare
          </Button>
          {file && (
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                setFile(null);
                setActions([]);
                setNote('');
                setLog('');
              }}
              disabled={ingesting || applying}
            >
              Clear
            </Button>
          )}
        </div>
      </Card>

      {note && (
        <Card variant="glass" className="text-body-s text-text-secondary">
          {note}
        </Card>
      )}

      {/* 2 — Review & edit */}
      {actions.length > 0 && (
        <Card variant="glass" className="space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent-primary" />
            <h2 className="text-h3 font-display font-semibold text-text-primary">
              Review before submitting ({actions.length})
            </h2>
          </div>
          <p className="text-caption text-text-secondary -mt-2">
            Everything below was extracted from your PDF. <strong>Check and edit</strong> each field
            — <strong>keywords are exactly what investors see</strong> — then submit.
          </p>

          <ActionsEditor actions={actions} setActions={setActions} />

          <div className="flex items-center gap-3">
            <Button size="md" onClick={onApply} disabled={applying}>
              {applying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Confirm &amp; submit
            </Button>
            <Button variant="ghost" size="md" onClick={() => setActions([])} disabled={applying}>
              Discard
            </Button>
          </div>
        </Card>
      )}

      {/* 3 — Result */}
      {(applying || log) && (
        <Card variant="glass" className="space-y-1.5">
          <div className="flex items-center gap-2">
            {log && !applying ? (
              <CheckCircle2 className="h-4 w-4 text-accent-primary" />
            ) : (
              <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
            )}
            <h3 className="text-body font-display font-semibold text-text-primary">Result</h3>
          </div>
          <div className="rounded-default bg-white/60 border border-border-default/60 p-3 text-body-s text-text-primary whitespace-pre-line min-h-10">
            {log || 'Working…'}
          </div>
          {log && !applying && (
            <div className="pt-1">
              <Link
                href="/projects"
                className="text-caption font-semibold text-accent-primary hover:underline"
              >
                View your projects →
              </Link>
            </div>
          )}
        </Card>
      )}
    </main>
  );
}
