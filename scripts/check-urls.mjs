#!/usr/bin/env node
// Checks a running site against the URL rules. GET only, so safe on any server.
//
//   npm run check:urls                                    local stack (:8000)
//   npm run check:urls -- http://localhost:5173           Vite
//   npm run check:urls -- https://dev.ridescoredc.com     staging
//   npm run check:urls -- --pages-only URL                skip the API and Martin
//   npm run check:urls -- --strict URL                    warnings fail too (CI)
//
// Rules: a page lives at its folder with a slash, and the bare folder redirects
// there; redirects stay on the same origin; unknown addresses 404; API routes
// have no trailing-slash variant.

const CHECKS = [
  // Pages, answered by nginx alone.
  { path: '/', status: 200 },
  { path: '/survey/', status: 200 },
  { path: '/survey', redirect: '/survey/' },
  { path: '/survey?lang=es', redirect: '/survey/?lang=es' },
  { path: '/nope', status: 404 },
  { path: '/survey/nope', status: 404 },
  { path: '/tiles', redirect: '/tiles/' },
  { path: '/api', redirect: '/api/' },
  // Paths are case-sensitive on the servers; Windows and macOS disks are not.
  { path: '/SURVEY/', status: 404, warnOnly: true },

  // Services: need the API and Martin running.
  { path: '/tiles/catalog', status: 200, service: true },
  { path: '/health', status: 200, service: true },
  { path: '/health/', status: 404, service: true },
  { path: '/api/submissions', status: 405, service: true },
  { path: '/api/submissions/', status: 404, service: true },
];

const args = process.argv.slice(2);
const pagesOnly = args.includes('--pages-only');
const strict = args.includes('--strict');
const base = new URL(args.find((a) => !a.startsWith('--')) ?? 'http://localhost:8000');

async function check({ path, status, redirect }) {
  const url = new URL(path, base);
  let response;
  try {
    response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  } catch (error) {
    return `no answer: ${error.cause?.code ?? error.message}`;
  }
  const got = response.status;
  const location = response.headers.get('location');

  if (redirect) {
    // nginx sends 301, Vite 302.
    if (got !== 301 && got !== 302) return `expected a redirect to ${redirect}, got ${got}`;
    const target = new URL(location, url);
    const wanted = new URL(redirect, base);
    if (target.href !== wanted.href) {
      return `redirected to ${target.href}, expected ${wanted.href}`;
    }
    return null;
  }

  if (got !== status) {
    return `expected ${status}, got ${got}${location ? ` (to ${location})` : ''}`;
  }
  return null;
}

console.log(`\n  checking ${base.origin}${pagesOnly ? ', pages only' : ''}\n`);

let failures = 0;
let warnings = 0;
for (const c of CHECKS) {
  if (pagesOnly && c.service) continue;
  const problem = await check(c);
  const warnOnly = c.warnOnly && !strict;
  const mark = !problem ? 'ok  ' : warnOnly ? 'warn' : 'FAIL';
  if (problem && warnOnly) warnings++;
  else if (problem) failures++;
  console.log(`  ${mark}  ${c.path.padEnd(20)} ${problem ?? ''}`);
}

console.log(
  `\n  ${failures ? `${failures} failed` : 'all passed'}` +
    `${warnings ? `, ${warnings} warning${warnings > 1 ? 's' : ''}` : ''}\n`
);
process.exit(failures ? 1 : 0);
