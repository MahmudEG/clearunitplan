import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../site/calculator.js';
import {matchContext, rankServices, scoreService, SERVICES, matchLabel} from '../site/match.js';

const example = calculate({
  today:'2026-11-25', renewal:'2026-12-01', billingDay:'', monthly:'145', noticeDays:'0', noticeDate:'2026-11-25',
  options:[
    {name:'Car trips', finish:'2026-12-05', transport:'48', other:'0', rentOverride:''},
    {name:'Rental truck', finish:'2026-11-28', transport:'95', other:'0', rentOverride:''}
  ]
});

test('the context comes from the cheapest plan and its finish date', () => {
  assert.deepEqual(matchContext(example, '2026-11-25'), {plan:'truck', planName:'Rental truck', finish:'2026-11-28', daysLeft:3});
});

test('a local truck plan without help ranks the rental truck first', () => {
  const ranked = rankServices(matchContext(example, '2026-11-25'), {help:'no', distance:'local', goal:'move-out'});
  assert.equal(ranked[0].id, 'truck-rental');
  assert.ok(ranked[0].score >= 95);
  assert.equal(ranked[0].label, 'Strong match');
  for (const item of ranked) assert.ok(item.score >= 0 && item.score <= 100);
});

test('help, distance, goal and timing change the order', () => {
  const context = {plan:'truck', daysLeft:14};
  const longWithHelp = rankServices(context, {help:'yes', distance:'long', goal:'move-out'});
  assert.equal(longWithHelp[0].id, 'full-service');
  const clearing = rankServices(context, {help:'unsure', distance:'local', goal:'clear-unit'});
  assert.equal(clearing[0].id, 'junk-removal');
  const movers = SERVICES.find(service => service.id === 'full-service');
  assert.ok(scoreService(movers, {plan:'truck', daysLeft:1}).score < scoreService(movers, {plan:'truck', daysLeft:14}).score);
  assert.match(scoreService(movers, {plan:'truck', daysLeft:1}).reasons.map(reason => reason.text).join(' '), /about 7 days/);
});

test('approved providers appear under their kind of service only', () => {
  const providers = [{id:'sample', name:'Sample Trucks', category:'truck-rental'}];
  const ranked = rankServices({plan:'truck', daysLeft:5}, {}, providers);
  assert.deepEqual(ranked.find(item => item.id === 'truck-rental').providers, providers);
  assert.deepEqual(ranked.find(item => item.id === 'full-service').providers, []);
  assert.equal(matchLabel(59), 'Possible match');
});
