import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, readdir, stat} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {readPosts} from '../scripts/blog.mjs';

test('build emits linked pages, sitemap and canonical domain without ad placeholders', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs']);
  const posts = (await readPosts('content/posts')).length;
  const blogCount = posts ? posts + 1 : 0;
  const files = await readdir('dist', {recursive:true});
  const htmlFiles = files.filter(file => file.endsWith('.html'));
  assert.equal(htmlFiles.length, 20 + blogCount);
  for (const file of htmlFiles) {
    const html = await readFile(resolve('dist',file),'utf8');
    assert.ok(html.includes('<html lang='));
    assert.ok(html.includes('name="viewport"'));
    assert.ok(html.includes('src="/analytics.js?v=20261125-settings1"') || html.includes('src="./analytics.js?v=20261125-settings1"'));
    assert.ok(!html.includes('ca-pub-'));
    for (const match of html.matchAll(/(?:href|src)=["']([^"']+)["']/g)) {
      const target = match[1].split(/[?#]/)[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      const location = target.startsWith('/') ? resolve('dist','.'+target) : resolve(dirname(resolve('dist',file)),target);
      assert.ok(location.startsWith(resolve('dist')));
      const info = await stat(location);
      if (info.isDirectory()) await stat(resolve(location,'index.html'));
    }
  }
  assert.equal((await readFile('dist/CNAME','utf8')).trim(), 'clearunitplan.com');
  assert.equal((await readFile('dist/sitemap.xml','utf8')).match(/<loc>/g).length, 18 + blogCount);
  const homepage = await readFile('dist/index.html', 'utf8');
  // One form with one submit button. The place box sits in it but has its own button.
  assert.deepEqual(homepage.match(/<button\b[^>]*type="submit"[^>]*>/g), [
    '<button class="button button-md" type="submit" id="compare" autocomplete="off" disabled>'
  ]);
  assert.equal(homepage.match(/<form\b/g).length, 1);
  assert.equal(homepage.match(/<header\b/g).length, 1);
  assert.match(homepage, /<\/header>\s*<main>/);
  // An input panel and a dashboard with the comparison, suggestions, the map and advice.
  assert.match(homepage, /<aside class="input-panel"[^]*<form id="plan-form">[^]*id="map-query"[^]*<\/form>\s*<\/aside>/);
  const dashboard = homepage.match(/<section class="dashboard"[^]*<\/main>/)[0];
  for (const id of ['results', 'matches', 'near-you', 'map-load', 'tips']) assert.match(dashboard, new RegExp(`id="${id}"`));
  assert.deepEqual([...dashboard.matchAll(/data-category="([a-z]+)"/g)].map(match => match[1]), ['storage', 'truck', 'movers', 'donation']);
  const menu = homepage.match(/<nav id="menu"[^]*?<\/nav>/)[0];
  assert.doesNotMatch(menu, /guides|find-services/);
  assert.doesNotMatch((await readFile('dist/guides/index.html', 'utf8')).match(/<nav id="menu"[^]*?<\/nav>/)[0], /Moving guides|Find services/);
  assert.match(homepage, /<p id="planner-loading"[^>]*>/);
  // The menu and footer show neither the blog nor the community. The community page stays out of search until the forum opens.
  assert.doesNotMatch(menu, /community|blog/);
  assert.doesNotMatch(homepage.match(/<footer[^]*<\/footer>/)[0], /\/community\/|\/blog\//);
  // Basic and Advanced modes: advanced-only fields are marked, and the map sits right after the results.
  assert.match(homepage, /data-mode="basic"[^]*data-mode="advanced"/);
  for (const name of ['noticeDays', 'noticeDate', 'carOther', 'truckOther']) assert.match(homepage, new RegExp(`<label data-advanced>[^<]*<input name="${name}"`));
  assert.ok(dashboard.indexOf('id="results"') < dashboard.indexOf('id="near-you"') && dashboard.indexOf('id="near-you"') < dashboard.indexOf('id="matches"'));
  assert.match(await readFile('dist/community/index.html', 'utf8'), /name="robots" content="noindex"/);
  assert.doesNotMatch(await readFile('dist/sitemap.xml', 'utf8'), /community/);
});

test('pages carry valid structured data and related links', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs']);
  const read = async file => {
    const html = await readFile(resolve('dist', file), 'utf8');
    return {html, data:JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])};
  };
  const home = await read('index.html');
  assert.deepEqual(home.data['@graph'].map(item => item['@type']), ['Organization', 'WebSite', 'WebApplication']);
  assert.equal(home.data['@graph'][2].offers.price, '0');
  const about = await readFile(resolve('dist', 'about/index.html'), 'utf8');
  assert.ok(!about.includes('<!--contact-->'));
  assert.ok(about.includes('github.com/MahmudEG/clearunitplan/issues'));
  const guide = await read('guides/move-out-notice/index.html');
  assert.equal(guide.data['@type'], 'BreadcrumbList');
  assert.deepEqual(guide.data.itemListElement.map(item => item.item), ['https://clearunitplan.com/', 'https://clearunitplan.com/guides/', 'https://clearunitplan.com/guides/move-out-notice/']);
  assert.match(guide.html, /<nav class="related"[^]*href="\/resources\/facility-message\/"/);
  // Guides show a byline, a short answer and dated Article markup, and the sitemap carries the change date.
  assert.match(guide.html, /class="byline[^>]*>By <a href="\/about\/">Mahmud Elgoueri<\/a> · Updated <time datetime="\d{4}-\d{2}-\d{2}">/);
  assert.match(guide.html, /<div class="answer"><p class="caption-3">Short answer<\/p>/);
  assert.match(guide.html, /"@type":"Article"[^<]*"datePublished":"2026-11-25"/);
  assert.match(await readFile('dist/sitemap.xml', 'utf8'), /guides\/move-out-notice\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  assert.equal((sitemap.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g) || []).length, (sitemap.match(/<loc>/g) || []).length, 'every sitemap URL has a lastmod date');
});

test('the build carries the Cloudflare hosting files', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs']);
  const config = JSON.parse((await readFile('wrangler.jsonc', 'utf8')).replace(/^\s*\/\/.*$/gm, ''));
  assert.deepEqual(config.assets, {directory:'./dist', html_handling:'auto-trailing-slash', not_found_handling:'404-page'});
  await stat('dist/404.html');
  // Every page keeps its permanent redirect from the address without a slash.
  const redirects = (await readFile('dist/_redirects', 'utf8')).trim().split('\n');
  const paths = [...(await readFile('dist/sitemap.xml', 'utf8')).matchAll(/<loc>https:\/\/clearunitplan\.com(\/[^<]+)\/<\/loc>/g)].map(match => match[1]);
  assert.ok(paths.length > 20);
  for (const path of [...paths, '/community']) assert.ok(redirects.includes(`${path} ${path}/ 301`), path);
  const headers = await readFile('dist/_headers', 'utf8');
  assert.match(headers, /^\/\*\n  Strict-Transport-Security: max-age=\d+$/m);
  assert.match(headers, /workers\.dev\/\*\n  X-Robots-Tag: noindex/);
  assert.match(await readFile('dist/.assetsignore', 'utf8'), /^CNAME$/m);
});

test('the committed site shows no provider and no paid link', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs']);
  const html = await readFile('dist/find-services/index.html', 'utf8');
  assert.ok(!/data-referral|rel="sponsored|<!--referrals|Neighbor|Penske/.test(html));
});

test('a published post gets a page, sitemap date and structured data', async () => {
  try {
    execFileSync(process.execPath, ['scripts/build.mjs'], {env:{...process.env, BLOG_DIR:'tests/fixtures/posts', BLOG_DRAFTS:''}});
    const read = file => readFile(resolve('dist', file), 'utf8');
    // Posts publish at their own addresses but are not linked from the menu or footer.
    assert.doesNotMatch(await read('index.html'), /href="\/blog\/">Blog</);
    assert.doesNotMatch(await read('guides/index.html'), /href="\/blog\/">Blog</);
    assert.match(await read('blog/index.html'), /First test post/);
    const html = await read('blog/first-test-post/index.html');
    assert.match(html, /"@type":"BlogPosting"/);
    assert.match(html, /<time datetime="2026-12-01">December 1, 2026<\/time>/);
    assert.match(await read('sitemap.xml'), /blog\/first-test-post\/<\/loc><lastmod>2026-12-01<\/lastmod>/);
    await assert.rejects(stat('dist/blog/hidden-draft'));
  } finally {
    // Leave dist as the real site.
    execFileSync(process.execPath, ['scripts/build.mjs']);
  }
});

test('the map ships with Leaflet, loads from the script and is disclosed', async () => {
  execFileSync(process.execPath, ['scripts/build.mjs']);
  const page = await readFile('dist/index.html', 'utf8');
  assert.match(page, /id="map-load"/);
  assert.match(page, /src="\.\/map-ui\.js\?v=/);
  assert.doesNotMatch(await readFile('dist/find-services/index.html', 'utf8'), /map-load/);
  // No third-party map request in the HTML itself: map-ui.js loads Leaflet and the tiles.
  assert.doesNotMatch(page, /tile\.openstreetmap|nominatim|overpass-api|leaflet\.(js|css)/);
  await stat('dist/vendor/leaflet/leaflet.js');
  await stat('dist/vendor/leaflet/leaflet.css');
  await stat('dist/vendor/leaflet/LICENSE');
  const ui = await readFile('dist/map-ui.js', 'utf8');
  assert.doesNotMatch(ui, /analytics\.js|gtag|dataLayer|localStorage|sessionStorage|history\.|location\.hash/);
  const privacy = await readFile('dist/privacy/index.html', 'utf8');
  assert.match(privacy, /id='storage-map'|id="storage-map"/);
  assert.match(privacy, /Nominatim/);
  assert.match(privacy, /Overpass/);
});
