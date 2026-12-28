import { describe, expect, it } from 'vitest';
import { mayReload, type Moment } from '../src/lib/calm';

const m = (x: Partial<Moment> = {}): Moment => ({ phase: 'ready', userId: 'own', atHome: true, hidden: true, overlay: false, order: false, saved: true, ...x });
describe('a new version waits until nobody can lose anything', () => {
  it('starts on the lock screen, or put away on the home screen', () => { expect(mayReload(m())).toBe(true); expect(mayReload(m({ userId: null, hidden: false }))).toBe(true); });
  it.each<[string, Partial<Moment>]>([
    ['someone is looking at it', { hidden: false }], ['a basket, a purchase or a count may be half done', { atHome: false }], ['a sheet is open', { overlay: true }],
    ['a customer is writing an order', { userId: null, order: true }], ['the stall is being set up', { userId: null, phase: 'enrol' }], ['a full phone has not saved everything', { saved: false }],
  ])('waits while %s', (_, x) => { expect(mayReload(m(x))).toBe(false); });
});
