// Checks that dist/ is a folder the Tizen CLI can package as-is. Runs after `vite build`
// (see `npm run build`) so CI fails if the build stops producing a loadable TV app.
// Static checks only: whether the app actually runs is verified on the TV.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
/** Samsung Product API loader, resolved by the TV web runtime (see app/index.html). */
const PLATFORM_SCRIPT = '$WEBAPIS/webapis/webapis.js';
const dist = join(root, 'dist');
const errors = [];

function fail(message) {
  errors.push(message);
}

function read(path) {
  return readFileSync(path, 'utf8');
}

/** Markup without <!-- comments -->, so explanatory text is not mistaken for tags. */
function readMarkup(path) {
  return read(path).replace(/<!--[\s\S]*?-->/g, '');
}

/** Attribute value from a single tag string, or null. */
function attr(tag, name) {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(tag);
  return match ? match[2] : null;
}

/** Local reference must be relative and stay inside dist/. */
function checkLocalUrl(url, where) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) {
    fail(`${where}: external or absolute URL "${url}" (the app must work offline)`);
    return;
  }
  if (url.startsWith('/')) {
    fail(`${where}: root-relative URL "${url}" (use relative paths)`);
    return;
  }
  const target = resolve(dist, url.split(/[?#]/)[0]);
  if (relative(dist, target).startsWith('..')) {
    fail(`${where}: "${url}" points outside dist/`);
  } else if (!existsSync(target)) {
    fail(`${where}: "${url}" does not exist in dist/`);
  }
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

if (!existsSync(dist)) {
  console.error('verify-dist: dist/ not found. Run `npm run build`.');
  process.exit(1);
}

// --- config.xml -----------------------------------------------------------
let iconPath = null;
const configPath = join(dist, 'config.xml');
if (!existsSync(configPath)) {
  fail('config.xml missing from dist/');
} else {
  const config = readMarkup(configPath);
  const widget = /<widget\b[^>]*>/.exec(config)?.[0] ?? '';
  const application = /<tizen:application\b[^>]*>/.exec(config)?.[0] ?? '';
  const pkg = JSON.parse(read(join(root, 'package.json')));

  if (attr(widget, 'version') !== pkg.version) {
    fail(`config.xml version "${String(attr(widget, 'version'))}" differs from package.json "${pkg.version}"`);
  }
  const packageId = attr(application, 'package');
  const appId = attr(application, 'id');
  if (!packageId || !/^[0-9A-Za-z]{10}$/.test(packageId)) {
    fail(`config.xml package ID "${String(packageId)}" must be 10 alphanumeric characters`);
  }
  if (!appId || !packageId || !new RegExp(`^${packageId}\\.[0-9A-Za-z]{1,52}$`).test(appId)) {
    fail(`config.xml application ID "${String(appId)}" must be "<package>.<alphanumeric name>"`);
  }
  if (!/^\d+\.\d+$/.test(attr(application, 'required_version') ?? '')) {
    fail('config.xml required_version must use the x.y format');
  }
  for (const [element, name] of [['content', 'src'], ['icon', 'src']]) {
    const tag = new RegExp(`<${element}\\b[^>]*>`).exec(config)?.[0];
    const url = tag ? attr(tag, name) : null;
    if (url === null) fail(`config.xml has no <${element} ${name}="...">`);
    else checkLocalUrl(url, `config.xml <${element}>`);
    if (element === 'icon' && url !== null) iconPath = resolve(dist, url);
  }
  if (/<access\b/.test(config) || /privilege\/internet"/.test(config)) {
    fail('config.xml grants network access; the app is offline by design (AGENTS.md)');
  }
}

// --- icon -----------------------------------------------------------------
if (iconPath !== null && existsSync(iconPath)) {
  const signature = readFileSync(iconPath).subarray(0, 8);
  if (!signature.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    fail(`${relative(dist, iconPath)} is not a PNG file`);
  }
}

// --- index.html -----------------------------------------------------------
const htmlPath = join(dist, 'index.html');
if (!existsSync(htmlPath)) {
  fail('index.html missing from dist/');
} else {
  const html = readMarkup(htmlPath);
  const scripts = html.match(/<script\b[^>]*>/gi) ?? [];
  // Samsung's Product API is served by the TV itself from $WEBAPIS (not the network), so it is
  // the one script allowed besides the bundle. It has to run before the bundle that uses it.
  const isPlatformScript = (tag) => attr(tag, 'src') === PLATFORM_SCRIPT;
  const appScripts = scripts.filter((tag) => !isPlatformScript(tag));
  const platformIndex = scripts.findIndex(isPlatformScript);
  if (appScripts.length !== 1) {
    fail(`index.html must load exactly one app script, found ${String(appScripts.length)}`);
  }
  if (scripts.filter(isPlatformScript).length > 1) fail(`index.html loads ${PLATFORM_SCRIPT} more than once`);
  if (platformIndex !== -1 && appScripts.length > 0 && platformIndex > scripts.indexOf(appScripts[0])) {
    fail(`index.html: ${PLATFORM_SCRIPT} must come before the app bundle`);
  }
  for (const tag of scripts) {
    if (/\stype\s*=\s*(["'])module\1/i.test(tag)) fail(`index.html: module script left in build: ${tag}`);
    const src = attr(tag, 'src');
    if (src === null) {
      fail(`index.html: inline script found: ${tag}`);
      continue;
    }
    if (src === PLATFORM_SCRIPT) continue;
    // A classic script in <head> must be deferred to run after the DOM is parsed.
    if (!/\sdefer(\s|>|=)/i.test(tag)) fail(`index.html: script is not deferred: ${tag}`);
    checkLocalUrl(src, 'index.html <script>');
  }
  if (/\scrossorigin\b/i.test(html)) fail('index.html: crossorigin attribute left in build');
  if (/rel\s*=\s*(["'])modulepreload\1/i.test(html)) fail('index.html: modulepreload link left in build');

  const stylesheets = (html.match(/<link\b[^>]*>/gi) ?? []).filter((tag) =>
    /rel\s*=\s*(["'])stylesheet\1/i.test(tag),
  );
  if (stylesheets.length === 0) fail('index.html: no stylesheet link (CSS was not emitted)');
  for (const tag of stylesheets) checkLocalUrl(attr(tag, 'href') ?? '', 'index.html <link>');
}

// --- JavaScript and CSS ---------------------------------------------------
const files = listFiles(dist);
const jsFiles = files.filter((path) => path.endsWith('.js'));
if (jsFiles.length !== 1) {
  fail(`dist/ must contain exactly one JS bundle, found ${String(jsFiles.length)}`);
}
for (const path of jsFiles) {
  const code = read(path);
  const name = relative(dist, path);
  // Rough ESM detection: a classic script cannot contain static import/export statements.
  if (/^\s*(import|export)\s*[{*\w]/m.test(code) || /\bimport\.meta\b/.test(code)) {
    fail(`${name}: contains ES module syntax; expected a classic IIFE bundle`);
  }
  if (/\bimport\s*\(/.test(code)) fail(`${name}: contains a dynamic import()`);
}
for (const path of files.filter((p) => p.endsWith('.css'))) {
  for (const match of read(path).matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) {
    const url = match[2];
    if (!url.startsWith('data:')) checkLocalUrl(url, relative(dist, path));
  }
}
if (files.some((path) => path.endsWith('.map'))) fail('dist/ contains source maps');

// --- report ---------------------------------------------------------------
if (errors.length > 0) {
  console.error(`verify-dist: ${String(errors.length)} problem(s) in dist/:`);
  for (const message of errors) console.error(`  - ${message}`);
  process.exit(1);
}
console.log(`verify-dist: OK (${files.map((p) => relative(dist, p)).sort().join(', ')})`);
