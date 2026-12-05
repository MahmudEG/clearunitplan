import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCommunity, communityPage, communityPrompt} from '../scripts/community.mjs';

const categories = [{slug:'moving-out', name:'Moving out', about:'Dates and bills.'}];

test('the community stays in opening soon mode until the forum is recorded', () => {
  const closed = readCommunity({forumUrl:null, categories});
  assert.equal(closed.open, false);
  const page = communityPage(closed);
  assert.equal(page.draft, true);
  assert.match(page.body, /opening soon/);
  assert.doesNotMatch(page.body, /discourse/i);
  assert.equal(communityPrompt(closed), '');
  assert.throws(() => readCommunity({forumUrl:'http://forum.example', openedOn:'2026-12-05', categories}), /https/);
  assert.throws(() => readCommunity({forumUrl:'https://forum.example', categories}), /openedOn/);
  assert.throws(() => readCommunity({forumUrl:null, categories:[{slug:'Bad Slug', name:'x', about:'y'}]}), /slug/);
});

test('an open forum gets linked categories and a prompt', () => {
  const open = readCommunity({forumUrl:'https://forum.example/', openedOn:'2026-12-05', categories});
  const page = communityPage(open);
  assert.equal(page.draft, false);
  assert.match(page.body, /href="https:\/\/forum\.example\/c\/moving-out"/);
  assert.match(page.body, /href="https:\/\/forum\.example\/new-topic"/);
  assert.match(communityPrompt(open), /Visit the community/);
});

