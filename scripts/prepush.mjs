// The gate before anything is pushed. Any failing step stops the push.
//   1. strict scan of the working tree and the whole history (public data, secrets)
//   2. clean install, typecheck, rebuild, and fail if the committed dist/ is not what the sources build
//   3. the static invariants (CSP, no external references), the unit tests, the scanner's own test
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (label, cmd, args, opts = {}) => {
  console.log(`\n== ${label}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8' });
  if (r.status !== 0) { console.error(`prepush: "${label}" failed (exit ${r.status}); not pushing.`); process.exit(1); }
  return r.stdout;
};

run('scan (strict): tree and history', 'node', ['scripts/scan.mjs', '--strict', '--tree', '--history']);
run('clean install from the lockfile', 'npm', ['ci']);
run('typecheck and build', 'npm', ['run', 'build']);
const drift = run('built output matches what is committed', 'git', ['status', '--porcelain', '--', 'dist'], { capture: true });
if (drift.trim()) { console.error(`prepush: dist/ differs from a fresh build:\n${drift}Commit it first.`); process.exit(1); }
run('static invariants', 'node', ['test/static.test.mjs']);
run('pairing-code tests', 'node', ['test/signal.test.mjs']);
run('scanner self-test', 'node', ['test/scan.test.mjs']);
run('npm audit', 'npm', ['audit', '--audit-level=low']);
console.log('\nprepush: all gates passed');
