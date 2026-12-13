// Stamps a "Last updated" line under the <h1> of every wiki article.
// A page whose content differs from the last commit gets today's date;
// an unchanged page keeps its stamp (or, if it has none, its last commit date).
// Usage: node scripts/stamp-updated.mjs   (also run by `npm run build`)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const SKIP = new Set(['404.html']);
const STAMP_RE = /\n?<p class="updated"[^>]*>.*?<\/p>/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const git = (...args) => {
    try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch { return null; }
};
const strip = (html) => html.replace(STAMP_RE, '');
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const human = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

const files = git('ls-files', '--cached', '--others', '--exclude-standard', '*.html')
    .split('\n').filter((f) => f && !SKIP.has(f));

let changed = 0;
for (const path of files) {
    const html = readFileSync(path, 'utf8');
    if (!html.includes('class="article"')) continue;
    const h1 = html.match(/<h1>.*?<\/h1>/);
    if (!h1) continue;

    const committed = git('show', `HEAD:${path}`);
    let date;
    if (committed === null || strip(committed) !== strip(html)) {
        date = today;
    } else {
        date = html.match(/<p class="updated"[^>]*>[^<]*<time datetime="([\d-]+)"/)?.[1]
            ?? git('log', '-1', '--format=%as', '--', path)?.trim()
            ?? today;
    }

    const stamp = `<p class="updated" data-pagefind-ignore>Last updated: <time datetime="${date}">${human(date)}</time></p>`;
    const base = strip(html);
    const next = base.replace(h1[0], `${h1[0]}\n${stamp}`);
    if (next !== html) { writeFileSync(path, next); changed++; }
}
console.log(`stamp-updated: ${changed} page(s) restamped`);
