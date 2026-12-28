// When the app may start itself again for a new version (lib/update.ts): only when nobody can lose anything by it.
export interface Moment { phase: string; userId: string | null; atHome: boolean; hidden: boolean; overlay: boolean; order: boolean; saved: boolean }
export const mayReload = (m: Moment): boolean => m.phase === 'ready' && m.saved && !m.order && !m.overlay && (!m.userId || (m.hidden && m.atHome));
