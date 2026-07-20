'use client';

import { cn } from '@fundos/ui';
import {
  Bell,
  Briefcase,
  LayoutDashboard,
  MessageSquare,
  PieChart,
  Search,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AuthStatus } from './auth-status';

const navItems = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Discover', href: '/discover', icon: Search },
  { name: 'Portfolio', href: '/portfolio', icon: Briefcase },
  { name: 'Activity', href: '/activity', icon: PieChart },
];

const secondaryNavItems = [
  { name: 'Ask AI', href: '/ai', icon: MessageSquare },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r border-white/60 bg-white/70 backdrop-blur-glass flex flex-col">
      <div className="p-6">
        <div className="flex items-center gap-2 font-display text-h3 font-semibold text-text-primary">
          <div className="h-8 w-8 rounded-default bg-gradient-primary shadow-glow-primary flex items-center justify-center">
            <span className="text-white text-body-s italic font-black">F</span>
          </div>
          <span className="text-gradient">FundOS</span>
        </div>
      </div>

      <nav className="flex-1 px-4 space-y-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                'group flex items-center gap-3 px-3 py-2.5 text-body-s font-medium rounded-small transition-all',
                isActive
                  ? 'bg-gradient-primary-soft text-accent-primary shadow-subtle border-l-[3px] border-accent-primary pl-[9px]'
                  : 'text-text-secondary hover:bg-white/60 hover:text-accent-primary',
              )}
            >
              <item.icon
                className={cn('h-5 w-5', isActive ? 'text-accent-primary' : 'text-text-secondary')}
              />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="px-4 py-6 space-y-1 border-t border-border-default">
        {secondaryNavItems.map((item) => (
          <Link
            key={item.name}
            href={item.href}
            className="group flex items-center gap-3 px-3 py-2.5 text-body-s font-medium text-text-secondary rounded-small hover:bg-surface-muted transition-all"
          >
            <item.icon className="h-5 w-5" />
            {item.name}
          </Link>
        ))}

        <AuthStatus />
      </div>
    </aside>
  );
}

interface TopbarProps {
  breadcrumbs?: { label: string; href?: string }[] | undefined;
}

export function Topbar({ breadcrumbs }: TopbarProps) {
  return (
    <header className="fixed top-0 right-0 z-30 h-[72px] left-64 bg-white/70 backdrop-blur-glass border-b border-white/60 px-8 flex items-center justify-between">
      <div className="flex-1 max-w-md relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-tertiary" />
        <input
          type="text"
          placeholder="Search projects, investors..."
          className="w-full h-11 pl-10 pr-4 rounded-default border border-border-default bg-white/60 text-body-s focus:outline-none focus:ring-2 focus:ring-accent-primary/40 focus:border-accent-primary transition-all"
        />
      </div>

      <div className="flex items-center gap-4">
        <button className="h-11 px-5 rounded-default bg-gradient-primary text-white text-body-s font-semibold shadow-glow-primary hover:brightness-110 hover:-translate-y-0.5 transition-all">
          Connect Wallet
        </button>
        <div className="h-10 w-10 rounded-full bg-surface-muted flex items-center justify-center relative cursor-pointer hover:bg-border-default transition-all">
          <Bell className="h-5 w-5 text-text-secondary" />
          <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-accent-danger border-2 border-white"></span>
        </div>
      </div>
    </header>
  );
}
