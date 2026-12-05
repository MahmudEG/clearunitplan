// The community page and forum links. Everything stays in "opening soon" mode until content/community.json
// records the forum address and the date it opened. The forum itself is a separate hosted service.
const isHttps = value => /^https:\/\/[^\s"'<>?#]+$/.test(value ?? '');
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');
const escape = value => String(value).replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

export function readCommunity(config) {
  const fail = reason => { throw new Error(`Community: ${reason}`); };
  const categories = config.categories ?? [];
  for (const category of categories) {
    if (!/^[a-z0-9-]+$/.test(category.slug ?? '')) fail('category slug must be lowercase letters, numbers and hyphens');
    if (!category.name || !category.about) fail(`category ${category.slug} needs a name and about text`);
  }
  if (config.forumUrl === null || config.forumUrl === undefined) return {open:false, categories};
  if (!isHttps(config.forumUrl)) fail('forumUrl must be an https address without a query');
  if (!isDate(config.openedOn)) fail('openedOn must be a YYYY-MM-DD date');
  return {open:true, forumUrl:config.forumUrl.replace(/\/$/, ''), categories};
}

const rules = `<h2>Community rules</h2><ul>
<li><strong>Be helpful and civil.</strong> Answer the question that was asked and disagree without insults.</li>
<li><strong>Protect your privacy.</strong> Leave out your name, address, unit number, gate code, account number and rental agreement.</li>
<li><strong>Speak from experience.</strong> Facility policies differ by location. Say where a rule comes from or that it is what happened to you.</li>
<li><strong>No advertising.</strong> No promotions, referral links or soliciting. Companies must say who they are.</li>
<li><strong>Not legal advice.</strong> Your agreement and your facility's written answer decide what you owe.</li>
</ul>`;

export function communityPage(community) {
  const {open, forumUrl, categories} = community;
  const cards = categories.map(category => open
    ? `<a class="post-card forum-card" href="${escape(forumUrl)}/c/${category.slug}"><h3>${escape(category.name)}</h3><p>${escape(category.about)}</p><span class="forum-go">Open discussions</span></a>`
    : `<div class="post-card forum-card"><h3>${escape(category.name)}</h3><p>${escape(category.about)}</p></div>`).join('');
  const intro = open
    ? `<p>Ask renters who have emptied a unit, share how a truck rental or mover worked out, and read what others were charged. The forum runs on Discourse, a separate service with its own account and privacy terms.</p><p class="resource-actions"><a class="button button-md" href="${escape(forumUrl)}/new-topic">Ask a question</a> <a class="button secondary button-md" href="${escape(forumUrl)}/latest">Read the latest posts</a></p>`
    : `<div class="callout"><p><strong>The forum is opening soon.</strong> It will be a place to ask renters who have emptied a unit, share how a truck rental or mover worked out, and read what others were charged.</p><p>Until it opens, use the <a href="/about/">contact page</a> for questions about the calculator.</p></div>`;
  return {
    path:'community', title:'Storage move-out community', label:'Community',
    description:'Ask other renters about moving out of a storage unit and share how your movers, trucks and final bill turned out.',
    // An empty forum page is kept out of search until the forum opens.
    draft:!open,
    related:['find-services', 'guides/move-out-notice'],
    body:`${intro}<h2>Discussion areas</h2><div class="post-list forum-list">${cards}</div>${rules}`
  };
}

// A short block for results and guides: ask the community, or read reviews once it opens.
export function communityPrompt(community) {
  if (!community.open) return '';
  return `<aside class="cta-card"><h2>Ask renters who have done it</h2><p>Read how other renters' movers, trucks and final bills turned out, or ask your own question.</p><a class="button secondary button-md" href="${escape(community.forumUrl)}/c/transport-and-lifting">Visit the community</a></aside>`;
}

export const forumPrivacyNotice = '<h2>Community forum</h2><p>The community forum is hosted by Discourse, a separate service. Creating an account and posting there is covered by its own terms and privacy policy. Your calculator entries are never sent to the forum. Do not post account numbers, addresses or rental documents.</p>';
