import type { CustomReminder, Data } from './types';
import { dayKey } from './progress';
import { tr } from './i18n';

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
const toHHMM = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;

export const MAX_PER_DAY = 24;

/** A reminder that fires this late after its time is still shown (the browser may have been asleep). After that it is skipped. */
const GRACE_MIN = 20;

export function newReminder(id: string): CustomReminder {
  return { id, text: '', on: true, mode: 'times', times: ['09:00'], from: '09:00', to: '21:00', everyMin: 180, perDay: 3, lastAt: 0 };
}

/** The times of day (minutes after midnight, ascending) at which this reminder comes. */
export function slots(r: CustomReminder): number[] {
  const from = toMin(r.from);
  let to = toMin(r.to);
  if (to <= from) to += 24 * 60; // window that crosses midnight
  const n = Math.max(1, Math.min(MAX_PER_DAY, Math.round(r.perDay) || 1));
  let out: number[];
  if (r.mode === 'times') out = r.times.filter(Boolean).map(toMin);
  else if (r.mode === 'every') {
    const step = Math.max(15, r.everyMin || 60);
    out = [];
    for (let m = from; m <= to && out.length < n; m += step) out.push(m);
  } else {
    out = n === 1 ? [from] : Array.from({ length: n }, (_, i) => Math.round(from + (i * (to - from)) / (n - 1)));
  }
  return [...new Set(out.map((m) => m % (24 * 60)))].sort((a, b) => a - b);
}

/** The same, as "09:00" strings, to show in the editor. */
export const slotLabels = (r: CustomReminder) => slots(r).map(toHHMM);

/** The reminders that are due now: their time has come in the last few minutes and they have not been shown since. */
export function dueReminders(now: Date, data: Pick<Data, 'reminders' | 'restDays' | 'settings'>): CustomReminder[] {
  if (data.restDays.includes(dayKey(now)) || data.settings.restUntil > now.getTime()) return [];
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const yesterday = new Date(midnight); yesterday.setDate(yesterday.getDate() - 1);
  const t = now.getTime();
  return (data.reminders ?? []).filter((r) => {
    if (!r.on || !r.text.trim()) return false;
    // look at today's and yesterday's slots, so a time just before midnight still counts just after it
    for (const base of [midnight, yesterday]) {
      for (const m of slots(r)) {
        const at = new Date(base); at.setMinutes(m);
        const ts = at.getTime();
        if (ts <= t && t - ts < GRACE_MIN * 60_000 && r.lastAt < ts) return true;
      }
    }
    return false;
  });
}

/** One line under each reminder in the list: when it comes. */
export function describe(r: CustomReminder): string {
  const list = slotLabels(r);
  if (r.mode === 'times') return list.join(' · ');
  if (r.mode === 'every') {
    const h = r.everyMin / 60;
    const every = r.everyMin % 60 === 0
      ? tr(h === 1 ? 'Jede Stunde' : `Alle ${h} Stunden`, h === 1 ? 'Every hour' : `Every ${h} hours`)
      : tr(`Alle ${r.everyMin} Minuten`, `Every ${r.everyMin} minutes`);
    return `${every}: ${list.join(" · ")}`;
  }
  return tr(`${list.length}× am Tag: `, `${list.length}× a day: `) + list.join(' · ');
}
