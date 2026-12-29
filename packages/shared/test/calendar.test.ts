import { describe, expect, it } from 'vitest';
import { alarmMoment, dueNow, earlyMoments, monthGrid, nextUp, occurrences, occursOn, parseBooking, phoneAlarms, repeatWords, shiftMonth, whenWords } from '../src/calendar';
import type { CalendarEvent } from '../src/types';

const now = new Date('2026-12-29T10:00:00Z'); // Tuesday 13:00 in Nairobi
const ev = (x: Partial<CalendarEvent>): CalendarEvent => ({ id: 'e', title: 'Buy ice', notes: '', kind: 'buy', starts_on: '2026-12-29', start_time: '15:00', repeat: 'none', repeat_every: 1, repeat_until: null, alarm: true, alarm_before: 0, alarm_sound: null, remind_days: [], done_dates: [], made_by: 'person', staff_id: null, deleted_at: null, created_at: '', ...x });

describe('repeats', () => {
  it('every kind of repeat falls on its days and on no other', () => {
    const days = (e: CalendarEvent, to: string) => occurrences([e], '2026-12-01', to).map((o) => o.on);
    expect(days(ev({}), '2027-01-31')).toEqual(['2026-12-29']);
    expect(days(ev({ repeat: 'daily' }), '2026-12-31')).toEqual(['2026-12-29', '2026-12-30', '2026-12-31']);
    expect(days(ev({ repeat: 'every', repeat_every: 5 }), '2027-01-08')).toEqual(['2026-12-29', '2027-01-03', '2027-01-08']);
    expect(days(ev({ repeat: 'weekly' }), '2027-01-12')).toEqual(['2026-12-29', '2027-01-05', '2027-01-12']);
    expect(days(ev({ repeat: 'weekly', repeat_every: 2 }), '2027-01-12')).toEqual(['2026-12-29', '2027-01-12']);
  });
  it('the 31st falls on the last day of a short month, and a leap day on the 28th', () => {
    const e = ev({ starts_on: '2026-12-31', repeat: 'monthly' });
    expect(occursOn(e, '2027-02-28')).toBe(true);
    expect(occursOn(e, '2027-02-27')).toBe(false);
    expect(occursOn(e, '2027-04-30')).toBe(true);
    expect(occursOn(ev({ starts_on: '2028-02-29', repeat: 'yearly' }), '2029-02-28')).toBe(true);
  });
  it('stops at its end, and a deleted one never comes', () => {
    expect(occursOn(ev({ repeat: 'daily', repeat_until: '2026-12-30' }), '2026-12-31')).toBe(false);
    expect(occurrences([ev({ repeat: 'daily', deleted_at: 'x' })], '2026-12-29', '2027-01-05')).toEqual([]);
  });
  it('the next one skips what is done and what has passed', () => {
    const e = ev({ repeat: 'daily', start_time: '09:00' });
    expect(nextUp([e], '2026-12-29', '13:00')?.on).toBe('2026-12-30');
    expect(nextUp([{ ...e, done_dates: ['2026-12-30'] }], '2026-12-29', '13:00')?.on).toBe('2026-12-31');
  });
  it('a month board is six weeks from a Monday', () => {
    const g = monthGrid('2026-12');
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-11-30');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
  it('is said in both languages', () => {
    expect(repeatWords(ev({ repeat: 'weekly' }), 'en')).toBe('every Tuesday');
    expect(repeatWords(ev({ repeat: 'weekly' }), 'sw')).toBe('kila Jumanne');
    expect(repeatWords(ev({ repeat: 'monthly' }), 'en')).toBe('every month on the 29th');
    expect(whenWords(ev({ repeat: 'every', repeat_every: 3 }), '2026-12-28', 'en')).toBe('tomorrow at 15:00, every 3 days');
  });
});

describe('alarms', () => {
  it('rings before the event when asked, also on the day before', () => {
    expect(alarmMoment({ event: ev({ alarm_before: 30 }), on: '2026-12-29' })).toEqual({ day: '2026-12-29', time: '14:30' });
    expect(alarmMoment({ event: ev({ start_time: '00:10', alarm_before: 30 }), on: '2026-12-29' })).toEqual({ day: '2026-12-28', time: '23:40' });
    expect(alarmMoment({ event: ev({ start_time: null }), on: '2026-12-29' })).toEqual({ day: '2026-12-29', time: '06:00' });
    expect(alarmMoment({ event: ev({ alarm: false }), on: '2026-12-29' })).toBeNull();
  });
  it('a reminder as long as the repeat is left out', () => {
    expect(earlyMoments({ event: ev({ repeat: 'weekly', remind_days: [7, 3] }), on: '2027-01-05' }).map((x) => x.days)).toEqual([3]);
  });
  it('the phone gets the coming alarms, with their sound, and never two in one minute', () => {
    const list = phoneAlarms([ev({ id: 'a' }), ev({ id: 'b', title: 'Pay rent', kind: 'pay', alarm_sound: 'basket_drum' }), ev({ id: 'c', start_time: '09:00' }), ev({ id: 'd', done_dates: ['2026-12-29'] })], now, 'en', 'soko_bell');
    expect(list.map((x) => x.tag)).toEqual(['cal-a-2026-12-29', 'cal-b-2026-12-29']);
    expect(list[1]!.at - list[0]!.at).toBe(60_000);
    expect(list.map((x) => [x.sound, x.got])).toEqual([['soko_bell', 'Done'], ['basket_drum', 'Paid']]);
    expect(new Date(list[0]!.at).toISOString()).toBe('2026-12-29T12:00:00.000Z');
    expect(list[0]!.link).toContain('event=a');
  });
  it('an open page rings in the minute itself', () => {
    expect(dueNow([ev({ start_time: '13:00' })], now)).toHaveLength(1);
    expect(dueNow([ev({ start_time: '13:01' })], now)).toHaveLength(0);
  });
});

describe('booking in plain words', () => {
  const cases: Array<[string, Partial<ReturnType<typeof parseBooking> & object>]> = [
    ['Remind me to buy ice every Monday at 5am', { title: 'Buy ice', kind: 'buy', starts_on: '2027-01-04', start_time: '05:00', repeat: 'weekly' }],
    ['Set an alarm for tomorrow at 4:30 am to go to the market', { title: 'Go to the market', starts_on: '2026-12-30', start_time: '04:30', repeat: 'none' }],
    ['Pay the stall rent on the 5th every month', { title: 'Pay the stall rent', kind: 'pay', starts_on: '2027-01-05', start_time: null, repeat: 'monthly' }],
    ['call Hassan fri 3pm 30 minutes before', { title: 'Call Hassan', kind: 'meet', starts_on: '2027-01-01', start_time: '15:00', alarm_before: 30 }],
    ['sharpen the knives every 14 days', { title: 'Sharpen the knives', repeat: 'every', repeat_every: 14 }],
    ['deliver the wedding fruit on 15 January at 8', { title: 'Deliver the wedding fruit', kind: 'order', starts_on: '2027-01-15', start_time: '08:00' }],
    ['remind me in 20 minutes to call the rider', { title: 'Call the rider', starts_on: '2026-12-29', start_time: '13:20' }],
    ['nikumbushe kesho saa kumi na moja asubuhi ninunue barafu', { title: 'Ninunue barafu', starts_on: '2026-12-30', start_time: '05:00' }],
    ['nikumbushe kulipa kodi kila mwezi tarehe 5', { title: 'Kulipa kodi', kind: 'pay', starts_on: '2027-01-05', repeat: 'monthly' }],
    ['safisha mashine kila siku saa moja usiku', { title: 'Safisha mashine', repeat: 'daily', start_time: '19:00' }],
    ['remind me to buy ice tomorrow at five am', { title: 'Buy ice', starts_on: '2026-12-30', start_time: '05:00' }],
    ['remind me to buy ice tomorrow at 5 a.m.', { title: 'Buy ice', start_time: '05:00' }],
    ['call Kamau tomorrow at five thirty pm', { title: 'Call Kamau', start_time: '17:30' }],
    ['call Kamau tomorrow at half past six in the evening', { title: 'Call Kamau', start_time: '18:30' }],
    ['call Kamau tomorrow at quarter to five pm', { title: 'Call Kamau', start_time: '16:45' }],
    ['call Kamau tomorrow at 5 in the evening', { title: 'Call Kamau', start_time: '17:00' }],
    ['buy fruit tomorrow morning at 4', { title: 'Buy fruit', starts_on: '2026-12-30', start_time: '04:00' }],
    ['buy bread tomorrow evening at seven', { title: 'Buy bread', starts_on: '2026-12-30', start_time: '19:00' }],
    ['meet the bank at 14:30 tomorrow', { title: 'Meet the bank', start_time: '14:30' }],
    ['clean the stall tomorrow at three thirty', { title: 'Clean the stall', start_time: '15:30' }],
    ['meeting today at 9am', { starts_on: '2026-12-29', start_time: '09:00' }],
    ['call the bank at 9am', { starts_on: '2026-12-30', start_time: '09:00' }],
  ];
  it.each(cases)('%s', (text, want) => { expect(parseBooking(text, now)).toMatchObject(want); });
  it('says when no day was named, and gives up when nothing is left to call it by', () => {
    expect(parseBooking('remind me to call Kamau', now)?.vague).toBe(true);
    expect(parseBooking('remind me tomorrow', now)).toBeNull();
  });
});
