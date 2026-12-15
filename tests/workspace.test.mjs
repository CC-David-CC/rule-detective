import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {mount} from '../index.mjs';
import {RuleDetectiveSession} from '../model.mjs';

class Element {
  children = [];
  dataset = {};
  constructor(tag, className = '', textContent = '') {
    Object.assign(this, {tag, className, textContent});
  }
  append(...children) {
    for (const item of children) {
      item.parentElement = this;
      this.children.push(item);
    }
  }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, callback) { this['on' + name] = callback; }
  elements() { return [this, ...this.children.flatMap(item => item.elements())]; }
}

async function open(t, session) {
  const original = session.encodeSave();
  const filename = 'Examples/First.rule-detective.json';
  const owner = 'anon';
  const revision = 'a'.repeat(64);
  const saved = new Map([[filename, original]]);
  const state = {discard: false, confirms: 0, writes: [], prompts: 0};
  const context = {
    owner, valid: () => true,
    registerFileWriter(callback) {
      state.transfer = callback;
      return () => { state.transfer = null; };
    },
    files: {
      async read(path) {
        assert.equal(path, filename);
        return {data: saved.get(path), sha256: revision};
      },
      async write(path, blob, expected) {
        if (expected === null && saved.has(path)) throw Error('File exists.');
        state.writes.push({path, expected});
        saved.set(path, await blob.text());
        return {sha256: 'b'.repeat(64)};
      },
    },
  };
  const host = {
    session: () => owner,
    w: {launchContext: {owner, storage: 'account', path: filename, sha256: revision}},
    storage: {
      workspaceOwner: () => owner, workspaceFileContext: async () => context,
      pickWorkspaceFile: async () => '/Examples',
    },
    desktop: {
      updateAccountFileBinding(w, binding) {
        assert.equal(w, host.w);
        assert.equal(binding.owner, owner);
        w.launchContext = binding.path ? {...binding, storage: 'account'} : undefined;
      },
    },
    ui: {
      make: (...args) => new Element(...args),
      async confirm(message) {
        assert.equal(message, 'Discard unsaved game progress?');
        state.confirms++;
        return state.discard;
      },
      async prompt() { state.prompts++; return state.name || 'Second'; },
    },
  };
  const previous = globalThis.document;
  globalThis.document = {createElement: tag => new Element(tag)};
  const instance = mount(host);
  if (previous) globalThis.document = previous;
  else delete globalThis.document;
  t.after(() => instance.dispose());
  await instance.ready;
  assert.equal(instance.session.encodeSave(), original);
  const find = selector => {
    const matches = instance.element.elements().filter(selector);
    assert.equal(matches.length, 1, String(selector));
    return matches[0];
  };
  const byClass = name => find(e => e.className.split(' ').includes(name));
  const control = label => find(e => e['aria-label'] === label);
  const select = (label, value) => {
    const input = control(label);
    assert.ok(input.children.some(x => x.value === String(value)), label + ' offers ' + value);
    input.value = String(value);
    return input.onchange();
  };
  const button = text => find(e => e.tag === 'button' && e.textContent === text);
  const click = text => {
    const btn = button(text);
    assert.ok(!btn.disabled);
    return btn.onclick();
  };
  async function save() {
    click('Save');
    await new Promise(resolve => setImmediate(resolve));
  }
  return {instance, byClass, control, select, click, button, save, state, host, filename, original, saved};
}

function solveWithHints(f) {
  while (!f.button('Hint').disabled) f.click('Hint');
  const text = f.byClass('detective-hints').textContent;
  const conditions = text.slice('Hint: '.length, -1).split(' and ');
  for (const [index, condition] of conditions.entries()) {
    const [, attribute, operator, value] = condition.match(/^(\w+) (is not|is) (\w+)$/);
    f.select('Attribute ' + (index + 1), attribute);
    if (f.control('Difficulty').value === '3') f.select('Operator ' + (index + 1), operator === 'is' ? 'eq' : 'neq');
    f.select('Value ' + (index + 1), value);
  }
  f.click('Check rule (' + (3 - f.instance.session.state.guesses.length) + ' left)');
  assert.equal(f.instance.session.phase, 'done');
  assert.ok(f.byClass('case-solved'));
}

test('visible hints and controls can solve all levels including negations and counts', async t => {
  const types = new Set();
  for (const level of [1, 2, 3]) {
    for (let n = 0; n < (level === 2 ? 128 : 24); n++) {
      const f = await open(t, new RuleDetectiveSession('replay-' + n, level));
      assert.equal(f.control('Difficulty').value, String(level));
      solveWithHints(f);
      for (const p of f.instance.session.state.guesses[0]) {
        types.add(p.attribute);
        types.add(p.operator);
        if (p.attribute === 'count') assert.equal(typeof p.value, 'number');
      }
    }
  }
  assert.deepEqual(types, new Set(['size', 'pattern', 'count', 'color', 'shape', 'eq', 'neq']));
});

test('duplicates cost no guess, wrong submissions explain remaining attempts and reveal handles negation', async t => {
  const seed = Array.from({length: 40}, (_, i) => new RuleDetectiveSession('wrong-' + i, 3))
    .find(s => s.rule.some(p => p.operator === 'neq' && p.attribute === 'color'));
  const f = await open(t, seed);
  f.select('Attribute 2', 'shape');
  f.click('Check rule (3 left)');
  assert.match(f.byClass('detective-feedback').textContent, /different attributes/);
  assert.equal(f.instance.session.state.guesses.length, 0);
  f.select('Attribute 2', 'size');
  for (let i = 3; i; i--) f.click('Check rule (' + i + ' left)');
  assert.ok(f.button('Check rule (0 left)').disabled);
  assert.match(f.byClass('detective-feedback').textContent, /Out of guesses/);
  f.click('Reveal Rule');
  assert.match(f.byClass('case-revealed').children[1].textContent, /color is not/);
  assert.ok(f.button('Reveal Rule').disabled);
  assert.ok(f.button('Hint').disabled);
});

test('testing cards preserves selections and only five tests are available', async t => {
  const f = await open(t, new RuleDetectiveSession('cards'));
  f.select('Value 1', 'triangle');
  f.select('Sample count', '3');
  f.select('Sample color', 'blue');
  for (let i = 0; i < 5; i++) f.click('Test card');
  assert.ok(f.button('No tests left').disabled);
  assert.equal(f.instance.session.tested[4].card.count, 3);
  assert.equal(f.instance.session.tested[4].card.color, 'blue');
  assert.match(f.byClass('detective-feedback').textContent, /FITS|NO match/);
  assert.equal(f.control('Value 1').value, 'triangle');
  assert.equal(f.instance.session.budget, 0);
  solveWithHints(f);
});

test('saved hints, trials and wrong guesses recover and remain playable', async t => {
  const session = new RuleDetectiveSession('recover');
  session.hint();
  session.testCard({...session.examples[0].card, size:'large'});
  const first = session.rule[0].attribute;
  const wrong = ['color','shape','count'].filter(x => x !== first).slice(0, 2);
  session.guess(wrong.map(attribute => ({attribute, operator: 'eq', value: {color:'red',shape:'square',count:2}[attribute]})));
  const f = await open(t, session);
  assert.match(f.byClass('detective-hints').textContent, /Hint: /);
  assert.match(f.byClass('detective-feedback').textContent, /Previous guess/);
  assert.match(f.byClass('detective-guess').textContent, /Miss/);
  assert.equal(f.control('Sample size').value, 'large');
  assert.equal(f.control('Attribute 2').value, wrong[1]);
  solveWithHints(f);
  await f.save();
  assert.equal(RuleDetectiveSession.fromSave(f.saved.get(f.filename)).phase, 'done');
});

for (const action of ['New Case', 'Investigate Next Case', 'Difficulty']) {
  test(action + ' confirms progress, clears binding and never replaces the original on save or transfer', async t => {
    const f = await open(t, new RuleDetectiveSession('saved'));
    if (action === 'Investigate Next Case') solveWithHints(f);
    else f.click('Hint');
    const change = () => action === 'Difficulty' ? f.select('Difficulty', 3) : f.click(action);
    const dirty = f.instance.session.encodeSave();
    assert.equal(await change(), false);
    assert.equal(f.instance.session.encodeSave(), dirty);
    assert.equal(f.control('Difficulty').value, '2');
    assert.equal(f.host.w.launchContext.path, f.filename);
    f.state.discard = true;
    assert.equal(await change(), true);
    assert.equal(f.state.confirms, 2);
    assert.equal(f.control('Difficulty').value, action === 'Difficulty' ? '3' : '2');
    assert.equal(f.instance.session.phase, 'play');
    assert.equal(f.host.w.launchContext, undefined);
    assert.equal(f.byClass('learning-game-files').children[2].textContent, '');
    (await f.state.transfer())();
    f.click('Hint');
    await assert.rejects(f.state.transfer(), /Save your game/);
    assert.deepEqual(f.state.writes, []);
    f.state.name = 'First';
    await f.save();
    assert.equal(f.byClass('learning-game-files').children[2].textContent, 'File exists.');
    assert.deepEqual(f.state.writes, []);
    f.state.name = 'Second';
    await f.save();
    assert.equal(f.state.prompts, 2);
    assert.equal(f.saved.get(f.filename), f.original);
    const path = 'Examples/Second.rule-detective.json';
    assert.deepEqual(f.state.writes, [{path, expected: null}]);
    assert.equal(f.saved.get(path), f.instance.session.encodeSave());
    f.click('Hint');
    (await f.state.transfer())();
    assert.deepEqual(f.state.writes[1], {path, expected: 'b'.repeat(64)});
    assert.equal(f.saved.get(f.filename), f.original);
    assert.equal(RuleDetectiveSession.fromSave(f.saved.get(path)).hintsUsed, 2);
  });
}

test('pending writes and a stale session prevent starting a new case', async t => {
  const f = await open(t, new RuleDetectiveSession('pending'));
  f.click('Hint');
  const previous = f.instance.session.encodeSave();
  f.click('Save');
  assert.equal(await f.click('New Case'), false);
  await new Promise(resolve => setImmediate(resolve));
  f.host.session = () => 'other';
  assert.equal(await f.click('New Case'), false);
  assert.equal(f.instance.session.encodeSave(), previous);
  assert.equal(f.host.w.launchContext.path, f.filename);
  assert.equal(f.state.confirms, 0);
});

test('a saved solved game starts clean without replacing its file', async t => {
  const s = new RuleDetectiveSession('finished');
  s.guess(s.rule);
  const f = await open(t, s);
  assert.equal(await f.click('Investigate Next Case'), true);
  assert.equal(f.state.confirms, 0);
  assert.equal(f.host.w.launchContext, undefined);
  await f.save();
  assert.equal(f.saved.get(f.filename), f.original);
  assert.deepEqual(f.state.writes, [{path: 'Examples/Second.rule-detective.json', expected: null}]);
});

test('the Desktop owns content height below the caption', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.rule-detective-app\s*\{[^}]*\bheight\s*:\s*100%/);
});
