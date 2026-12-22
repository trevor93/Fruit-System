// The Android app is offered only in an Android phone's browser, never inside the app (section 0.1 item 5).
import { Download } from 'lucide-react';
import { ANDROID_BROWSER } from '@/lib/env';
import { useT } from '@/i18n';

export function InstallApp() {
  const t = useT();
  if (!ANDROID_BROWSER) return null;
  return <a href="/downloads/FruitSystem.apk" className="press mt-4 flex min-h-[56px] items-center justify-center gap-2 rounded-xl border border-line px-4 text-s16 font-bold"><Download size={20} className="text-accent" />{t.install_app}</a>;
}
