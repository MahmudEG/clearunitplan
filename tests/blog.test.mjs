import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blogPages, markdown, parsePost, readPosts} from '../scripts/blog.mjs';

const post = (extra = '', body = 'Hello.') => `---\ntitle: A post\ndescription: About a post.\ndate: 2026-12-05\n${extra}---\n\n${body}\n`;

test('markdown becomes safe HTML', () => {
  assert.equal(markdown('# Top\nText with **bold**, *italic* and `a<b`.'), '<h2>Top</h2><p>Text with <strong>bold</strong>, <em>italic</em> and <code>a&lt;b</code>.</p>');
  assert.equal(markdown('- one\n- two\n\n1. first\n\n> note'), '<ul><li>one</li><li>two</li></ul><ol><li>first</li></ol><blockquote class="callout">note</blockquote>');
  assert.equal(markdown('[**guide**](/guides/a_*b*/)'), '<p><a href="/guides/a_*b*/"><strong>guide</strong></a></p>');
  assert.equal(markdown('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.throws(() => markdown('[x](javascript:alert(1))'), /link must start/);
  assert.throws(() => markdown('[x](//example.com)'), /link must start/);
});
test('posts saved by Windows editors are read, and mistakes are named', () => {
  const read = parsePost('a-post.md', '\uFEFF' + post().replace(/\n/g, '\r\n'));
  assert.equal(read.title, 'A post');
  assert.equal(read.body, '<p>Hello.</p>');
  assert.throws(() => parsePost('A Post.md', post()), /lowercase/);
  assert.throws(() => parsePost('a.md', post().replace('2026-12-05', '2026-02-30')), /date/);
  assert.throws(() => parsePost('a.md', 'No settings'), /settings/);
  assert.throws(() => parsePost('a.md', post('draft: yes\n')), /draft/);
});
test('no posts means no blog, and the template is never published', async () => {
  assert.deepEqual(blogPages([]), []);
  assert.deepEqual((await readPosts('content/posts', {drafts:true})).filter(item => item.slug.startsWith('_')), []);
});
