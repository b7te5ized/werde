import { useEffect, useRef } from 'react';
import { useStore } from './store';
import { nudges, shouldNudge, showNudge } from './reminders';
import { dueReminders } from './customReminders';

/** Checks the 5-hour rule every minute while werde is open or in the background. */
export function useReminders() {
  const { data, saveSettings, markReminders } = useStore();
  const { settings, logs, restDays } = data;
  const lastLog = logs.reduce((m, l) => Math.max(m, l.at), 0);
  const lastActivity = Math.max(lastLog, settings.firstOpenedAt);

  useEffect(() => {
    if (!settings.remindersOn) return;
    const tick = async () => {
      const now = new Date();
      if (!shouldNudge(now, lastActivity, settings, restDays)) return;
      const ok = await showNudge(nudges()[now.getDate() % nudges().length]);
      if (ok) saveSettings({ lastNudgeAt: now.getTime() });
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [settings, lastActivity, saveSettings, restDays]);

  // Your own reminders: checked every 30 seconds, each shown once per time.
  const { reminders } = data;
  const mark = useRef(markReminders);
  mark.current = markReminders;
  // shown in this session, so overlapping checks never show the same one twice
  const fired = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!reminders?.some((r) => r.on)) return;
    const tick = async () => {
      const now = new Date();
      const seen = reminders.map((r) => ({ ...r, lastAt: Math.max(r.lastAt, fired.current[r.id] ?? 0) }));
      const due = dueReminders(now, { reminders: seen, restDays, settings });
      if (!due.length) return;
      for (const r of due) fired.current[r.id] = now.getTime();
      const shown: string[] = [];
      for (const r of due) if (await showNudge(r.text.trim(), `werde-r-${r.id}`)) shown.push(r.id);
      if (shown.length) mark.current(shown, now.getTime());
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    // coming back to the app (e.g. phone unlocked) checks right away
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [reminders, restDays, settings]);
}

export async function enableNotifications(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    const p = await Notification.requestPermission();
    return p === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
