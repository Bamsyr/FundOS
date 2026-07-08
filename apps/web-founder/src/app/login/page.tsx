'use client';

import { Button, Card } from '@fundos/ui';
import { Loader2, LogIn } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Sign-in failed');
      } else {
        router.push('/');
        router.refresh();
      }
    } catch {
      setError('Network error');
    }
    setBusy(false);
  }

  return (
    <main className="px-6 py-16 max-w-md mx-auto animate-fade-up">
      <Card variant="glass" className="space-y-5">
        <div>
          <h1 className="text-h2 font-display font-semibold text-text-primary">
            Sign in <span className="text-gradient">as a founder</span>
          </h1>
          <p className="text-body-s text-text-secondary mt-1">
            Access your projects and run founder actions.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-text-secondary">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-text-secondary">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
            />
          </label>

          {error && <p className="text-caption text-accent-danger">{error}</p>}

          <Button type="submit" size="md" disabled={busy} className="w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
            Sign in
          </Button>
        </form>

        <p className="text-caption text-text-tertiary">
          No account?{' '}
          <Link href="/signup" className="text-accent-primary font-semibold hover:underline">
            Create one
          </Link>
          . Demo founder: <code className="text-text-secondary">yassine@fundos.io</code> /{' '}
          <code className="text-text-secondary">Demo1234!</code>
        </p>
      </Card>
    </main>
  );
}
