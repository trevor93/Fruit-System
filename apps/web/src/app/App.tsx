// The shell: the public order page, setting up, the lock screen, or the app (header, screen, tabs). A sideways swipe
// moves to the next or previous tab, as in the Water System.
import { lazy, Suspense, useEffect, useRef, type ComponentType, type TouchEvent } from 'react';
import { canUser, type Action } from '@fruit/shared';
import { useApp, useUser, type Screen } from '@/lib/store';
import { useT } from '@/i18n';
import { care } from '@/lib/care';
import { BottomNav, FloatingStack, Header, More, useTabs } from '@/components/Chrome';
import { Btn, Toasts } from '@/components/ui';
import { Lock } from '@/features/Lock';
import { Onboarding } from '@/features/Onboarding';
import { Leo } from '@/features/Leo';
import { Uza } from '@/features/Uza';
import { Stoo } from '@/features/Stoo';
import { Nunua } from '@/features/Nunua';
import { Upotevu } from '@/features/Upotevu';
import { Funga } from '@/features/Funga';
import { Madeni } from '@/features/Madeni';
import { Oda } from '@/features/Oda';
import { Msaidizi } from '@/features/Msaidizi';
import { OrderPage } from '@/features/OrderPage';
import { Live } from '@/features/Live';
import { AgentRunner } from '@/components/AgentRunner';
import { AlarmCenter } from '@/components/AlarmCenter';
import { follow } from '@/lib/link';

const page = (load: () => Promise<Record<string, unknown>>, name: string) => lazy(async () => ({ default: (await load())[name] as ComponentType }));
const office = () => import('@/features/Office');
const people = () => import('@/features/People');
/** Each screen and what a person must be allowed to do to open it. */
const SCREENS: Record<Screen, { is: ComponentType; need?: Action[] }> = {
  leo: { is: Leo, need: ['sell', 'stock'] }, uza: { is: Uza, need: ['sell'] }, stoo: { is: Stoo, need: ['stock'] }, madeni: { is: Madeni, need: ['debt_record', 'debt_pay'] },
  msaidizi: { is: Msaidizi }, zaidi: { is: More }, nunua: { is: Nunua, need: ['buy'] }, upotevu: { is: Upotevu, need: ['spoil'] }, funga: { is: Funga, need: ['close_own'] },
  oda: { is: Oda, need: ['orders', 'orders_own'] }, wasambazaji: { is: page(office, 'Wasambazaji'), need: ['suppliers'] }, matumizi: { is: page(office, 'Matumizi'), need: ['expenses'] },
  mpesa: { is: page(() => import('@/features/Mpesa'), 'Mpesa'), need: ['reconcile'] }, ripoti: { is: page(() => import('@/features/Ripoti'), 'Ripoti'), need: ['reports'] },
  leseni: { is: page(office, 'Leseni'), need: ['compliance'] }, wateja: { is: page(() => import('@/features/Customers'), 'Wateja'), need: ['customers'] }, wafanyakazi: { is: page(people, 'Wafanyakazi'), need: ['staff_admin'] },
  mipangilio: { is: page(() => import('@/features/Mipangilio'), 'Mipangilio') }, printables: { is: page(() => import('@/features/Printables'), 'Printables'), need: ['settings'] },
  outbox: { is: page(people, 'Outbox'), need: ['reminders'] }, arifa: { is: page(office, 'Arifa') }, kalenda: { is: page(() => import('@/features/Kalenda'), 'Kalenda') },
};

export function App() {
  const theme = useApp((s) => s.theme);
  const lang = useApp((s) => s.lang);
  const phase = useApp((s) => s.phase);
  const user = useUser();
  const tick = useApp((s) => s.tick);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#FFF8F0');
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { const id = setInterval(tick, 20_000); return () => clearInterval(id); }, []);
  const shop = window.location.pathname.startsWith('/o/');
  useEffect(() => { care.who(user && !shop && phase !== 'enrol' ? (user.role === 'owner' ? 'owner' : 'staff') : null); }, [user, shop, phase]);
  const body = shop ? <OrderPage /> : phase === 'opening' ? <Splash /> : phase === 'error' ? <Broken /> : phase === 'enrol' ? <Onboarding /> : user ? <Shell /> : <Lock />;
  return <>{body}<Toasts /></>;
}
const Splash = () => <div className="deep lamp-top grid min-h-[100dvh] place-items-center bg-ground"><img src="/brand/fruitphil/basket.webp" alt="" width={578} height={378} className="fade-in w-52" /></div>;
function Broken() {
  const t = useT();
  return <div className="mx-auto grid min-h-[100dvh] max-w-[420px] content-center gap-4 px-6 text-center"><p className="text-s20 font-bold">{t.storage_broken}</p><Btn big onClick={() => window.location.reload()}>{t.try_again}</Btn></div>;
}

/** Where a sideways swipe belongs to something else: typing, a sheet, a chart, a row that scrolls or slides sideways. */
function swipeBlocked(el: HTMLElement | null, root: HTMLElement): boolean {
  if (!el || el.closest('input, textarea, select, [role="dialog"], [data-noswipe]')) return true;
  for (let n: HTMLElement | null = el; n && n !== root; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}

function Shell() {
  const user = useUser()!;
  const screen = useApp((s) => s.screen);
  const go = useApp((s) => s.go);
  const tabs = useTabs().map((x) => x.s);
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const prev = useRef(screen);
  const dir = useRef<'next' | 'prev' | null>(null);
  if (prev.current !== screen) {
    const a = tabs.indexOf(prev.current);
    const b = tabs.indexOf(screen);
    dir.current = a >= 0 && b >= 0 ? (b > a ? 'next' : 'prev') : null;
    prev.current = screen;
  }
  const recalled = useApp((x) => x.recalled);
  useEffect(follow, [recalled]);
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  const need = SCREENS[screen].need;
  const s: Screen = !need || need.some((x) => canUser(user, x)) ? screen : user.role === 'delivery' ? 'oda' : 'leo';
  const Is = SCREENS[s].is;
  const onStart = (e: TouchEvent<HTMLElement>) => {
    const f = e.touches[0];
    touch.current = !f || e.touches.length !== 1 || swipeBlocked(e.target as HTMLElement, e.currentTarget) ? null : { x: f.clientX, y: f.clientY, t: Date.now() };
  };
  const onEnd = (e: TouchEvent<HTMLElement>) => {
    const t0 = touch.current;
    const f = e.changedTouches[0];
    touch.current = null;
    if (!t0 || !f) return;
    const dx = f.clientX - t0.x;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(f.clientY - t0.y) * 1.5 || Date.now() - t0.t > 900) return;
    const i = tabs.indexOf(s);
    const next = i < 0 ? undefined : tabs[dx < 0 ? i + 1 : i - 1];
    if (next) go(next);
  };
  return (
    <div className="min-h-screen overflow-x-clip">
      <Header />
      <main className="page-end" onTouchStart={onStart} onTouchEnd={onEnd}>
        <div key={s} className={dir.current ? `slide-${dir.current}` : undefined} data-screen={s}><Suspense fallback={<div className="h-40" />}><Is /></Suspense></div>
      </main>
      <FloatingStack />
      <BottomNav />
      <AgentRunner />
      <AlarmCenter />
      <Live />
    </div>
  );
}
