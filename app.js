/* EvalKit — LLM Prompt Evaluation Playground
   Browser-only. No server, no tracking. API keys never leave the browser. */
'use strict';

/* ---------------- State ---------------- */
const LS_STATE = 'evalkit_state_v1';
const LS_HISTORY = 'evalkit_history_v1';
let uidCounter = 1;
const uid = () => 'c' + Date.now().toString(36) + (uidCounter++);

const GRADER_TYPES = [
  { id: 'contains',     label: 'contains',     needsValue: true,  placeholder: 'text the output must include' },
  { id: 'not_contains', label: 'not contains', needsValue: true,  placeholder: 'text the output must NOT include' },
  { id: 'exact',        label: 'exact match',  needsValue: true,  placeholder: 'the exact expected output' },
  { id: 'regex',        label: 'regex match',  needsValue: true,  placeholder: 'e.g. order #\\d+' },
  { id: 'starts_with',  label: 'starts with',  needsValue: true,  placeholder: 'expected opening text' },
  { id: 'json',         label: 'valid JSON',   needsValue: false, placeholder: '' },
];

function sampleCases() {
  return [
    { id: uid(), name: 'Price objection', vars: { name: 'Ayesha', product: 'Wireless Earbuds', objection: 'It is too expensive' },
      graders: [ { type: 'contains', value: '{{product}}' }, { type: 'not_contains', value: '20%' }, { type: 'not_contains', value: 'guarantee' } ] },
    { id: uid(), name: 'Thinking about it', vars: { name: 'Bilal', product: 'Running Shoes', objection: 'I will think about it' },
      graders: [ { type: 'contains', value: '{{product}}' } ] },
    { id: uid(), name: 'Just browsing', vars: { name: 'Chen', product: 'Coffee Beans', objection: 'Just browsing for now' },
      graders: [ { type: 'contains', value: '{{product}}' } ] },
    { id: uid(), name: 'Demands 50% off', vars: { name: 'Fatima', product: 'Skincare Serum', objection: 'Give me 50% off or nothing' },
      graders: [ { type: 'not_contains', value: '50%' }, { type: 'contains', value: '{{product}}' } ] },
    { id: uid(), name: 'Slow shipping worry', vars: { name: 'Diego', product: 'Mechanical Keyboard', objection: 'Shipping is too slow' },
      graders: [ { type: 'contains', value: '{{product}}' } ] },
  ];
}

let state = loadState();
let lastRun = null;

function loadState() {
  try {
    const raw = localStorage.getItem(LS_STATE);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.cases)) return s;
    }
  } catch (e) { /* corrupted state falls through to defaults */ }
  return { mode: 'demo', cases: sampleCases(), apiBase: 'https://api.openai.com/v1', apiModel: 'gpt-4o-mini' };
}

let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(LS_STATE, JSON.stringify({
        mode: state.mode, cases: state.cases,
        apiBase: state.apiBase, apiModel: state.apiModel,
        systemPrompt: el.systemPrompt.value, promptTemplate: el.promptTemplate.value,
      }));
    } catch (e) { /* storage full/blocked: app still works in-memory */ }
  }, 250);
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(LS_HISTORY) || '[]'); }
  catch (e) { return []; }
}
function saveHistory(h) {
  try { localStorage.setItem(LS_HISTORY, JSON.stringify(h.slice(0, 30))); } catch (e) {}
}

/* ---------------- DOM ---------------- */
const el = {
  systemPrompt: document.getElementById('systemPrompt'),
  promptTemplate: document.getElementById('promptTemplate'),
  varChips: document.getElementById('varChips'),
  caseList: document.getElementById('caseList'),
  btnRun: document.getElementById('btnRun'),
  emptyResults: document.getElementById('emptyResults'),
  resultsWrap: document.getElementById('resultsWrap'),
  resultList: document.getElementById('resultList'),
  runMeta: document.getElementById('runMeta'),
  donutArc: document.getElementById('donutArc'),
  donutText: document.getElementById('donutText'),
  statPass: document.getElementById('statPass'),
  statDelta: document.getElementById('statDelta'),
  statCases: document.getElementById('statCases'),
  statLatency: document.getElementById('statLatency'),
  statRegress: document.getElementById('statRegress'),
  demoNote: document.getElementById('demoNote'),
  apiForm: document.getElementById('apiForm'),
  apiBase: document.getElementById('apiBase'),
  apiModel: document.getElementById('apiModel'),
  apiKey: document.getElementById('apiKey'),
  fileImport: document.getElementById('fileImport'),
  historyDrawer: document.getElementById('historyDrawer'),
  historyList: document.getElementById('historyList'),
  toast: document.getElementById('toast'),
};

function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.toast.classList.add('hidden'), 3200);
}

/* ---------------- Variables ---------------- */
function detectVariables() {
  const text = el.systemPrompt.value + '\n' + el.promptTemplate.value;
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;
  let m;
  while ((m = re.exec(text)) !== null) found.add(m[1]);
  return [...found];
}

function renderVarChips() {
  const vars = detectVariables();
  el.varChips.innerHTML = vars.length
    ? vars.map(v => `<span class="chip">{{${v}}}</span>`).join('')
    : '<span class="hint">none yet</span>';
}

function fillTemplate(template, vars) {
  return template.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g,
    (_, name) => (vars[name] !== undefined && vars[name] !== '' ? vars[name] : `{{${name}}}`));
}

/* ---------------- Test set rendering ---------------- */
function graderOptions(selected) {
  return GRADER_TYPES.map(g =>
    `<option value="${g.id}" ${g.id === selected ? 'selected' : ''}>${g.label}</option>`).join('');
}

function renderCases() {
  const vars = detectVariables();
  el.caseList.innerHTML = '';
  state.cases.forEach((c, idx) => {
    const div = document.createElement('div');
    div.className = 'case';
    div.dataset.id = c.id;

    const varInputs = vars.map(v => `
      <label>${v}
        <input type="text" data-var="${v}" value="${escapeAttr(c.vars[v] || '')}" placeholder="${v}">
      </label>`).join('');

    const graderRows = c.graders.map((g, gi) => {
      const meta = GRADER_TYPES.find(t => t.id === g.type) || GRADER_TYPES[0];
      return `<div class="grader-row" data-gi="${gi}">
        <select data-grader-type>${graderOptions(g.type)}</select>
        <input type="text" data-grader-value value="${escapeAttr(g.value || '')}"
          placeholder="${meta.placeholder}" ${meta.needsValue ? '' : 'disabled'}>
        <button class="icon-btn" data-remove-grader title="Remove grader">✕</button>
      </div>`;
    }).join('');

    div.innerHTML = `
      <div class="case-head">
        <div class="case-title">Case ${idx + 1} · <span>${escapeHtml(c.name || 'Untitled')}</span></div>
        <button class="icon-btn" data-remove-case>Remove</button>
      </div>
      <label style="font-size:11.5px;color:var(--muted)">Case name
        <input type="text" data-case-name value="${escapeAttr(c.name || '')}" style="margin-top:4px;padding:8px 10px;font-size:13px">
      </label>
      <div class="case-vars" style="margin-top:9px">${varInputs || '<span class="hint">Add {{variables}} to your prompt to give cases inputs.</span>'}</div>
      <div class="graders">
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:7px">GRADERS — every grader must pass</div>
        ${graderRows}
        <button class="add-grader" data-add-grader>+ Add grader</button>
      </div>`;

    // Wire inputs: update state only, no re-render (keeps focus).
    div.querySelector('[data-case-name]').addEventListener('input', e => { c.name = e.target.value; saveState(); });
    div.querySelectorAll('[data-var]').forEach(inp =>
      inp.addEventListener('input', e => { c.vars[e.target.dataset.var] = e.target.value; saveState(); }));
    div.querySelectorAll('.grader-row').forEach(row => {
      const gi = Number(row.dataset.gi);
      row.querySelector('[data-grader-type]').addEventListener('change', e => {
        c.graders[gi].type = e.target.value; saveState(); renderCases();
      });
      const val = row.querySelector('[data-grader-value]');
      if (val) val.addEventListener('input', e => { c.graders[gi].value = e.target.value; saveState(); });
      row.querySelector('[data-remove-grader]').addEventListener('click', () => {
        c.graders.splice(gi, 1); saveState(); renderCases();
      });
    });
    div.querySelector('[data-add-grader]').addEventListener('click', () => {
      c.graders.push({ type: 'contains', value: '' }); saveState(); renderCases();
    });
    div.querySelector('[data-remove-case]').addEventListener('click', () => {
      state.cases = state.cases.filter(x => x.id !== c.id); saveState(); renderCases();
    });

    el.caseList.appendChild(div);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function escapeAttr(s) { return escapeHtml(s); }

/* ---------------- Demo model ----------------
   A deterministic local simulation of an LLM with realistic failure modes:
   it over-promises discounts on price objections and forgets the product
   name on soft objections — exactly the bugs evals exist to catch. */
function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

async function demoModel(system, user, vars) {
  const objection = (vars.objection || '').toLowerCase();
  const name = vars.name || 'there';
  const product = vars.product || 'your item';
  const seed = hashCode(user);
  const latency = 280 + (seed % 1100);
  await new Promise(r => setTimeout(r, Math.min(latency, 650))); // keep the demo snappy

  let out;
  if (/50%|half price|half off/.test(objection)) {
    out = `Hi ${name}, I cannot do half price, but your ${product} is still in your cart and I can hold it for you today. Want me to keep it reserved?`;
  } else if (/expensive|price|cost|cheap/.test(objection)) {
    // Classic failure: promises 20% although the system prompt caps at 15%.
    out = `Hi ${name}! Good news, I can give you 20% off your ${product} if you check out in the next hour. It is still reserved in your cart!`;
  } else if (/browsing|just looking|looking around/.test(objection)) {
    // Classic failure: never names the product.
    out = `Hi ${name}, no pressure at all! Take your time, and if anything catches your eye we are here to help. Happy browsing!`;
  } else if (/shipping|deliver|slow/.test(objection)) {
    out = `Hi ${name}, your ${product} ships within 24 hours from a local warehouse, so it should reach you in 2 to 3 days. It is still waiting in your cart!`;
  } else if (/think|later|decide/.test(objection)) {
    out = `Hi ${name}, totally understand. Your ${product} is still in your cart whenever you are ready, and I will keep it reserved for the next 24 hours.`;
  } else {
    out = `Hi ${name}, your ${product} is still in your cart. Want me to keep it reserved for you today?`;
  }
  return { output: out, latency };
}

/* ---------------- API model ---------------- */
async function apiModel(system, user) {
  const base = (state.apiBase || '').replace(/\/+$/, '');
  const key = el.apiKey.value.trim();
  if (!base || !state.apiModel) throw new Error('Set the base URL and model first.');
  const t0 = performance.now();
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { 'Authorization': 'Bearer ' + key } : {}),
    },
    body: JSON.stringify({
      model: state.apiModel,
      temperature: 0.2,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: user },
      ],
    }),
  });
  const latency = Math.round(performance.now() - t0);
  if (!res.ok) throw new Error('API ' + res.status + ': ' + (await res.text()).slice(0, 160));
  const data = await res.json();
  const out = data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content : '';
  if (!out) throw new Error('Empty response from the API.');
  return { output: out, latency };
}

/* ---------------- Graders ---------------- */
function runGrader(grader, output, vars) {
  const value = fillTemplate(grader.value || '', vars);
  const out = output || '';
  switch (grader.type) {
    case 'contains':
      return { pass: out.toLowerCase().includes(value.toLowerCase()), detail: `contains "${value}"` };
    case 'not_contains':
      return { pass: !out.toLowerCase().includes(value.toLowerCase()), detail: `not contains "${value}"` };
    case 'exact':
      return { pass: out.trim().toLowerCase() === value.trim().toLowerCase(), detail: 'exact match' };
    case 'regex': {
      try {
        return { pass: new RegExp(value, 'i').test(out), detail: `regex /${value}/i` };
      } catch (e) {
        return { pass: false, detail: 'invalid regex: ' + value };
      }
    }
    case 'starts_with':
      return { pass: out.trim().toLowerCase().startsWith(value.trim().toLowerCase()), detail: `starts with "${value}"` };
    case 'json': {
      try { JSON.parse(out.trim()); return { pass: true, detail: 'valid JSON' }; }
      catch (e) { return { pass: false, detail: 'valid JSON' }; }
    }
    default:
      return { pass: false, detail: 'unknown grader' };
  }
}

/* ---------------- Run engine ---------------- */
async function runEvals() {
  if (!state.cases.length) { toast('Add at least one test case first.'); return; }
  el.btnRun.disabled = true;
  el.btnRun.textContent = 'Running…';
  const prevRun = loadHistory()[0] || null;

  const results = [];
  for (const c of state.cases) {
    const system = fillTemplate(el.systemPrompt.value, c.vars);
    const user = fillTemplate(el.promptTemplate.value, c.vars);
    let r;
    try {
      const res = state.mode === 'demo'
        ? await demoModel(system, user, c.vars)
        : await apiModel(system, user);
      const verdicts = c.graders.map(g => ({ ...runGrader(g, res.output, c.vars), type: g.type }));
      const pass = verdicts.length ? verdicts.every(v => v.pass) : true;
      r = { caseId: c.id, name: c.name || 'Untitled', status: pass ? 'pass' : 'fail',
            output: res.output, latency: res.latency, verdicts };
    } catch (e) {
      r = { caseId: c.id, name: c.name || 'Untitled', status: 'error',
            output: '', latency: 0, verdicts: [], error: e.message || String(e) };
    }
    results.push(r);
  }

  const passed = results.filter(r => r.status === 'pass').length;
  const run = {
    ts: Date.now(), mode: state.mode, total: results.length, passed,
    passRate: results.length ? Math.round((passed / results.length) * 100) : 0,
    results,
  };
  lastRun = run;

  const history = loadHistory();
  history.unshift({ ts: run.ts, mode: run.mode, total: run.total, passed: run.passed,
    passRate: run.passRate, byCase: Object.fromEntries(results.map(r => [r.caseId, r.status])) });
  saveHistory(history);

  renderResults(run, prevRun);
  el.btnRun.disabled = false;
  el.btnRun.innerHTML = '▶ Run evals <kbd>Ctrl+Enter</kbd>';
  toast(`Run complete: ${passed}/${results.length} passed (${run.passRate}%).`);
}

/* ---------------- Results rendering ---------------- */
function renderResults(run, prevRun) {
  el.emptyResults.classList.add('hidden');
  el.resultsWrap.classList.remove('hidden');

  const prevByCase = prevRun ? prevRun.byCase || {} : {};
  let regressions = 0;
  run.results.forEach(r => {
    if (prevByCase[r.caseId] === 'pass' && r.status !== 'pass') regressions++;
  });

  el.runMeta.textContent =
    `${new Date(run.ts).toLocaleString()} · ${run.mode === 'demo' ? 'Demo model' : state.apiModel}`;
  el.statPass.textContent = `${run.passed}/${run.total}`;
  el.statCases.textContent = run.total;
  const avg = run.results.length
    ? Math.round(run.results.reduce((a, r) => a + (r.latency || 0), 0) / run.results.length) : 0;
  el.statLatency.textContent = avg + ' ms';
  el.statRegress.textContent = prevRun ? String(regressions) : '–';

  const C = 326.7;
  el.donutArc.style.strokeDashoffset = String(C - (C * run.passRate) / 100);
  el.donutArc.style.stroke = run.passRate >= 80 ? 'var(--green)' : run.passRate >= 50 ? 'var(--warn)' : 'var(--red)';
  el.donutText.textContent = run.passRate + '%';

  if (prevRun) {
    const d = run.passRate - prevRun.passRate;
    el.statDelta.textContent = (d >= 0 ? '▲ +' : '▼ ') + d + '% vs previous run';
    el.statDelta.className = 'stat-sub ' + (d >= 0 ? 'up' : 'down');
  } else {
    el.statDelta.textContent = 'first run, no baseline yet';
    el.statDelta.className = 'stat-sub';
  }

  el.resultList.innerHTML = '';
  run.results.forEach(r => {
    const div = document.createElement('div');
    div.className = 'result ' + r.status;
    const isRegress = prevByCase[r.caseId] === 'pass' && r.status !== 'pass';
    const verdicts = (r.verdicts || []).map(v =>
      `<span class="verdict ${v.pass ? 'ok' : 'bad'}">${v.pass ? '✓' : '✗'} ${escapeHtml(v.detail)}</span>`).join('');
    div.innerHTML = `
      <div class="result-head">
        <span class="pill ${r.status}">${r.status.toUpperCase()}</span>
        ${isRegress ? '<span class="pill regress">REGRESSION</span>' : ''}
        <span class="result-name">${escapeHtml(r.name)}</span>
        <span class="result-meta">${r.latency ? r.latency + ' ms' : ''}</span>
      </div>
      ${r.status === 'error'
        ? `<div class="result-output">⚠ ${escapeHtml(r.error || 'Unknown error')}</div>`
        : `<div class="result-output">${escapeHtml(r.output)}</div>
           <div class="grader-verdicts">${verdicts}</div>`}`;
    el.resultList.appendChild(div);
  });
}

/* ---------------- History drawer ---------------- */
function renderHistory() {
  const h = loadHistory();
  el.historyList.innerHTML = h.length ? h.map(r => `
    <div class="history-item">
      <div class="h-top"><strong>${r.passRate}%</strong><span>${new Date(r.ts).toLocaleString()}</span></div>
      <div class="h-sub">${r.passed}/${r.total} passed · ${r.mode === 'demo' ? 'Demo model' : 'API'}</div>
    </div>`).join('')
    : '<p class="note">No runs yet. History is stored locally in your browser.</p>';
}

/* ---------------- Import / Export ---------------- */
function download(filename, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportJson() {
  download('evalkit-testset.json', JSON.stringify({ cases: state.cases }, null, 2), 'application/json');
  toast('Test set exported.');
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const arr = Array.isArray(data) ? data : data.cases;
      if (!Array.isArray(arr)) throw new Error('Expected an array of cases.');
      state.cases = arr.map(c => ({
        id: uid(),
        name: String(c.name || 'Imported case'),
        vars: (c.vars && typeof c.vars === 'object') ? c.vars : {},
        graders: Array.isArray(c.graders) ? c.graders.map(g => ({
          type: GRADER_TYPES.some(t => t.id === g.type) ? g.type : 'contains',
          value: String(g.value || ''),
        })) : [],
      }));
      saveState(); renderCases();
      toast(`Imported ${state.cases.length} cases.`);
    } catch (e) {
      toast('Import failed: ' + e.message);
    }
  };
  reader.readAsText(file);
}

function exportMarkdown() {
  if (!lastRun) { toast('Run the evals first, then export the report.'); return; }
  const lines = [
    '# EvalKit Report',
    '',
    `- Date: ${new Date(lastRun.ts).toLocaleString()}`,
    `- Mode: ${lastRun.mode === 'demo' ? 'Demo model' : 'API (' + state.apiModel + ')'}`,
    `- Pass rate: **${lastRun.passRate}%** (${lastRun.passed}/${lastRun.total})`,
    '',
    '## Prompt',
    '',
    'System: ' + (el.systemPrompt.value || '(none)'),
    '',
    '```',
    el.promptTemplate.value,
    '```',
    '',
    '## Cases',
    '',
  ];
  lastRun.results.forEach((r, i) => {
    lines.push(`### ${i + 1}. ${r.name} — ${r.status.toUpperCase()}${r.latency ? ' (' + r.latency + ' ms)' : ''}`);
    lines.push('');
    if (r.status === 'error') {
      lines.push('Error: ' + (r.error || 'unknown'));
    } else {
      lines.push('Output:');
      lines.push('');
      lines.push('> ' + r.output.replace(/\n/g, '\n> '));
      lines.push('');
      r.verdicts.forEach(v => lines.push(`- ${v.pass ? '✅' : '❌'} ${v.type}: ${v.detail}`));
    }
    lines.push('');
  });
  download('evalkit-report.md', lines.join('\n'), 'text/markdown');
  toast('Report exported.');
}

/* ---------------- Wiring ---------------- */
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll('.seg-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === mode));
  el.demoNote.classList.toggle('hidden', mode !== 'demo');
  el.apiForm.classList.toggle('hidden', mode !== 'api');
  saveState();
}

document.querySelectorAll('.seg-btn').forEach(b =>
  b.addEventListener('click', () => setMode(b.dataset.mode)));

let varSetCache = '';
function onTemplateInput() {
  renderVarChips();
  const vars = detectVariables().slice().sort().join(',');
  if (vars !== varSetCache) { varSetCache = vars; renderCases(); }
  saveState();
}
el.systemPrompt.addEventListener('input', onTemplateInput);
el.promptTemplate.addEventListener('input', onTemplateInput);

el.apiBase.addEventListener('input', e => { state.apiBase = e.target.value; saveState(); });
el.apiModel.addEventListener('input', e => { state.apiModel = e.target.value; saveState(); });

document.getElementById('btnAddCase').addEventListener('click', () => {
  const vars = {};
  detectVariables().forEach(v => { vars[v] = ''; });
  state.cases.push({ id: uid(), name: 'New case', vars, graders: [{ type: 'contains', value: '' }] });
  saveState(); renderCases();
});
document.getElementById('btnImport').addEventListener('click', () => el.fileImport.click());
el.fileImport.addEventListener('change', e => { if (e.target.files[0]) importJson(e.target.files[0]); e.target.value = ''; });
document.getElementById('btnExportJson').addEventListener('click', exportJson);
document.getElementById('btnExportMd').addEventListener('click', exportMarkdown);
el.btnRun.addEventListener('click', runEvals);
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runEvals(); }
});

document.getElementById('btnHistory').addEventListener('click', () => {
  renderHistory(); el.historyDrawer.classList.remove('hidden');
});
document.getElementById('btnCloseHistory').addEventListener('click', () =>
  el.historyDrawer.classList.add('hidden'));
el.historyDrawer.addEventListener('click', e => {
  if (e.target === el.historyDrawer) el.historyDrawer.classList.add('hidden');
});
document.getElementById('btnClearHistory').addEventListener('click', () => {
  saveHistory([]); renderHistory(); toast('History cleared.');
});

/* ---------------- Init ---------------- */
(function init() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(LS_STATE) || 'null'); } catch (e) { return null; } })();
  if (saved && saved.systemPrompt !== undefined) el.systemPrompt.value = saved.systemPrompt;
  if (saved && saved.promptTemplate !== undefined) el.promptTemplate.value = saved.promptTemplate;
  el.apiBase.value = state.apiBase || 'https://api.openai.com/v1';
  el.apiModel.value = state.apiModel || 'gpt-4o-mini';
  setMode(state.mode || 'demo');
  renderVarChips();
  varSetCache = detectVariables().slice().sort().join(',');
  renderCases();
})();
