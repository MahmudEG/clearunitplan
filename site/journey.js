// Step 4 of the homepage: services ranked against the visitor's result.
// It listens for the calculator's events. Answers and results stay in this page and are never sent or saved.
import {matchContext, rankServices} from './match.js?v=20261208-journey';
import {trackReferral} from './analytics.js?v=20261125-settings1';

const section = document.querySelector('#matches');
const list = section?.querySelector('[data-match-list]');
const summary = section?.querySelector('[data-match-summary]');
const questions = section?.querySelector('[data-match-questions]');
const escape = value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const dateLabel = value => new Intl.DateTimeFormat('en-US', {dateStyle:'medium', timeZone:'UTC'}).format(new Date(value + 'T00:00:00Z'));
let context = null;
let providers = [];

// Approved providers are published by the build. The list is empty until a referral program is approved.
fetch('/providers.json').then(response => response.ok ? response.json() : []).then(items => {
  providers = Array.isArray(items) ? items : [];
  if (context) render();
}).catch(() => {});

const check = '<svg viewBox="0 0 256 256" aria-hidden="true"><polyline points="40 144 96 200 224 72"/></svg>';
const cross = '<svg viewBox="0 0 256 256" aria-hidden="true"><line x1="64" y1="64" x2="192" y2="192"/><line x1="192" y1="64" x2="64" y2="192"/></svg>';

function ring(score) {
  // A circle with a 100 unit outline, filled to the score.
  return `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="ring-track" cx="20" cy="20" r="15.9155"/><circle class="ring-value" cx="20" cy="20" r="15.9155" stroke-dasharray="${score} ${100 - score}" stroke-dashoffset="25"/></svg>`;
}

function providerCards(service) {
  if (!service.providers.length) return '';
  return `<div class="match-providers"><p class="caption-3">Providers for this service</p>${service.providers.map(provider => `
    <div class="match-provider"><div><p class="title-4">${escape(provider.name)}</p><p class="caption-2 muted">${escape(provider.summary)}</p><p class="caption-2"><strong>Paid link.</strong> We may earn a commission if you book.</p></div>
    <p class="result-links"><a class="button button-sm" href="${escape(provider.url)}" rel="sponsored nofollow noopener" target="_blank" data-referral="${escape(provider.id)}" data-category="${escape(provider.category)}">Visit ${escape(provider.name)}</a>${provider.reviewsUrl ? `<a class="text-button button-sm" href="${escape(provider.reviewsUrl)}" rel="nofollow noopener" target="_blank">Reviews</a>` : ''}</p></div>`).join('')}</div>`;
}

function render() {
  const answers = Object.fromEntries(new FormData(questions));
  const ranked = rankServices(context, answers, providers);
  summary.textContent = `Ranked for your cheapest plan, ${context.planName.toLowerCase()}, finishing by ${dateLabel(context.finish)}.`;
  list.innerHTML = ranked.map((service, index) => `
    <article class="match-card${index === 0 ? ' top' : ''}">
      <div class="match-head">
        <div class="match-score">${ring(service.score)}<p><span class="match-number">${service.score}%</span><span class="caption-2 muted">${service.label}</span></p></div>
        <div><h3 class="title-1">${service.name}</h3><p class="body-6 muted">${service.what}</p></div>
        ${index === 0 ? '<p class="badge caption-3">Best fit</p>' : ''}
      </div>
      <ul class="match-reasons body-6">${service.reasons.map(reason => `<li class="${reason.ok ? 'ok' : 'no'}">${reason.ok ? check : cross}${reason.text}</li>`).join('')}</ul>
      ${providerCards(service)}
      <a class="match-next button-sm" href="${service.next.href}">${service.next.label}</a>
    </article>`).join('');
  section.classList.add('has-result');
}

if (section) {
  list.addEventListener('click', event => {
    const link = event.target.closest('[data-referral]');
    if (link) trackReferral(link.dataset.referral, link.dataset.category);
  });
  questions.addEventListener('change', () => { if (context) render(); });
  addEventListener('cup:compared', event => {
    context = matchContext(event.detail.comparison, event.detail.today);
    render();
  });
  addEventListener('cup:cleared', () => {
    context = null;
    section.classList.remove('has-result');
    list.innerHTML = '';
    summary.textContent = 'Compare your costs first. Your matches appear here.';
  });
}
