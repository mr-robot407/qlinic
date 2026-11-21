import { useCallback, useEffect, useRef, useState } from 'react';
import { config } from '../config';
import { api, ApiError } from './api';
import type { PublicClinic, Snapshot } from './types';

const POLL_MS = 15_000;

/**
 * Live queue for one clinic. Uses the WebSocket when configured and falls
 * back to polling, so screens keep working on flaky mobile data.
 */
export function useLiveQueue(slug: string) {
  const [clinic, setClinic] = useState<PublicClinic | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [live, setLive] = useState(false);
  const [syncedAt, setSyncedAt] = useState(0);
  const wsOpen = useRef(false);

  const refresh = useCallback(async () => {
    if (!slug) return;
    try {
      const r = await api<{ clinic: PublicClinic; snapshot: Snapshot }>('GET', `/public/clinics/${slug}`);
      setClinic(r.clinic);
      setSnapshot(r.snapshot);
      setSyncedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e as ApiError);
    }
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    void refresh();
    let ws: WebSocket | null = null;
    let retry = 0;
    let stopped = false;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      if (!config.wsUrl || stopped) return;
      ws = new WebSocket(`${config.wsUrl}?clinic=${encodeURIComponent(slug)}`);
      ws.onopen = () => {
        retry = 0;
        wsOpen.current = true;
        setLive(true);
        void refresh();
        pingTimer = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send('ping'), 5 * 60_000);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as { type: string; snapshot: Snapshot };
          if (msg.type === 'queue') {
            setSnapshot(msg.snapshot);
            setSyncedAt(Date.now());
          }
        } catch {}
      };
      ws.onclose = () => {
        wsOpen.current = false;
        setLive(false);
        window.clearInterval(pingTimer);
        if (stopped) return;
        retry = Math.min(retry + 1, 6);
        reconnectTimer = window.setTimeout(connect, 1000 * 2 ** retry);
      };
    };
    connect();

    const poll = window.setInterval(() => {
      if (!wsOpen.current && document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      stopped = true;
      ws?.close();
      window.clearInterval(poll);
      window.clearInterval(pingTimer);
      window.clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [slug, refresh]);

  // `error` with a snapshot still on screen means the numbers are stale since `syncedAt`.
  return { clinic, snapshot, error, live, syncedAt, refresh };
}

/** Re-render every `ms` so countdowns and "leave by" times stay current. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}
