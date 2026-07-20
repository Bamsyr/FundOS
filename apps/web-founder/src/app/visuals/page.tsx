'use client';

import { Badge, Button, Card } from '@fundos/ui';
import { Check, ImageIcon, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

interface Project {
  id: string;
  title: string;
  status: string;
  keywords: string[];
  imageUrl: string | null;
}

interface Proposal {
  id: string;
  style: string;
  prompt: string;
  url: string;
}

export default function VisualsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [generating, setGenerating] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [chosenUrl, setChosenUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(new Set());
  const markBroken = (url: string) => setBrokenUrls((s) => new Set(s).add(url));

  useEffect(() => {
    fetch('/api/founder/projects')
      .then(async (r) => {
        if (r.status === 401) return setAuthed(false);
        const d = await r.json();
        setAuthed(true);
        const ps: Project[] = d.projects ?? [];
        setProjects(ps);
        if (ps[0]) {
          setSelectedId(ps[0].id);
          setChosenUrl(ps[0].imageUrl ?? null);
        }
      })
      .catch(() => setAuthed(false));
  }, []);

  const current = useMemo(
    () => projects?.find((p) => p.id === selectedId) ?? null,
    [projects, selectedId],
  );

  async function generate() {
    if (!selectedId) return;
    setGenerating(true);
    setError(null);
    setProposals([]);
    try {
      const r = await fetch('/api/founder/images', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ campaignId: selectedId, count: 4 }),
      });
      const d = await r.json();
      if (!r.ok || !d.proposals?.length) throw new Error(d.error ?? 'No proposals');
      setProposals(d.proposals);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerating(false);
    }
  }

  async function choose(url: string) {
    if (!selectedId) return;
    setSavingUrl(url);
    setError(null);
    try {
      const r = await fetch('/api/founder/images/select', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ campaignId: selectedId, imageUrl: url }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error ?? 'Could not save');
      setChosenUrl(url);
      setProjects((ps) => ps?.map((p) => (p.id === selectedId ? { ...p, imageUrl: url } : p)) ?? ps);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingUrl(null);
    }
  }

  return (
    <main className="px-6 py-8 max-w-[1080px] mx-auto animate-fade-up space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-h1 font-display font-semibold text-text-primary">
            Project <span className="text-gradient">Visuals</span>
          </h1>
          <p className="text-body-l text-text-secondary mt-2">
            Generate AI cover images for your project and pick the one that fits best.
          </p>
        </div>
        <Link href="/projects">
          <Button variant="secondary" size="md">
            My projects
          </Button>
        </Link>
      </header>

      {authed === false && (
        <Card variant="glass" className="space-y-2">
          <p className="text-body-s text-text-secondary">Sign in as a founder to generate visuals.</p>
          <Link href="/login">
            <Button size="md">Sign in</Button>
          </Link>
        </Card>
      )}

      {authed && projects && projects.length === 0 && (
        <Card variant="glass" className="flex flex-col items-center text-center gap-3 py-10">
          <ImageIcon className="h-8 w-8 text-text-tertiary" />
          <p className="text-body text-text-secondary">Create a project first, then design its cover.</p>
          <Link href="/">
            <Button size="md">Create a project</Button>
          </Link>
        </Card>
      )}

      {authed && projects && projects.length > 0 && (
        <>
          <Card variant="glass" className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex-1 min-w-[220px] space-y-1.5">
                <span className="text-caption font-bold text-text-secondary uppercase tracking-widest">
                  Project
                </span>
                <select
                  value={selectedId}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    setProposals([]);
                    setChosenUrl(projects.find((p) => p.id === e.target.value)?.imageUrl ?? null);
                  }}
                  className="w-full h-10 rounded-md border border-border-default bg-surface px-3 text-body-s text-text-primary"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} · {p.status}
                    </option>
                  ))}
                </select>
              </label>
              <Button size="md" onClick={generate} disabled={generating || !selectedId}>
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Generate 4 proposals
                  </>
                )}
              </Button>
            </div>
            {current?.keywords?.length ? (
              <div className="flex flex-wrap gap-1">
                {current.keywords.slice(0, 8).map((k) => (
                  <span
                    key={k}
                    className="text-[10px] px-2 py-0.5 rounded-full bg-accent-secondary-subtle text-accent-secondary"
                  >
                    {k}
                  </span>
                ))}
              </div>
            ) : null}
            {chosenUrl && !brokenUrls.has(chosenUrl) && (
              <div className="flex items-center gap-3 text-body-s text-text-secondary">
                <span className="inline-flex items-center gap-1 text-accent-success">
                  <Check className="h-4 w-4" /> Current cover
                </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={chosenUrl}
                  alt="Current cover"
                  onError={() => markBroken(chosenUrl)}
                  className="h-12 w-20 object-cover rounded-md border border-border-default"
                />
              </div>
            )}
          </Card>

          {error && (
            <Card variant="glass" className="text-body-s text-accent-danger">
              {error}
            </Card>
          )}

          {generating && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <Card key={i} className="aspect-video flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-text-tertiary" />
                </Card>
              ))}
            </div>
          )}

          {!generating && proposals.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {proposals.map((p) => {
                const isChosen = chosenUrl === p.url;
                const isSaving = savingUrl === p.url;
                return (
                  <Card
                    key={p.id}
                    className={`group overflow-hidden p-0 border ${
                      isChosen ? 'border-accent-primary ring-2 ring-accent-primary/30' : 'border-border-default'
                    }`}
                  >
                    <div className="relative aspect-video bg-surface-muted">
                      {brokenUrls.has(p.url) ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-text-tertiary">
                          <ImageIcon className="h-6 w-6" />
                          <span className="text-caption">Image failed to load</span>
                        </div>
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={p.url}
                          alt={p.prompt}
                          loading="lazy"
                          onError={() => markBroken(p.url)}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {isChosen && (
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-accent-primary px-2 py-0.5 text-[11px] font-medium text-white">
                          <Check className="h-3 w-3" /> Selected
                        </span>
                      )}
                    </div>
                    <div className="p-3 space-y-2">
                      <p className="text-caption text-text-tertiary line-clamp-2">{p.prompt}</p>
                      <Button
                        size="sm"
                        variant={isChosen ? 'secondary' : 'primary'}
                        className="w-full"
                        disabled={isSaving || isChosen || brokenUrls.has(p.url)}
                        onClick={() => choose(p.url)}
                      >
                        {isSaving ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                          </>
                        ) : isChosen ? (
                          'Current cover'
                        ) : (
                          'Use this cover'
                        )}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {!generating && proposals.length === 0 && (
            <Card variant="glass" className="flex flex-col items-center text-center gap-3 py-12">
              <Badge variant="medium">AI</Badge>
              <p className="text-body text-text-secondary">
                Pick a project and hit <strong>Generate</strong> — the model writes 4 distinct visual
                concepts and renders them for you to choose from.
              </p>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
