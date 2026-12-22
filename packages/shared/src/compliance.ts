// Compliance (section 7.11): the scale stamp, food certificates, permits and rent, with due dates and reminders.
import { addDays, daysBetween } from './money';
import type { ComplianceItem, ComplianceKind } from './types';

export const DEFAULT_INTERVALS: Record<ComplianceKind, number> = {
  scale_stamp: 365, food_certificate: 182, business_permit: 365, market_licence: 30, stall_rent: 30, hygiene_check: 30, price_board: 90,
};
export type DueState = 'ok' | 'soon' | 'due_3' | 'overdue';
export interface DueInfo { item: ComplianceItem; days_left: number; state: DueState }
export function dueInfo(item: ComplianceItem, today: string): DueInfo {
  const days_left = daysBetween(today, item.next_due_on);
  return { item, days_left, state: days_left < 0 ? 'overdue' : days_left <= 3 ? 'due_3' : days_left <= 14 ? 'soon' : 'ok' };
}
export const dueList = (items: ComplianceItem[], today: string): DueInfo[] => items.map((i) => dueInfo(i, today)).sort((a, b) => a.days_left - b.days_left);
/** A reminder fires 14 days before, 3 days before, then every day while overdue. */
export const remindToday = (i: DueInfo): boolean => i.days_left === 14 || i.days_left === 3 || i.days_left < 0;
export const nextDue = (doneOn: string, intervalDays: number): string => addDays(doneOn, intervalDays);
