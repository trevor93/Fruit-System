// Which book this build opens. LIVE: the business's own records in Supabase (section 0.1 item 8), when the site has
// its address and publishable key. Otherwise the records stay on this phone. DEMO: a made-up business, on its own site.
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '';
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '';
export const DEMO = __DEMO__;
export const LIVE = !DEMO && Boolean(SUPABASE_URL && SUPABASE_KEY);
/** The Android app says so in its user agent (android/). */
export const IN_APP = typeof navigator !== 'undefined' && /FruitSystemApp/.test(navigator.userAgent);
export const ANDROID_BROWSER = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent) && !IN_APP;
