import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readUnit, readMonths, costOver, compareUnits, increaseCost, increaseStart, rentInMonth, LONGEST} from '../site/unit-cost.js';

const offer = {rent:'120', insurance:'15', oneTime:'51', offerRent:'1', offerMonths:'1', increasePercent:'', increaseMonth:''};
const flat = {rent:'110', insurance:'15', oneTime:'25', offerRent:'', offerMonths:'', increasePercent:'', increaseMonth:''};

test('the worked example on the page matches the calculation', () => {
  const a = costOver(readUnit(offer), 12);
  const b = costOver(readUnit(flat), 12);
  assert.deepEqual([a.rentCents, a.insuranceCents, a.oneTimeCents, a.totalCents], [132100, 18000, 5100, 155200]);
  assert.deepEqual([b.rentCents, b.insuranceCents, b.oneTimeCents, b.totalCents], [132000, 18000, 2500, 152500]);
  assert.equal(a.averageCents, 12933);
  assert.equal(b.averageCents, 12708);
  assert.equal(a.firstBillCents, 6700);
  assert.equal(b.firstBillCents, 15000);
  assert.deepEqual(compareUnits(readUnit(offer), readUnit(flat), 12), {cheaper:'b', savesCents:2700, since:10, cleanStart:true, flipsAt:null, flipsTo:null});
  assert.deepEqual(compareUnits(readUnit(offer), readUnit(flat), 6), {cheaper:'a', savesCents:3300, since:1, cleanStart:false, flipsAt:10, flipsTo:'b'});
  assert.equal(increaseCost(readUnit(offer), 12, 10, 7), 7200);
});

test('an offer runs first, then the normal rent, then the tested increase', () => {
  const unit = readUnit({...offer, offerRent:'60', offerMonths:'3', increasePercent:'12.5', increaseMonth:'7'});
  assert.deepEqual([1, 3, 4, 6, 7, 12].map(month => rentInMonth(unit, month)), [6000, 6000, 12000, 12000, 13500, 13500]);
  // An offer that outlasts the increase date keeps its own price.
  assert.equal(rentInMonth(readUnit({...offer, offerRent:'60', offerMonths:'8', increasePercent:'10', increaseMonth:'7'}), 8), 6000);
});

test('totals equal the sum of the monthly bills for many units', () => {
  let seed = 11;
  const pick = (min, max) => { seed = (seed * 48271) % 2147483647; return min + seed % (max - min + 1); };
  for (let i = 0; i < 4000; i++) {
    const make = () => readUnit({rent:pick(0, 50000) / 100, insurance:pick(0, 6000) / 100, oneTime:pick(0, 20000) / 100,
      ...(pick(0, 1) ? {offerRent:pick(0, 30000) / 100, offerMonths:pick(1, 12)} : {}),
      ...(pick(0, 1) ? {increasePercent:pick(0, 400) / 10, increaseMonth:pick(2, 24)} : {})});
    const a = make(), b = make(), months = pick(1, 36);
    const cost = costOver(a, months);
    assert.equal(cost.rows.reduce((sum, row) => sum + row.billCents, 0), cost.totalCents);
    assert.equal(cost.rentCents + cost.insuranceCents + cost.oneTimeCents, cost.totalCents);
    assert.equal(cost.rows.at(-1).totalCents, cost.totalCents);
    const total = (unit, m) => costOver(unit, m).totalCents;
    const result = compareUnits(a, b, months);
    const gap = total(a, months) - total(b, months);
    assert.equal(result.cheaper, gap === 0 ? null : gap < 0 ? 'a' : 'b');
    assert.equal(result.savesCents, Math.abs(gap));
    if (!result.cheaper) continue;
    const [win, lose] = result.cheaper === 'a' ? [a, b] : [b, a];
    for (let m = result.since; m <= months; m++) assert.ok(total(win, m) < total(lose, m));
    if (result.since > 1) assert.ok(total(win, result.since - 1) >= total(lose, result.since - 1));
    if (result.cleanStart) for (let m = 1; m < result.since; m++) assert.ok(total(win, m) >= total(lose, m));
    if (result.flipsAt) {
      assert.ok(result.flipsAt > months && total(lose, result.flipsAt) < total(win, result.flipsAt));
      for (let m = months + 1; m < result.flipsAt; m++) assert.ok(total(win, m) <= total(lose, m));
    } else for (let m = months + 1; m <= LONGEST; m++) assert.ok(total(win, m) <= total(lose, m));
  }
});

test('zero is a real amount and equal units tie', () => {
  const free = readUnit({rent:'0', insurance:'0', oneTime:'0'});
  assert.equal(costOver(free, 12).totalCents, 0);
  assert.deepEqual(compareUnits(readUnit(flat), readUnit(flat), 12), {cheaper:null, savesCents:0, since:null, cleanStart:false, flipsAt:null, flipsTo:null});
  assert.equal(increaseCost(readUnit(flat), 6, 10, 7), 0);
});

test('a tie says which unit is cheaper after it', () => {
  const plain = {rent:'110', insurance:'0', oneTime:'0'};
  const tie = compareUnits(readUnit(plain), readUnit({...plain, rent:'100', oneTime:'120'}), 12);
  assert.deepEqual([tie.cheaper, tie.flipsAt, tie.flipsTo], [null, 13, 'b']);
});

test('an increase is counted from the first month after the offer', () => {
  const unit = readUnit({...offer, offerRent:'60', offerMonths:'8', increasePercent:'10', increaseMonth:'7'});
  assert.equal(increaseStart(unit, 7), 9);
  assert.equal(increaseCost(unit, 12, 10, 7), increaseCost(unit, 12, 10, increaseStart(unit, 7)));
  assert.equal(increaseCost(unit, 12, 10, 9), 1200 * 4);
  assert.equal(increaseStart(readUnit(flat), 7), 7);
});

test('unusable entries name the field and the unit', () => {
  const fails = (change, message) => assert.throws(() => readUnit({...offer, ...change}, 'unit A'), message);
  fails({rent:''}, /^Error: Enter the normal rent for unit A\.$/);
  fails({insurance:'-1'}, /^Error: The insurance cost must be between \$0 and \$1,000,000 for unit A\.$/);
  fails({offerMonths:''}, /both the offer rent and how many months/);
  fails({offerRent:''}, /both the offer rent and how many months/);
  fails({offerMonths:'0'}, /1 to 60 months, for unit A/);
  fails({increasePercent:'10'}, /both the increase and the month/);
  fails({increasePercent:'500', increaseMonth:'7'}, /0% to 200%/);
  fails({increasePercent:'10', increaseMonth:'1'}, /from 2 to 60/);
  assert.throws(() => readMonths('0'), /1 to 60 months/);
  assert.throws(() => readMonths('1.5'), /1 to 60 months/);
  assert.equal(readMonths('12'), 12);
});
