// The Android app is offered only in an Android phone's browser, never inside the app (section 0.1 item 5). Inside the app
// the same place offers the newer version when the site has one; it installs over the old one and keeps everything.
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { ANDROID_BROWSER, IN_APP } from '@/lib/env';
import { bridge, newer } from '@/lib/phone';
import { useT } from '@/i18n';

const APK = '/downloads/FruitSystem.apk';
const own = () => /FruitSystemApp\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? '';

export function InstallApp() {
  const t = useT();
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!IN_APP || !own() || !bridge()?.update) return;
    void fetch('/downloads/version.json', { cache: 'no-store' }).then((r) => r.json()).then((v: { version?: string }) => setFresh(newer(v.version ?? '', own()))).catch(() => undefined); // no network: ask next time
  }, []);
  const look = 'nm-btn nm-btn-hero nm-btn-outline mt-4 w-full';
  if (fresh) return <button onClick={() => bridge()?.update?.(APK)} className={look}><Download size={20} className="text-accent" />{t.update_app}</button>;
  return ANDROID_BROWSER ? <a href={APK} className={look}><Download size={20} className="text-accent" />{t.install_app}</a> : null;
}
