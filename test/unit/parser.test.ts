import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PaymentType } from '../../src/common/enums';
import { formatMoney } from '../../src/common/money.util';
import {
  cashOf,
  ItemPayment,
  mainMethod,
  normalizeItem,
  paymentName,
  paymentsSummary,
  validateItem,
} from '../../src/modules/reports/report-parser';

const pay = (method: PaymentType, amount: number, inHand = method === PaymentType.Cash, label: string | null = null): ItemPayment => ({
  method,
  label,
  amount,
  inHand,
});

describe("mashina to'lovlari (normalizeItem)", () => {
  it("bir nechta to'lov: narx = yig'indi, chivi qo'lda", () => {
    const it = normalizeItem({
      carName: ' Malibu ',
      tip: 20000,
      payments: [pay(PaymentType.Cash, 150000), pay(PaymentType.Card, 30000)],
    });
    assert.equal(it.carName, 'Malibu');
    assert.equal(it.washPrice, 180000);
    assert.equal(it.tip, 20000);
    assert.equal(it.tipInHand, true);
    assert.equal(validateItem(it), null);
  });

  it('eski shakl (bitta turi): karta → hammasi firmaga, chivi ham', () => {
    const it = normalizeItem({ carName: 'Gentra', tip: 10000, washPrice: 250000, paymentType: PaymentType.Card });
    assert.deepEqual(it.payments, [pay(PaymentType.Card, 250000, false)]);
    assert.equal(it.tipInHand, false);
    assert.equal(cashOf(it.payments), 0);
  });

  it('eski shakl: naqd → hammasi qo\'lda', () => {
    const it = normalizeItem({ carName: 'Nexia', tip: 0, washPrice: 120000, paymentType: PaymentType.Cash });
    assert.equal(cashOf(it.payments), 120000);
    assert.equal(it.tipInHand, true);
  });
});

describe("qo'ldagi pul (cashOf)", () => {
  it("naqd + Boshqa(qo'lda) qo'lda; karta/Click/Payme/Boshqa(firmaga) — yo'q", () => {
    const list = [
      pay(PaymentType.Cash, 100000),
      pay(PaymentType.Card, 20000),
      pay(PaymentType.Click, 30000),
      pay(PaymentType.Payme, 40000),
      pay(PaymentType.Other, 5000, true, 'Uzum'),
      pay(PaymentType.Other, 7000, false, "o'tkazma"),
    ];
    assert.equal(cashOf(list), 105000);
    assert.equal(mainMethod(list), PaymentType.Cash);
  });
});

describe("to'lov nomlari", () => {
  it('paymentName', () => {
    assert.equal(paymentName(pay(PaymentType.Click, 1)), 'Click');
    assert.equal(paymentName(pay(PaymentType.Other, 1, true, 'Uzum')), "Uzum (qo'lda)");
    assert.equal(paymentName(pay(PaymentType.Other, 1, false, 'Uzum')), 'Uzum (firmaga)');
  });
  it("paymentsSummary: bitta — faqat turi, bir nechta — summalar bilan", () => {
    assert.equal(paymentsSummary([pay(PaymentType.Payme, 100000)], formatMoney), 'Payme');
    assert.equal(
      paymentsSummary([pay(PaymentType.Cash, 150000), pay(PaymentType.Card, 30000)], formatMoney),
      'naqd 150 000 + karta 30 000',
    );
  });
});

describe('tekshiruv (validateItem)', () => {
  const ok = { carName: 'Malibu', washPrice: 180000, tip: 0, payments: [pay(PaymentType.Cash, 180000)], tipInHand: true };
  const cases: Array<[string, Partial<typeof ok>, RegExp]> = [
    ["to'lov yo'q", { payments: [], washPrice: 0 }, /kiritilmagan/],
    ['narx juda kichik', { payments: [pay(PaymentType.Cash, 500)], washPrice: 500 }, /1 000 dan/],
    ["yig'indi mos emas", { washPrice: 100000 }, /yig'indisi/],
    ['Boshqa — nomsiz', { payments: [pay(PaymentType.Other, 180000, true, null)] }, /nomi/],
    ['nom yo\'q', { carName: '' }, /nomi yo'q/],
    ['manfiy chivi', { tip: -1 }, /Chivi/],
    ["0 so'mlik to'lov", { payments: [pay(PaymentType.Cash, 180000), pay(PaymentType.Card, 0)] }, /summasi noto'g'ri/],
  ];
  for (const [name, patch, re] of cases) {
    it(name, () => assert.match(validateItem({ ...ok, ...patch }) ?? '', re));
  }
  it("faqat moyka (chivisiz) — to'g'ri", () => assert.equal(validateItem(ok), null));
});
