import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatMoney, parseMoney } from '../../src/common/money.util';
import { computeShare, mergeThousandGroups, parsePayRulesText, splitEqual } from '../../src/common/pay-rule.util';
import { validatePayRules } from '../../src/modules/settings/settings.service';

describe('parseMoney', () => {
  const cases: Array<[string, number | null]> = [
    ['180000', 180000],
    ['180 000', 180000],
    ['180.000', 180000],
    ['180k', 180000],
    ['180к', 180000],
    ['1.5k', 1500],
    ['180 ming', 180000],
    ["180 000 so'm", 180000],
    ['180', 180000], // 1000 dan kichik → ming
    ['0', 0],
    ['abc', null],
    ['', null],
  ];
  for (const [input, want] of cases) it(JSON.stringify(input), () => assert.equal(parseMoney(input), want));
});

describe('formatMoney', () => {
  it('minglik ajratish', () => assert.equal(formatMoney(1234000), '1 234 000'));
  it('manfiy', () => assert.equal(formatMoney(-50000), '−50 000'));
});

describe('ulush (computeShare)', () => {
  const rules = [{ maxPrice: null, share: 90000 }, { maxPrice: 200000, share: 80000 }];
  it('180 000 → 80 000', () => assert.equal(computeShare(180000, rules), 80000));
  it('200 000 (chegara shu ham kiradi) → 80 000', () => assert.equal(computeShare(200000, rules), 80000));
  it('200 001 → 90 000', () => assert.equal(computeShare(200001, rules), 90000));
  it('3 pog\'ona', () => {
    const r3 = [{ maxPrice: 150000, share: 70000 }, { maxPrice: 300000, share: 85000 }, { maxPrice: null, share: 100000 }];
    assert.deepEqual([100000, 150001, 300000, 300001].map((p) => computeShare(p, r3)), [70000, 85000, 85000, 100000]);
  });
});

describe('teng bo\'lish (splitEqual)', () => {
  it('2 kishi', () => assert.deepEqual(splitEqual(80000, ['a', 'b']).map((x) => x.amount), [40000, 40000]));
  it("3 kishi — qoldiq birinchisiga, jami o'zgarmaydi", () => {
    const parts = splitEqual(80000, ['a', 'b', 'c']).map((x) => x.amount);
    assert.deepEqual(parts, [26668, 26666, 26666]);
    assert.equal(parts.reduce((s, x) => s + x, 0), 80000);
  });
  it('1 kishi', () => assert.deepEqual(splitEqual(90000, ['a']).map((x) => x.amount), [90000]));
});

describe('ulush qoidalari matni', () => {
  it('minglik guruhlar', () => assert.deepEqual(mergeThousandGroups(['300', '000', '85', '000']), ['300 000', '85 000']));
  it('oddiy', () =>
    assert.deepEqual(parsePayRulesText('200000 80000\n* 90000', parseMoney), {
      rules: [{ maxPrice: 200000, share: 80000 }, { maxPrice: null, share: 90000 }],
    }));
  it("'gacha' va 'qolgani'", () =>
    assert.deepEqual(parsePayRulesText('200k gacha 80k\nqolgani 90k', parseMoney), {
      rules: [{ maxPrice: 200000, share: 80000 }, { maxPrice: null, share: 90000 }],
    }));
  it("tushunilmagan qator", () => assert.deepEqual(parsePayRulesText('200000\n* 90000', parseMoney), { badLine: '200000' }));
  it("validatsiya: oxirida '*' bo'lishi shart", () =>
    assert.throws(() => validatePayRules([{ maxPrice: 200000, share: 80000 }])));
  it('validatsiya: chegaralar o\'sib borishi shart', () =>
    assert.throws(() =>
      validatePayRules([{ maxPrice: 300000, share: 80000 }, { maxPrice: 200000, share: 85000 }, { maxPrice: null, share: 90000 }]),
    ));
  it('validatsiya: ulush 0 bo\'lmaydi', () =>
    assert.throws(() => validatePayRules([{ maxPrice: null, share: 0 }])));
});
