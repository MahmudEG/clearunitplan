// Compares staying, a lower negotiated rent, switching units and moving out after a rent increase.
// All amounts are integer cents. Month 1 starts with the first bill at the new rent.
import {money} from './calculator.js?v=20261205-deadlines';

const dollars = (value, name) => {
  try { return money(value, name); }
  catch (error) { throw new Error(error.message[0].toUpperCase() + error.message.slice(1)); }
};
const whole = (value, min, max, message) => {
  const number = Number(value);
  if (String(value ?? '').trim() === '' || !Number.isInteger(number) || number < min || number > max) throw new Error(message);
  return number;
};

export function compareIncrease(input) {
  const current = dollars(input.current, 'your current rent');
  const next = dollars(input.next, 'the new rent');
  if (next <= current) throw new Error('The new rent must be higher than your current rent.');
  const months = whole(input.months, 1, 60, 'Enter how long you need storage, from 1 to 60 months.');
  const bills = whole(input.bills, 0, 12, 'Choose how many bills at the new rent you would pay before you are out.');
  const option = (key, rentCents, oneTimeCents) => ({key, rentCents, oneTimeCents, totalCents:rentCents + oneTimeCents});

  const stay = option('stay', next * months, 0);
  const result = {
    current, next, months, bills, stay, negotiated:null, switching:null, leaving:null,
    increaseCents:next - current,
    increasePercent:current ? Math.round((next - current) / current * 1000) / 10 : null,
    extraCents:(next - current) * months,
    target:null, targetStatus:null
  };

  if (String(input.ask ?? '').trim() !== '') {
    const ask = dollars(input.ask, 'the rent you will ask for');
    if (ask >= next) throw new Error('The rent you ask for must be lower than the new rent.');
    result.negotiated = {...option('negotiated', ask * months, 0), monthlyCents:ask};
  }

  if (input.compareSwitch) {
    const monthly = dollars(input.switchRent, 'the monthly cost of the other unit');
    const oneTime = dollars(input.switchCost, 'the one-time cost of switching');
    if (bills >= months) throw new Error('To compare switching, choose a longer time than the bills you still pay here.');
    const switching = option('switching', next * bills + monthly * (months - bills), oneTime);
    switching.monthlyCents = monthly;
    // First month in which the lower rent has covered the one-time cost.
    switching.paybackMonths = monthly < next ? bills + Math.ceil(oneTime / (next - monthly)) : null;
    // Average monthly cost of the other unit at which switching stops saving money.
    const limit = Math.floor((stay.totalCents - next * bills - oneTime) / (months - bills));
    switching.limitCents = limit > 0 ? limit : null;
    result.switching = switching;
    // Highest rent here that costs no more than switching over the same time, in whole dollars.
    // If rounding down would pass just under the old rent, the old rent itself is the answer.
    const exact = Math.floor(switching.totalCents / months);
    const rounded = Math.floor(exact / 100) * 100;
    const target = rounded < current && exact >= current ? current : rounded;
    if (switching.totalCents >= stay.totalCents) result.targetStatus = 'staying-is-cheaper';
    else {
      result.target = target;
      result.targetStatus = target < current ? 'below-current-rent' : 'worth-asking';
    }
  }

  if (input.compareLeave) {
    const oneTime = dollars(input.leaveCost, 'the cost of emptying the unit') + dollars(input.replaceCost, 'the cost of replacing items');
    if (bills > months) throw new Error('The bills you still pay here cannot be more than the months you are comparing.');
    result.leaving = option('leaving', next * bills, oneTime);
    result.leaving.paybackMonths = next ? bills + Math.ceil(oneTime / next) : null;
  }

  const keep = [stay, ...(result.switching ? [result.switching] : [])];
  const best = Math.min(...keep.map(item => item.totalCents));
  // The visitor's own number comes first. Otherwise suggest the break-even rent, never zero.
  result.suggestedAsk = result.negotiated?.monthlyCents ?? (result.target || null);
  result.askCostsMoreThanSwitching = Boolean(result.negotiated && result.switching && result.negotiated.totalCents > result.switching.totalCents);

  // Cheapest choice that keeps a storage unit and does not depend on the facility agreeing.
  result.bestKeep = {totalCents:best, keys:keep.filter(item => item.totalCents === best).map(item => item.key)};
  return result;
}

// Fills the message with the visitor's numbers. Anything unknown keeps its bracket.
export function letter(values = {}) {
  const amount = (cents, blank) => cents === undefined || cents === null ? blank
    : '$' + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // Mention the other unit only when its price supports the request.
  const known = values.switchRent !== undefined && values.switchRent !== null;
  const helps = known && values.switchRent < values.next && values.switchRent <= (values.ask ?? values.next);
  const offer = !known ? '[If true: A similar unit nearby costs $[amount] a month.]\n\n'
    : helps ? `A similar unit nearby costs ${amount(values.switchRent)} a month.\n\n` : '';
  return `Subject: Rent increase for unit [unit number]

Hello,

I received notice that the rent for unit [unit number] will go from ${amount(values.current, '$[current rent]')} to ${amount(values.next, '$[new rent]')} a month on [date].

I would like to keep the unit. Would you set my rent at ${amount(values.ask, '$[rent you ask for]')} a month for the next ${values.months ?? '[number]'} ${values.months === 1 ? 'month' : 'months'}?

${offer}If you cannot offer that rent, please tell me:

1. The lowest rent you can offer for this unit, and how long it would stay at that amount.
2. Whether a smaller or cheaper unit is available, and what it would cost to transfer.
3. The last day I can move out without paying the new rent, and how much notice you need.

This message is a question. It is not my notice to move out.

Please reply in writing by [a date before your last day to give notice].

Thank you,
[Your name]
[Phone or email]`;
}
