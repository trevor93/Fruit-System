// Where a notification, an alarm or a shared message opens the app: /?go=mpesa, /?ask=1 (the agent's question), /?live=1,
// /?event=<id>&day=<day>&done=1 (the alarm was answered), /?sms=<an M-Pesa message shared to the app>. It waits for the PIN.
import { finishEvent } from '@fruit/shared';
import { useApp, type Screen } from './store';
import { send } from './assistant';

let waiting: URLSearchParams | null = null;
try { const q = new URLSearchParams(window.location.search); if (['go', 'ask', 'live', 'event', 'sms'].some((k) => q.has(k))) { waiting = q; window.history.replaceState(window.history.state, '', window.location.pathname); } } catch { /* no address */ }
/** Follow the link once somebody is in. */
export function follow(): void {
  const q = waiting;
  const s = useApp.getState();
  if (!q || !s.userId || s.recalled !== s.userId) return;
  waiting = null;
  const event = s.data.calendar_events.find((e) => e.id === q.get('event') && !e.deleted_at);
  const day = q.get('day') ?? '';
  if (event && q.get('done') === '1' && !event.done_dates.includes(day)) s.act((d, a) => finishEvent(d, a, event.id, day), s.lang === 'sw' ? 'Tayari' : 'Done', true);
  if (event) s.go('kalenda', day);
  else if (q.get('sms')) { s.go('msaidizi'); void send(q.get('sms')!); }
  else if (q.has('live')) useApp.setState({ live: true });
  else if (q.has('ask')) s.go('msaidizi');
  else if (q.get('go')) s.go(q.get('go') as Screen);
}
