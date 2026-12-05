import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeProviders, renderCards} from '../scripts/referrals.mjs';
import {matchOptions} from '../site/service-match.js';

const approved = {id:'sample', name:'Sample <Co>', category:'junk-removal', status:'approved', summary:'Removal quotes.',
  url:'https://example.com/?a=1&b=2', termsUrl:'https://example.com/terms',
  approvedOn:'2030-01-01', residenceAcceptedOn:'2030-01-01', payoutVerifiedOn:'2030-01-01'};
const config = (provider, extra) => ({enabled:true, hostConfirmed:'test host', providers:[provider], ...extra});

test('no paid link appears until every gate is recorded', () => {
  assert.deepEqual(activeProviders(config(approved, {enabled:false})), []);
  assert.deepEqual(activeProviders(config({...approved, status:'applied'})), []);
  assert.throws(() => activeProviders(config({...approved, payoutVerifiedOn:null})), /payoutVerifiedOn/);
  assert.throws(() => activeProviders(config({...approved, residenceAcceptedOn:null})), /residenceAcceptedOn/);
  assert.throws(() => activeProviders(config({...approved, url:'javascript:alert(1)'})), /tracking link/);
  assert.throws(() => activeProviders(config(approved, {hostConfirmed:null})), /hostConfirmed/);
});
test('an active card is disclosed, marked sponsored and escaped', () => {
  const card = renderCards(activeProviders(config(approved)), 'junk-removal');
  assert.match(card, /Paid link/);
  assert.match(card, /rel="sponsored nofollow noopener"/);
  assert.ok(!card.includes('<Co>'));
  assert.equal(renderCards([approved], 'containers'), '');
});
test('answers select the matching advice', () => {
  assert.deepEqual([...matchOptions({goal:'move-out', transport:'truck', help:'no', distance:'local'})], ['move-out', 'truck']);
  assert.deepEqual([...matchOptions({goal:'switch-storage', transport:'unsure', help:'yes', distance:'long'})], ['switch-storage', 'truck', 'car', 'long-distance', 'help']);
  assert.deepEqual([...matchOptions({goal:'clear-unit', transport:'car', help:'no', distance:'long'})], ['clear-unit']);
});

test('a review link is optional, https only and never marked as paid', () => {
  assert.throws(() => activeProviders(config({...approved, reviewsUrl:'http://example.com'})), /reviewsUrl/);
  const card = renderCards(activeProviders(config({...approved, reviewsUrl:'https://example.com/reviews'})), 'junk-removal');
  assert.match(card, /href="https:\/\/example\.com\/reviews" rel="nofollow noopener"/);
  assert.doesNotMatch(renderCards([approved], 'junk-removal'), /Read customer reviews/);
});
