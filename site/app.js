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
  empty.hidden = false;
  error.textContent = '';
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
}
const cash = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'}).format(cents / 100);
const dateLabel = value => new Intl.DateTimeFormat('en-US', {dateStyle:'medium', timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z'));
const today = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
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

form.addEventListener('submit', event => {
  event.preventDefault();
  error.textContent = '';
  try {
    const data = Object.fromEntries(new FormData(form));
    const plans = [['car','Car trips'], ['truck','Rental truck']];
    if (includeLater.checked) plans.push(['later','Move later']);
    const comparison = calculate({
      ...data,
      options: plans.map(([key, name]) => ({
        name, finish: data[key + 'Date'], transport: data[key + 'Transport'], other: data[key + 'Other'], rentOverride: data[key + 'Rent']
      }))
    });
    const max = Math.max(1, ...comparison.options.map(option => option.totalCents));
    const names = comparison.winners.join(' and ');
    const heading = comparison.winners.length > 1 ? names + ' tie at ' + cash(comparison.best) : names + ' costs least at ' + cash(comparison.best);
    const nextCost = Math.min(...comparison.options.map(option => option.totalCents).filter(cost => cost > comparison.best));
    const difference = Number.isFinite(nextCost)
      ? 'The next higher estimate is ' + cash(nextCost - comparison.best) + ' more.'
      : 'All estimates have the same total.';
    const [car, truck, later] = comparison.options;
    const alternativeCents = Math.min(car.totalCents, later?.totalCents ?? Infinity);
    const truckBreakEven = alternativeCents - truck.rentCents - truck.otherCents;
    const truckQuoteNote = truckBreakEven < 0
      ? `The truck plan’s rent and other exit charges already exceed the cheapest alternative by ${cash(-truckBreakEven)}, even with free transport and help.`
      : `The truck plan ties the cheapest alternative when truck transport and help cost <strong>${cash(truckBreakEven)}</strong>.`;
    const {finishBy, noticeBy, noticeTooLate} = comparison.beforeRenewal;
    document.querySelector('#result-content').innerHTML = `
      <h2 id="result-title" class="heading-4">${heading}</h2>
      <p><strong>${difference}</strong></p>
      <p>Additional costs from ${dateLabel(data.today)} through each completed exit, under your entered billing and notice terms.</p>
      <div class="result-grid${includeLater.checked ? '' : ' two-options'}">${comparison.options.map(option => `
        <article class="result-card ${option.totalCents === comparison.best ? 'winner' : ''}">
          <h3 class="title-1">${option.name}</h3><p class="total">${cash(option.totalCents)}</p>
          <div class="bar-track" aria-hidden="true"><div class="bar" style="width:${option.totalCents / max * 100}%"></div></div>
          <p class="cost-line"><span>Transport and help</span><strong>${cash(option.transportCents)}</strong></p>
          <p class="cost-line"><span>Additional rent</span><strong>${cash(option.rentCents)}</strong></p>
          <p class="cost-line"><span>Other exit charges</span><strong>${cash(option.otherCents)}</strong></p>
          <p class="result-note">Finish moving by <strong>${dateLabel(option.finish)}</strong>.<br>Assumed billing release <strong>${dateLabel(option.release)}</strong>.</p>
          <p class="small">${option.override ? 'Your confirmed additional rent overrides the monthly estimate.' : option.renewals + ' full renewal charge' + (option.renewals === 1 ? '' : 's') + ' included.'}</p>
          ${option.noticeExtended ? '<p class="result-note">The entered notice period ends after your move. Confirm the charge with the facility.</p>' : ''}
          <p class="result-note">${option.totalCents === comparison.best ? 'Lowest entered cost.' : cash(option.totalCents - comparison.best) + ' more than the lowest option.'}</p>
        </article>`).join('')}</div>
      <h3 class="title-1">If your truck quote changes</h3>
      <p>${truckQuoteNote}</p>
      <p class="small">This assumes the same finish dates, rent and exit charges. Use the <a href="/resources/truck-cost-worksheet/">truck-cost worksheet</a> to check the full quote.</p>
      <h3 class="title-1">Deadlines before your next bill</h3>
      <p>Under the full-month estimate, give notice by <strong>${dateLabel(noticeBy)}</strong> and finish moving by <strong>${dateLabel(finishBy)}</strong> to avoid the ${dateLabel(data.renewal)} renewal charge.</p>
      ${noticeTooLate ? '<p class="small">Your entered notice date is after this deadline. Under the estimate, moving earlier alone cannot avoid the next charge.</p>' : ''}
      <h3 class="title-1">Before you commit</h3><ul class="checklist"><li>Use the <a href="/resources/facility-message/">facility message template</a> to confirm that notice given on ${dateLabel(data.noticeDate)} is accepted and ask for the final bill in writing.</li><li>Book the transport and help needed to finish your chosen plan on time.</li><li>Use the <a href="/resources/move-out-checklist/">move-out checklist</a> to empty the unit and confirm account closure.</li></ul>
      <p class="small">A full extra month is counted on a renewal date. Deposits, overdue balances, refunds larger than extra rent, future rate changes and unentered charges require a separate adjustment. Verify your final amount with the facility.</p>`;
    results.hidden = false;
    empty.hidden = true;
    results.focus();
    track('comparison_complete', inputMode);
  } catch (exception) {
    hideResults();
    error.textContent = exception.message;
  }
});

form.addEventListener('input', hideResults);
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
  const values = {
    today:'2026-11-25', renewal:'2026-12-01', billingDay:'', monthly:'145', noticeDays:'0', noticeDate:'2026-11-25',
    carDate:'2026-12-05', carTransport:'48', carOther:'0', carRent:'',
    truckDate:'2026-11-28', truckTransport:'95', truckOther:'0', truckRent:'',
    laterDate:'2027-01-05', laterTransport:'48', laterOther:'0', laterRent:''
  };
  for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
  form.elements.fullMonth.checked = true;
  includeLater.checked = true;
  syncLaterOption();
  form.requestSubmit();
});

// Keep native form submission disabled until the local handler is in place.
document.querySelector('#compare').disabled = false;
example.disabled = false;
document.querySelector('#planner-loading').hidden = true;
