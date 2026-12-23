// Form and results for the storage unit cost calculator. Entries stay in this page.
import {readUnit, readMonths, costOver, compareUnits, increaseCost, increaseStart} from './unit-cost.js?v=20261223-calc1';
import {cash, span, tile, connectForm} from './calc-form.js?v=20261223-calc1';

const content = document.getElementById('cost-content');
const TEST_PERCENT = 10;
const TEST_MONTH = 7;

const unitFrom = (data, key, label) => readUnit({
  rent:data[key + 'Rent'], insurance:data[key + 'Insurance'], oneTime:data[key + 'OneTime'],
  offerRent:data[key + 'OfferRent'], offerMonths:data[key + 'OfferMonths'],
  increasePercent:data[key + 'Increase'], increaseMonth:data[key + 'IncreaseMonth']
}, label);

function headline(units, comparison, months) {
  const over = `over ${span(months)}`;
  if (!comparison) {
    const [{unit, cost}] = units;
    return {title:`This unit costs ${cash(cost.totalCents)} ${over}`,
      lines:[`That is ${cash(cost.averageCents)} a month on average. The normal rent is ${cash(unit.rent)}.`]};
  }
  const {cheaper, savesCents, since, cleanStart, flipsAt, flipsTo} = comparison;
  const later = units.find(item => item.key === flipsTo);
  const laterLine = later ? `If you stay longer, ${later.name} becomes the cheaper one in month ${flipsAt}.` : '';
  if (!cheaper) return {title:`Both units cost ${cash(units[0].cost.totalCents)} ${over}`, lines:[laterLine || 'Compare the size, access hours and how long each rent is fixed.']};
  const winner = units.find(item => item.key === cheaper);
  const other = units.find(item => item.key !== cheaper);
  const lines = [`It saves ${cash(savesCents)} compared with ${other.name}.`];
  if (since === 1) lines.push(`${winner.name} is ahead from the first month.`);
  else if (cleanStart) lines.push(`${winner.name} only pulls ahead in month ${since}. If you leave before then, ${other.name} costs the same or less.`);
  else lines.push('The cheaper unit changes during this time. Check the monthly table below.');
  if (laterLine) lines.push(laterLine);
  return {title:`${winner.name} costs less ${over}: ${cash(winner.cost.totalCents)}`, lines};
}

function tiles(units, months) {
  if (units.length === 2) return units.map(({name, cost}) => tile(`${name}, real monthly cost`, [cash(cost.averageCents), `${cash(cost.totalCents)} over ${span(months)}`]))
    .concat(units.map(({name, cost}) => tile(`${name}, first bill`, [cash(cost.firstBillCents), 'includes one-time costs'])));
  const [{unit, cost}] = units;
  const share = cost.totalCents ? Math.round(cost.extrasCents / cost.totalCents * 1000) / 10 : 0;
  const list = [
    tile('Real monthly cost', [cash(cost.averageCents), 'rent, insurance and one-time costs', 'good']),
    tile('First bill', [cash(cost.firstBillCents), 'includes one-time costs']),
    tile('Insurance and one-time costs', [cash(cost.extrasCents), `${share}% of the total`])
  ];
  const starts = increaseStart(unit, unit.increaseMonth ?? TEST_MONTH);
  if (unit.increaseMonth && starts > months) list.push(tile('Increase you tested', ['No effect', `it would start in month ${starts}, after you leave`]));
  else if (unit.increaseMonth) list.push(tile('Increase you tested', [`+${cash(increaseCost(unit, months, unit.increaseTenths / 10, starts))}`, `from month ${starts}`]));
  else if (starts <= months) list.push(tile(`A ${TEST_PERCENT}% increase`, [`+${cash(increaseCost(unit, months, TEST_PERCENT, starts))}`, `if it starts in month ${starts}`]));
  else list.push(tile('Normal monthly bill', [cash(unit.rent + unit.insurance), 'rent and insurance, with no offer']));
  return list;
}

function advice(units, months) {
  const items = [];
  const several = units.length > 1;
  const list = parts => parts.join(' and ');
  for (const {unit, name} of units) {
    if (!unit.offerMonths || unit.offerMonths >= months) continue;
    const before = unit.offerRent + unit.insurance, after = unit.rent + unit.insurance;
    if (after > before) items.push(`The offer${several ? ` on ${name}` : ''} ends after month ${unit.offerMonths}. The regular bill then goes from ${cash(before)} to ${cash(after)}${unit.increaseMonth && unit.increaseMonth <= unit.offerMonths + 1 ? ', before the increase you tested' : ''}.`);
  }
  const insured = units.filter(({unit}) => unit.insurance);
  if (insured.length) items.push(`Insurance adds ${list(insured.map(({unit, name}) => cash(unit.insurance * months) + (several ? ` to ${name}` : '')))} over ${span(months)}. Ask if a home or renters policy you already have is accepted instead.`);
  const untested = units.filter(({unit}) => !unit.increaseMonth && increaseStart(unit, TEST_MONTH) <= months);
  if (several && untested.length) items.push(`A ${TEST_PERCENT}% rent increase would add ${list(untested.map(({unit, name}) => { const starts = increaseStart(unit, TEST_MONTH); return `${cash(increaseCost(unit, months, TEST_PERCENT, starts))} to ${name} if it starts in month ${starts}`; }))}.`);
  items.push('Ask how long the rent is fixed, and get the full price in writing. <a href="#ask">Copy the questions below</a>.');
  return items;
}

function monthTable(units) {
  const rows = units[0].cost.rows.map((row, index) => `<tr><th scope="row">${row.month}</th>${units.map(({cost}) => `<td>${cash(cost.rows[index].billCents)}</td><td>${cash(cost.rows[index].totalCents)}</td>`).join('')}</tr>`).join('');
  const label = name => units.length > 1 ? `${name} ` : '';
  return `<details class="calc-months"><summary class="button-sm">See every month</summary><div class="table-scroll"><table class="compact-table"><thead><tr><th scope="col">Month</th>${units.map(({name}) => `<th scope="col">${label(name)}bill</th><th scope="col">${label(name)}total so far</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function render(form) {
  const data = Object.fromEntries(new FormData(form));
  const months = readMonths(data.months);
  const both = form.elements.compareSecond.checked;
  const units = [{key:'a', name:both ? 'Unit A' : 'This unit', unit:unitFrom(data, 'a', both ? 'unit A' : 'this unit')}];
  if (both) units.push({key:'b', name:'Unit B', unit:unitFrom(data, 'b', 'unit B')});
  for (const item of units) item.cost = costOver(item.unit, months);
  const comparison = both ? compareUnits(units[0].unit, units[1].unit, months) : null;
  const {title, lines} = headline(units, comparison, months);
  const max = Math.max(1, ...units.map(item => item.cost.totalCents));
  const best = item => comparison?.cheaper === item.key;
  const wasOpen = content.querySelector('.calc-months')?.open;
  content.innerHTML = `
    <div class="result-summary"><h2 id="cost-title" tabindex="-1" class="heading-5">${title}</h2>${lines.map(line => `<p>${line}</p>`).join('')}</div>
    <div class="kpis">${tiles(units, months).join('')}</div>
    <figure class="cost-chart">
      <figcaption class="title-3">What makes up the total</figcaption>
      <ul class="chart-legend caption-2" aria-hidden="true"><li><span class="key rent"></span>Rent</li><li><span class="key other"></span>Insurance</li><li><span class="key transport"></span>One-time costs</li></ul>
      ${units.map(item => `<div class="chart-row${best(item) ? ' best' : ''}"><span class="chart-label body-5">${item.name}</span><span class="chart-bar" role="img" aria-label="${item.name}: ${cash(item.cost.rentCents)} rent, ${cash(item.cost.insuranceCents)} insurance, ${cash(item.cost.oneTimeCents)} one-time costs">${[['rent', item.cost.rentCents], ['other', item.cost.insuranceCents], ['transport', item.cost.oneTimeCents]].map(([kind, cents]) => cents ? `<span class="seg ${kind}" style="width:${cents / max * 100}%"></span>` : '').join('')}</span><strong class="chart-total body-4">${cash(item.cost.totalCents)}</strong></div>`).join('')}
    </figure>
    <div class="table-scroll"><table class="compact-table plan-table">
      <thead><tr><th scope="col">Unit</th><th scope="col">Rent</th><th scope="col">Insurance</th><th scope="col">One-time</th><th scope="col">Total</th></tr></thead>
      <tbody>${units.map(item => `<tr class="${best(item) ? 'best' : ''}"><th scope="row">${item.name}</th><td>${cash(item.cost.rentCents)}</td><td>${cash(item.cost.insuranceCents)}</td><td>${cash(item.cost.oneTimeCents)}</td><td><strong>${cash(item.cost.totalCents)}</strong></td></tr>`).join('')}</tbody>
    </table></div>
    ${monthTable(units)}
    <h3>Before you sign</h3>
    <ul>${advice(units, months).map(item => `<li>${item}</li>`).join('')}</ul>`;
  if (wasOpen) content.querySelector('.calc-months').open = true;
}

connectForm({
  prefix:'cost', render,
  example:{months:'12', aRent:'120', aInsurance:'15', aOneTime:'51', aOfferRent:'1', aOfferMonths:'1', compareSecond:true, bRent:'110', bInsurance:'15', bOneTime:'25'}
});
document.getElementById('cost-copy').hidden = false;
