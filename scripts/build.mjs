import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {activeProviders, renderCards, privacyNotice} from './referrals.mjs';
import {blogPages, readPosts} from './blog.mjs';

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
const blogLink = blog.length ? '<a class="title-4" href="/blog/">Blog</a>' : '';
if (blog.length) {
  const home = resolve(output, 'index.html');
  const methodLink = '<a class="title-4" href="./method/">Method</a>';
  const html = await readFile(home, 'utf8');
  if (!html.includes(methodLink)) throw new Error('Homepage menu changed: cannot add the Blog link');
  await writeFile(home, html.replace(methodLink, '<a class="title-4" href="./blog/">Blog</a>' + methodLink));
}
const referrals = activeProviders(JSON.parse(await readFile(resolve(root, 'content/referrals.json'), 'utf8')));
for (const page of pages) {
  page.body = page.body.replace(/<!--referrals:([a-z-]+)-->/g, (_, category) => renderCards(referrals, category));
  if (page.path === 'privacy' && referrals.length) page.body += privacyNotice;
}
const fonts = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600&amp;display=swap"><link rel="stylesheet" href="/style.css"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#ffffff"><script type="module" src="/ui.js"></script><script type="module" src="/analytics.js?v=20261125-settings1"></script>`;
const brand = `<a class="brand title-3" href="/"><img src="/favicon.svg" alt="" width="24" height="24">Clear Unit Plan</a>`;
function header(path) {
  const link = (href, name) => {
    const current = href !== '/' && (path + '/').startsWith(href.slice(1)) ? ' aria-current="page"' : '';
    return `<a class="title-4" href="${href}"${current}>${name}</a>`;
  };
  return `<a class="skip button-sm" href="#content">Skip to content</a><header class="site-header"><div class="navbar">${brand}<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Open menu"><span></span><span></span></button><nav id="menu" class="menu" aria-label="Main">${link('/', 'Calculator')}${link('/guides/', 'Moving guides')}${link('/find-services/', 'Find services')}${blogLink && link('/blog/', 'Blog')}${link('/method/', 'Method')}</nav></div></header>`;
}
const footer = `<footer class="footer wrap">${brand}<nav aria-label="Footer"><a class="body-5" href="/about/">About and contact</a><a class="body-5" href="/method/">Method</a><a class="body-5" href="/privacy/">Privacy</a><a class="body-5" href="/terms/">Terms</a></nav><p class="caption-2 muted">Estimates in US dollars. Confirm your rental terms and final bill with the facility.</p></footer>`;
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
function related(page) {
  if (!page.related) return '';
  const items = page.related.map(path => `<li><a href="/${path}/">${find(path).title}</a></li>`).join('');
  return `<nav class="related" aria-labelledby="related-title"><h2 id="related-title">Related</h2><ul>${items}</ul></nav>`;
}
for (const page of pages) {
  const folder = resolve(output, page.path);
  await mkdir(folder, {recursive:true});
  const url = `https://clearunitplan.com/${page.path}/`;
  const html = `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${page.title} | Clear Unit Plan</title><meta name="description" content="${page.description}">${page.draft ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${url}">${social(page.title, page.description, url)}${fonts}${breadcrumbs(page)}${page.article ? jsonLd(page.article) : ''}</head><body>${header(page.path)}<main id="content" class="article wrap"><p class="body-4 muted">${page.label}</p><h1 class="heading-2">${page.title}</h1><p class="lead">${page.description}</p>${page.body}${related(page)}</main>${footer}</body></html>`;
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
