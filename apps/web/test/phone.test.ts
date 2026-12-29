import { describe, expect, it, vi } from 'vitest';
import { newer, notify, silentWhen } from '../src/lib/phone';
import { spoken } from '../src/lib/voice';

describe('the Update button', () => {
  it('shows only for a newer version', () => {
    expect(newer('1.10.0', '1.9.2')).toBe(true);
    expect(newer('1.0.0', '1.0.0')).toBe(false);
    expect(newer('1.0.0', '1.0.1')).toBe(false);
    expect(newer('', '1.0.0')).toBe(false);
  });
});
describe('what is said aloud', () => {
  it('says money and numbers as people do, and leaves codes out', () => {
    expect(spoken('KSh 1,250 from Grace. 14:05 · TLK4X8Y2Z1. What did they buy?', 'en')).toBe('1250 shillings from Grace. 14:05. What did they buy?');
    expect(spoken('Recorded: 2 × Mango heap of 4, KSh 200, M-Pesa.\nOrder TM-1041K', 'en')).toBe('Recorded: 2 Mango heap of 4, 200 shillings, Em-pesa. Order 1041');
    expect(spoken('KSh 200', 'sw')).toBe('shilingi 200');
  });
});
describe('a locked app (the care plan is unpaid)', () => {
  it('sends no notification, and sends them again when it is paid', async () => {
    const shown: string[] = [];
    class N { static permission = 'granted'; onclick: unknown; constructor(title: string) { shown.push(title); } }
    vi.stubGlobal('Notification', N);
    silentWhen(() => true); await notify('Money came in', '', 'a', '/');
    silentWhen(() => false); await notify('Money came in again', '', 'b', '/');
    expect(shown).toEqual(['Money came in again']);
    vi.unstubAllGlobals();
  });
});
