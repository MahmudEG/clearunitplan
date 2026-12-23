// Adds up what a storage unit costs over time: offer, normal rent, insurance, one-time costs and a tested increase.
// All amounts are integer cents. Month 1 is the first month of the rental.
import {money} from './calculator.js?v=20261205-deadlines';

export const LONGEST = 60;
const blank = value => String(value ?? '').trim() === '';

export function readUnit(input, label = 'this unit') {
  const amount = (value, name) => {
    try { return money(value, name); }
    catch (error) { throw new Error(`${error.message.replace(/\.$/, '')} for ${label}.`.replace(/^./, letter => letter.toUpperCase())); }
  };
  const whole = (value, min, max, message) => {
    const number = Number(value);
    if (blank(value) || !Number.isInteger(number) || number < min || number > max) throw new Error(`${message} for ${label}.`);
    return number;
  };
  const unit = {
    rent:amount(input.rent, 'the normal rent'),
    insurance:amount(input.insurance, 'the insurance cost'),
    oneTime:amount(input.oneTime, 'the one-time costs'),
    offerRent:null, offerMonths:0, increaseTenths:0, increaseMonth:null
  };
  if (blank(input.offerRent) !== blank(input.offerMonths)) throw new Error(`Enter both the offer rent and how many months it lasts for ${label}, or leave both empty.`);
  if (!blank(input.offerRent)) {
    unit.offerRent = amount(input.offerRent, 'the offer rent');
    unit.offerMonths = whole(input.offerMonths, 1, LONGEST, `Enter how long the offer lasts, from 1 to ${LONGEST} months,`);
  }
  if (blank(input.increasePercent) !== blank(input.increaseMonth)) throw new Error(`Enter both the increase and the month it starts for ${label}, or leave both empty.`);
  if (!blank(input.increasePercent)) {
    const percent = Number(input.increasePercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 200) throw new Error(`Enter an increase from 0% to 200% for ${label}.`);
    unit.increaseTenths = Math.round(percent * 10);
    unit.increaseMonth = whole(input.increaseMonth, 2, LONGEST, `Enter the month the increase starts, from 2 to ${LONGEST},`);
  }
  return unit;
}

export function rentInMonth(unit, month) {
  if (month <= unit.offerMonths) return unit.offerRent;
  if (unit.increaseMonth && month >= unit.increaseMonth) return Math.round(unit.rent * (1000 + unit.increaseTenths) / 1000);
  return unit.rent;
}

export function costOver(unit, months) {
  const rows = [];
  let rentCents = 0;
  let totalCents = unit.oneTime;
  for (let month = 1; month <= months; month++) {
    const rent = rentInMonth(unit, month);
    const billCents = rent + unit.insurance + (month === 1 ? unit.oneTime : 0);
    rentCents += rent;
    totalCents += rent + unit.insurance;
    rows.push({month, rent, billCents, totalCents});
  }
  return {
    rows, rentCents, totalCents, insuranceCents:unit.insurance * months, oneTimeCents:unit.oneTime,
    extrasCents:unit.insurance * months + unit.oneTime,
    averageCents:Math.round(totalCents / months),
    firstBillCents:rows[0].billCents,
    highestRentCents:Math.max(...rows.map(row => row.rent))
  };
}

// An increase cannot be felt while the offer price still applies.
export const increaseStart = (unit, month) => Math.max(month, unit.offerMonths + 1);

// What a rent increase would add, so visitors can see the risk before it happens.
export function increaseCost(unit, months, percent, startMonth) {
  if (startMonth > months) return 0;
  return costOver({...unit, increaseTenths:percent * 10, increaseMonth:startMonth}, months).totalCents - costOver({...unit, increaseTenths:0, increaseMonth:null}, months).totalCents;
}

export function compareUnits(first, second, months) {
  const a = costOver(first, LONGEST).rows;
  const b = costOver(second, LONGEST).rows;
  // Negative: the first unit has cost less by the end of that month.
  const gap = a.map((row, index) => row.totalCents - b[index].totalCents);
  const now = Math.sign(gap[months - 1]);
  const cheaper = now === 0 ? null : now < 0 ? 'a' : 'b';
  let since = null;
  if (cheaper) {
    since = months;
    while (since > 1 && Math.sign(gap[since - 2]) === now) since--;
  }
  // Did the other unit cost no more in every month before that? Then one plain sentence is true.
  const cleanStart = since > 1 && gap.slice(0, since - 1).every(value => Math.sign(value) !== now);
  // First later month in which a different unit is cheaper. After a tie, that is whichever unit pulls ahead.
  const flip = gap.findIndex((value, index) => index >= months && value !== 0 && Math.sign(value) !== now);
  return {cheaper, savesCents:Math.abs(gap[months - 1]), since, cleanStart,
    flipsAt:flip < 0 ? null : flip + 1, flipsTo:flip < 0 ? null : gap[flip] < 0 ? 'a' : 'b'};
}

export function readMonths(value) {
  const months = Number(value);
  if (blank(value) || !Number.isInteger(months) || months < 1 || months > LONGEST) throw new Error(`Enter how long you will keep the unit, from 1 to ${LONGEST} months.`);
  return months;
}
