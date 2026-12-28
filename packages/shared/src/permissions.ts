// Who can do what (sections 1.4 and 12.4). Only the owner sees costs, profit, expenses, reports and settings.
import type { Role, Staff } from './types';

export type Action =
  | 'sell' | 'void' | 'close_own' | 'stock' | 'buy' | 'spoil' | 'markdown' | 'count' | 'cups'
  | 'orders' | 'orders_own' | 'assign' | 'customers' | 'debt_record' | 'debt_pay' | 'reminders'
  | 'see_money' | 'see_profit' | 'see_costs' | 'suppliers' | 'expenses' | 'reconcile' | 'reports' | 'compliance' | 'prices' | 'settings' | 'staff_admin';

export const ACTION_GROUPS: Array<{ group: 'stall' | 'fruit' | 'orders' | 'customers' | 'money'; actions: Action[] }> = [
  { group: 'stall', actions: ['sell', 'close_own'] },
  { group: 'fruit', actions: ['stock', 'buy', 'spoil', 'count', 'cups'] },
  { group: 'orders', actions: ['orders', 'orders_own', 'assign'] },
  { group: 'customers', actions: ['customers', 'debt_record', 'debt_pay'] },
  { group: 'money', actions: ['see_money'] },
];
/** Never given to anyone but the owner: the database refuses them too (section 12.4). */
export const OWNER_ONLY: ReadonlySet<Action> = new Set<Action>(['see_profit', 'see_costs', 'suppliers', 'reports', 'prices', 'settings', 'staff_admin', 'expenses', 'reconcile', 'markdown', 'void', 'reminders', 'compliance']);

const ALLOW: Record<Exclude<Role, 'owner'>, Action[]> = {
  seller: ['sell', 'close_own', 'stock', 'buy', 'spoil', 'count', 'cups', 'orders', 'assign', 'customers', 'debt_record', 'debt_pay', 'see_money'],
  delivery: ['orders_own', 'close_own'],
};
export const can = (role: Role, action: Action) => role === 'owner' || ALLOW[role].includes(action);

type Who = Pick<Staff, 'role' | 'permissions' | 'active'>;
/** The role's defaults, then the owner's switches for this person. Owner-only actions cannot be switched on. */
export function canUser(staff: Who, action: Action): boolean {
  if (staff.role === 'owner') return true;
  if (!staff.active || OWNER_ONLY.has(action)) return false;
  const o = staff.permissions?.[action];
  return typeof o === 'boolean' ? o : can(staff.role, action);
}
export const allowedActions = (staff: Who): Action[] => ACTION_GROUPS.flatMap((g) => g.actions).filter((a) => canUser(staff, a));

/** A seller may undo their own sale for two minutes; the owner voids with a reason. */
export function canUndo(role: Role, byId: string | null, userId: string, createdAt: string, now = Date.now()): boolean {
  return role === 'owner' || (byId === userId && now - new Date(createdAt).getTime() <= 2 * 60_000);
}
