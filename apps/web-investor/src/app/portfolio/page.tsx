'use client';

import { AppShell } from '@/components/layout/app-shell';
import { Badge, Button, Card, cn } from '@fundos/ui';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Banknote,
  Check,
  ChevronRight,
  Coins,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  Link2,
  Plus,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';

type RailKind = 'bank' | 'card' | 'stablecoin' | 'wallet';

interface PaymentMethod {
  id: string;
  kind: RailKind;
  name: string;
  detail: string;
  settlement: string;
  fee: string;
  verified: boolean;
}

interface WalletAccount {
  id: string;
  kind: 'fiat' | 'stablecoin' | 'crypto';
  name: string;
  network?: string;
  ref: string;
  balance: number;
  currency: string;
  connected: boolean;
}

const railIcon: Record<RailKind, typeof Wallet> = {
  bank: Landmark,
  card: CreditCard,
  stablecoin: Coins,
  wallet: Wallet,
};

const railTint: Record<RailKind, string> = {
  bank: 'text-accent-info bg-blue-50',
  card: 'text-accent-primary bg-accent-primary-subtle',
  stablecoin: 'text-accent-success bg-emerald-50',
  wallet: 'text-accent-secondary bg-accent-secondary-subtle',
};

// ISO 4217 currencies render via Intl; crypto/stablecoins render as amount + symbol.
const ISO_CURRENCIES = new Set(['EUR', 'USD', 'GBP', 'CHF']);

function fmt(n: number, currency = 'EUR') {
  if (ISO_CURRENCIES.has(currency)) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  }
  const amount = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: currency === 'ETH' ? 3 : 2,
  }).format(n);
  return `${amount} ${currency}`;
}

export default function PortfolioPage() {
  const [hideBalances, setHideBalances] = useState(false);
  const [defaultMethod, setDefaultMethod] = useState('sepa');

  const [methods] = useState<PaymentMethod[]>([
    {
      id: 'sepa',
      kind: 'bank',
      name: 'SEPA Bank Transfer',
      detail: 'BNP Paribas •••• 1234',
      settlement: '1–2 business days',
      fee: 'No fee',
      verified: true,
    },
    {
      id: 'visa',
      kind: 'card',
      name: 'Visa Debit',
      detail: '•••• •••• •••• 4242',
      settlement: 'Instant',
      fee: '1.5%',
      verified: true,
    },
    {
      id: 'usdc',
      kind: 'stablecoin',
      name: 'USDC (Polygon)',
      detail: 'Stablecoin settlement',
      settlement: '~3 minutes',
      fee: '0.1%',
      verified: true,
    },
    {
      id: 'metamask',
      kind: 'wallet',
      name: 'MetaMask',
      detail: 'Ethereum · 0x7a3f…9c21',
      settlement: '~5 minutes',
      fee: 'Network gas',
      verified: false,
    },
  ]);

  const wallets: WalletAccount[] = [
    {
      id: 'eur',
      kind: 'fiat',
      name: 'Cash Balance',
      ref: 'EUR account',
      balance: 48250,
      currency: 'EUR',
      connected: true,
    },
    {
      id: 'usdc',
      kind: 'stablecoin',
      name: 'USDC',
      network: 'Polygon',
      ref: '0x7a3f…9c21',
      balance: 12500,
      currency: 'USDC',
      connected: true,
    },
    {
      id: 'eth',
      kind: 'crypto',
      name: 'MetaMask',
      network: 'Ethereum',
      ref: '0x7a3f…9c21',
      balance: 3.42,
      currency: 'ETH',
      connected: true,
    },
  ];

  const holdings = [
    { name: 'Stripe', stage: 'Series A', invested: 50000, value: 58200, signal: 88, delta: 5 },
    { name: 'Anthropic', stage: 'Growth', invested: 120000, value: 141000, signal: 85, delta: 3 },
    { name: 'Mistral AI', stage: 'Seed', invested: 25000, value: 23100, signal: 72, delta: -2 },
    { name: 'GreenNode', stage: 'Seed', invested: 15000, value: 19800, signal: 79, delta: 7 },
  ];

  const transactions = [
    { id: 't1', label: 'Investment · Anthropic', method: 'USDC (Polygon)', amount: -40000, currency: 'USDC', status: 'completed', when: '2h ago' },
    { id: 't2', label: 'Deposit · SEPA Transfer', method: 'BNP Paribas', amount: 25000, currency: 'EUR', status: 'completed', when: 'Yesterday' },
    { id: 't3', label: 'Investment · GreenNode', method: 'Cash Balance', amount: -15000, currency: 'EUR', status: 'completed', when: '3 days ago' },
    { id: 't4', label: 'Withdrawal · Bank', method: 'BNP Paribas', amount: -8000, currency: 'EUR', status: 'pending', when: '4 days ago' },
  ];

  const totalInvested = holdings.reduce((s, h) => s + h.invested, 0);
  const totalValue = holdings.reduce((s, h) => s + h.value, 0);
  const pnl = totalValue - totalInvested;
  const pnlPct = (pnl / totalInvested) * 100;

  const mask = (s: string) => (hideBalances ? '••••••' : s);

  return (
    <AppShell breadcrumbs={[{ label: 'Portfolio' }]}>
      <div className="flex flex-col gap-8 animate-fade-up">
        {/* Header */}
        <header className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-h1 font-display font-semibold text-text-primary">
              Portfolio &amp; <span className="text-gradient">Wallet</span>
            </h1>
            <p className="text-body-l text-text-secondary mt-2">
              Manage your balances, payment methods and live positions in one place.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHideBalances((v) => !v)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-default border border-border-default bg-white/60 text-body-s font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            {hideBalances ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {hideBalances ? 'Show balances' : 'Hide balances'}
          </button>
        </header>

        {/* Balance hero */}
        <Card variant="glass" padding="none" className="overflow-hidden">
          <div className="flex flex-col lg:flex-row">
            <div className="flex-1 p-8 flex flex-col gap-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                <BalanceTile label="Portfolio Value" value={mask(fmt(totalValue))} accent />
                <BalanceTile label="Available Cash" value={mask(fmt(48250))} />
                <BalanceTile label="Stablecoin (USDC)" value={mask(fmt(12500, 'USDC'))} />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button size="md">
                  <ArrowDownToLine className="h-4 w-4" /> Deposit
                </Button>
                <Button variant="secondary" size="md">
                  <ArrowUpFromLine className="h-4 w-4" /> Withdraw
                </Button>
                <Button variant="outline" size="md">
                  <Wallet className="h-4 w-4" /> Invest
                </Button>
              </div>
            </div>
            <div className="lg:w-[320px] bg-white/40 border-t lg:border-t-0 lg:border-l border-white/60 p-8 flex flex-col justify-center gap-3">
              <span className="text-caption font-semibold text-text-tertiary uppercase tracking-wider">
                Unrealised P&amp;L
              </span>
              <div className="flex items-baseline gap-2">
                <span
                  className={cn(
                    'text-numeric-kpi-xl font-bold numeric',
                    pnl >= 0 ? 'text-accent-success' : 'text-accent-danger',
                  )}
                >
                  {mask(`${pnl >= 0 ? '+' : ''}${fmt(pnl)}`)}
                </span>
              </div>
              <span
                className={cn(
                  'inline-flex items-center gap-1 text-body-s font-semibold',
                  pnl >= 0 ? 'text-accent-success' : 'text-accent-danger',
                )}
              >
                {pnl >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                {pnlPct >= 0 ? '+' : ''}
                {pnlPct.toFixed(1)}% all-time
              </span>
            </div>
          </div>
        </Card>

        {/* Wallet manager */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-h3 font-display font-semibold text-text-primary">Wallet Manager</h2>
            <Button variant="ghost" size="sm">
              <Link2 className="h-4 w-4" /> Connect wallet
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            {wallets.map((w) => (
              <WalletCard key={w.id} wallet={w} masked={hideBalances} />
            ))}
            <Card
              variant="outline"
              hoverable
              className="flex flex-col items-center justify-center gap-2 min-h-[160px] border-dashed text-text-secondary hover:text-accent-primary"
            >
              <div className="h-11 w-11 rounded-full bg-gradient-primary-soft flex items-center justify-center">
                <Plus className="h-5 w-5 text-accent-primary" />
              </div>
              <span className="text-body-s font-semibold">Add a wallet</span>
              <span className="text-caption text-text-tertiary">EUR · USDC · Crypto</span>
            </Card>
          </div>
        </section>

        {/* Payment methods */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-h3 font-display font-semibold text-text-primary">
                Payment Methods
              </h2>
              <p className="text-body-s text-text-secondary mt-1">
                Diverse rails — bank transfer, card, stablecoin and self-custody wallets.
              </p>
            </div>
            <Button size="sm">
              <Plus className="h-4 w-4" /> Add method
            </Button>
          </div>

          <Card variant="glass" padding="none">
            <div className="divide-y divide-border-default/60">
              {methods.map((m) => {
                const Icon = railIcon[m.kind];
                const isDefault = defaultMethod === m.id;
                return (
                  <div
                    key={m.id}
                    className="p-5 flex items-center gap-4 hover:bg-white/50 transition-colors"
                  >
                    <div
                      className={cn(
                        'h-11 w-11 rounded-default flex items-center justify-center shrink-0',
                        railTint[m.kind],
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-text-primary">{m.name}</p>
                        {m.verified ? (
                          <Badge variant="verified" className="gap-1">
                            <ShieldCheck className="h-3 w-3" /> Verified
                          </Badge>
                        ) : (
                          <Badge variant="medium">Action needed</Badge>
                        )}
                        {isDefault && <Badge variant="strong">Default</Badge>}
                      </div>
                      <p className="text-body-s text-text-secondary truncate mt-0.5">{m.detail}</p>
                    </div>
                    <div className="hidden md:flex flex-col items-end gap-1 text-right shrink-0">
                      <span className="text-body-s font-medium text-text-primary">{m.settlement}</span>
                      <span className="text-caption text-text-tertiary numeric">Fee · {m.fee}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDefaultMethod(m.id)}
                      disabled={isDefault}
                      className={cn(
                        'inline-flex items-center gap-1 h-9 px-3 rounded-default text-body-s font-semibold transition-all shrink-0',
                        isDefault
                          ? 'text-accent-primary cursor-default'
                          : 'text-text-secondary hover:text-accent-primary hover:bg-accent-primary-subtle',
                      )}
                    >
                      {isDefault ? (
                        <>
                          <Check className="h-4 w-4" /> Selected
                        </>
                      ) : (
                        'Set default'
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Rail explainer */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <RailHint
              icon={Banknote}
              title="Fiat & SEPA"
              text="Deposit in EUR via bank transfer or card. Funds held in segregated accounts."
            />
            <RailHint
              icon={Coins}
              title="Stablecoin"
              text="Settle in USDC on Polygon for fast, low-cost, on-chain investing."
            />
            <RailHint
              icon={Wallet}
              title="Self-custody"
              text="Connect MetaMask or WalletConnect to invest directly from your own wallet."
            />
          </div>
        </section>

        {/* Holdings + transactions */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
          <section className="xl:col-span-7 space-y-4">
            <h2 className="text-h3 font-display font-semibold text-text-primary">Holdings</h2>
            <Card variant="glass" padding="none">
              <div className="divide-y divide-border-default/60">
                {holdings.map((h) => {
                  const gain = h.value - h.invested;
                  return (
                    <div
                      key={h.name}
                      className="p-5 flex items-center gap-4 hover:bg-white/50 transition-colors"
                    >
                      <div className="h-10 w-10 rounded-default bg-gradient-primary-soft flex items-center justify-center font-bold text-accent-primary shrink-0">
                        {h.name[0]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-text-primary truncate">{h.name}</p>
                        <p className="text-caption text-text-tertiary">{h.stage}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-semibold text-text-primary numeric">{mask(fmt(h.value))}</p>
                        <p
                          className={cn(
                            'text-caption font-semibold numeric',
                            gain >= 0 ? 'text-accent-success' : 'text-accent-danger',
                          )}
                        >
                          {gain >= 0 ? '+' : ''}
                          {mask(fmt(gain))}
                        </p>
                      </div>
                      <Badge variant="outline" className="numeric shrink-0">
                        {h.signal}/100
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </Card>
          </section>

          <section className="xl:col-span-5 space-y-4">
            <h2 className="text-h3 font-display font-semibold text-text-primary">
              Recent Transactions
            </h2>
            <Card variant="glass" padding="none">
              <div className="divide-y divide-border-default/60">
                {transactions.map((t) => (
                  <div key={t.id} className="p-5 flex items-center gap-3">
                    <div
                      className={cn(
                        'h-9 w-9 rounded-full flex items-center justify-center shrink-0',
                        t.amount >= 0 ? 'bg-emerald-50 text-accent-success' : 'bg-surface-muted text-text-secondary',
                      )}
                    >
                      {t.amount >= 0 ? (
                        <ArrowDownToLine className="h-4 w-4" />
                      ) : (
                        <ArrowUpFromLine className="h-4 w-4" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-body-s font-semibold text-text-primary truncate">{t.label}</p>
                      <p className="text-caption text-text-tertiary truncate">
                        {t.method} · {t.when}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={cn(
                          'text-body-s font-bold numeric',
                          t.amount >= 0 ? 'text-accent-success' : 'text-text-primary',
                        )}
                      >
                        {t.amount >= 0 ? '+' : ''}
                        {mask(fmt(Math.abs(t.amount), t.currency))}
                      </p>
                      <Badge
                        variant={t.status === 'completed' ? 'completed' : 'medium'}
                        className="mt-0.5"
                      >
                        {t.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="w-full p-4 text-body-s font-semibold text-accent-primary hover:bg-white/50 transition-colors inline-flex items-center justify-center gap-1 rounded-b-large"
              >
                View all activity <ChevronRight className="h-4 w-4" />
              </button>
            </Card>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function BalanceTile({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="space-y-1.5">
      <span className="text-caption font-semibold text-text-tertiary uppercase tracking-wider">
        {label}
      </span>
      <p
        className={cn(
          'text-numeric-kpi-l font-bold numeric leading-none',
          accent ? 'text-gradient' : 'text-text-primary',
        )}
      >
        {value}
      </p>
    </div>
  );
}

function WalletCard({ wallet, masked }: { wallet: WalletAccount; masked: boolean }) {
  const Icon = wallet.kind === 'fiat' ? Banknote : wallet.kind === 'stablecoin' ? Coins : Wallet;
  return (
    <Card variant="glass" hoverable className="flex flex-col gap-4 min-h-[160px]">
      <div className="flex items-center justify-between">
        <div className="h-10 w-10 rounded-default bg-gradient-primary-soft flex items-center justify-center">
          <Icon className="h-5 w-5 text-accent-primary" />
        </div>
        {wallet.connected ? (
          <Badge variant="verified" className="gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-accent-success" /> Connected
          </Badge>
        ) : (
          <Badge variant="outline">Offline</Badge>
        )}
      </div>
      <div className="flex-1">
        <p className="font-semibold text-text-primary">{wallet.name}</p>
        <p className="text-caption text-text-tertiary">
          {wallet.network ? `${wallet.network} · ` : ''}
          {wallet.ref}
        </p>
      </div>
      <p className="text-h4 font-bold text-text-primary numeric">
        {masked
          ? '••••••'
          : new Intl.NumberFormat('en-US', {
              maximumFractionDigits: wallet.currency === 'ETH' ? 2 : 0,
            }).format(wallet.balance)}{' '}
        <span className="text-body-s font-medium text-text-tertiary">{wallet.currency}</span>
      </p>
    </Card>
  );
}

function RailHint({
  icon: Icon,
  title,
  text,
}: { icon: typeof Wallet; title: string; text: string }) {
  return (
    <Card variant="glass" className="flex gap-3">
      <div className="h-9 w-9 rounded-default bg-gradient-primary-soft flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4 text-accent-primary" />
      </div>
      <div>
        <p className="text-body-s font-semibold text-text-primary">{title}</p>
        <p className="text-caption text-text-secondary leading-relaxed mt-0.5">{text}</p>
      </div>
    </Card>
  );
}
