import {calculate} from './calculator.js?v=20261205-deadlines';
import {track} from './analytics.js?v=20261125-settings1';

const form = document.querySelector('#plan-form');
const results = document.querySelector('#results');
const error = document.querySelector('#error');
const empty = document.querySelector('#empty');
const laterFields = document.querySelector('#later-fields');
const includeLater = form.elements.includeLater;
let inputMode = 'own_inputs';
let started = false;
form.addEventListener('input', () => {
  inputMode = 'own_inputs';
  if (!started) { track('calculator_start'); started = true; }
});
function hideResults() {
  results.hidden = true;
  shown = false;
  if (status) status.textContent = 'Updates as you change your details.';
  empty.hidden = false;
  error.textContent = '';
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  announce('cup:cleared');
}
// Tell the matched services section about a new or cleared result. The data stays in this page.
function announce(name, detail) {
  if (typeof CustomEvent === 'function' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(name, {detail}));
}
const cash = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'}).format(cents / 100);
const dateLabel = value => new Intl.DateTimeFormat('en-US', {dateStyle:'medium', timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z'));
const today = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
const addDays = (value, days) => {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

function setInitialDates() {
  form.elements.today.value = today();
  form.elements.noticeDate.value = today();
}
setInitialDates();

function syncLaterOption() {
  laterFields.hidden = !includeLater.checked;
  laterFields.disabled = !includeLater.checked;
}
includeLater.addEventListener('change', syncLaterOption);
window.addEventListener('pageshow', syncLaterOption);
syncLaterOption();

// Basic mode hides the notice, billing-day, extra-charge, confirmed-rent and later-move fields.
// Switching to Basic resets those hidden fields to neutral values so nothing unseen changes the result.
const modeButtons = [...document.querySelectorAll('[data-mode]')].filter(button => button.tagName === 'BUTTON');
const modeNote = document.querySelector('[data-mode-note]');
const isBasic = () => form.dataset.mode === 'basic';
function resetAdvanced() {
  const values = {today:today(), noticeDays:'0', noticeDate:today(), billingDay:'', carOther:'0', truckOther:'0', laterOther:'0', carRent:'', truckRent:'', laterRent:''};
  for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
  includeLater.checked = false;
  syncLaterOption();
}
function setMode(mode) {
  form.dataset.mode = mode;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  modeNote.textContent = mode === 'basic'
    ? 'Basic counts from today with no notice period, no extra exit charges and two plans. Choose Advanced for notice rules, extra charges, confirmed rent and a later move.'
    : 'Advanced adds the notice period, billing day, other exit charges, confirmed rent and an optional later move.';
  if (mode === 'basic') {
    resetAdvanced();
    if (shown) form.dispatchEvent(new Event('input'));
  }
}
for (const button of modeButtons) button.addEventListener('click', () => setMode(button.dataset.mode));

// What to book for the cheapest plan, and what to compare between providers.
const bookingAdvice = {
  'Car trips': {
    what:'Plan every trip so the last one finishes on time. If loading will take longer than expected, hourly lifting help or a cargo van can be cheaper than crossing the next bill.',
    compare:['Count each return journey, parking and tolls.', 'Compare hourly help by the minimum hours charged, not only the rate.', 'Check the facility’s access hours for your last day.']
  },
  'Rental truck': {
    what:'Reserve a truck for your finish date before comparing extras. A truck that is not available that day cannot keep this plan cheapest.',
    compare:['Compare the full price: daily rate, mileage, fuel, tax and coverage.', 'Check pickup and return times against the facility’s access hours.', 'Read recent reviews for the pickup location you will use.']
  },
  'Move later': {
    what:'Waiting is cheapest only if the later move costs what you entered. Get that quote now and confirm in writing which bills you will still pay.',
    compare:['Confirm the later moving cost with a real quote.', 'Ask whether the monthly rate will change before your later date.', 'Set a reminder for the notice deadline of your later date.']
  }
};

// Calculate and draw the dashboard. A visitor's explicit update is measured; live updates are not.
const status = document.querySelector('#dash-status');
let shown = false;
function compute({live = false} = {}) {
  error.textContent = '';
  try {
    const data = Object.fromEntries(new FormData(form));
    const plans = [['car','Car trips'], ['truck','Rental truck']];
    if (includeLater.checked) plans.push(['later','Move later']);
    const comparison = calculate({
      today:data.today, renewal:data.renewal, monthly:data.monthly, noticeDays:data.noticeDays, noticeDate:data.noticeDate,
      billingDay:data.billingDay, fullMonth:data.fullMonth,
      options: plans.map(([key, name]) => ({
        name, finish: data[key + 'Date'], transport: data[key + 'Transport'], other: data[key + 'Other'], rentOverride: data[key + 'Rent']
      }))
    });
    const max = Math.max(1, ...comparison.options.map(option => option.totalCents));
    const names = comparison.winners.join(' and ');
    const nextCost = Math.min(...comparison.options.map(option => option.totalCents).filter(cost => cost > comparison.best));
    const [car, truck, later] = comparison.options;
    const alternativeCents = Math.min(car.totalCents, later?.totalCents ?? Infinity);
    const truckBreakEven = alternativeCents - truck.rentCents - truck.otherCents;
    const truckQuoteNote = truckBreakEven < 0
      ? `The truck plan’s rent and other exit charges already exceed the cheapest alternative by ${cash(-truckBreakEven)}, even with free transport and help.`
      : `The truck plan ties the cheapest alternative when truck transport and help cost <strong>${cash(truckBreakEven)}</strong>.`;
    const {finishBy, noticeBy, noticeTooLate} = comparison.beforeRenewal;
    const earliest = comparison.options.map(option => option.finish).sort()[0];
    const showFastest = comparison.options.some(option => option.finish !== earliest);
    const bestOption = comparison.options.find(option => option.totalCents === comparison.best);
    const booking = bookingAdvice[bestOption.name];
    const tile = (label, value, note, tone = '') => `<div class="kpi ${tone}"><p class="caption-2 muted">${label}</p><p class="kpi-value">${value}</p><p class="caption-2">${note}</p></div>`;
    document.querySelector('#result-content').innerHTML = `
      <div class="result-summary">
        <h3 id="result-title" class="heading-5">${comparison.winners.length > 1 ? names + ' tie at ' + cash(comparison.best) : names + ' costs least at ' + cash(comparison.best)}</h3>
        <p class="caption-2 muted">Additional costs from ${dateLabel(data.today)} through each completed exit, under your entered billing and notice terms.</p>
      </div>
      <div class="kpis">
        ${tile('Cheapest plan', cash(comparison.best), names, 'good')}
        ${tile('You save', Number.isFinite(nextCost) ? cash(nextCost - comparison.best) : '$0', Number.isFinite(nextCost) ? 'against the next plan' : 'all plans cost the same')}
        ${tile('Give notice by', dateLabel(noticeBy), noticeTooLate ? 'Your notice date is later than this' : 'to avoid the next bill', noticeTooLate ? 'warn' : '')}
        ${tile('Finish moving by', dateLabel(finishBy), 'before the ' + dateLabel(data.renewal) + ' renewal')}
      </div>
      <figure class="cost-chart">
        <figcaption class="title-3">What makes up each total</figcaption>
        <ul class="chart-legend caption-2" aria-hidden="true"><li><span class="key transport"></span>Transport and help</li><li><span class="key rent"></span>Extra rent</li><li><span class="key other"></span>Other charges</li></ul>
        ${comparison.options.map(option => `
        <div class="chart-row${option.totalCents === comparison.best ? ' best' : ''}">
          <span class="chart-label body-5">${option.name}</span>
          <span class="chart-bar" role="img" aria-label="${option.name}: ${cash(option.transportCents)} transport and help, ${cash(option.rentCents)} extra rent, ${cash(option.otherCents)} other charges">${[['transport', option.transportCents], ['rent', option.rentCents], ['other', option.otherCents]].map(([kind, cents]) => cents ? `<span class="seg ${kind}" style="width:${cents / max * 100}%"></span>` : '').join('')}</span>
          <strong class="chart-total body-4">${cash(option.totalCents)}</strong>
        </div>`).join('')}
      </figure>
      <div class="table-scroll"><table class="compact-table plan-table">
        <thead><tr><th>Plan</th><th>Transport</th><th>Extra rent</th><th>Other</th><th>Total</th><th>Finish by</th><th>Bills</th></tr></thead>
        <tbody>${comparison.options.map(option => `<tr class="${option.totalCents === comparison.best ? 'best' : ''}">
          <th scope="row">${option.name}${option.totalCents === comparison.best ? ' <span class="badge caption-3">Lowest cost</span>' : ''}${showFastest && option.finish === earliest ? ' <span class="badge fast caption-3">Fastest</span>' : ''}</th>
          <td>${cash(option.transportCents)}</td><td>${cash(option.rentCents)}</td><td>${cash(option.otherCents)}</td><td><strong>${cash(option.totalCents)}</strong></td>
          <td>${dateLabel(option.finish)}</td><td>${option.override ? 'Confirmed' : option.renewals}${option.noticeExtended ? '*' : ''}</td></tr>`).join('')}</tbody>
      </table></div>
      ${comparison.options.some(option => option.noticeExtended) ? '<p class="caption-2 muted">* The entered notice period ends after this move. Confirm the charge with the facility.</p>' : ''}
      <div class="plan-card">
        <div>
          <h3 class="title-1">Your plan: ${bestOption.name.toLowerCase()} by ${dateLabel(bestOption.finish)}</h3>
          <p class="body-6">${booking.what}</p>
          <ul class="checklist body-6">${booking.compare.map(item => `<li>${item}</li>`).join('')}</ul>
        </div>
        <div>
          <h3 class="title-3">Before you commit</h3>
          <ul class="checklist body-6"><li>Confirm that notice given on ${dateLabel(data.noticeDate)} is accepted, using the <a href="/resources/facility-message/">facility message</a>.</li><li>Book transport and help for ${dateLabel(bestOption.finish)}.</li><li>${truckQuoteNote}</li></ul>
        </div>
      </div>
      <p class="caption-2 muted">A full extra month is counted on a renewal date. Deposits, overdue balances, refunds larger than extra rent, future rate changes and unentered charges need a separate adjustment. Verify your final amount with the facility.</p>`;
    results.hidden = false;
    results.classList.remove('is-stale');
    empty.hidden = true;
    shown = true;
    status.textContent = 'Up to date.';
    if (!live) {
      track('comparison_complete', inputMode);
      // On narrow screens the dashboard sits below the inputs, so bring it into view.
      if (typeof matchMedia === 'function' && matchMedia('(max-width: 960px)').matches) results.scrollIntoView({block:'start'});
      results.focus({preventScroll:true});
    }
    announce('cup:compared', {comparison, today:data.today});
  } catch (exception) {
    if (live && shown) {
      results.classList.add('is-stale');
      status.textContent = exception.message + ' The dashboard shows your last complete result.';
      return;
    }
    hideResults();
    error.textContent = exception.message;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  compute();
});

// Live updates: once a result is showing, recalculate shortly after each change.
// Location and needs only change the suggestions, which update on their own.
let timer = null;
form.addEventListener('input', event => {
  if (event.target?.closest?.('.input-location')) return;
  if (!shown) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (form.checkValidity()) compute({live:true});
    else {
      results.classList.add('is-stale');
      status.textContent = 'Finish the highlighted details to update. The dashboard shows your last complete result.';
    }
  }, 350);
});

form.addEventListener('reset', () => {
  hideResults();
  inputMode = 'own_inputs';
  setTimeout(() => {
    setInitialDates();
    syncLaterOption();
  }, 0);
});
// Name the first field that needs attention beside the submit button.
form.addEventListener('invalid', event => {
  const field = event.target;
  const details = field.closest('details');
  if (details) details.open = true;
  field.setAttribute('aria-invalid', 'true');
  if (field !== form.querySelector('input:invalid')) return;
  const label = field.type === 'checkbox' ? 'the billing confirmation' : field.closest('label').firstChild.textContent.trim();
  const group = field.closest('.panel').querySelector('legend').textContent;
  error.textContent = 'Check ' + label + ' under ' + group + '.';
}, true);
document.querySelector('#print').addEventListener('click', () => { track('result_print', inputMode); window.print(); });
const example = document.querySelector('#example');
example.addEventListener('click', () => {
  inputMode = 'example';
  // Dates count from the visitor's today, so the example never lies in the past.
  // The gaps keep the same totals: truck before the renewal, car trips after it, a later move after two renewals.
  const start = today();
  const values = {
    today:start, renewal:addDays(start, 6), billingDay:'', monthly:'145', noticeDays:'0', noticeDate:start,
    carDate:addDays(start, 10), carTransport:'48', carOther:'0', carRent:'',
    truckDate:addDays(start, 3), truckTransport:'95', truckOther:'0', truckRent:'',
    laterDate:addDays(start, 41), laterTransport:'48', laterOther:'0', laterRent:''
  };
  for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
  form.elements.fullMonth.checked = true;
  // Basic mode shows the two default plans; Advanced adds the later move.
  includeLater.checked = !isBasic();
  syncLaterOption();
  form.requestSubmit();
});

// Keep native form submission disabled until the local handler is in place.
setMode('basic');
for (const element of [modeButtons[0].parentElement, modeNote]) element.hidden = false;
document.querySelector('#compare').disabled = false;
example.disabled = false;
document.querySelector('#planner-loading').hidden = true;
