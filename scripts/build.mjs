import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {activeProviders, renderCards, privacyNotice} from './referrals.mjs';
import {blogPages, readPosts} from './blog.mjs';
import {readCommunity, communityPage, communityPrompt, forumPrivacyNotice} from './community.mjs';

const root = resolve(import.meta.dirname, '..');
const output = resolve(root, 'dist');
// Start clean so a removed or draft post cannot linger in dist.
await rm(output, {recursive:true, force:true});
await mkdir(output, {recursive:true});
await cp(resolve(root, 'site'), output, {recursive:true});
const pages = [
  ...JSON.parse(await readFile(resolve(root, 'content/pages.json'), 'utf8')),
  ...JSON.parse(await readFile(resolve(root, 'content/resources.json'), 'utf8'))
];
// BLOG_DRAFTS=1 shows drafts for a local preview. BLOG_DIR is used by the tests.
const blog = blogPages(await readPosts(resolve(root, process.env.BLOG_DIR || 'content/posts'), {drafts:process.env.BLOG_DRAFTS === '1'}));
pages.push(...blog);
const community = readCommunity(JSON.parse(await readFile(resolve(root, 'content/community.json'), 'utf8')));
pages.push(communityPage(community));
const blogLink = blog.length ? '<a class="title-4" href="/blog/">Blog</a>' : '';
if (blog.length) {
  const home = resolve(output, 'index.html');
  const communityLink = '<a class="title-4" href="./community/">Community</a>';
  const html = await readFile(home, 'utf8');
  if (!html.includes(communityLink)) throw new Error('Homepage menu changed: cannot add the Blog link');
  await writeFile(home, html.replace(communityLink, '<a class="title-4" href="./blog/">Blog</a>' + communityLink));
}
// Contact email for the About page. Leave empty until the address receives mail; the page then lists GitHub issues only.
const contactEmail = '';
const issues = "<a href='https://github.com/MahmudEG/clearunitplan/issues'>open a public issue in the project repository</a>";
const contact = contactEmail
  ? `<p>Email <a href='mailto:${contactEmail}'>${contactEmail}</a> for corrections, questions or private reports. You can also ${issues} to report a calculation problem or suggest an improvement.</p>`
  : `<p>To report a mistake, a calculation problem or an improvement, ${issues}. Issues are public.</p>`;
const referrals = activeProviders(JSON.parse(await readFile(resolve(root, 'content/referrals.json'), 'utf8')));
// Approved providers for the homepage matcher. Empty until a program is approved and links are switched on.
await writeFile(resolve(output, 'providers.json'), JSON.stringify(referrals.map(({id, name, category, summary, url, reviewsUrl}) => ({id, name, category, summary, url, reviewsUrl:reviewsUrl ?? null}))) + '\n');
for (const page of pages) {
  page.body = page.body.replace('<!--contact-->', contact);
  page.body = page.body.replace(/<!--referrals:([a-z-]+)-->/g, (_, category) => renderCards(referrals, category));
  if (page.path === 'privacy' && referrals.length) page.body += privacyNotice;
  if (page.path === 'privacy' && community.open) page.body += forumPrivacyNotice;
  // Guides and posts point readers to the forum once it is open.
  if (/^(guides|blog)\//.test(page.path) || page.path === 'find-services') page.body += communityPrompt(community);
}
const fonts = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600&amp;display=swap"><link rel="stylesheet" href="/style.css?v=20261210-price1"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#181818" media="(prefers-color-scheme: dark)"><script type="module" src="/ui.js"></script><script type="module" src="/analytics.js?v=20261125-settings1"></script>`;
const brand = `<a class="brand title-3" href="/"><img src="/favicon.svg" alt="" width="24" height="24">Clear Unit Plan</a>`;
function header(path) {
  const link = (href, name) => {
    const current = href !== '/' && (path + '/').startsWith(href.slice(1)) ? ' aria-current="page"' : '';
    return `<a class="title-4" href="${href}"${current}>${name}</a>`;
  };
  return `<a class="skip button-sm" href="#content">Skip to content</a><header class="site-header"><div class="navbar">${brand}<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Open menu"><span></span><span></span></button><nav id="menu" class="menu" aria-label="Main">${link('/', 'Calculator')}${link('/guides/', 'Moving guides')}${link('/find-services/', 'Find services')}${blogLink && link('/blog/', 'Blog')}${link('/community/', 'Community')}</nav></div></header>`;
}
// One footer for every page. The analytics settings button is added to its nav.
const column = (title, links) => `<div class="footer-col"><p class="title-4">${title}</p>${links.map(([href, name]) => `<a class="body-6" href="${href}">${name}</a>`).join('')}</div>`;
const footer = `<footer class="footer"><div class="wrap footer-grid"><div class="footer-brand">${brand}<p class="body-6 muted">Compare car trips, a rental truck and a later move before your next storage bill.</p></div>${column('Plan', [['/#planner', 'Cost calculator'], ['/find-services/', 'Find services'], ['/method/', 'How it works']])}${column('Learn', [['/guides/', 'Moving guides'], ['/resources/', 'Free resources'], ...(blog.length ? [['/blog/', 'Blog']] : []), ['/community/', 'Community']])}${column('Resources', [['/resources/move-out-checklist/', 'Move-out checklist'], ['/resources/facility-message/', 'Facility message'], ['/resources/truck-cost-worksheet/', 'Truck-cost worksheet']])}</div><div class="wrap footer-base"><p class="caption-2 muted">Estimates in US dollars. Confirm your rental terms and final bill with the facility.</p><nav aria-label="Footer"><a class="body-5" href="/about/">About and contact</a><a class="body-5" href="/privacy/">Privacy</a><a class="body-5" href="/terms/">Terms</a></nav></div></footer>`;
{
  const home = resolve(output, 'index.html');
  const html = await readFile(home, 'utf8');
  if (!html.includes('<!--footer-->')) throw new Error('Homepage footer placeholder missing');
  await writeFile(home, html.replace('<!--footer-->', footer));
}
const social = (title, description, url) => `<meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${url}"><meta property="og:image" content="https://clearunitplan.com/og.png"><meta name="twitter:card" content="summary_large_image">`;
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org', ...data}).replace(/</g, '\\u003c')}</script>`;
const find = path => {
  const page = pages.find(item => item.path === path);
  if (!page) throw new Error('Unknown page path: ' + path);
  return page;
};
function breadcrumbs(page) {
  const parts = page.path.split('/');
  const trail = parts.map((part, index) => parts.slice(0, index + 1).join('/'));
  const items = [{name:'Home', item:'https://clearunitplan.com/'}, ...trail.map(path => ({name:find(path).title, item:`https://clearunitplan.com/${path}/`}))];
  return jsonLd({'@type':'BreadcrumbList', itemListElement:items.map((item, index) => ({'@type':'ListItem', position:index + 1, ...item}))});
}
function crumbs(page) {
  const parts = page.path.split('/');
  if (parts.length < 2) return '';
  const trail = parts.slice(0, -1).map((part, index) => parts.slice(0, index + 1).join('/'));
  const items = [['/', 'Home'], ...trail.map(path => [`/${path}/`, find(path).label || find(path).title])];
  return `<nav class="crumbs body-5" aria-label="Breadcrumb"><ol>${items.map(([href, name]) => `<li><a href="${href}">${name}</a></li>`).join('')}<li aria-current="page">${page.title}</li></ol></nav>`;
}
// Guides with a recorded author and dates show a byline, a short answer and Article markup.
const author = 'Mahmud Elgoueri';
const longDate = date => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric', timeZone:'UTC'});
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');
for (const page of pages) {
  if (!page.updated) continue;
  if (!isDate(page.updated) || !isDate(page.published)) throw new Error(`Page ${page.path}: published and updated must be YYYY-MM-DD dates`);
  page.lastmod ??= page.updated;
  page.article ??= {'@type':'Article', headline:page.title, description:page.description, datePublished:page.published, dateModified:page.updated,
    author:{'@type':'Person', name:author, url:'https://clearunitplan.com/about/'},
    publisher:{'@type':'Organization', '@id':'https://clearunitplan.com/#organization', name:'Clear Unit Plan', url:'https://clearunitplan.com/'},
    image:{'@type':'ImageObject', url:'https://clearunitplan.com/og.png', width:1200, height:630},
    mainEntityOfPage:`https://clearunitplan.com/${page.path}/`};
  const byline = `<p class="byline body-5 muted">By <a href="/about/">${author}</a> · Updated <time datetime="${page.updated}">${longDate(page.updated)}</time></p>`;
  const answer = page.answer ? `<div class="answer"><p class="caption-3">Short answer</p><p>${page.answer}</p></div>` : '';
  page.body = byline + answer + page.body;
}
function related(page) {
  if (!page.related) return '';
  const items = page.related.map(path => `<li><a href="/${path}/">${find(path).title}</a></li>`).join('');
  return `<nav class="related" aria-labelledby="related-title"><h2 id="related-title">Related</h2><ul>${items}</ul></nav>`;
}
for (const page of pages) {
  const folder = resolve(output, page.path);
  await mkdir(folder, {recursive:true});
  const url = `https://clearunitplan.com/${page.path}/`;
  const html = `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${page.title}${page.title.includes('Clear Unit Plan') ? '' : ' | Clear Unit Plan'}</title><meta name="description" content="${page.description}">${page.draft ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${url}">${social(page.title, page.description, url)}${fonts}${breadcrumbs(page)}${page.article ? jsonLd(page.article) : ''}</head><body>${header(page.path)}<main id="content" class="article wrap">${crumbs(page)}<p class="eyebrow caption-3">${page.label}</p><h1 class="heading-2">${page.title}</h1><p class="lead">${page.description}</p>${page.body}${related(page)}</main>${footer}</body></html>`;
  await writeFile(resolve(folder, 'index.html'), html);
}
const listed = pages.filter(page => !page.draft);
const urls = ['https://clearunitplan.com/', ...listed.map(page => 'https://clearunitplan.com/' + page.path + '/')];
await writeFile(resolve(output, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.map((url, index) => '<url><loc>' + url + '</loc>' + (listed[index - 1]?.lastmod ? '<lastmod>' + listed[index - 1].lastmod + '</lastmod>' : '') + '</url>').join('') + '</urlset>\n');
await writeFile(resolve(output, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://clearunitplan.com/sitemap.xml\n');
await writeFile(resolve(output, '.nojekyll'), '');
await writeFile(resolve(output, 'CNAME'), 'clearunitplan.com\n');
await writeFile(resolve(output, '404.html'), `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Clear Unit Plan</title>${fonts}</head><body>${header('404')}<main id="content" class="article wrap"><h1 class="heading-2">We could not find that page</h1><p class="lead">The address may be mistyped or the page may have moved.</p><p><a class="button button-md" href="/">Go to the calculator</a></p></main>${footer}</body></html>`);
console.log('Built ' + urls.length + ' pages in dist.');
