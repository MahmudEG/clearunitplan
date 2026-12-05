import * as analytics from './analytics.js?v=20261125-settings1';
import {matchOptions} from './service-match.js';

const form = document.getElementById('service-options');
const resultTitle = document.getElementById('service-result-title');
const options = document.querySelectorAll('[data-service-option]');

form.addEventListener('submit', event => {
  event.preventDefault();
  const keys = matchOptions(Object.fromEntries(new FormData(form)));
  for (const option of options) option.hidden = !keys.has(option.dataset.serviceOption);
  resultTitle.textContent = 'Your next steps';
  resultTitle.focus();
});

for (const link of document.querySelectorAll('[data-referral]')) {
  link.addEventListener('click', () => analytics.trackReferral?.(link.dataset.referral, link.dataset.category));
}

form.hidden = false;
