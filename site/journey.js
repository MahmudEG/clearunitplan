// Suggested services on the dashboard, ranked against the visitor's result.
// It listens for the calculator's events. Answers and results stay in this page and are never sent or saved.
import {matchContext, rankServices} from './match.js?v=20261208-journey';
import {trackReferral} from './analytics.js?v=20261125-settings1';

const section = document.querySelector('#matches');
const list = section?.querySelector('[data-match-list]');
const summary = section?.querySelector('[data-match-summary]');
const questions = document.querySelector('[data-match-questions]');
const form = document.getElementById('plan-form');
// Service types that have places the map can look for.
const NEARBY = {'truck-rental':'truck', 'moving-help':'movers', 'full-service':'movers', 'junk-removal':'donation', 'cheaper-storage':'storage'};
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
  const answers = Object.fromEntries(['help', 'distance', 'goal'].map(name => [name, form.elements[name].value]));
  const ranked = rankServices(context, answers, providers);
  summary.textContent = `Ranked for your cheapest plan, ${context.planName.toLowerCase()}, finishing by ${dateLabel(context.finish)}.`;
  const cards = ranked.map((service, index) => `
    <article class="match-card${index === 0 ? ' top' : ''}">
      <div class="match-head">
        <div class="match-score">${ring(service.score)}<p><span class="match-number">${service.score}%</span><span class="caption-2 muted">${service.label}</span></p></div>
        <div><h3 class="title-1">${service.name}</h3><p class="body-6 muted">${service.what}</p></div>
        ${index === 0 ? '<p class="badge caption-3">Best fit</p>' : ''}
      </div>
      <ul class="match-reasons body-6">${service.reasons.map(reason => `<li class="${reason.ok ? 'ok' : 'no'}">${reason.ok ? check : cross}${reason.text}</li>`).join('')}</ul>
      ${providerCards(service)}
      <p class="match-actions">${NEARBY[service.id] ? `<button type="button" class="button secondary button-sm" data-nearby="${NEARBY[service.id]}">Find nearby</button>` : ''}<a class="match-next button-sm" href="${service.next.href}">${service.next.label}</a></p>
    </article>`);
  // The three best fits show; the rest fold away to keep the step short.
  list.innerHTML = cards.slice(0, 3).join('') + (cards.length > 3 ? `<details class="match-more"><summary class="button-sm">Show ${cards.length - 3} more options</summary>${cards.slice(3).join('')}</details>` : '');
  section.classList.add('has-result');
  // The map starts on the best-matching service type that has places near you.
  const first = ranked.find(service => NEARBY[service.id]);
  if (first) dispatchEvent(new CustomEvent('cup:category', {detail:{category:NEARBY[first.id], auto:true}}));
}

if (section) {
  list.addEventListener('click', event => {
    const nearby = event.target.closest('[data-nearby]');
    if (nearby) {
      dispatchEvent(new CustomEvent('cup:category', {detail:{category:nearby.dataset.nearby, auto:false}}));
      document.getElementById('near-you')?.scrollIntoView({behavior:'smooth', block:'start'});
    }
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
