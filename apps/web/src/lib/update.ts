// A new version of the app. It is fetched in the background and takes over only when nobody can lose anything by it:
// on the lock screen, or put away on the home screen with nothing open. Otherwise it waits for the next opening.
import { registerSW } from 'virtual:pwa-register';
import { homeOf, saved, useApp } from './store';
import { anyOpen } from './backstack';
import { mayReload, type Moment } from './calm';

const moment = (): Moment => {
  const s = useApp.getState();
  return {
    phase: s.phase, userId: s.userId, atHome: s.screen === homeOf(s.data.staff.find((x) => x.id === s.userId)?.role), hidden: document.visibilityState === 'hidden',
    overlay: anyOpen(), order: window.location.pathname.startsWith('/o/'), saved: saved(),
  };
};
const HOUR = 3_600_000;

export function startUpdates(): void {
  const take = registerSW({
    immediate: true,
    onNeedRefresh: () => {
      const look = () => { if (!mayReload(moment())) return; stop(); document.removeEventListener('visibilitychange', look); void take(true); };
      const stop = useApp.subscribe(look);
      document.addEventListener('visibilitychange', look);
      look();
    },
    // A phone keeps the app open for days: ask for a new version when it is picked up again, once an hour at most.
    onRegisteredSW: (_url, r) => {
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < HOUR) return;
        last = Date.now();
        void r?.update().catch(() => undefined);
      });
    },
  });
}
