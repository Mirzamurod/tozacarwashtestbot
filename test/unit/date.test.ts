import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, diffDays, parseDateInput, parseTimeInput, periodOf } from '../../src/common/date.util';

describe('davrlar (hafta dushanbadan)', () => {
  const today = '2026-12-17'; // payshanba
  it('bugun', () => assert.deepEqual(periodOf('today', today), { from: today, to: today }));
  it('kecha', () => assert.deepEqual(periodOf('yesterday', today), { from: '2026-12-16', to: '2026-12-16' }));
  it('shu hafta', () => assert.deepEqual(periodOf('week', today), { from: '2026-12-14', to: today }));
  it("o'tgan hafta", () => assert.deepEqual(periodOf('lastweek', today), { from: '2026-12-07', to: '2026-12-13' }));
  it('yakshanba ham shu haftaga', () => assert.deepEqual(periodOf('week', '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' }));
  it('shu oy', () => assert.deepEqual(periodOf('month', today), { from: '2026-12-01', to: today }));
  it("o'tgan oy (fevral)", () => assert.deepEqual(periodOf('lastmonth', '2026-03-15'), { from: '2026-02-01', to: '2026-02-28' }));
});

describe('sana kiritish', () => {
  const today = '2026-12-17';
  it('dd.mm', () => assert.equal(parseDateInput('01.12', today), '2026-12-01'));
  it('dd.mm.yyyy', () => assert.equal(parseDateInput('25.11.2026', today), '2026-11-25'));
  it("noto'g'ri", () => assert.equal(parseDateInput('32.13', today), null));
  it('addDays oy chegarasi', () => assert.equal(addDays('2026-12-31', 1), '2027-01-01'));
  it('diffDays', () => assert.equal(diffDays('2026-12-01', '2026-12-17'), 16));
});

describe('vaqt kiritish', () => {
  const cases: Array<[string, string | null]> = [
    ['19', '19:00'],
    ['19:00', '19:00'],
    ['1900', '19:00'],
    ['9:5', '09:05'],
    ['930', '09:30'],
    ['25:00', null],
    ['abc', null],
  ];
  for (const [input, want] of cases) it(input, () => assert.equal(parseTimeInput(input), want));
});
