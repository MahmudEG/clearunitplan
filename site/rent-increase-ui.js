// Form, results and letter for the rent increase calculator. Entries stay in this page.
import {compareIncrease, letter} from './rent-increase.js?v=20261223-rent1';

const form = document.getElementById('rent-form');
const error = document.getElementById('rent-error');
const results = document.getElementById('rent-results');
const content = document.getElementById('rent-content');
const status = document.getElementById('rent-status');
const template = document.getElementById('rent-letter');
let shown = false;

const cash = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', minimumFractionDigits:cents % 100 ? 2 : 0}).format(cents / 100);
const span = months => months === 1 ? '1 month' : `${months} months`;
const name = option => ({stay:'Stay at the new rent', negotiated:`Stay, if they agree to ${cash(option.monthlyCents ?? 0)}`, switching:'Switch units', leaving:'Move out'})[option.key];
const short = {stay:'Stay', negotiated:'Negotiate', switching:'Switch', leaving:'Move out'};

// An unticked choice is hidden and disabled, so its fields are neither required nor counted.
function syncChoices() {
  for (const box of form.querySelectorAll('[data-choice]')) {
    const fields = document.getElementById(box.getAttribute('aria-controls'));
    fields.hidden = !box.checked;
    fields.disabled = !box.checked;
  }
}

function headline(result) {
  const {bestKeep, months, stay, switching, leaving, negotiated} = result;
  const over = `over ${span(months)}`;
  const title = !switching ? `Staying costs ${cash(stay.totalCents)} ${over}`
    : bestKeep.keys.length > 1 ? `Staying and switching both cost ${cash(bestKeep.totalCents)} ${over}`
    : bestKeep.keys[0] === 'switching' ? `If you still need storage, switching costs least: ${cash(bestKeep.totalCents)} ${over}`
    : `If you still need storage, staying costs least: ${cash(bestKeep.totalCents)} ${over}`;
  const lines = [];
  if (negotiated) lines.push(`If the facility agrees to ${cash(negotiated.monthlyCents)} a month, staying costs ${cash(negotiated.totalCents)}${result.askCostsMoreThanSwitching ? `. That is still ${cash(negotiated.totalCents - switching.totalCents)} more than switching` : ''}.`);
  if (leaving) {
    const saved = stay.totalCents - leaving.totalCents;
    lines.push(saved > 0 ? `If you can do without the unit, moving out costs ${cash(leaving.totalCents)} and saves ${cash(saved)} compared with staying.`
      : saved === 0 ? `Moving out costs the same as staying for ${span(months)}.`
      : `Moving out costs ${cash(-saved)} more than staying for ${span(months)}.`);
  }
  return {title, lines};
}

function askTile(result) {
  if (result.targetStatus === 'worth-asking') return [`${cash(result.target)} or less`, 'costs no more than switching', 'good'];
  if (result.targetStatus === 'below-current-rent') return result.target ? [`${cash(result.target)} or less`, 'switching costs less than even your old rent', ''] : ['Switching wins', 'no rent here would cost less', ''];
  if (result.targetStatus === 'staying-is-cheaper') return ['Any cut helps', 'staying already costs no more than switching', ''];
  return ['Needs a quote', 'enter the cost of another unit to see this', ''];
}

function paybackTile({switching, months}) {
  if (!switching) return ['Needs a quote', 'enter the cost of another unit to see this', ''];
  if (switching.paybackMonths === null) return ['Never', 'the other unit does not cost less a month', 'warn'];
  if (switching.paybackMonths === 0) return ['Right away', 'there is no one-time cost to recover', 'good'];
  return [`Month ${switching.paybackMonths}`, switching.paybackMonths > months ? 'later than you need storage' : 'when the savings cover the one-time cost', switching.paybackMonths > months ? 'warn' : ''];
}

function advice(result) {
  const {bestKeep, switching, leaving, negotiated, targetStatus, bills} = result;
  const items = [];
  if (result.askCostsMoreThanSwitching && result.target) items.push(`You plan to ask for ${cash(negotiated.monthlyCents)}, but switching costs less than that. Ask for ${cash(result.target)} or less instead. Change the amount above and the letter updates.`);
  else if (targetStatus === 'below-current-rent') items.push(`Even your old rent of ${cash(result.current)} would cost more than switching over ${span(result.months)}. If you would rather not move your things, <a href="#letter">ask for a lower rent</a> before you book.`);
  else if (targetStatus === 'worth-asking') items.push(`Ask the facility for ${cash(result.target)} a month or less before you book anything. <a href="#letter">Your letter is ready below</a>.`);
  else items.push('Ask for a lower rent anyway. It costs nothing, and <a href="#letter">the letter below</a> is ready to edit.');
  if (switching?.limitCents) items.push(`Switching stops saving money if the other unit averages more than ${cash(switching.limitCents)} a month. Ask how long its rate is fixed.`);
  if (bestKeep.keys.includes('switching')) items.push('Get the new facility’s full price in writing: the rate after any offer, admin fee, insurance and lock.');
  if (leaving || switching) items.push(bills === 0
    ? 'You entered no bills at the new rent. Check your notice period and due date, because one late day can add a full month. <a href="/guides/move-out-notice/">Compare notice rules</a>.'
    : `You entered ${bills === 1 ? 'one bill' : bills + ' bills'} at the new rent before you are out. Moving sooner may remove ${bills === 1 ? 'it' : 'some of them'}. <a href="/#planner">Check your dates</a>.`);
  return items;
}

function render(result) {
  const options = [result.stay, result.negotiated, result.switching, result.leaving].filter(Boolean);
  const max = Math.max(1, ...options.map(option => option.totalCents));
  const {title, lines} = headline(result);
  const tile = (label, [value, note, tone]) => `<div class="kpi ${tone}"><p class="caption-2 muted">${label}</p><p class="kpi-value">${value}</p><p class="caption-2">${note}</p></div>`;
  const isBest = option => Boolean(result.switching) && result.bestKeep.keys.includes(option.key);
  const against = option => option.key === 'stay' ? 'Baseline'
    : option.totalCents === result.stay.totalCents ? 'Same'
    : cash(Math.abs(option.totalCents - result.stay.totalCents)) + (option.totalCents < result.stay.totalCents ? ' less' : ' more');
  const percent = result.increasePercent === null ? 'a month more' : `a month, ${result.increasePercent}% more`;
  content.innerHTML = `
    <div class="result-summary"><h2 id="rent-title" tabindex="-1" class="heading-5">${title}</h2>${lines.map(line => `<p>${line}</p>`).join('')}</div>
    <div class="kpis">
      ${tile('The increase', [cash(result.increaseCents), percent, ''])}
      ${tile('What it adds', [cash(result.extraCents), `over ${span(result.months)} if you stay`, ''])}
      ${tile('Rent to ask for', askTile(result))}
      ${tile('Switching pays back', paybackTile(result))}
    </div>
    <figure class="cost-chart">
      <figcaption class="title-3">Total cost over ${span(result.months)}</figcaption>
      <ul class="chart-legend caption-2" aria-hidden="true"><li><span class="key rent"></span>Rent</li><li><span class="key transport"></span>One-time costs</li></ul>
      ${options.map(option => `<div class="chart-row${isBest(option) ? ' best' : ''}"><span class="chart-label body-5">${short[option.key]}</span><span class="chart-bar" role="img" aria-label="${name(option)}: ${cash(option.rentCents)} rent, ${cash(option.oneTimeCents)} one-time costs">${[['rent', option.rentCents], ['transport', option.oneTimeCents]].map(([kind, cents]) => cents ? `<span class="seg ${kind}" style="width:${cents / max * 100}%"></span>` : '').join('')}</span><strong class="chart-total body-4">${cash(option.totalCents)}</strong></div>`).join('')}
    </figure>
    <div class="table-scroll"><table class="compact-table plan-table">
      <thead><tr><th scope="col">Choice</th><th scope="col">Rent</th><th scope="col">One-time</th><th scope="col">Total</th><th scope="col">Against staying</th></tr></thead>
      <tbody>${options.map(option => `<tr class="${isBest(option) ? 'best' : ''}"><th scope="row">${name(option)}</th><td>${cash(option.rentCents)}</td><td>${cash(option.oneTimeCents)}</td><td><strong>${cash(option.totalCents)}</strong></td><td>${against(option)}</td></tr>`).join('')}</tbody>
    </table></div>
    <h3>Before you decide</h3>
    <ul>${advice(result).map(item => `<li>${item}</li>`).join('')}</ul>`;
  template.textContent = letter({
    current:result.current, next:result.next, months:result.months, switchRent:result.switching?.monthlyCents, ask:result.suggestedAsk
  });
}

function compute({live = false} = {}) {
  error.textContent = '';
  try {
    const data = Object.fromEntries(new FormData(form));
    render(compareIncrease({...data, compareSwitch:form.elements.compareSwitch.checked, compareLeave:form.elements.compareLeave.checked}));
    results.hidden = false;
    results.classList.remove('is-stale');
    shown = true;
    status.textContent = live ? 'Updated with your changes.' : '';
    if (!live) {
      const title = document.getElementById('rent-title');
      title.focus({preventScroll:true});
      results.scrollIntoView({block:'start'});
    }
  } catch (exception) {
    if (live) stale(exception.message);
    else { clear(); error.textContent = exception.message; }
  }
}
function stale(reason) {
  results.classList.add('is-stale');
  status.textContent = `${reason} The result below is from your last complete entries.`;
}
function clear() {
  shown = false;
  results.hidden = true;
  status.textContent = '';
  error.textContent = '';
  template.textContent = letter();
}

form.addEventListener('submit', event => { event.preventDefault(); compute(); });
let timer = null;
form.addEventListener('input', () => {
  syncChoices();
  if (!shown) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!shown) return;
    if (form.checkValidity()) compute({live:true});
    else stale('Finish the entries to update.');
  }, 350);
});
form.addEventListener('reset', () => { clear(); setTimeout(syncChoices, 0); });
document.getElementById('rent-example').addEventListener('click', () => {
  const example = {current:'120', next:'165', months:'12', bills:'1', ask:'135', switchRent:'125', switchCost:'140', leaveCost:'220', replaceCost:'0'};
  form.elements.compareSwitch.checked = form.elements.compareLeave.checked = true;
  syncChoices();
  for (const [name, value] of Object.entries(example)) form.elements[name].value = value;
  compute();
});
window.addEventListener('pageshow', syncChoices);
syncChoices();
form.hidden = false;
document.getElementById('rent-copy').hidden = false;
