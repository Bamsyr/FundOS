'use client';

import { cn } from '@fundos/ui';
import { LogIn, LogOut, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

interface SessionUser {
  name: string;
  email: string;
  role: string;
  investorId: string | null;
}

export function AuthStatus() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active) setUser(d?.user ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    router.push('/login');
    router.refresh();
  }

  if (loading) {
    return <div className="mt-8 h-16 rounded-default bg-white/40 animate-pulse" />;
  }

  if (!user) {
    return (
      <Link
        href="/login"
        className="mt-8 flex items-center gap-3 p-3 rounded-default bg-gradient-primary-soft border border-accent-primary/20 text-accent-primary font-semibold text-body-s hover:shadow-medium transition-all"
      >
        <LogIn className="h-5 w-5" />
        Sign in
      </Link>
    );
  }

  const initials =
    user.name
      .split(' ')
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'U';

  return (
    <div className="mt-8 p-3 rounded-default glass flex items-center gap-3">
      <div className="h-10 w-10 rounded-full bg-gradient-primary-soft flex items-center justify-center font-bold text-accent-primary shrink-0">
        {initials || <User className="h-5 w-5" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-body-s font-semibold text-text-primary truncate">{user.name}</p>
        <div
          className={cn(
            'mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold',
            user.investorId
              ? 'bg-accent-success/10 text-accent-success'
              : 'bg-surface-muted text-text-tertiary',
          )}
        >
          {user.investorId ? 'INVESTOR · LIVE' : user.role.toUpperCase()}
        </div>
      </div>
      <button
        type="button"
        onClick={logout}
        title="Sign out"
        className="h-8 w-8 rounded-default flex items-center justify-center text-text-tertiary hover:text-accent-danger hover:bg-red-50 transition-colors"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
