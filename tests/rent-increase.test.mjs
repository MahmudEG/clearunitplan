import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareIncrease, letter} from '../site/rent-increase.js';

const base = () => ({current:'120', next:'165', months:'12', bills:'1', ask:'135',
  compareSwitch:true, switchRent:'125', switchCost:'140', compareLeave:true, leaveCost:'220', replaceCost:'0'});

test('the worked example on the page matches the calculation', () => {
  const result = compareIncrease(base());
  assert.equal(result.increaseCents, 4500);
  assert.equal(result.increasePercent, 37.5);
  assert.equal(result.extraCents, 54000);
  assert.equal(result.stay.totalCents, 198000);
  assert.equal(result.negotiated.totalCents, 162000);
  assert.deepEqual([result.switching.rentCents, result.switching.oneTimeCents, result.switching.totalCents], [154000, 14000, 168000]);
  assert.equal(result.leaving.totalCents, 38500);
  assert.deepEqual(result.bestKeep, {totalCents:168000, keys:['switching']});
  assert.equal(result.target, 14000);
  assert.equal(result.targetStatus, 'worth-asking');
  assert.equal(result.switching.paybackMonths, 5);
  assert.equal(result.leaving.paybackMonths, 3);
});

test('the rent worth asking for never costs more than switching, and one dollar more does', () => {
  for (const [months, bills, rent, cost] of [[12, 1, '125', '140'], [7, 0, '99.99', '310.55'], [24, 2, '140', '0'], [5, 1, '130', '61']]) {
    const result = compareIncrease({...base(), months:String(months), bills:String(bills), switchRent:rent, switchCost:cost});
    assert.ok(result.target * months <= result.switching.totalCents);
    assert.ok((result.target + 100) * months > result.switching.totalCents);
  }
});

test('payback and the rent limit agree with full totals', () => {
  for (const months of [6, 12, 24]) {
    const {switching, stay} = compareIncrease({...base(), months:String(months)});
    const stayTotal = m => 16500 * m;
    const switchTotal = m => 16500 + 12500 * (m - 1) + 14000;
    assert.ok(switchTotal(switching.paybackMonths) <= stayTotal(switching.paybackMonths));
    assert.ok(switchTotal(switching.paybackMonths - 1) > stayTotal(switching.paybackMonths - 1));
    assert.ok(16500 + switching.limitCents * (months - 1) + 14000 <= stay.totalCents);
    assert.ok(16500 + (switching.limitCents + 1) * (months - 1) + 14000 > stay.totalCents);
  }
});

test('staying wins when the other unit does not save enough', () => {
  const dear = compareIncrease({...base(), switchRent:'170'});
  assert.deepEqual(dear.bestKeep.keys, ['stay']);
  assert.equal(dear.switching.paybackMonths, null);
  assert.equal(dear.target, null);
  assert.equal(dear.targetStatus, 'staying-is-cheaper');
  const short = compareIncrease({...base(), months:'3'});
  assert.deepEqual(short.bestKeep.keys, ['stay']);
});

test('ties, a target under the old rent and a one-time cost too large to recover are reported', () => {
  const tie = compareIncrease({...base(), months:'5', bills:'0', switchRent:'125', switchCost:'200'});
  assert.deepEqual(tie.bestKeep.keys, ['stay', 'switching']);
  assert.equal(tie.target, null);
  assert.equal(compareIncrease({...base(), switchRent:'60', switchCost:'0'}).targetStatus, 'below-current-rent');
  assert.equal(compareIncrease({...base(), months:'2', switchCost:'900'}).switching.limitCents, null);
});

test('switching, moving out and the asking rent are optional, and zero is a real amount', () => {
  const only = compareIncrease({...base(), ask:'', compareSwitch:false, compareLeave:false, switchRent:'', switchCost:'', leaveCost:'', replaceCost:''});
  assert.equal(only.negotiated, null);
  assert.equal(only.switching, null);
  assert.equal(only.leaving, null);
  assert.deepEqual(only.bestKeep.keys, ['stay']);
  assert.equal(compareIncrease({...base(), bills:'0', leaveCost:'0', replaceCost:'0'}).leaving.totalCents, 0);
  assert.equal(compareIncrease({...base(), current:'0'}).increasePercent, null);
  assert.equal(compareIncrease({...base(), ask:'0'}).negotiated.totalCents, 0);
});

test('the suggested rent and its label are true for many inputs', () => {
  let seed = 7;
  const pick = (min, max) => { seed = (seed * 48271) % 2147483647; return min + seed % (max - min + 1); };
  const seen = new Set();
  for (let i = 0; i < 20000; i++) {
    const current = pick(0, 30000), next = current + pick(1, 9000), months = pick(1, 60), bills = pick(0, Math.min(3, months - 1));
    const result = compareIncrease({current:current / 100, next:next / 100, months, bills, ask:'', compareSwitch:true,
      switchRent:pick(0, 40000) / 100, switchCost:pick(0, 60000) / 100, compareLeave:false});
    const {target, targetStatus, switching, stay} = result;
    seen.add(targetStatus);
    if (targetStatus === 'staying-is-cheaper') { assert.ok(switching.totalCents >= stay.totalCents); assert.equal(target, null); continue; }
    assert.ok(target * months <= switching.totalCents && target < next);
    // The old rent may be called too expensive only when it really costs more than switching.
    assert.equal(targetStatus === 'below-current-rent', current * months > switching.totalCents);
    if (targetStatus === 'worth-asking') assert.ok(target >= current);
  }
  assert.equal(seen.size, 3);
});

test('rounding never makes the old rent look too expensive', () => {
  const result = compareIncrease({...base(), current:'119.95', next:'120.50', bills:'0', ask:'', switchRent:'119.99', switchCost:'0'});
  assert.equal(result.targetStatus, 'worth-asking');
  assert.equal(result.target, 11995);
});

test('an asking rent above the cost of switching is flagged', () => {
  assert.equal(compareIncrease({...base(), ask:'160'}).askCostsMoreThanSwitching, true);
  assert.equal(compareIncrease({...base(), ask:'140'}).askCostsMoreThanSwitching, false);
  assert.equal(compareIncrease({...base(), ask:'160', compareSwitch:false}).askCostsMoreThanSwitching, false);
  assert.equal(compareIncrease({...base(), ask:''}).suggestedAsk, 14000);
  assert.equal(compareIncrease({...base(), ask:'', bills:'0', switchRent:'0', switchCost:'0'}).suggestedAsk, null);
});

test('the letter leaves out another unit that would weaken the request', () => {
  const values = {current:12000, next:16500, ask:14000, months:12};
  for (const switchRent of [14100, 16500, 17000]) assert.doesNotMatch(letter({...values, switchRent}), /similar unit nearby|\n\n\n/);
  assert.match(letter({...values, switchRent:14000}), /A similar unit nearby costs \$140 a month\.\n\nIf you cannot/);
  assert.match(letter({...values, ask:null, switchRent:16000}), /costs \$160 a month/);
});

test('the page carries the same blank letter as the calculator', () => {
  const page = JSON.parse(readFileSync(new URL('../content/pages.json', import.meta.url), 'utf8')).find(item => item.path === 'guides/storage-rent-increase');
  assert.ok(page.body.includes(`id='rent-letter'>${letter()}</pre>`));
});

test('amounts stay exact in cents', () => {
  const result = compareIncrease({...base(), current:'119.95', next:'164.90', months:'11', switchRent:'109.99', switchCost:'84.37', bills:'0'});
  assert.equal(result.increaseCents, 4495);
  assert.equal(result.stay.totalCents, 181390);
  assert.equal(result.switching.totalCents, 10999 * 11 + 8437);
});

test('unusable entries give a plain message', () => {
  const fails = (change, message) => assert.throws(() => compareIncrease({...base(), ...change}), message);
  fails({current:''}, /^Error: Enter your current rent\.$/);
  fails({next:'120'}, /higher than your current rent/);
  fails({next:'-1'}, /The new rent must be between/);
  fails({months:'0'}, /1 to 60 months/);
  fails({months:'2.5'}, /1 to 60 months/);
  fails({bills:''}, /how many bills/);
  fails({ask:'165'}, /lower than the new rent/);
  fails({switchRent:''}, /monthly cost of the other unit/);
  fails({months:'1', bills:'1'}, /longer time/);
  fails({months:'1', bills:'2', compareSwitch:false}, /cannot be more/);
  fails({leaveCost:'abc'}, /cost of emptying the unit must be between/);
});

test('the letter fills in known numbers and keeps brackets for the rest', () => {
  const blank = letter();
  for (const part of ['$[current rent]', '$[new rent]', '$[rent you ask for]', '[number] months', '[If true:']) assert.ok(blank.includes(part), part);
  const filled = letter({current:12000, next:116550, ask:14000, months:12, switchRent:12500});
  assert.match(filled, /from \$120 to \$1,165\.50 a month/);
  assert.match(filled, /set my rent at \$140 a month for the next 12 months\?/);
  assert.match(filled, /A similar unit nearby costs \$125 a month\./);
  assert.doesNotMatch(filled, /If true|undefined|null|NaN/);
  assert.match(filled, /not my notice to move out/);
  assert.match(letter({months:1}), /next 1 month\?/);
});
