'use client';

import { AppShell } from '@/components/layout/app-shell';
import { Badge, Button, Card, Input, cn } from '@fundos/ui';
import { CheckCircle2, Grid, MapPin, Search, ShieldCheck, Zap } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';

interface DiscoverProject {
  id: string;
  slug: string;
  title: string;
  description: string;
  stage: string;
  keywords: string[];
  imageUrl: string | null;
  target: number;
  raised: number;
  currency: string;
  progress: number;
  founderId: string | null;
  company: string | null;
  credibility: number;
  scored: boolean;
  signal: number;
}

export default function DiscoverPage() {
  const [projects, setProjects] = useState<DiscoverProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sector, setSector] = useState<string | null>(null);

  // Fetch the live deal flow from the DB (real ACTIVE projects), re-fetching as
  // the investor searches or filters by sector.
  useEffect(() => {
    const ctrl = new AbortController();
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (sector) params.set('sector', sector);
    setLoading(true);
    const t = setTimeout(() => {
      fetch(`/api/founders?${params.toString()}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => setProjects(Array.isArray(d.projects) ? d.projects : []))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, sector]);

  // Sector facets derived from the real keywords in the current deal flow.
  const sectors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of projects)
      for (const k of p.keywords) counts.set(k, (counts.get(k) ?? 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, count]) => ({ label, count }));
  }, [projects]);

  return (
    <AppShell>
      <div className="flex flex-col gap-8">
        <header className="flex justify-between items-start">
          <div>
            <h1 className="text-h1 font-display font-semibold text-text-primary">
              Discover opportunities
            </h1>
            <p className="text-body-l text-text-secondary mt-2">
              Live funding rounds from the platform, with AI-powered signals.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="flex border border-border-default rounded-small overflow-hidden">
              <button className="p-2.5 bg-surface-muted text-accent-primary">
                <Grid className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        <div className="flex gap-8">
          {/* Sticky Filter Rail */}
          <aside className="w-64 shrink-0 space-y-8">
            <div className="space-y-4">
              <h4 className="text-caption font-bold text-text-secondary uppercase tracking-widest">
                Search
              </h4>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-tertiary" />
                <Input
                  className="pl-10 h-10"
                  placeholder="Filter names…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
            </div>

            {sectors.length > 0 && (
              <FilterSection title="Sector / Keyword">
                {sectors.map((s) => (
                  <FilterChip
                    key={s.label}
                    label={s.label}
                    count={s.count}
                    active={sector === s.label}
                    onClick={() => setSector(sector === s.label ? null : s.label)}
                  />
                ))}
              </FilterSection>
            )}
          </aside>

          {/* Main Grid */}
          <main className="flex-1 space-y-6">
            {loading ? (
              <div className="text-body-m text-text-tertiary py-16 text-center">
                Loading live deal flow…
              </div>
            ) : projects.length === 0 ? (
              <div className="text-body-m text-text-tertiary py-16 text-center">
                No live projects match your filters yet. When a founder publishes a project, it
                appears here in real time.
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6">
                {projects.map((p) => (
                  <DealCard key={p.id} project={p} />
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    </AppShell>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h4 className="text-caption font-bold text-text-secondary uppercase tracking-widest">
        {title}
      </h4>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'px-3 py-1.5 rounded-full text-caption font-medium border transition-all flex items-center gap-2',
        active
          ? 'bg-accent-primary border-accent-primary text-white'
          : 'bg-white border-border-default text-text-secondary hover:border-text-tertiary',
      )}
    >
      {label}
      <span className={cn('text-[10px]', active ? 'text-white/70' : 'text-text-tertiary')}>
        {count}
      </span>
    </button>
  );
}

function fmtAmount(n: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
      notation: n >= 1_000_000 ? 'compact' : 'standard',
    }).format(n);
  } catch {
    return `${n} ${currency}`;
  }
}

function DealCard({ project }: { project: DiscoverProject }) {
  const { title, description, stage, signal, progress, scored, company, target, currency, imageUrl } =
    project;
  const [imgOk, setImgOk] = useState(true);
  return (
    <Card className="group flex flex-col p-6 h-full border border-border-default hover:border-accent-primary/20 transition-all">
      {imageUrl && imgOk && (
        <div className="-mx-6 -mt-6 mb-4 aspect-[16/7] overflow-hidden rounded-t-[inherit] bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={title}
            loading="lazy"
            onError={() => setImgOk(false)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </div>
      )}
      <div className="flex justify-between items-start mb-6">
        <div className="h-12 w-12 rounded-small bg-surface-muted flex items-center justify-center font-bold text-accent-primary text-h4">
          {title[0]?.toUpperCase() ?? '?'}
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge variant={signal >= 80 ? 'strong' : signal >= 60 ? 'medium' : 'low'} className="py-0.5">
            {signal}/100
          </Badge>
          <div className="flex gap-1.5" title={scored ? 'AI-scored' : 'Derived signal — not yet scored'}>
            {scored ? (
              <ShieldCheck className="h-4 w-4 text-accent-success" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-text-tertiary" />
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2">
        <h3 className="text-h4 font-bold text-text-primary group-hover:text-accent-primary transition-colors">
          {title}
        </h3>
        <p className="text-body-s text-text-secondary line-clamp-3 leading-relaxed">{description}</p>
      </div>

      <div className="mt-6 space-y-4">
        <div className="flex items-center gap-4 text-caption font-medium text-text-tertiary">
          <div className="flex items-center gap-1">
            <Zap className="h-3 w-3" /> {stage}
          </div>
          {company && (
            <div className="flex items-center gap-1">
              <MapPin className="h-3 w-3" /> {company}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-caption font-bold">
            <span className="text-text-secondary uppercase">Raised</span>
            <span className="text-text-primary">
              {progress}% · {fmtAmount(target, currency)}
            </span>
          </div>
          <div className="h-1.5 w-full bg-surface-muted rounded-full overflow-hidden">
            <div className="h-full bg-accent-primary rounded-full" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <Button size="sm" variant="secondary" className="flex-1">
            Track
          </Button>
          <a href={`/founders/${project.founderId ?? ''}`} className="flex-1">
            <Button size="sm" className="w-full">
              View
            </Button>
          </a>
        </div>
      </div>
    </Card>
  );
}
