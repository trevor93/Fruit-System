// The Android app is offered only in an Android phone's browser, never inside the app (section 0.1 item 5).
import { Download } from 'lucide-react';
import { ANDROID_BROWSER } from '@/lib/env';
import { useT } from '@/i18n';

export function InstallApp() {
  const t = useT();
  if (!ANDROID_BROWSER) return null;
  return <a href="/downloads/FruitSystem.apk" className="nm-btn nm-btn-hero nm-btn-outline mt-4 w-full"><Download size={20} className="text-accent" />{t.install_app}</a>;
}
