// Turns content/posts/*.md into blog pages. Posts are plain text: raw HTML is shown, not run.
import {readdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const site = 'https://clearunitplan.com';
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const longDate = date => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {year:'numeric', month:'long', day:'numeric', timeZone:'UTC'});
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

function inline(text) {
  // Links and code are set aside first so their addresses are not treated as formatting.
  const kept = [];
  const keep = html => `\u0000${kept.push(html) - 1}\u0000`;
  const style = value => escape(value)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  const marked = text
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escape(code)}</code>`))
    .replace(/\[([^\]]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/g, (_, label, url) => {
      if (!/^(https:\/\/|\/(?!\/)|#|mailto:)/.test(url)) throw new Error(`link must start with https://, / or #: ${url}`);
      return keep(`<a href="${escape(url)}">${style(label)}</a>`);
    });
  const restore = html => html.replace(/\u0000(\d+)\u0000/g, (_, index) => restore(kept[index]));
  return restore(style(marked));
}

export function markdown(source) {
  const html = [];
  for (const block of source.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let lines = block.split('\n').map(line => line.trim()).filter(Boolean);
    // A heading may sit directly above its paragraph or list.
    while (lines.length && /^#{1,6}\s+/.test(lines[0])) {
      const [, marks, text] = lines.shift().match(/^(#+)\s+(.*)$/);
      const level = marks.length > 2 ? 3 : 2; // the post title is the only h1
      html.push(`<h${level}>${inline(text)}</h${level}>`);
    }
    if (!lines.length) continue;
    const list = [['ul', /^[-*]\s+/], ['ol', /^\d+\.\s+/]].find(([, marker]) => marker.test(lines[0]));
    if (list) {
      const [tag, marker] = list;
      const items = [];
      for (const line of lines) {
        if (marker.test(line)) items.push(line.replace(marker, ''));
        else items[items.length - 1] += ' ' + line;
      }
      html.push(`<${tag}>${items.map(item => `<li>${inline(item)}</li>`).join('')}</${tag}>`);
    } else if (lines[0].startsWith('>')) {
      html.push(`<blockquote class="callout">${inline(lines.map(line => line.replace(/^>\s?/, '')).join(' '))}</blockquote>`);
    } else {
      html.push(`<p>${inline(lines.join(' '))}</p>`);
    }
  }
  return html.join('');
}

export function parsePost(file, source) {
  const fail = reason => { throw new Error(`Blog post ${file}: ${reason}`); };
  const slug = file.replace(/\.md$/, '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail('name the file with lowercase letters, numbers and hyphens, such as my-first-post.md');
  const parts = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!parts) fail('start the file with the settings between two --- lines');
  const meta = {};
  for (const line of parts[1].split('\n').filter(item => item.trim())) {
    const pair = line.match(/^([a-z]+):\s*(.*?)\s*$/);
    if (!pair) fail(`cannot read the setting "${line}"`);
    meta[pair[1]] = pair[2].replace(/^"(.*)"$/, '$1');
  }
  for (const key of ['title', 'description']) {
    if (!meta[key]) fail(`add a ${key}`);
    if (/[<>"]/.test(meta[key])) fail(`remove < > and double quotes from the ${key}`);
  }
  if (!isDate(meta.date)) fail('date must look like 2026-12-05');
  if (meta.updated && !isDate(meta.updated)) fail('updated must look like 2026-12-05');
  if (meta.draft && !['true', 'false'].includes(meta.draft)) fail('draft must be true or false');
  if (!parts[2].trim()) fail('the post has no text');
  let body;
  try { body = markdown(parts[2]); } catch (error) { fail(error.message); }
  return {slug, title:meta.title, description:meta.description, date:meta.date, updated:meta.updated, author:meta.author || 'Mahmud Elgoueri', draft:meta.draft === 'true', body};
}

// Files starting with _ are ignored, so a template can sit beside the posts.
export async function readPosts(folder, {drafts = false} = {}) {
  const files = (await readdir(folder).catch(error => { if (error.code === 'ENOENT') return []; throw error; }))
    .filter(file => file.endsWith('.md') && !file.startsWith('_'));
  const posts = await Promise.all(files.map(async file => parsePost(file, await readFile(resolve(folder, file), 'utf8'))));
  return posts.filter(post => drafts || !post.draft).sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

// Page entries for the site build. With no posts there is no blog section at all.
export function blogPages(posts) {
  if (!posts.length) return [];
  const entry = post => `<article class="post-card"><p class="body-5 muted"><time datetime="${post.date}">${longDate(post.date)}</time></p><h2><a href="/blog/${post.slug}/">${escape(post.title)}</a></h2><p>${escape(post.description)}</p></article>`;
  const index = {
    path:'blog', title:'Storage move-out blog', label:'Blog',
    // The blog index changes whenever a listed post is published or updated.
    lastmod:posts.filter(post => !post.draft).map(post => post.updated || post.date).sort().at(-1),
    description:'Posts on cancelling a storage unit with major US operators, prorated last-month rent and the move-out costs to check before your next bill.',
    body:`<p>Each post answers one practical question about leaving a storage unit, such as how a specific company handles cancellation or whether your last month is prorated. Operator details come from the company's published pages and show the date they were checked. Policies change and individual facilities can differ, so confirm the details with your own store before you pick a moving date.</p><p>Notice rules differ a lot between companies. Of the operators covered here, CubeSmart does not require notice and U-Haul usually needs none, while Public Storage asks for at least 7 days and Extra Space for 15 days in writing or 10 days by phone or in person. The <a href="/guides/move-out-notice/">notice guide</a> compares them in one table with the date each rule was checked.</p><p>For the cost side of the decision, start with the <a href="/guides/">moving guides</a> or compare your own dates in the <a href="/#planner">calculator</a>.</p><div class="post-list">${posts.map(entry).join('')}</div>`, draft:posts.every(post => post.draft)
  };
  return [index, ...posts.map(post => {
    const updated = post.updated ? ` · Updated <time datetime="${post.updated}">${longDate(post.updated)}</time>` : '';
    return {
      path:`blog/${post.slug}`, title:post.title, label:'Blog', description:post.description,
      draft:post.draft, lastmod:post.updated || post.date,
      body:`<p class="body-4 muted">By ${escape(post.author)} · <time datetime="${post.date}">${longDate(post.date)}</time>${updated}</p>${post.body}<aside class="cta-card"><h2>Check your own dates</h2><p>See whether finishing before your next bill is worth a faster move.</p><a class="button button-md" href="/#planner">Compare your dates and costs</a></aside>`,
      article:{
        '@type':'BlogPosting', headline:post.title, description:post.description,
        datePublished:post.date, dateModified:post.updated || post.date,
        author:{'@type':'Person', name:post.author, url:`${site}/about/`},
        publisher:{'@type':'Organization', '@id':`${site}/#organization`, name:'Clear Unit Plan', url:`${site}/`},
        mainEntityOfPage:`${site}/blog/${post.slug}/`,
        image:{'@type':'ImageObject', url:`${site}/og.png`, width:1200, height:630}
      }
    };
  })];
}
