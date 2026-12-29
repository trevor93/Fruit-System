// The part of the Fruit Agent that never waits to be asked (proactive.ts says what). While the app is open it tells the
// person what came up: a message in the chat, a card at the top of whatever screen is open, the phone's own notification
// and one ring. It writes nothing without a word from them. Each thing is said once.
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { dayLine, nudges, oddPayments, waitingPayments, type Nudge } from '@fruit/shared';
import { useApp, useCan, useUser, type Screen } from '@/lib/store';
import { useT } from '@/i18n';
import { press, tell } from '@/lib/assistant';
import { useAgentOn } from '@/lib/care';
import { DEMO, IN_APP } from '@/lib/env';
import { haptic } from '@/lib/feedback';
import { notify, ring } from '@/lib/phone';
import { HermesIcon } from './ServiceIcons';

const QUIET = 90_000; // between two things that can wait
export function useNudges(): Nudge[] {
  const data = useApp((s) => s.data);
  const lang = useApp((s) => s.lang);
  const minute = useApp((s) => Math.floor(s.now / 30_000));
  const user = useUser();
  return useMemo(() => { const a = useApp.getState().actor(); return a && data.businesses.length ? nudges(data, new Date(), lang, a) : []; }, [data, lang, minute, user?.id]);
}
/** How many questions of the agent wait for a word: the number on its button. */
export function useWaiting(): number {
  const data = useApp((s) => s.data);
  const can = useCan();
  return useMemo(() => { const day = Date.now() - 36 * 3600_000; return (can('sell') ? waitingPayments(data).filter((t) => Date.parse(t.tx_time) > day).length : 0) + (can('reconcile') ? oddPayments(data).length : 0); }, [data.mpesa_txns, data.staff]);
}

export function AgentRunner() {
  const t = useT();
  const on = useAgentOn();
  const list = useNudges();
  const ready = useApp((s) => !!s.userId && s.recalled === s.userId);
  const told = useApp((s) => s.told);
  const live = useApp((s) => s.live);
  const screen = useApp((s) => s.screen);
  const [card, setCard] = useState<Nudge | null>(null);
  const [last, setLast] = useState(0);
  useEffect(() => {
    if (!ready || !on || live) return;
    const fresh = list.filter((n) => !told.includes(n.key));
    if (!fresh.length) return;
    const s = useApp.getState();
    const a = s.actor();
    if (!a) return;
    const wait = setTimeout(() => {
      const first = fresh[0]!;
      const say = (keys: string[], n: Nudge, text?: string) => {
        useApp.setState((x) => ({ told: [...x.told, ...keys] }));
        tell(n, text);
        setLast(Date.now());
        if (useApp.getState().screen !== 'msaidizi') setCard(n);
        if (n.urgent) { ring(); haptic(40); }
        if (IN_APP || document.hidden) void notify(n.title, n.body, n.key, n.kind === 'payment' ? '/?ask=1' : `/?go=${n.go}`, n.urgent);
      };
      // Many at once is the first opening of the day: one greeting and the first thing, not a row of alerts.
      if (fresh.length > 2) say(fresh.map((n) => n.key), first, `${dayLine(s.data, new Date(), s.lang, a)}\n${first.title}. ${first.body}${fresh.length > 1 ? ` ${t.and_more(fresh.length - 1)}` : ''}`.trim());
      else if (first.urgent || Date.now() - last > QUIET) say([first.key], first);
    }, 700);
    return () => clearTimeout(wait);
  }, [list, told, ready, on, live, last]);
  // The card leaves when its reason is gone, when it was read, when the agent stops (it would cover the payment notice), and by itself.
  const still = card && on && list.some((n) => n.key === card.key) && screen !== 'msaidizi' && !live;
  useEffect(() => { if (!card) return; const x = setTimeout(() => setCard(null), card.urgent ? 20_000 : 11_000); return () => clearTimeout(x); }, [card]);
  // The sample book only: a payment comes in by itself, so the agent can be seen catching it.
  useEffect(() => {
    if (!DEMO || !ready || sessionStorage.getItem('fruit:sample')) return;
    const x = setTimeout(() => { sessionStorage.setItem('fruit:sample', '1'); void import('@/lib/sample').then((m) => m.samplePayment()); }, 25_000);
    return () => clearTimeout(x);
  }, [ready]);
  return (
    <AnimatePresence>
      {still && (
        <motion.aside key={card.key} role="status" data-testid="agent-card" initial={{ opacity: 0, y: -28, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.6, bottom: 0 }} onDragEnd={(_, i) => { if (i.offset.y < -30) setCard(null); }}
          className="deep no-print fixed inset-x-3 top-[calc(env(safe-area-inset-top)+8px)] z-[65] mx-auto max-w-[496px] rounded-panel border border-rule bg-[var(--surface-2)] p-3 shadow-3">
          <div className="flex items-start gap-3">
            <button onClick={() => { setCard(null); useApp.getState().go('msaidizi'); }} className="flex min-w-0 flex-1 items-start gap-3 text-left">
              <HermesIcon className="h-10 w-10 shrink-0" />
              <span className="min-w-0"><span className="block break-words text-s16 font-bold leading-snug">{card.title}</span><span className="block break-words text-s14 text-dim">{card.body}</span></span>
            </button>
            <button onClick={() => setCard(null)} aria-label={t.close} className="press -mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-dim"><X size={20} /></button>
          </div>
          {!!card.chips.length && <div className="no-bar mt-2 flex gap-2 overflow-x-auto pl-[52px]">{card.chips.slice(0, 3).map((x, i) => (
            <button key={x.label} onClick={() => { haptic(); setCard(null); void press(x).then((r) => { if (r[0]) useApp.getState().toast(r[0].text.split('\n')[0]!, r[0].confirm ? 'warn' : 'ok'); if (r[0]?.confirm) useApp.getState().go('msaidizi' as Screen); }); }}
              className={`press min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-4 text-[15px] font-bold ${i === 0 ? 'bg-orange text-black' : 'border border-edge'}`}>{x.label}</button>
          ))}</div>}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
