// Paid links appear only when every gate below is recorded in content/referrals.json.
export const categories = ['cheaper-storage', 'junk-removal', 'moving-help', 'truck-rental', 'containers'];
const statuses = ['research', 'applied', 'approved', 'declined', 'ineligible'];
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');
const isHttps = value => /^https:\/\/[^\s"'<>]+$/.test(value ?? '');
const escape = value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

export function activeProviders(config) {
  const seen = new Set();
  for (const provider of config.providers) {
    const fail = reason => { throw new Error(`Referral provider ${provider.id}: ${reason}`); };
    if (!/^[a-z0-9-]+$/.test(provider.id ?? '') || seen.has(provider.id)) fail('id must be unique lowercase');
    seen.add(provider.id);
    if (!categories.includes(provider.category)) fail('unknown category');
    if (!statuses.includes(provider.status)) fail('unknown status');
    if (provider.status !== 'approved') continue;
    if (!provider.name || !provider.summary) fail('name and summary are required');
    if (!isHttps(provider.url)) fail('url must be the approved https tracking link');
    if (!isHttps(provider.termsUrl)) fail('termsUrl is required');
    // Optional: a public review page for the provider, such as its BBB or Trustpilot profile.
    if (provider.reviewsUrl != null && !isHttps(provider.reviewsUrl)) fail('reviewsUrl must be an https link');
    for (const gate of ['approvedOn', 'residenceAcceptedOn', 'payoutVerifiedOn']) {
      if (!isDate(provider[gate])) fail(`${gate} must be a YYYY-MM-DD date`);
    }
  }
  if (config.enabled !== true) return [];
  if (!config.hostConfirmed) throw new Error('Referrals: record hostConfirmed before enabling paid links');
  return config.providers.filter(provider => provider.status === 'approved');
}

export function renderCards(providers, category) {
  return providers.filter(provider => provider.category === category).map(provider =>
    `<div class="callout referral"><h3>${escape(provider.name)}</h3><p><strong>Paid link.</strong> Clear Unit Plan may earn a commission if you book through it.</p><p>${escape(provider.summary)}</p><p class="resource-actions"><a class="button button-md" href="${escape(provider.url)}" rel="sponsored nofollow noopener" target="_blank" data-referral="${provider.id}" data-category="${provider.category}">Visit ${escape(provider.name)}</a>${provider.reviewsUrl ? ` <a class="button secondary button-md" href="${escape(provider.reviewsUrl)}" rel="nofollow noopener" target="_blank">Read customer reviews</a>` : ''}</p></div>`
  ).join('');
}

export const privacyNotice = '<h2>Referral links</h2><p>Links marked as paid go to another company. We may earn a commission if you book through one. That company sets its own cookies and privacy terms. If you allow analytics, we record which provider link was selected. Your costs, dates and form answers are not added to the link or sent to analytics.</p>';
