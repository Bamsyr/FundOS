'use client';

import { Badge, Card } from '@fundos/ui';
import { Globe, ShieldCheck } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

interface Project {
  slug: string;
  title: string;
  description: string;
  stage: string | null;
  confidenceScore: number | null;
  raised: number;
  target: number;
  keywords: string[];
}
interface FounderData {
  founder: { companyName: string; bio: string | null; website: string | null; credibilityScore: number };
  projects: Project[];
}

const eur = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);

export default function FounderProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<FounderData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/founders/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Founder not found'))))
      .then(setData)
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) return <main className="p-10 text-center text-text-secondary">{error}</main>;
  if (!data) return <main className="p-10 text-center text-text-tertiary">Loading…</main>;

  return (
    <main className="min-h-screen px-6 py-10 max-w-[1000px] mx-auto animate-fade-up space-y-8">
      <header className="flex items-start gap-4">
        <div className="h-14 w-14 rounded-large bg-gradient-primary shadow-glow-primary flex items-center justify-center text-white font-bold text-h3">
          {data.founder.companyName[0]}
        </div>
        <div className="flex-1">
          <h1 className="text-h1 font-display font-semibold text-text-primary">{data.founder.companyName}</h1>
          {data.founder.bio && <p className="text-body text-text-secondary mt-1">{data.founder.bio}</p>}
          <div className="flex items-center gap-3 mt-2">
            <Badge variant="verified" className="gap-1">
              <ShieldCheck className="h-3 w-3" /> Credibility {Math.round(data.founder.credibilityScore)}
            </Badge>
            {data.founder.website && (
              <a href={data.founder.website} className="inline-flex items-center gap-1 text-body-s text-accent-primary hover:underline">
                <Globe className="h-3.5 w-3.5" /> Website
              </a>
            )}
          </div>
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="text-h3 font-display font-semibold text-text-primary">Live projects ({data.projects.length})</h2>
        {data.projects.length === 0 && <p className="text-text-tertiary">No published projects yet.</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {data.projects.map((p) => (
            <Card key={p.slug} variant="glass" hoverable className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-body font-semibold text-text-primary">{p.title}</h3>
                {p.confidenceScore != null && (
                  <Badge variant="strong" className="numeric">
                    {Math.round(p.confidenceScore)}/100
                  </Badge>
                )}
              </div>
              <p className="text-body-s text-text-secondary line-clamp-3">{p.description}</p>
              <div className="track h-1.5">
                <div
                  className="track-fill"
                  style={{ width: `${Math.min(100, Math.round((p.raised / p.target) * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-caption text-text-tertiary numeric">
                <span>{eur(p.raised)} raised</span>
                <span>Target {eur(p.target)}</span>
              </div>
              {p.keywords.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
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
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
