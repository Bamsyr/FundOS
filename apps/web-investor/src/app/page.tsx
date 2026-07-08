import { AppShell } from '@/components/layout/app-shell';
import { Badge, Button, Card, cn } from '@fundos/ui';
import { ArrowUpRight, Target, Zap } from 'lucide-react';

export default function DashboardPage() {
  return (
    <AppShell>
      <div className="flex flex-col gap-8 animate-fade-up">
        <header>
          <h1 className="text-h1 font-display font-semibold text-text-primary">
            Good morning, <span className="text-gradient">Valentino</span>
          </h1>
          <p className="text-body-l text-text-secondary mt-2">
            Your confidence across invested projects is{' '}
            <span className="text-accent-success font-semibold">+8%</span> this week.
          </p>
        </header>

        {/* AI Brief Hero — frosted glass + signature gradient */}
        <section>
          <Card variant="glass" padding="none" className="overflow-hidden">
            <div className="flex flex-col lg:flex-row min-h-[240px]">
              <div className="flex-1 p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 text-accent-primary font-semibold text-body-s uppercase tracking-wider">
                    <Zap className="h-4 w-4" />
                    AI Intelligence Brief
                  </div>
                  <h2 className="text-h2 font-display font-semibold max-w-2xl">
                    High concentration of institutional signals in fintech sector detected this
                    morning.
                  </h2>
                </div>
                <div className="flex flex-wrap gap-4">
                  <Button size="md">View all signals</Button>
                  <Button variant="secondary" size="md">
                    Analyze my exposure
                  </Button>
                </div>
              </div>
              <div className="lg:w-[400px] bg-white/40 border-t lg:border-t-0 lg:border-l border-white/60 p-8 flex flex-col justify-between gap-6">
                <div className="grid grid-cols-1 gap-4">
                  <StatRow label="Total Invested" value="$450,000" />
                  <StatRow label="Active Exposure" value="12 Projects" />
                  <StatRow label="Avg Confidence" value="76%" />
                </div>
                <div className="flex justify-center">
                  <ConfidenceRing value={76} />
                </div>
              </div>
            </div>
          </Card>
        </section>

        {/* KPI Row */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <KpiCard label="Portfolio Value" value="$1.2M" delta="+12%" progress={0.66} />
          <KpiCard label="New Opportunities" value="8" delta="+2" progress={0.5} />
          <KpiCard label="Signal Strength" value="High" progress={0.82} />
          <KpiCard label="Pending Docs" value="3" isWarning progress={0.33} />
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Confidence Feed */}
          <section className="lg:col-span-8 space-y-6">
            <div className="flex justify-between items-end">
              <h3 className="text-h3 font-display font-semibold">Confidence Feed</h3>
              <div className="flex gap-4 text-body-s font-medium border-b border-border-default">
                <button className="pb-2 border-b-2 border-accent-primary text-text-primary">
                  Latest
                </button>
                <button className="pb-2 text-text-secondary hover:text-text-primary transition-colors">
                  Strongest
                </button>
                <button className="pb-2 text-text-secondary hover:text-text-primary transition-colors">
                  Changed
                </button>
              </div>
            </div>
            <Card variant="glass" padding="none">
              <div className="divide-y divide-border-default/60">
                <FeedRow
                  name="Stripe"
                  score={88}
                  delta="+5"
                  reason="New tier-1 lead investor confirmed"
                />
                <FeedRow
                  name="OpenAI"
                  score={94}
                  delta="0"
                  reason="Market sentiment remains stable"
                />
                <FeedRow
                  name="Mistral AI"
                  score={72}
                  delta="-2"
                  reason="New competitive entry in sector"
                />
                <FeedRow
                  name="Anthropic"
                  score={85}
                  delta="+3"
                  reason="Capital band expansion (+12M)"
                />
              </div>
            </Card>
          </section>

          {/* AI Rationale */}
          <section className="lg:col-span-4 space-y-6">
            <h3 className="text-h3 font-display font-semibold">Why it changed</h3>
            <div className="space-y-4">
              <RationaleCard
                label="MOMENTUM"
                title="Institutional Inflow"
                text="Capital band moved by $18M across fintech portfolio in 48h."
              />
              <RationaleCard
                label="RISK"
                title="Sector Overlap"
                text="3 projects in your portfolio are now directly competing for same seed round."
              />
              <RationaleCard
                label="ACTION"
                title="KYC Update"
                text="Anthropic round requires updated accreditation by Friday."
              />
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-body-s text-text-secondary font-medium">{label}</span>
      <span className="text-body font-semibold text-text-primary numeric">{value}</span>
    </div>
  );
}

function ConfidenceRing({ value }: { value: number }) {
  const r = 42;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - value / 100);
  return (
    <div className="relative h-28 w-28">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0EA5A4" />
            <stop offset="100%" stopColor="#7C5CFC" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#EEF2F8" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="url(#ring-gradient)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-h3 font-semibold text-gradient numeric leading-none">{value}%</span>
        <span className="text-[10px] uppercase tracking-wider text-text-tertiary">confidence</span>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  delta,
  isWarning,
  progress = 0.5,
}: { label: string; value: string; delta?: string; isWarning?: boolean; progress?: number }) {
  return (
    <Card variant="glass" hoverable className="p-6">
      <p className="text-caption font-semibold text-text-secondary uppercase tracking-wider">
        {label}
      </p>
      <div className="mt-4 flex items-baseline justify-between">
        <p className="text-numeric-kpi-l font-bold text-text-primary numeric">{value}</p>
        {delta && <Badge variant={isWarning ? 'medium' : 'verified'}>{delta}</Badge>}
      </div>
      <div className="mt-4 h-1.5 track">
        <div
          className={cn('track-fill', isWarning && 'bg-none bg-accent-warning')}
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
    </Card>
  );
}

function FeedRow({
  name,
  score,
  delta,
  reason,
}: { name: string; score: number; delta: string; reason: string }) {
  return (
    <div className="px-6 py-4 flex items-center gap-4 hover:bg-white/50 transition-colors cursor-pointer group first:rounded-t-large last:rounded-b-large">
      <div className="h-10 w-10 rounded-default bg-gradient-primary-soft flex items-center justify-center font-bold text-accent-primary shrink-0">
        {name[0]}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-semibold text-text-primary">{name}</p>
          <Badge variant="outline" className="numeric">
            {score}/100
          </Badge>
          <span
            className={cn(
              'text-caption font-bold numeric',
              delta.startsWith('+')
                ? 'text-accent-success'
                : delta === '0'
                  ? 'text-text-tertiary'
                  : 'text-accent-danger',
            )}
          >
            {delta !== '0' && delta}
          </span>
        </div>
        <p className="text-body-s text-text-secondary truncate mt-0.5">{reason}</p>
      </div>
      <ArrowUpRight className="h-5 w-5 text-text-tertiary group-hover:text-accent-primary group-hover:translate-x-1 group-hover:-translate-y-1 transition-all" />
    </div>
  );
}

function RationaleCard({ label, title, text }: { label: string; title: string; text: string }) {
  return (
    <Card variant="glass" hoverable className="relative overflow-hidden pl-7">
      {/* gradient accent rail */}
      <span className="absolute left-0 top-0 h-full w-1 bg-gradient-primary" />
      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <span className="text-[10px] font-bold text-text-tertiary uppercase tracking-widest">
            {label}
          </span>
          <Target className="h-3 w-3 text-text-tertiary" />
        </div>
        <h4 className="text-body font-semibold text-text-primary">{title}</h4>
        <p className="text-body-s text-text-secondary leading-relaxed">{text}</p>
        <button className="text-caption font-semibold text-accent-primary hover:underline mt-2 inline-flex items-center gap-1">
          Learn more →
        </button>
      </div>
    </Card>
  );
}
