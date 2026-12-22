export type CareRole = 'owner' | 'staff' | null;
export interface NaimCare { who(role: CareRole): void; hold(on: boolean): void; place(el: Element | null): void; check(): Promise<void> }
export function naimCare(o: {
  name: string | (() => string); mark?: string; look?: Partial<Record<'bg' | 'card' | 'line' | 'ink' | 'dim' | 'go' | 'on' | 'warn' | 'radius' | 'head', string>>;
  lang?: () => string; records?: (() => void) | null; api?: string;
}): NaimCare;
