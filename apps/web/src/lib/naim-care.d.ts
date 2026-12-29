export type CareRole = 'owner' | 'staff' | null;
export interface CareServices { ai: boolean; db: boolean; vps: boolean }
export interface NaimCare {
  who(role: CareRole): void; hold(on: boolean): void; place(el: Element | null): void; check(): Promise<void>;
  services(): CareServices; agent(): boolean; locked(): boolean; subscribe(fn: () => void): () => void; paused(el: Element | null): void; why(): string;
}
export function naimCare(o: {
  name: string | (() => string); mark?: string; look?: Partial<Record<'bg' | 'card' | 'line' | 'ink' | 'dim' | 'go' | 'on' | 'warn' | 'radius' | 'head', string>>;
  lang?: () => string; records?: (() => void) | null; api?: string; agent?: string | (() => string); bills?: boolean;
}): NaimCare;
