'use client';

import { Button, Card } from '@fundos/ui';
import { Loader2, LogIn, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('sarah@fundos.io');
  const [password, setPassword] = useState('Demo1234!');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? 'Login failed');
        return;
      }
      router.push('/ai');
      router.refresh();
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <Card variant="glass" className="w-full max-w-md p-8 space-y-6 animate-fade-up">
        <div className="flex flex-col items-center text-center gap-3">
          <div className="h-12 w-12 rounded-default bg-gradient-primary shadow-glow-primary flex items-center justify-center">
            <Sparkles className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-h2 font-display font-semibold text-text-primary">
              Welcome to <span className="text-gradient">FundOS</span>
            </h1>
            <p className="text-body-s text-text-secondary mt-1">
              Sign in to access your copilot & portfolio.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-caption font-semibold text-text-secondary">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className="w-full h-11 px-4 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary transition-all"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="text-caption font-semibold text-text-secondary">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className="w-full h-11 px-4 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary transition-all"
            />
          </div>

          {error && (
            <p className="text-body-s text-accent-danger bg-red-50 rounded-default px-3 py-2">{error}</p>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
            Sign in
          </Button>
        </form>

        <p className="text-caption text-text-tertiary text-center">
          Demo: <span className="font-medium text-text-secondary">sarah@fundos.io</span> /{' '}
          <span className="font-medium text-text-secondary">Demo1234!</span>
        </p>
      </Card>
    </main>
  );
}
