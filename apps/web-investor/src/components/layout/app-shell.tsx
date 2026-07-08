'use client';

import type React from 'react';
import { NotificationToaster } from './notification-toaster';
import { Sidebar, Topbar } from './shell';

interface AppShellProps {
  children: React.ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
}

export function AppShell({ children, breadcrumbs }: AppShellProps) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <div className="pl-64">
        <Topbar breadcrumbs={breadcrumbs} />
        <main className="pt-[calc(72px+1rem)] px-8 pb-12 max-w-[1400px] mx-auto">{children}</main>
      </div>
      <NotificationToaster />
    </div>
  );
}
