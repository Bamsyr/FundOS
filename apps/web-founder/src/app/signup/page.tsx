'use client';

import { Button, Card } from '@fundos/ui';
import { Loader2, Rocket } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    companyName: '',
    email: '',
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not create the account');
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
            Create your <span className="text-gradient">founder account</span>
          </h1>
          <p className="text-body-s text-text-secondary mt-1">
            One account to create, publish and share projects with investors.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-caption font-semibold text-text-secondary">First name</span>
              <input
                value={form.firstName}
                onChange={set('firstName')}
                className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-caption font-semibold text-text-secondary">Last name</span>
              <input
                value={form.lastName}
                onChange={set('lastName')}
                className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-text-secondary">Company (optional)</span>
            <input
              value={form.companyName}
              onChange={set('companyName')}
              className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-text-secondary">Email</span>
            <input
              type="email"
              value={form.email}
              onChange={set('email')}
              required
              className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-semibold text-text-secondary">
              Password (min 8 chars)
            </span>
            <input
              type="password"
              value={form.password}
              onChange={set('password')}
              required
              minLength={8}
              className="h-10 px-3 rounded-default border border-border-default bg-white/70 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40"
            />
          </label>

          {error && <p className="text-caption text-accent-danger">{error}</p>}

          <Button type="submit" size="md" disabled={busy} className="w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
            Create account
          </Button>
        </form>

        <p className="text-caption text-text-tertiary">
          Already have an account?{' '}
          <Link href="/login" className="text-accent-primary font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}
