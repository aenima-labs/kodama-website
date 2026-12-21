#!/usr/bin/env node
// Rebuilds the diagrams in how-it-works/ from the JSON files next to this script.
// Needs git, Node 20+ and Chrome. See README.md in this folder.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ARCHIFY_REPO = 'https://github.com/tt-a1i/archify.git';
const ARCHIFY_COMMIT = '50e924bcff4a9c89feb831b3ba94539e9cd84f72'; // v3.4.0
const SITE = 'https://kodama.house/how-it-works';
const PARALLEL = 4; // each page starts its own Chrome

const src = dirname(fileURLToPath(import.meta.url));
const out = dirname(src);
const env = { ...process.env, ARCHIFY_UPDATE_CHECK_DISABLED: '1', ARCHIFY_UPDATE_NOTICE_DISABLED: '1' };

function archify() {
	const dir = process.env.ARCHIFY_DIR ?? join(homedir(), '.cache', 'kodama-archify', ARCHIFY_COMMIT);
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
		const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'inherit' });
		git('init', '-q');
		git('fetch', '-q', '--depth', '1', ARCHIFY_REPO, ARCHIFY_COMMIT);
		git('checkout', '-q', 'FETCH_HEAD');
	}
	const head = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	if (head !== ARCHIFY_COMMIT) throw new Error(`${dir} is at ${head}, expected ${ARCHIFY_COMMIT}`);
	return join(dir, 'archify', 'bin', 'archify.mjs');
}

function chrome() {
	const found = [
		process.env.CHROME,
		'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
		'/usr/bin/google-chrome',
		'/usr/bin/chromium',
	].find((path) => path && existsSync(path));
	if (!found) throw new Error('Chrome not found. Set CHROME to its path.');
	return found;
}

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

// archify writes a generic head and stamps each preset with its own name.
// Give the page its site metadata, and the stamps something true to say.
function brand(html, page, index, total) {
	const title = `${page.title} — How Kodama is built`;
	const head = [
		`<title>${escape(title)}</title>`,
		`<meta name="description" content="${escape(page.description)}">`,
		`<link rel="canonical" href="${SITE}/${page.name}.html">`,
		'<link rel="icon" type="image/png" sizes="32x32" href="../assets/favicon.png">',
		'<meta property="og:site_name" content="Kodama">',
		'<meta property="og:type" content="article">',
		`<meta property="og:title" content="${escape(title)}">`,
		`<meta property="og:description" content="${escape(page.description)}">`,
		`<meta property="og:url" content="${SITE}/${page.name}.html">`,
		`<meta property="og:image" content="${SITE}/previews/${page.name}.webp">`,
		'<meta name="twitter:card" content="summary_large_image">',
	].join('\n  ');
	const replace = (text, from, to) => {
		if (!text.includes(from)) throw new Error(`${page.name}: "${from}" not found; has archify changed?`);
		return text.replaceAll(from, to);
	};
	const titleTag = html.match(/<title>[^<]*<\/title>/)?.[0];
	if (!titleTag) throw new Error(`${page.name}: no <title>`);
	let result = html.replace(titleTag, () => head);
	result = replace(result, 'EDITORIAL / FIELD NOTE', 'HOW KODAMA IS BUILT');
	result = replace(result, 'ARCHIFY / PLATE 04', `DIAGRAM ${index + 1} OF ${total}`);
	return result;
}

const pages = JSON.parse(readFileSync(join(src, 'pages.json'), 'utf8'));
const only = process.argv.slice(2);
const cli = archify();
const browser = chrome();
const work = mkdtempSync(join(tmpdir(), 'kodama-diagrams-'));
mkdirSync(join(out, 'previews'), { recursive: true });

const run = promisify(execFile);

async function build(page, index) {
	// archify needs an output directory of its own for each page built at the same time.
	const built = join(work, page.name, `${page.name}.html`);
	mkdirSync(dirname(built));
	try {
		await run(process.execPath, [cli, 'finalize', page.type, join(src, `${page.name}.json`), built, '--quality', 'showcase', '--json'], { env });
	} catch (error) {
		throw new Error(`${page.name} failed archify's checks:\n${error.stdout}${error.stderr}`);
	}
	const target = join(out, `${page.name}.html`);
	writeFileSync(target, brand(readFileSync(built, 'utf8'), page, index, pages.length));
	await run(browser, [
		'--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${join(work, page.name, 'chrome')}`,
		'--window-size=1400,1000', '--virtual-time-budget=4000',
		`--screenshot=${join(out, 'previews', `${page.name}.webp`)}`, `file://${target}?theme=dark&embed=1`,
	]);
	console.log(`built ${page.name}.html`);
}

try {
	const queue = pages.map((page, index) => [page, index]).filter(([page]) => !only.length || only.includes(page.name));
	await Promise.all(Array.from({ length: PARALLEL }, async () => {
		for (let next = queue.shift(); next; next = queue.shift()) await build(...next);
	}));
} finally {
	rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
