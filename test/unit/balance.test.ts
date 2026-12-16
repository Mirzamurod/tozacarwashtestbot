import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Types } from 'mongoose';
import { LedgerStatus, LedgerType, MoneyMethod, OpeningKind, PaidFrom } from '../../src/common/enums';
import { compute, employeeOf, LedgerLike, ReportAgg } from '../../src/modules/ledger/balance.service';

const ALI = new Types.ObjectId();
const VALI = new Types.ObjectId();

/** Bugun: Ali yig'di — naqd 300k (+20k chivi), karta 250k (+10k chivi); ulush va chivi teng bo'lingan */
const agg: ReportAgg = {
  handCash: [{ _id: ALI, v: 300000 }],
  shares: [{ _id: ALI, v: 125000 }, { _id: VALI, v: 125000 }],
  tipsCash: [{ _id: ALI, v: 10000 }, { _id: VALI, v: 10000 }],
  tipsCard: [{ _id: ALI, v: 5000 }, { _id: VALI, v: 5000 }],
  card: [{ _id: null, v: 260000 }],
};

const e = (type: LedgerType, amount: number, extra: Partial<LedgerLike> = {}): LedgerLike => ({
  type,
  amount,
  method: MoneyMethod.Cash,
  paidFrom: PaidFrom.Kassa,
  openingKind: null,
  employeeId: null,
  status: LedgerStatus.Confirmed,
  ...extra,
});

describe('balanslar (compute)', () => {
  it('faqat hisobot: pul xodim qo\'lida, karta firmada', () => {
    const s = compute(agg, []);
    const a = employeeOf(s, ALI);
    assert.equal(a.hand, 300000);
    assert.equal(a.tipInHand, 10000);
    assert.equal(a.tipHeldTotal, 5000);
    assert.equal(a.owed, 125000);
    assert.deepEqual(s.kassa, { cash: 0, card: 260000 });
    assert.deepEqual(s.chivi, { cash: 0, card: 10000 });
    assert.deepEqual(s.chivisiz, { cash: 0, card: 250000 });
  });

  it('tasdiqlanmagan topshirish balansni o\'zgartirmaydi', () => {
    const s = compute(agg, [e(LedgerType.Handover, 250000, { employeeId: ALI, status: LedgerStatus.Pending })]);
    assert.equal(employeeOf(s, ALI).hand, 300000);
    assert.equal(employeeOf(s, ALI).pendingWash, 250000);
    assert.equal(s.kassa.cash, 0);
  });

  it('rad etilgan topshirish hisobga olinmaydi', () => {
    const s = compute(agg, [e(LedgerType.Handover, 250000, { employeeId: ALI, status: LedgerStatus.Rejected })]);
    assert.equal(employeeOf(s, ALI).hand, 300000);
    assert.equal(employeeOf(s, ALI).pendingWash, 0);
  });

  it('topshirish: moyka puli + chivi', () => {
    const s = compute(agg, [
      e(LedgerType.Handover, 250000, { employeeId: ALI }),
      e(LedgerType.TipHandover, 10000, { employeeId: ALI }),
    ]);
    const a = employeeOf(s, ALI);
    assert.equal(a.hand, 50000);
    assert.equal(a.tipInHand, 0);
    assert.deepEqual(a.tipHeld, { cash: 10000, card: 5000 });
    assert.deepEqual(s.kassa, { cash: 260000, card: 260000 });
    assert.deepEqual(s.chivisiz, { cash: 250000, card: 250000 });
  });

  it('xodim qo\'lidan xarajat kassaga tegmaydi', () => {
    const s = compute(agg, [e(LedgerType.Expense, 30000, { employeeId: ALI, paidFrom: PaidFrom.EmployeeCash })]);
    assert.equal(employeeOf(s, ALI).hand, 270000);
    assert.equal(s.kassa.cash, 0);
  });

  it('avans va ish haqi qarzni kamaytiradi', () => {
    const s = compute(agg, [
      e(LedgerType.Income, 500000),
      e(LedgerType.Advance, 50000, { employeeId: VALI }),
      e(LedgerType.Salary, 75000, { employeeId: VALI }),
    ]);
    assert.equal(employeeOf(s, VALI).owed, 0);
    assert.equal(s.kassa.cash, 375000);
  });

  it('chivi qaytarish: chivi va kassa teng kamayadi, chivisiz o\'zgarmaydi', () => {
    const base = [e(LedgerType.Handover, 250000, { employeeId: ALI }), e(LedgerType.TipHandover, 10000, { employeeId: ALI })];
    const before = compute(agg, base);
    const after = compute(agg, [...base, e(LedgerType.TipPayout, 10000, { employeeId: ALI })]);
    assert.equal(after.chivisiz.cash, before.chivisiz.cash);
    assert.equal(after.chivi.cash, 0);
    assert.equal(employeeOf(after, ALI).tipPaid, 10000);
  });

  it('karta chivisini naqd berish — boshqa usuldan olinadi', () => {
    const s = compute(agg, [e(LedgerType.Income, 100000), e(LedgerType.TipPayout, 5000, { employeeId: ALI })]);
    assert.deepEqual(employeeOf(s, ALI).tipHeld, { cash: 0, card: 0 });
    assert.equal(s.chivi.card, 5000); // faqat Valiniki qoldi
  });

  it("boshlang'ich qoldiqlar", () => {
    const s = compute(
      { handCash: [], shares: [], tipsCash: [], tipsCard: [], card: [] },
      [
        e(LedgerType.Opening, 1000000, { openingKind: OpeningKind.Kassa }),
        e(LedgerType.Opening, 200000, { openingKind: OpeningKind.Kassa, method: MoneyMethod.Card }),
        e(LedgerType.Opening, 50000, { openingKind: OpeningKind.EmployeeHand, employeeId: ALI }),
        e(LedgerType.Opening, 40000, { openingKind: OpeningKind.EmployeeSalary, employeeId: ALI }),
        e(LedgerType.Opening, 30000, { openingKind: OpeningKind.EmployeeTip, employeeId: ALI }),
      ],
    );
    const a = employeeOf(s, ALI);
    assert.deepEqual(s.kassa, { cash: 1000000, card: 200000 });
    assert.equal(a.hand, 50000);
    assert.equal(a.owed, 40000);
    assert.equal(s.chivi.cash, 30000);
    assert.equal(s.chivisiz.cash, 970000); // admindagi chivi kassaning ichida
  });

  it("pul yo'qolmaydi: kassa + xodimlar qo'li = tushum + kirim − chiqimlar", () => {
    const entries = [
      e(LedgerType.Handover, 200000, { employeeId: ALI }),
      e(LedgerType.TipHandover, 5000, { employeeId: ALI }),
      e(LedgerType.Expense, 30000, { employeeId: ALI, paidFrom: PaidFrom.EmployeeCash }),
      e(LedgerType.Income, 70000),
      e(LedgerType.Expense, 40000),
      e(LedgerType.Advance, 20000, { employeeId: VALI }),
      e(LedgerType.Salary, 60000, { employeeId: ALI }),
      e(LedgerType.TipPayout, 5000, { employeeId: ALI }),
    ];
    const s = compute(agg, entries);
    let hands = 0;
    for (const b of s.employees.values()) hands += b.hand + b.tipInHand;
    const collectedCash = 300000 + 20000;
    const outflow = 30000 + 40000 + 20000 + 60000 + 5000;
    assert.equal(s.kassa.cash + hands, collectedCash + 70000 - outflow);
  });
});
