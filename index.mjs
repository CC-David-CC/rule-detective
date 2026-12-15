import {connectGameFiles} from '@webos/learning-game-core/workspace';
import {RuleDetectiveSession, ATTRIBUTES} from './model.mjs';
import {computeLayout} from './layout.mjs';

function formatCard(card) {
  if (!card) return '';
  return `${card.count} ${card.size} ${card.pattern} ${card.color} ${card.shape}${card.count === 1 ? '' : 's'}`;
}

function createElement(host, tag, className, text) {
  if (host?.ui?.make) {
    return host.ui.make(tag, className, text);
  }
  if (typeof document !== 'undefined') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  return {
    tagName: tag.toUpperCase(),
    className: className || '',
    dataset: {},
    children: [],
    style: {},
    append(...kids) { this.children.push(...kids); },
    replaceChildren(...kids) { this.children = kids ? [...kids] : []; },
    setAttribute() {},
    removeAttribute() {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {},
    removeEventListener() {}
  };
}

export function mount(host, options = {}) {
  const root = createElement(host, 'div', 'window-content rule-detective-app');

  let difficulty = options.difficulty || 2;
  let session = new RuleDetectiveSession(`detective-${Date.now()}`, difficulty);
  const make = (tag, css, text) => createElement(host, tag, css, text);
  const attributes = Object.keys(ATTRIBUTES);
  const describe = predicate => predicate.attribute + (predicate.operator === 'neq' ? ' is not ' : ' is ') + predicate.value;
  const describeRule = rule => rule.map(describe).join(' and ');

  function fill(select, values, current) {
    select.replaceChildren();
    for (const [value, label] of values) {
      const option = make('option', '', label);
      option.value = String(value);
      select.append(option);
    }
    select.value = String(current);
  }

  function dropdown(label, values, current, change) {
    const select = make('select', 'detective-select');
    select.setAttribute('aria-label', label);
    fill(select, values, current);
    select.onchange = () => change(select.value);
    return select;
  }

  function choices(values) {
    return values.map(value => [value, String(value)]);
  }

  let builder, sample;
  function resetControls() {
    const {rule, guesses, tested} = session.state;
    const last = guesses.at(-1);
    builder = last?.length === rule.length ? last : attributes.slice(0, rule.length).map(attribute =>
      ({attribute, operator: 'eq', value: ATTRIBUTES[attribute][0]}));
    sample = tested.at(-1)?.card ?? session.examples.find(item => item.fits).card;
  }
  resetControls();
  let disposed = false;
  let resizeObserver = null;

  // Header
  const header = createElement(host, 'header', 'detective-header');
  const titleGroup = createElement(host, 'div', 'detective-title-group');
  const title = createElement(host, 'h1', 'detective-title', 'Rule Detective');
  const level = dropdown('Difficulty', [[1, 'Beginner'], [2, 'Standard'], [3, 'Expert']], difficulty, value => {
    level.value = String(difficulty);
    return restart(Number(value));
  });
  titleGroup.append(title, level);

  const stats = createElement(host, 'div', 'detective-stats');
  const budgetBadge = createElement(host, 'span', 'detective-badge badge-budget');
  const starsBadge = createElement(host, 'span', 'detective-badge badge-stars');
  const scoreBadge = createElement(host, 'span', 'detective-badge badge-score');

  stats.append(budgetBadge, starsBadge, scoreBadge);
  header.append(titleGroup, stats);

  // Main Container
  const main = createElement(host, 'main', 'detective-main');

  // Left: Clues & Tested Cards
  const cluesSection = createElement(host, 'section', 'detective-clues-section');
  cluesSection.setAttribute?.('aria-label', 'Evidence Cards');
  const cluesList = createElement(host, 'div', 'detective-clues-list');
  cluesSection.append(cluesList);

  // Right: Rule Hypothesis Workbench
  const workbench = createElement(host, 'section', 'detective-workbench');
  workbench.setAttribute?.('aria-label', 'Rule Hypothesis Workbench');

  // Controls Footer
  const controls = createElement(host, 'footer', 'detective-controls');
  const hintBtn = make('button', 'detective-btn detective-btn-secondary', 'Hint');
  hintBtn.onclick = () => {
    if (session.hint()) updateEvidence();
  };

  const revealBtn = make('button', 'detective-btn detective-btn-outline', 'Reveal Rule');
  revealBtn.onclick = () => {
    if (session.phase !== 'play') return;
    session.reveal();
    render();
  };

  function restart(nextDifficulty) {
    if (disposed) return false;
    const snapshot = new RuleDetectiveSession(`detective-${Date.now()}`, nextDifficulty).encodeSave();
    if (files.newDocument) return files.newDocument(snapshot);
    if (host?.storage?.workspaceFileContext) return false;
    restore(snapshot);
    return true;
  }

  function restore(snapshot) {
    session = RuleDetectiveSession.fromSave(snapshot);
    difficulty = session.state.difficulty;
    level.value = String(difficulty);
    resetControls();
    render();
  }

  const nextCaseBtn = make('button', 'detective-btn detective-btn-primary', 'New Case');
  nextCaseBtn.onclick = () => restart(difficulty);
  controls.append(hintBtn, revealBtn, nextCaseBtn);

  main.append(cluesSection, workbench);
  root.append(header, main, controls);

  function renderClues() {
    cluesList.replaceChildren();

    const titleEl = createElement(host, 'h3', 'section-subheading', 'Evidence Casebook');
    cluesList.append(titleEl);

    // Initial examples
    const examplesTitle = createElement(host, 'div', 'clues-group-title', 'Observed Examples:');
    cluesList.append(examplesTitle);

    session.examples.forEach(ex => {
      const item = createElement(host, 'div', `clue-item ${ex.fits ? 'fits-yes' : 'fits-no'}`);
      const icon = createElement(host, 'span', 'clue-icon', ex.fits ? 'FITS' : 'NO');
      const text = createElement(host, 'span', 'clue-desc', formatCard(ex.card));
      item.append(icon, text);
      cluesList.append(item);
    });

    const {guesses, phase} = session.state;
    if (guesses.length) {
      cluesList.append(make('div', 'clues-group-title', 'Your guesses'));
      guesses.forEach((rule, index) => {
        const result = phase === 'done' && index === guesses.length - 1 ? 'Solved' : 'Miss';
        cluesList.append(make('div', 'detective-guess', result + ' — ' + describeRule(rule)));
      });
    }

    // Tested by player
    if (session.tested.length > 0) {
      const testedTitle = createElement(host, 'div', 'clues-group-title', 'Your Lab Tests:');
      cluesList.append(testedTitle);

      session.tested.reverse().forEach(test => {
        const item = createElement(host, 'div', `clue-item ${test.fits ? 'fits-yes' : 'fits-no'}`);
        const icon = createElement(host, 'span', 'clue-icon', test.fits ? 'FITS' : 'NO');
        const text = createElement(host, 'span', 'clue-desc', formatCard(test.card));
        item.append(icon, text);
        cluesList.append(item);
      });
    }
  }

  const hints = make('p', 'detective-hints');
  hints.setAttribute('role', 'status');
  const feedback = make('p', 'detective-feedback');
  feedback.setAttribute('role', 'status');
  const submit = make('button', 'detective-btn detective-btn-primary', 'Check rule');
  const test = make('button', 'detective-btn detective-btn-secondary', 'Test card');

  function updateEvidence() {
    renderClues();
    const state = session.state;
    const playing = state.phase === 'play';
    budgetBadge.textContent = `Tests left: ${state.budget}`;
    starsBadge.textContent = `Stars: ${state.stars}`;
    scoreBadge.textContent = `Score: ${state.score}`;
    hintBtn.disabled = !playing || state.hintsUsed >= Math.min(2, state.rule.length);
    revealBtn.disabled = !playing;
    hints.hidden = !state.hintsUsed;
    hints.textContent = state.hintsUsed ? 'Hint: ' + describeRule(state.hintReveals) + '.' : '';
    test.disabled = !playing || !state.budget;
    test.textContent = state.budget ? 'Test card' : 'No tests left';
    submit.disabled = !playing || state.guesses.length === 3;
    submit.textContent = `Check rule (${3 - state.guesses.length} left)`;
  }

  submit.onclick = () => {
    if (submit.disabled) return;
    if (builder.length === 2 && builder[0].attribute === builder[1].attribute) {
      feedback.textContent = 'Choose two different attributes. No guess used.';
      return;
    }
    if (session.guess(builder)) {
      render();
      return;
    }
    updateEvidence();
    feedback.textContent = submit.disabled
      ? 'Out of guesses. Reveal the rule or start a new case.'
      : 'That rule does not fit. Compare the cards marked FITS or try a hint.';
  };

  test.onclick = () => {
    if (test.disabled) return;
    const fits = session.testCard(sample);
    updateEvidence();
    feedback.textContent = formatCard(sample) + (fits ? ' — FITS.' : ' — NO match.');
  };

  function renderWorkbench() {
    workbench.replaceChildren();
    if (session.phase !== 'play') {
      const solved = session.phase === 'done';
      const card = make('div', 'detective-card ' + (solved ? 'case-solved' : 'case-revealed'));
      card.append(make('h2', '', solved ? 'Case Solved!' : 'Rule Revealed'),
        make('p', '', 'The rule was ' + describeRule(session.rule) + '.'));
      if (solved) {
        const next = make('button', 'detective-btn detective-btn-primary', 'Investigate Next Case');
        next.onclick = () => restart(difficulty);
        card.append(next);
      }
      workbench.append(card);
      return;
    }

    const card = make('div', 'detective-card hypothesis-card');
    const description = builder.length === 1
      ? 'Find one condition shared by both FITS cards.'
      : 'Match both FITS cards with two different attributes. Exclude every NO card.';
    card.append(make('h3', 'hypothesis-title', 'What is the rule?'),
      make('p', 'hypothesis-instructions', description), hints);
    builder.forEach((predicate, index) => {
      const number = index + 1;
      const row = make('div', 'rule-builder-box');
      if (index) card.append(make('span', 'detective-and', 'AND'));
      const value = dropdown('Value ' + number, choices(ATTRIBUTES[predicate.attribute]), predicate.value, next => {
        predicate.value = predicate.attribute === 'count' ? Number(next) : next;
      });
      const attribute = dropdown('Attribute ' + number, choices(attributes), predicate.attribute, next => {
        predicate.attribute = next;
        predicate.value = ATTRIBUTES[next][0];
        fill(value, choices(ATTRIBUTES[next]), predicate.value);
      });
      const operator = difficulty === 3
        ? dropdown('Operator ' + number, [['eq', 'is'], ['neq', 'is not']], predicate.operator, next => { predicate.operator = next; })
        : make('span', 'detective-is', 'is');
      row.append(attribute, operator, value);
      card.append(row);
    });

    const lab = make('details', 'detective-lab');
    lab.append(make('summary', '', 'Test a sample card'));
    const fields = make('div', 'detective-sample');
    for (const name of attributes) {
      const field = make('label', '', name);
      field.append(dropdown('Sample ' + name, choices(ATTRIBUTES[name]), sample[name], next => {
        sample[name] = name === 'count' ? Number(next) : next;
      }));
      fields.append(field);
    }
    lab.append(fields, test);
    const last = session.state.guesses.at(-1);
    feedback.textContent = submit.disabled ? 'Out of guesses. Reveal the rule or start a new case.'
      : last ? 'Previous guess did not fit: ' + describeRule(last) + '.' : '';
    card.append(submit, feedback, lab);
    workbench.append(card);
  }

  function render() {
    if (disposed) return;
    updateEvidence();
    renderWorkbench();
  }

  const files = connectGameFiles(host, {
    header,
    id: 'rule-detective',
    title: 'Rule Detective',
    serialize: () => session.encodeSave(),
    restore,
  });

  render();

  if (typeof ResizeObserver !== 'undefined' && root.getBoundingClientRect) {
    resizeObserver = new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      const layout = computeLayout(width, height);
      if (root.dataset) root.dataset.tier = layout.tier;
    });
    resizeObserver.observe(root);
  }

  return {
    element: root,
    get session() { return session; },
    ready: files.ready,
    requestClose: files.requestClose,
    dispose() {
      files.dispose?.();
      disposed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      root.replaceChildren?.();
    }
  };
}
