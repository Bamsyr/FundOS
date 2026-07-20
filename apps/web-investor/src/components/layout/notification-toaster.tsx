'use client';

import { Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface Notif {
  id: string;
  title: string;
  message: string;
  level?: string;
  // biome-ignore lint/suspicious/noExplicitAny: metadata json
  metadata?: any;
}

/**
 * Polls the investor's unread notifications and pops them as toasts.
 * When a founder shares a project in the investor's sector, it surfaces here
 * in real time. Shown notifications are marked read so they don't repeat.
 */
export function NotificationToaster() {
  const [toasts, setToasts] = useState<Notif[]>([]);
  const seen = useRef<Set<string>>(new Set());

  const dismiss = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    const markRead = (ids: string[]) =>
      fetch('/api/notifications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids }),
      }).catch(() => {});

    const poll = async () => {
      try {
        const res = await fetch('/api/notifications');
        if (!res.ok) return;
        const { notifications } = (await res.json()) as { notifications: Notif[] };
        const fresh = (notifications ?? []).filter((n) => !seen.current.has(n.id));
        if (!fresh.length || !active) return;
        for (const n of fresh) seen.current.add(n.id);
        setToasts((t) => [...fresh, ...t].slice(0, 4));
        markRead(fresh.map((n) => n.id));
        // auto-dismiss each after 9s
        for (const n of fresh) setTimeout(() => active && dismiss(n.id), 9000);
      } catch {
        /* ignore */
      }
    };

    poll();
    const iv = setInterval(poll, 12000);
    return () => {
      active = false;
      clearInterval(iv);
    };
  }, [dismiss]);

  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-6 right-6 z-[60] flex flex-col gap-3 w-[360px] max-w-[calc(100vw-2rem)]">
      {toasts.map((n) => (
        <div
          key={n.id}
          className="glass rounded-large p-4 shadow-glow-primary border-gradient animate-fade-up"
        >
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-default bg-gradient-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-body-s font-semibold text-text-primary">{n.title}</p>
              <p className="text-caption text-text-secondary mt-0.5">{n.message}</p>
            </div>
            <button
              type="button"
              onClick={() => dismiss(n.id)}
              className="text-text-tertiary hover:text-text-primary shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
