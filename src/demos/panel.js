// Builds the tuning panel for any effect from its `controls` list.
// controls: [{ key, label, min, max, step }], [{ key, label, type: 'toggle' }],
// [{ key, label, type: 'color' }] or [{ key, label, type: 'select', options }].
// An entry { type: 'group', label } starts a new titled section.

export function createPanel({ controls, values, onChange }) {
  const panel = document.createElement('details');
  panel.className = 'panel';
  panel.open = window.innerWidth >= 600;

  const summary = document.createElement('summary');
  summary.textContent = 'Tune';
  panel.append(summary);

  const rows = document.createElement('div');
  rows.className = 'panel__rows';
  panel.append(rows);

  const inputs = new Map();
  for (const c of controls) {
    if (c.type === 'group') {
      const g = document.createElement('div');
      g.className = 'panel__group';
      g.textContent = c.label;
      rows.append(g);
      continue;
    }
    const row = document.createElement('label');
    row.className = 'panel__row';
    const id = `ctl-${c.key}`;
    const name = document.createElement('span');
    name.textContent = c.label;
    const input = document.createElement('input');
    input.id = id;
    const out = document.createElement('output');
    out.htmlFor = id;

    if (c.type === 'select') {
      const select = document.createElement('select');
      select.id = id;
      for (const opt of c.options) {
        const el = document.createElement('option');
        el.value = opt.value;
        el.textContent = opt.label;
        select.append(el);
      }
      select.value = values[c.key];
      select.addEventListener('change', () => {
        values[c.key] = select.value;
        onChange({ [c.key]: select.value });
      });
      row.classList.add('panel__row--select');
      row.append(name, select);
      rows.append(row);
      inputs.set(c.key, { input: select, out: null, c });
      continue;
    }

    if (c.type === 'color') {
      input.type = 'color';
      input.value = values[c.key];
      out.textContent = values[c.key];
      input.addEventListener('input', () => {
        out.textContent = input.value;
        values[c.key] = input.value;
        onChange({ [c.key]: input.value });
      });
    } else if (c.type === 'toggle') {
      input.type = 'checkbox';
      input.checked = !!values[c.key];
      out.textContent = input.checked ? 'on' : 'off';
      input.addEventListener('change', () => {
        out.textContent = input.checked ? 'on' : 'off';
        values[c.key] = input.checked;
        onChange({ [c.key]: input.checked });
      });
    } else {
      input.type = 'range';
      Object.assign(input, { min: c.min, max: c.max, step: c.step });
      input.value = values[c.key];
      out.textContent = values[c.key];
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        out.textContent = v;
        values[c.key] = v;
        onChange({ [c.key]: v });
      });
    }
    row.append(name, input, out);
    rows.append(row);
    inputs.set(c.key, { input, out, c });
  }

  // Actions: copy the current settings as code, or go back to the defaults.
  const actions = document.createElement('div');
  actions.className = 'panel__actions';
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy settings';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset';
  actions.append(copyBtn, resetBtn);
  panel.append(actions);

  const snippet = document.createElement('textarea');
  snippet.className = 'panel__snippet';
  snippet.readOnly = true;
  snippet.hidden = true;
  snippet.setAttribute('aria-label', 'Current settings');
  panel.append(snippet);

  function settingsText() {
    const obj = {};
    for (const c of controls) if (c.type !== 'group') obj[c.key] = values[c.key];
    return JSON.stringify(obj, null, 2);
  }

  copyBtn.addEventListener('click', () => {
    const text = settingsText();
    const done = () => {
      copyBtn.textContent = 'Copied';
      setTimeout(() => { copyBtn.textContent = 'Copy settings'; }, 1500);
    };
    const fallback = () => {
      snippet.value = text;
      snippet.hidden = false;
      snippet.focus();
      snippet.select();
      copyBtn.textContent = 'Select and copy below';
    };
    try {
      navigator.clipboard.writeText(text).then(done, fallback);
    } catch { fallback(); }
  });

  let defaults = { ...values };
  resetBtn.addEventListener('click', () => {
    const next = {};
    for (const [key, { input, out, c }] of inputs) {
      values[key] = defaults[key];
      next[key] = defaults[key];
      if (c.type === 'toggle') { input.checked = !!defaults[key]; out.textContent = input.checked ? 'on' : 'off'; }
      else if (c.type === 'select') { input.value = defaults[key]; }
      else { input.value = defaults[key]; out.textContent = defaults[key]; }
    }
    snippet.hidden = true;
    onChange(next);
  });

  return panel;
}
