// Tiny assertion helper for the scan and static tests: prints ok/FAIL, exits 1 on any failure.
export function makeChecker() {
  let pass = 0, fail = 0;
  const check = (name, ok, extra = '') => {
    if (ok) { pass++; console.log(`ok    ${name}`); } else { fail++; console.log(`FAIL  ${name} ${extra}`); }
  };
  check.done = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
  return check;
}
