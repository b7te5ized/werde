import { useState } from 'react';
import { useStore, uid } from '../store';
import { describe, MAX_PER_DAY, newReminder, slotLabels } from '../customReminders';
import { enableNotifications } from '../useReminders';
import { Segmented, Sheet } from './Sheet';
import type { CustomReminder } from '../types';
import { tr } from '../i18n';

const EVERY = [30, 60, 90, 120, 180, 240, 360];
const everyLabel = (m: number) => (m < 60 ? tr(`${m} Minuten`, `${m} minutes`) : m === 60 ? tr('Stunde', 'hour') : tr(`${String(m / 60).replace('.', ',')} Stunden`, `${m / 60} hours`));

/** Your own reminders, in the Benachrichtigungen card: a list, a switch for each, and a sheet to write one. */
export function CustomReminders() {
  const { data, saveReminder } = useStore();
  const list = data.reminders ?? [];
  const [editing, setEditing] = useState<CustomReminder | null>(null);
  const [notice, setNotice] = useState('');

  /** Asks for permission once; shows a short note when it is not possible. */
  const allow = async () => {
    const r = await enableNotifications();
    if (r === 'granted') { setNotice(''); return true; }
    setNotice(r === 'unsupported'
      ? tr('Dieser Browser kann keine Mitteilungen zeigen. Auf dem iPhone werde zuerst zum Home-Bildschirm hinzufügen und dort einschalten.', 'This browser cannot show notifications. On iPhone, add werde to your Home Screen first and turn it on there.')
      : tr('Mitteilungen sind für werde blockiert. Du kannst sie in den Browser- oder iPhone-Einstellungen erlauben.', 'Notifications are blocked for werde. You can allow them in your browser or iPhone settings.'));
    return false;
  };

  const toggle = async (r: CustomReminder, on: boolean) => {
    if (on) await allow();
    saveReminder({ ...r, on, lastAt: on ? Date.now() : r.lastAt });
  };

  return (
    <div className="own-reminders">
      <h3>{tr('Eigene Erinnerungen', 'Your own reminders')}</h3>
      {list.length === 0 && <p className="muted small">{tr('Ein Satz von dir an dich, zu Zeiten, die du wählst.', 'A line from you to you, at times you choose.')}</p>}
      {list.length > 0 && (
        <ul className="reminder-list">
          {list.map((r) => (
            <li key={r.id}>
              <button type="button" className="reminder-open" onClick={() => setEditing(r)} aria-label={tr(`Erinnerung „${r.text}“ bearbeiten`, `Edit reminder “${r.text}”`)}>
                <span className="reminder-text">{r.text}</span>
                <span className="muted small">{describe(r)}</span>
              </button>
              <label className="toggle">
                <span className="sr-only">{tr('Erinnerung an', 'Reminder on')}</span>
                <input type="checkbox" checked={r.on} onChange={(e) => toggle(r, e.target.checked)} />
              </label>
            </li>
          ))}
        </ul>
      )}
      {notice && <p className="notice small" role="status">{notice}</p>}
      <button type="button" className="secondary small-btn" onClick={() => setEditing(newReminder(uid()))}>{tr('+ Erinnerung', '+ Reminder')}</button>
      <p className="muted small reminder-hint">{tr('Ohne Server kommen Erinnerungen nur, solange werde offen ist oder im Hintergrund läuft. Ist werde ganz geschlossen, bleiben sie aus.', 'Without a server, reminders only arrive while werde is open or running in the background. When werde is fully closed, they stay silent.')}</p>
      {editing && <ReminderEditor initial={editing} isNew={!list.some((r) => r.id === editing.id)} onAllow={allow} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ReminderEditor({ initial, isNew, onAllow, onClose }: {
  initial: CustomReminder; isNew: boolean; onAllow: () => Promise<boolean>; onClose: () => void;
}) {
  const { saveReminder, deleteReminder } = useStore();
  const [r, setR] = useState(initial);
  const set = (p: Partial<CustomReminder>) => setR((x) => ({ ...x, ...p }));
  const valid = r.text.trim() !== '' && (r.mode !== 'times' || r.times.some(Boolean));
  const when = slotLabels(r);

  const save = async () => {
    if (!valid) return;
    if (r.on) await onAllow();
    // start counting from now, so a time that just passed does not fire right away
    saveReminder({ ...r, text: r.text.trim(), times: r.times.filter(Boolean), lastAt: Date.now() });
    onClose();
  };
  const outside = () => (valid ? save() : onClose());

  return (
    <Sheet title={isNew ? tr('Neue Erinnerung', 'New reminder') : tr('Erinnerung', 'Reminder')} onClose={onClose} onOutside={outside}
      action={{ label: tr('Speichern', 'Save'), onClick: save, disabled: !valid }}>
      <label className="setting-row">
        <span>{tr('Was soll dich erinnern?', 'What should remind you?')}</span>
        <textarea className="reminder-input" rows={2} maxLength={200} value={r.text}
          placeholder={tr('z. B. Wie geht es mir gerade?', 'e.g. How am I feeling right now?')}
          onChange={(e) => set({ text: e.target.value })} />
      </label>

      <div className="setting-row">
        <span>{tr('Wann', 'When')}</span>
        <Segmented label={tr('Wann', 'When')} value={r.mode} onChange={(mode) => set({ mode })}
          options={[
            { value: 'times', label: tr('Feste Zeiten', 'Set times') },
            { value: 'spread', label: tr('Mal am Tag', 'Times a day') },
            { value: 'every', label: tr('Abstand', 'Interval') },
          ]} />
      </div>

      {r.mode === 'times' && (
        <div className="setting-row">
          <ul className="time-list">
            {r.times.map((t, i) => (
              <li key={i}>
                <input type="time" value={t} aria-label={tr(`Zeit ${i + 1}`, `Time ${i + 1}`)}
                  onChange={(e) => set({ times: r.times.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button type="button" className="chip-x" aria-label={tr('Zeit entfernen', 'Remove time')} disabled={r.times.length <= 1}
                  onClick={() => set({ times: r.times.filter((_, j) => j !== i) })}>×</button>
              </li>
            ))}
          </ul>
          {r.times.length < MAX_PER_DAY && (
            <button type="button" className="secondary small-btn" onClick={() => set({ times: [...r.times, nextTime(r.times)] })}>{tr('+ Zeit', '+ Time')}</button>
          )}
        </div>
      )}

      {r.mode === 'spread' && (
        <label className="setting-row">
          <span>{tr('Wie oft', 'How often')}</span>
          <span className="row">
            <input className="num" type="number" min={1} max={MAX_PER_DAY} value={r.perDay}
              onChange={(e) => set({ perDay: clamp(Number(e.target.value)) })} />
            <span className="unit-hint">{tr('Mal am Tag, gleichmässig verteilt', 'times a day, evenly spread')}</span>
          </span>
        </label>
      )}

      {r.mode === 'every' && (
        <>
          <label className="setting-row">
            <span>{tr('Alle', 'Every')}</span>
            <select value={r.everyMin} onChange={(e) => set({ everyMin: Number(e.target.value) })}>
              {EVERY.map((m) => <option key={m} value={m}>{everyLabel(m)}</option>)}
            </select>
          </label>
          <label className="setting-row">
            <span>{tr('Höchstens', 'At most')}</span>
            <span className="row">
              <input className="num" type="number" min={1} max={MAX_PER_DAY} value={r.perDay}
                onChange={(e) => set({ perDay: clamp(Number(e.target.value)) })} />
              <span className="unit-hint">{tr('Mal am Tag', 'times a day')}</span>
            </span>
          </label>
        </>
      )}

      {r.mode !== 'times' && (
        <div className="setting-row">
          <span>{tr('Zwischen', 'Between')}</span>
          <span className="row">
            <input type="time" value={r.from} onChange={(e) => set({ from: e.target.value || '09:00' })} aria-label={tr('Frühestens um', 'Not before')} />
            <span className="unit-hint">{tr('und', 'and')}</span>
            <input type="time" value={r.to} onChange={(e) => set({ to: e.target.value || '21:00' })} aria-label={tr('Spätestens um', 'Not after')} />
          </span>
        </div>
      )}

      {when.length > 0 && r.mode !== 'times' && (
        <p className="muted small" aria-live="polite">{tr('Kommt um', 'Comes at')} {when.join(' · ')}</p>
      )}

      {!isNew && (
        <button type="button" className="text-btn reminder-delete" onClick={() => { deleteReminder(r.id); onClose(); }}>{tr('Erinnerung löschen', 'Delete reminder')}</button>
      )}
    </Sheet>
  );
}

const clamp = (n: number) => Math.max(1, Math.min(MAX_PER_DAY, Math.round(n) || 1));

/** A sensible next time: three hours after the last one. */
function nextTime(times: string[]): string {
  const last = times.filter(Boolean).pop() ?? '09:00';
  const [h, m] = last.split(':').map(Number);
  return `${String(((h || 0) + 3) % 24).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}
