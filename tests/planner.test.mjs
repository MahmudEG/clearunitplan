import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {calculate} from '../site/calculator.js';

const source = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '');

test('the form compares two plans by default and adds the later plan only when selected', () => {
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
    ...target(), elements:{...fields, includeLater},
    querySelectorAll() { return []; },
    requestSubmit() { this.dispatch('submit'); }
  };
  const result = {};
  const results = {focus() {}};
  const example = target();
  const compare = {disabled:true};
  const loading = {hidden:false};
  const events = [];
  const elements = {'#plan-form':form, '#later-fields':later, '#result-content':result,
    '#results':results, '#empty':{}, '#error':{}, '#print':target(), '#example':example,
    '#compare':compare, '#planner-loading':loading};
  const timers = [];
  runInNewContext(source, {
    calculate, track(...args) { events.push(args); }, window:target(),
    document:{querySelector(selector) { return elements[selector]; }},
    FormData:class {
      constructor() {
        return Object.entries(fields).filter(([name]) => !later.disabled || !name.startsWith('later'))
          .map(([name, field]) => [name, field.value]);
      }
    },
    setTimeout(callback) { timers.push(callback); }
  });
  assert.equal(compare.disabled, false);
  assert.equal(example.disabled, false);
  assert.equal(loading.hidden, true);

  const ownInputs = {today:'2026-11-25', noticeDate:'2026-11-25', renewal:'2026-12-01', monthly:'145', noticeDays:'0',
    carDate:'2026-11-27', carTransport:'50', carOther:'0', truckDate:'2026-11-28', truckTransport:'50', truckOther:'0'};
  for (const [name, value] of Object.entries(ownInputs)) fields[name].value = value;
  assert.equal(later.hidden, true);
  assert.equal(later.disabled, true);
  form.requestSubmit();
  assert.equal(results.hidden, false);
  assert.match(result.innerHTML, /All estimates have the same total/);
  assert.match(result.innerHTML, /give notice by <strong>Nov 30, 2026<\/strong> and finish moving by <strong>Nov 30, 2026<\/strong>/);
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$50\.00/);
  assert.equal((result.innerHTML.match(/<article/g) ?? []).length, 2);

  example.dispatch('click');
  assert.equal(later.hidden, false);
  assert.equal(later.disabled, false);
  assert.match(result.innerHTML, /Move later<\/h3><p class="total">\$338\.00/);
  assert.match(result.innerHTML, /ties the cheapest alternative when truck transport and help cost <strong>\$193\.00/);
  assert.deepEqual(events.at(-1), ['comparison_complete', 'example']);

  includeLater.checked = false;
  form.dispatch('input');
  includeLater.dispatch('change');
  assert.equal(results.hidden, true);
  form.requestSubmit();
  assert.equal((result.innerHTML.match(/<article/g) ?? []).length, 2);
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

  form.dispatch('reset');
  includeLater.checked = false;
  timers.shift()();
  assert.equal(results.hidden, true);
  assert.equal(later.disabled, true);
});
