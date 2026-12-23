// The frame (ported from the Water System): a slim header with the client's name; the tabs Today, Sell, Stock, Debts,
// Assistant and More; and three floating buttons in the thumb zone: Hermes, the menu (every screen) and "+" (quick
// actions). The buttons step aside while a page shows its own bottom bar that needs the room (Sell's basket).
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Apple, BarChart3, Bell, ChevronRight, CloudOff, HandCoins, Home, LayoutGrid, Lock as LockIcon, LogOut, Maximize2, Menu, Mic, NotebookPen, Package, Plus, Printer, RefreshCw,
  Settings, ShieldCheck, ShoppingBasket, Store, Trash2, Truck, UserCog, Users, Wallet, X,
} from 'lucide-react';
import { alerts, isUnpaid, type Action } from '@fruit/shared';
import { useApp, useCan, useUser, type Screen } from '@/lib/store';
import { useBiz, useT } from '@/i18n';
import { useBackClose } from '@/lib/backstack';
import { Wordmark } from '@/brand/Logo';
import { HermesIcon, MpesaIcon, WhatsAppIcon } from './ServiceIcons';
import { Page, Pill, Sheet, cx } from './ui';
import { ChatPanel } from '@/features/Msaidizi';

const ease = [0.22, 1, 0.36, 1] as const;
type Icon = ComponentType<{ className?: string; size?: number }>;

/** A face: the person's photo, or their initials. */
export function Avatar({ name, photo, size = 36, tone = 'brand', className }: { name: string; photo?: string | null; size?: number; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'neutral'; className?: string }) {
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return photo ? <img src={photo} alt="" className={cx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
    : <span className={cx('nm-avatar shrink-0 font-bold', `nm-tone-${tone}`, className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials}</span>;
}

/** Nothing to say when all is well: the pill shows only while something is waiting, sending or offline. */
export function SyncPill() {
  const t = useT();
  const { state, waiting } = useApp((s) => s.sync);
  if (state === 'local' || state === 'synced') return null;
  const off = state === 'offline';
  return <Pill tone={off ? 'ripe' : 'dim'}>{off ? <CloudOff size={14} /> : <RefreshCw size={14} />}{off ? t.sync_offline(waiting) : state === 'pending' ? t.sync_waiting(waiting) : t.sync_busy}</Pill>;
}

export function Header() {
  const t = useT();
  const user = useUser();
  const b = useBiz();
  const go = useApp((s) => s.go);
  const unread = useApp((s) => s.data.notifications.filter((n) => !n.read_at).length);
  return (
    <header className="deep no-print sticky top-0 z-30 border-b border-line bg-ground pt-safe">
      <div className="mx-auto flex h-[60px] max-w-[520px] items-center justify-between gap-2 px-4">
        <Wordmark name={b?.name ?? ''} brand={b?.brand_key ?? 'custom'} size={22} />
        <div className="flex shrink-0 items-center gap-1">
          <SyncPill />
          <button onClick={() => go('arifa')} className="press relative grid h-12 w-11 place-items-center" aria-label={t.arifa}><Bell size={22} />{unread > 0 && <span className="absolute right-1.5 top-2 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg)] bg-orange box-content" />}</button>
          {user && <button onClick={() => go('mipangilio', 'profile')} className="press grid h-12 w-11 place-items-center" aria-label={t.my_profile}><Avatar name={user.name} photo={user.photo} size={34} /></button>}
        </div>
      </div>
    </header>
  );
}

interface Link { s: Screen; label: string; icon: Icon | ComponentType<{ className?: string }>; need?: Action | Action[]; brand?: boolean }
export function useLinks(): Link[] {
  const t = useT();
  const user = useUser();
  const can = useCan();
  const all: Link[] = [
    { s: 'leo', label: t.tab_leo, icon: Home, need: ['sell', 'stock'] },
    { s: 'uza', label: t.tab_uza, icon: ShoppingBasket, need: 'sell' },
    { s: 'stoo', label: t.tab_stoo, icon: Package, need: 'stock' },
    { s: 'madeni', label: t.tab_madeni, icon: NotebookPen, need: ['debt_record', 'debt_pay'] },
    { s: 'msaidizi', label: t.tab_msaidizi, icon: HermesIcon, brand: true },
    { s: 'oda', label: t.oda, icon: Truck, need: ['orders', 'orders_own'] },
    { s: 'nunua', label: t.nunua, icon: Store, need: 'buy' },
    { s: 'upotevu', label: t.upotevu, icon: Trash2, need: 'spoil' },
    { s: 'funga', label: t.funga, icon: LockIcon, need: 'close_own' },
    { s: 'mpesa', label: t.mpesa, icon: MpesaIcon, need: 'reconcile', brand: true },
    { s: 'wasambazaji', label: t.wasambazaji, icon: HandCoins, need: 'suppliers' },
    { s: 'matumizi', label: t.matumizi, icon: Wallet, need: 'expenses' },
    { s: 'ripoti', label: t.ripoti, icon: BarChart3, need: 'reports' },
    { s: 'leseni', label: t.leseni, icon: ShieldCheck, need: 'compliance' },
    { s: 'wateja', label: t.wateja, icon: Users, need: 'customers' },
    { s: 'wafanyakazi', label: t.wafanyakazi, icon: UserCog, need: 'staff_admin' },
    { s: 'outbox', label: t.outbox, icon: WhatsAppIcon, need: 'reminders', brand: true },
    { s: 'printables', label: t.printables, icon: Printer, need: 'settings' },
    { s: 'mipangilio', label: t.mipangilio, icon: Settings },
  ];
  return user ? all.filter((l) => !l.need || [l.need].flat().some(can)) : [];
}
const TABS: Screen[] = ['leo', 'uza', 'stoo', 'madeni', 'msaidizi'];
/** The tabs in swipe order. A rider has Orders, Assistant and More. */
export function useTabs(): Link[] {
  const t = useT();
  const user = useUser();
  const links = useLinks();
  const tabs = user?.role === 'delivery' ? (['oda', 'msaidizi'] as Screen[]) : TABS;
  return [...links.filter((l) => tabs.includes(l.s)), { s: 'zaidi', label: t.tab_zaidi, icon: LayoutGrid }];
}

export function BottomNav() {
  const t = useT();
  const screen = useApp((s) => s.screen);
  const go = useApp((s) => s.go);
  const tabs = useTabs();
  useEffect(() => {
    document.documentElement.style.setProperty('--tab-h', '64px');
    return () => { document.documentElement.style.setProperty('--tab-h', '0px'); };
  }, []);
  const active = tabs.some((x) => x.s === screen) ? screen : 'zaidi';
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-safe" aria-label={t.menu}>
      <div className="mx-auto grid h-16 max-w-[520px]" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(({ s, icon, label, brand }) => {
          const on = active === s;
          const I = icon as Icon;
          return (
            <button key={s} onClick={() => go(s)} aria-current={on ? 'page' : undefined} className={cx('press flex min-w-0 flex-col items-center justify-center gap-0.5', on ? 'text-ink' : 'text-dim')}>
              <span className={cx('nm-tab-pill', on && 'tint-orange text-accent')}>{brand ? <I className={cx('h-6 w-6', !on && 'opacity-75')} /> : <I size={22} />}</span>
              <span className="max-w-full truncate px-0.5 text-[12px] font-semibold leading-4">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** How many things wait on each screen. */
export function useBadges(): Partial<Record<Screen, number>> {
  const data = useApp((s) => s.data);
  const now = useApp((s) => Math.floor(s.now / 300_000));
  return {
    mpesa: data.mpesa_txns.filter((x) => x.status === 'unmatched' || x.status === 'suspicious').length,
    outbox: data.outbox.filter((o) => o.status === 'draft' && !o.deleted_at).length,
    oda: data.orders.filter((o) => isUnpaid(o) && (o.status === 'delivered' || o.status === 'collected')).length,
    leseni: data.businesses.length ? alerts(data, new Date(now * 300_000), 'en').filter((a) => a.go === 'leseni' && a.severity === 'alarm').length : 0,
  };
}

/** More: every screen that is not a tab, and log out. */
export function More() {
  const t = useT();
  const go = useApp((s) => s.go);
  const signOut = useApp((s) => s.signOut);
  const links = useLinks();
  const tabs = new Set(useTabs().map((x) => x.s));
  const badge = useBadges();
  return (
    <Page title={t.tab_zaidi}>
      <div className="nm-card divide-y divide-line overflow-hidden">
        {links.filter((l) => !tabs.has(l.s)).map((l) => {
          const I = l.icon as Icon;
          return (
            <button key={l.s} onClick={() => go(l.s)} className="flex min-h-[60px] w-full items-center gap-3 px-4 text-left active:bg-sunk">
              {l.brand ? <span className="grid h-9 w-9 shrink-0 place-items-center"><I className="h-7 w-7" /></span> : <span className="nm-disc h-9 w-9"><I size={18} /></span>}
              <span className="min-w-0 flex-1 text-s16 font-semibold">{l.label}</span>
              {!!badge[l.s] && <Pill tone="rot">{badge[l.s]}</Pill>}
              <ChevronRight size={18} className="text-dim" />
            </button>
          );
        })}
      </div>
      <button onClick={signOut} className="press mt-4 flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-4 text-s16 font-semibold text-dim"><LogOut size={20} />{t.log_out}</button>
    </Page>
  );
}

function SidePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const user = useUser();
  const b = useBiz();
  const screen = useApp((s) => s.screen);
  const go = useApp((s) => s.go);
  const signOut = useApp((s) => s.signOut);
  const links = useLinks();
  const badge = useBadges();
  const closeRef = useRef<HTMLButtonElement>(null);
  useBackClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', k);
    closeRef.current?.focus();
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={t.menu}>
          <motion.button aria-label={t.close} className="absolute inset-0 bg-[var(--scrim)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.nav className="absolute inset-y-0 left-0 flex w-[min(304px,calc(100vw-56px))] flex-col deep overflow-y-auto rounded-r-panel border-r border-line bg-surface px-3 pb-safe pt-safe shadow-3"
            initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.32, ease } }} exit={{ opacity: 0, x: -16, transition: { duration: 0.18 } }}>
            <div className="flex items-center justify-between gap-3 pl-3 pt-3">
              <Wordmark name={b?.name ?? ''} brand={b?.brand_key ?? 'custom'} size={22} />
              <button ref={closeRef} onClick={onClose} aria-label={t.close} className="grid h-12 w-12 shrink-0 place-items-center rounded-full"><X size={22} /></button>
            </div>
            <div className="mt-3 grid gap-0.5">
              {links.map((l) => {
                const I = l.icon as Icon;
                const on = screen === l.s;
                return (
                  <button key={l.s} onClick={() => { onClose(); go(l.s); }} aria-current={on ? 'page' : undefined} className={cx('flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-s16 font-semibold', on ? 'bg-sunk text-ink' : 'text-ink')}>
                    {l.brand ? <I className="h-[22px] w-[22px]" /> : <I size={20} className={on ? 'text-accent' : 'text-dim'} />}
                    <span className="min-w-0 flex-1 truncate">{l.label}</span>
                    {!!badge[l.s] && <Pill tone="rot">{badge[l.s]}</Pill>}
                  </button>
                );
              })}
            </div>
            <div className="mt-auto border-t border-line pt-3">
              {user && (
                <button onClick={() => { onClose(); go('mipangilio', 'profile'); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left">
                  <Avatar name={user.name} photo={user.photo} size={40} />
                  <span className="min-w-0"><span className="block truncate text-s16 font-semibold">{user.name}</span><span className="block text-s14 text-dim">{t.my_profile}</span></span>
                </button>
              )}
              <button onClick={() => { onClose(); signOut(); }} className="mb-4 flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-s16 font-semibold text-dim"><LogOut size={20} />{t.log_out}</button>
            </div>
          </motion.nav>
        </div>
      )}
    </AnimatePresence>
  );
}

/** The three floating buttons and what they open. */
/** Reading down a list needs the whole width, so the buttons leave while it scrolls down and return on the way up. */
function useAway(screen: Screen) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    setAway(false);
    let y = window.scrollY;
    const on = () => { const n = Math.max(0, window.scrollY); if (Math.abs(n - y) < 12) return; setAway(n > y && n > 40); y = n; };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [screen]);
  return away;
}
export function FloatingStack() {
  const t = useT();
  const can = useCan();
  const screen = useApp((s) => s.screen);
  const go = useApp((s) => s.go);
  const [menu, setMenu] = useState(false);
  const [fab, setFab] = useState(false);
  const [agent, setAgent] = useState(false);
  useEffect(() => { setFab(false); setMenu(false); }, [screen]);
  useBackClose(fab, () => setFab(false));
  const actions = ([
    { label: t.qa_talk, icon: Mic, run: () => go('msaidizi', 'voice') },
    { label: t.qa_sell, icon: ShoppingBasket, run: () => go('uza'), need: 'sell' },
    { label: t.nunua, icon: Store, run: () => go('nunua'), need: 'buy' },
    { label: t.qa_spoiled, icon: Trash2, run: () => go('upotevu'), need: 'spoil' },
    { label: t.qa_cups, icon: Apple, run: () => go('stoo', 'cups'), need: 'cups' },
    { label: t.qa_order, icon: Truck, run: () => go('oda', 'new'), need: 'orders' },
    { label: t.funga, icon: LockIcon, run: () => go('funga'), need: 'close_own' },
  ] as Array<{ label: string; icon: Icon; run: () => void; need?: Action }>).filter((a) => !a.need || can(a.need));
  const chat = screen === 'msaidizi';
  const away = useAway(screen);
  // Closing the day, printing and the rider's list keep the whole screen: their own buttons sit there.
  const hidden = !fab && (away || screen === 'funga' || screen === 'printables' || (screen === 'oda' && !can('sell')));
  return (
    <>
      <AnimatePresence>{fab && <motion.button aria-label={t.close} className="fixed inset-0 z-40 bg-black/75" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setFab(false)} />}</AnimatePresence>
      {!hidden && !chat && (
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => setAgent(true)} aria-label={t.hermes} animate={{ opacity: fab ? 0 : 1 }}
          className={cx('stack-agent no-print fixed right-3 z-40 grid h-[52px] w-[52px] place-items-center rounded-full border border-rule bg-[var(--surface-2)] shadow-2', fab && 'pointer-events-none')}>
          <HermesIcon className="h-9 w-9" />
        </motion.button>
      )}
      {!hidden && (
        <motion.button type="button" onClick={() => setMenu(true)} aria-label={t.menu} aria-expanded={menu} whileTap={{ scale: 0.92 }} animate={{ opacity: fab ? 0 : 1 }}
          className={cx('no-print fixed right-3 z-40 grid h-[52px] w-[52px] place-items-center rounded-panel border border-rule bg-[var(--surface-2)] text-ink shadow-2', chat ? 'stack-fab' : 'stack-menu', fab && 'pointer-events-none')}>
          <Menu size={24} />
        </motion.button>
      )}
      {!hidden && !chat && (
        <div className="stack-fab no-print fixed right-3 z-50 flex flex-col items-end gap-2.5">
          <AnimatePresence>
            {fab && actions.map((a, i) => (
              <motion.button key={a.label} onClick={() => { setFab(false); a.run(); }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { delay: (actions.length - i) * 0.03, ease } }} exit={{ opacity: 0, y: 8 }} className="flex items-center gap-3">
                <span className="rounded-full border border-rule bg-[var(--surface-2)] px-4 py-2 text-s16 font-bold text-ink shadow-2">{a.label}</span>
                <span className="grid h-12 w-12 place-items-center rounded-full border border-rule bg-[var(--surface-2)] text-accent shadow-2"><a.icon size={20} /></span>
              </motion.button>
            ))}
          </AnimatePresence>
          <motion.button whileTap={{ scale: 0.92 }} animate={{ rotate: fab ? 45 : 0 }} onClick={() => setFab((v) => !v)} aria-expanded={fab} aria-label={t.quick_actions} className="grid h-[60px] w-[60px] place-items-center rounded-panel bg-orange text-black shadow-2">
            <Plus size={30} strokeWidth={2.8} />
          </motion.button>
        </div>
      )}
      <SidePanel open={menu} onClose={() => setMenu(false)} />
      <Sheet open={agent} onClose={() => setAgent(false)} label={t.hermes} title={<span className="flex items-center gap-2"><HermesIcon className="h-7 w-7" />{t.hermes}</span>}>
        <button onClick={() => { setAgent(false); go('msaidizi'); }} className="-mt-2 mb-2 ml-auto flex min-h-[44px] items-center gap-1.5 text-s14 font-semibold text-dim"><Maximize2 size={14} />{t.open_full}</button>
        <ChatPanel />
      </Sheet>
    </>
  );
}
