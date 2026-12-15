import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {calculate} from '../site/calculator.js';

const source = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '');

test('the form compares two plans by default, switches modes and adds the later plan only when selected', () => {
  const target = () => {
    const listeners = new Map();
    return {
      addEventListener(name, listener) {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(listener);
      },
      dispatch(name) {
        for (const listener of listeners.get(name)) listener({preventDefault() {}});
      }
    };
  };
  const fields = Object.fromEntries([
    'today', 'noticeDate', 'billingDay', 'renewal', 'monthly', 'noticeDays', 'fullMonth',
    'carDate', 'carTransport', 'carOther', 'carRent',
    'truckDate', 'truckTransport', 'truckOther', 'truckRent',
    'laterDate', 'laterTransport', 'laterOther', 'laterRent'
  ].map(name => [name, {value:''}]));
  const includeLater = {...target(), checked:false};
  const later = {};
  const form = {
    ...target(), elements:{...fields, includeLater}, dataset:{},
    dispatchEvent(event) { this.dispatch(event.type); },
    querySelectorAll() { return []; },
    checkValidity() { return true; },
    requestSubmit() { this.dispatch('submit'); }
  };
  const result = {};
  const results = {focus() {}, classList:{add() {}, remove() {}}};
  const status = {};
  const example = target();
  const compare = {disabled:true};
  const loading = {hidden:false};
  const events = [];
  const modeGroup = {hidden:true};
  const modeNote = {hidden:true};
  const modeButton = mode => ({...target(), tagName:'BUTTON', dataset:{mode}, parentElement:modeGroup, setAttribute(name, value) { this[name] = value; }});
  const basic = modeButton('basic');
  const advanced = modeButton('advanced');
  const elements = {'#plan-form':form, '#later-fields':later, '#result-content':result,
    '#results':results, '#empty':{}, '#error':{}, '#print':target(), '#example':example,
    '#compare':compare, '#planner-loading':loading, '#dash-status':status, '[data-mode-note]':modeNote};
  const timers = [];
  runInNewContext(source, {
    calculate, track(...args) { events.push(args); }, window:target(),
    document:{querySelector(selector) { return elements[selector]; }, querySelectorAll() { return [basic, advanced]; }},
    Event:class { constructor(type) { this.type = type; } },
    FormData:class {
      constructor() {
        return Object.entries(fields).filter(([name]) => !later.disabled || !name.startsWith('later'))
          .map(([name, field]) => [name, field.value]);
      }
    },
    setTimeout(callback) { timers.push(callback); },
    clearTimeout() {}
  });
  assert.equal(compare.disabled, false);
  assert.equal(example.disabled, false);
  assert.equal(loading.hidden, true);
  // Basic mode is the default and the switch appears once the script runs.
  assert.equal(form.dataset.mode, 'basic');
  assert.equal(basic['aria-pressed'], 'true');
  assert.equal(modeGroup.hidden, false);
  assert.equal(modeNote.hidden, false);
  assert.equal(fields.noticeDays.value, '0');
  assert.equal(fields.carOther.value, '0');

  const ownInputs = {today:'2026-11-25', noticeDate:'2026-11-25', renewal:'2026-12-01', monthly:'145', noticeDays:'0',
    carDate:'2026-11-27', carTransport:'50', carOther:'0', truckDate:'2026-11-28', truckTransport:'50', truckOther:'0'};
  for (const [name, value] of Object.entries(ownInputs)) fields[name].value = value;
  assert.equal(later.hidden, true);
  assert.equal(later.disabled, true);
  form.requestSubmit();
  assert.equal(results.hidden, false);
  assert.match(result.innerHTML, /all plans cost the same/);
  assert.match(result.innerHTML, /Give notice by<\/p><p class="kpi-value">Nov 30, 2026<\/p>/);
  assert.match(result.innerHTML, /Finish moving by<\/p><p class="kpi-value">Nov 30, 2026<\/p>/);
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$50\.00/);
  assert.equal((result.innerHTML.match(/<th scope="row">/g) ?? []).length, 2);
  assert.equal(status.textContent, 'Up to date.');

  advanced.dispatch('click');
  assert.equal(form.dataset.mode, 'advanced');
  example.dispatch('click');
  assert.equal(later.hidden, false);
  assert.equal(later.disabled, false);
  assert.match(result.innerHTML, /<span class="chart-label body-5">Move later<\/span>[^]*?\$338\.00/);
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$193\.00/);
  assert.deepEqual(events.at(-1), ['comparison_complete', 'example']);

  // Once a result shows, edits update the dashboard live and are not counted as new comparisons.
  const completions = () => events.filter(([name]) => name === 'comparison_complete').length;
  const counted = completions();
  includeLater.checked = false;
  includeLater.dispatch('change');
  form.dispatch('input');
  timers.shift()();
  assert.equal(results.hidden, false);
  assert.equal((result.innerHTML.match(/<th scope="row">/g) ?? []).length, 2);
  assert.equal(completions(), counted);
  form.requestSubmit();
  assert.equal((result.innerHTML.match(/<th scope="row">/g) ?? []).length, 2);
  includeLater.checked = true;
  includeLater.dispatch('change');
  assert.equal(fields.laterTransport.value, '48');

  fields.laterRent.value = '0';
  fields.truckRent.value = '10';
  fields.truckOther.value = '8';
  form.requestSubmit();
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$30\.00/);
  fields.truckOther.value = '38';
  form.requestSubmit();
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$0\.00/);
  fields.truckOther.value = '39';
  form.requestSubmit();
  assert.match(result.innerHTML, /charges already exceed the cheapest alternative by \$1\.00/);

  // Back to Basic: hidden fields return to neutral values and the later plan is dropped.
  basic.dispatch('click');
  assert.equal(form.dataset.mode, 'basic');
  assert.equal(fields.truckOther.value, '0');
  assert.equal(fields.truckRent.value, '');
  assert.equal(fields.laterRent.value, '');
  assert.equal(later.disabled, true);
  timers.shift()();
  assert.equal((result.innerHTML.match(/<th scope="row">/g) ?? []).length, 2);
  // In Basic, the example compares the two default plans.
  example.dispatch('click');
  assert.equal(later.disabled, true);
  assert.equal((result.innerHTML.match(/<th scope="row">/g) ?? []).length, 2);

  form.dispatch('reset');
  includeLater.checked = false;
  timers.shift()();
  assert.equal(results.hidden, true);
  assert.equal(later.disabled, true);
});
