'use client';

import { FileUp, ImageIcon, LayoutGrid, LogOut, Rocket, Sparkles, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

interface SessionUser {
  name: string;
  email: string;
  role: string;
  founderId?: string | null;
}

const LINKS = [
  { href: '/', label: 'Copilot', icon: Sparkles },
  { href: '/import', label: 'Import', icon: FileUp },
  { href: '/studio', label: 'Studio', icon: Wand2 },
  { href: '/projects', label: 'Projects', icon: LayoutGrid },
  { href: '/visuals', label: 'Visuals', icon: ImageIcon },
];

export function FounderNav() {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive) setUser(d?.authenticated ? d.user : null);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [pathname]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    window.location.href = '/login';
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border-default/60 bg-white/60 backdrop-blur-md">
      <div className="max-w-[1080px] mx-auto px-6 h-14 flex items-center gap-6">
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="h-7 w-7 rounded-default bg-gradient-primary flex items-center justify-center">
            <Rocket className="h-4 w-4 text-white" />
          </span>
          <span className="font-display font-semibold text-text-primary">
            FundOS <span className="text-gradient">Founder</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-default text-caption font-medium transition-colors ${
                  active
                    ? 'bg-accent-primary-subtle text-accent-primary'
                    : 'text-text-secondary hover:text-text-primary hover:bg-surface-muted'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          {loaded && user ? (
            <>
              <span className="text-caption text-text-secondary hidden sm:inline">{user.name}</span>
              <button
                type="button"
                onClick={logout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-default text-caption text-text-secondary hover:text-accent-danger hover:bg-surface-muted transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </>
          ) : (
            loaded && (
              <>
                <Link
                  href="/login"
                  className="text-caption text-text-secondary hover:text-text-primary px-3 py-1.5"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="text-caption font-semibold text-white bg-gradient-primary px-3 py-1.5 rounded-default"
                >
                  Create account
                </Link>
              </>
            )
          )}
        </div>
      </div>
    </header>
  );
}
