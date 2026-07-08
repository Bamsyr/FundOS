'use client';

import { Badge, Button, Card } from '@fundos/ui';
import { LayoutGrid, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

interface Project {
  id: string;
  title: string;
  slug: string;
  status: string;
  stage: string | null;
  keywords: string[];
  raised: number;
  target: number;
  createdAt: string;
}

const eur = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(
    n,
  );

const STATUS_VARIANT: Record<string, 'verified' | 'medium' | 'low' | 'outline'> = {
  ACTIVE: 'verified',
  DRAFT: 'medium',
  PAUSED: 'low',
  CLOSED: 'outline',
};

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/founder/projects')
      .then(async (r) => {
        if (r.status === 401) {
          setAuthed(false);
          return;
        }
        const d = await r.json();
        setAuthed(true);
        setProjects(d.projects ?? []);
      })
      .catch(() => setAuthed(false));
  }, []);

  return (
    <main className="px-6 py-8 max-w-[1080px] mx-auto animate-fade-up space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-h1 font-display font-semibold text-text-primary">
            Your <span className="text-gradient">Projects</span>
          </h1>
          <p className="text-body-l text-text-secondary mt-2">
            Everything you've created. Use the Copilot to publish, edit, post updates or share.
          </p>
        </div>
        <Link href="/">
          <Button size="md">
            <Plus className="h-4 w-4" />
            New project
          </Button>
        </Link>
      </header>

      {authed === false && (
        <Card variant="glass" className="space-y-2">
          <p className="text-body-s text-text-secondary">
            Sign in as a founder to see your projects.
          </p>
          <div className="flex gap-3">
            <Link href="/login">
              <Button size="md">Sign in</Button>
            </Link>
            <Link href="/signup">
              <Button variant="secondary" size="md">
                Create account
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {authed === null && (
        <Card variant="glass" className="flex items-center gap-2 text-text-secondary">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </Card>
      )}

      {authed && projects && projects.length === 0 && (
        <Card variant="glass" className="flex flex-col items-center text-center gap-3 py-10">
          <LayoutGrid className="h-8 w-8 text-text-tertiary" />
          <p className="text-body text-text-secondary">No projects yet.</p>
          <Link href="/">
            <Button size="md">
              <Plus className="h-4 w-4" />
              Create your first project
            </Button>
          </Link>
        </Card>
      )}

      {authed && projects && projects.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((p) => {
            const pct = p.target > 0 ? Math.min(100, Math.round((p.raised / p.target) * 100)) : 0;
            return (
              <Card key={p.id} variant="glass" className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-body font-display font-semibold text-text-primary truncate">
                      {p.title}
                    </h3>
                    <p className="text-caption text-text-tertiary">
                      {p.stage ?? '—'} · {new Date(p.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant={STATUS_VARIANT[p.status] ?? 'outline'}>{p.status}</Badge>
                </div>

                <div>
                  <div className="track h-2">
                    <div className="track-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-caption text-text-secondary numeric">
                      {eur(p.raised)} / {eur(p.target)}
                    </span>
                    <span className="text-caption text-text-tertiary numeric">{pct}%</span>
                  </div>
                </div>

                {p.keywords?.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {p.keywords.slice(0, 6).map((k) => (
                      <span
                        key={k}
                        className="text-[10px] px-2 py-0.5 rounded-full bg-accent-secondary-subtle text-accent-secondary"
                      >
                        {k}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <Link href="/" className="flex-1">
                    <Button variant="secondary" size="sm" className="w-full">
                      Manage in Copilot
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
