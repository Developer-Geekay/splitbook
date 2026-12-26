// Runs every test file in turn and names the ones that fail. A failed file is run once more: passing then means it is intermittent.
// On GitHub each problem is also an annotation on the run, which can be read without signing in to see the log.
//   node tests/run.js            all of them
//   node tests/run.js ui sheets  only these
const { spawn } = require('child_process');
const path = require('path');

const ALL = ['e2e', 'scenarios', 'features', 'personal', 'ui', 'insights', 'receipts', 'shell', 'voice', 'setup', 'dashboard', 'notify', 'update', 'regression', 'layout', 'accounts', 'owing', 'subs', 'insurance', 'assets', 'dates', 'desktop', 'people', 'more', 'invest', 'filter', 'statements', 'notifpage', 'matchlink', 'backup', 'homecards', 'liabilities', 'emi', 'categories', 'sheets', 'lending', 'guide', 'datepicker', 'storage', 'share', 'budget', 'loanlist', 'personpick', 'closing', 'vehicle', 'formfields'];

const run = name => new Promise(resolve => {
  let out = '';
  const p = spawn(process.execPath, [path.join(__dirname, name + '.test.js')], { timeout: 6 * 60e3 });
  for (const s of [p.stdout, p.stderr]) s.on('data', d => { out += d; process.stdout.write(d); });
  p.on('close', (code, signal) => resolve({ ok: code === 0, out: out + (signal ? '\nstopped after 6 minutes' : '') }));
});

/* The lines that say what went wrong, or else the last ones printed. */
const reason = out => {
  const lines = out.replace(/\x1b\[[\d;]*m/g, '').split('\n').map(l => l.trimEnd()).filter(Boolean);
  const bad = lines.filter(l => /✗|Error|FAIL|expected|waiting for|\.test\.js:\d+|stopped after/.test(l));
  return (bad.length ? bad.slice(0, 14) : lines.slice(-14)).join('\n').slice(0, 1500);
};
const note = (level, title, text) => { if (process.env.GITHUB_ACTIONS) console.log(`::${level} title=${title}::${text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`); };

(async () => {
  const names = process.argv.length > 2 ? process.argv.slice(2) : ALL, failed = [], flaky = [];
  for (const name of names) {
    console.log(`\n═══ ${name} ═══`);
    const first = await run(name); if (first.ok) continue;
    console.log(`\n═══ ${name}: again ═══`);
    const second = await run(name);
    if (second.ok) { flaky.push(name); note('warning', `${name} is intermittent`, reason(first.out)); }
    else { failed.push(name); note('error', `${name} failed`, reason(second.out)); }
  }
  console.log(`\n${names.length} test files, ${failed.length} failed, ${flaky.length} passed only on the second try`);
  if (flaky.length) console.log('Intermittent: ' + flaky.join(', '));
  if (failed.length) console.log('Failed: ' + failed.join(', '));
  process.exit(failed.length ? 1 : 0);
})();
