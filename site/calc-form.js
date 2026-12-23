// Shared behavior for the small calculators: errors, results, live updates, the example and Clear.
// Entries stay in the page. Nothing is stored, sent or added to the address.
export const cash = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', minimumFractionDigits:cents % 100 ? 2 : 0}).format(cents / 100);
export const span = months => months === 1 ? '1 month' : `${months} months`;
export const tile = (label, [value, note, tone = '']) => `<div class="kpi ${tone}"><p class="caption-2 muted">${label}</p><p class="kpi-value">${value}</p><p class="caption-2">${note}</p></div>`;

// render(form) reads the entries and draws the result, or throws an Error with a message for the visitor.
export function connectForm({prefix, render, onClear = () => {}, example}) {
  const part = name => document.getElementById(`${prefix}-${name}`);
  const form = part('form'), error = part('error'), results = part('results'), status = part('status');
  let shown = false;
  let timer = null;

  // An unticked choice is hidden and disabled, so its fields are neither required nor counted.
  function syncChoices() {
    for (const box of form.querySelectorAll('[data-choice]')) {
      const fields = document.getElementById(box.getAttribute('aria-controls'));
      fields.hidden = !box.checked;
      fields.disabled = !box.checked;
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
    onClear();
  }
  function compute({live = false} = {}) {
    error.textContent = '';
    try {
      render(form);
      results.hidden = false;
      results.classList.remove('is-stale');
      shown = true;
      status.textContent = live ? 'Updated with your changes.' : '';
      if (!live) {
        part('title').focus({preventScroll:true});
        results.scrollIntoView({block:'start'});
      }
    } catch (exception) {
      if (live) stale(exception.message);
      else { clear(); error.textContent = exception.message; }
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); clearTimeout(timer); compute(); });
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
  // A field inside a folded section must be visible before the browser can point at it.
  form.addEventListener('invalid', event => { event.target.closest('details')?.setAttribute('open', ''); }, true);
  form.addEventListener('reset', () => { clear(); setTimeout(syncChoices, 0); });
  part('example').addEventListener('click', () => {
    form.reset();
    for (const [name, value] of Object.entries(example)) {
      if (typeof value === 'boolean') form.elements[name].checked = value;
      else form.elements[name].value = value;
    }
    syncChoices();
    compute();
  });
  window.addEventListener('pageshow', syncChoices);
  syncChoices();
  form.hidden = false;
}
