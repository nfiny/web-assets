#!/usr/bin/env node
// Verifies every file listed in index.json. No dependencies: node images/integrations/check.mjs
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const errors = [];
const warnings = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

const CATEGORIES = ['Planning', 'CRM', 'ERP and finance', 'HR and payroll', 'Data platforms',
  'Storage and files', 'BI', 'Commerce and payments', 'Work tools'];
const KB = 1024;
const WARN_BYTES = 20 * KB;
const MAX_BYTES = 40 * KB;

// Returns the list of start tags; throws if the tags do not nest.
function parse(svg) {
  const tags = [];
  const stack = [];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|<|[^<]+/g;
  let m;
  while ((m = token.exec(svg))) {
    const [all, close, open, attrText, selfClosing] = m;
    if (all === '<' || all === '<!') throw new Error(`malformed markup at character ${m.index}`);
    if (close) {
      if (stack.pop() !== close) throw new Error(`unbalanced </${close}>`);
    } else if (open) {
      if (!stack.length && tags.length) throw new Error('more than one root element');
      const attrs = {};
      for (const a of attrText.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
      tags.push({ name: open, attrs });
      if (!selfClosing) stack.push(open);
    }
  }
  if (stack.length) throw new Error(`unclosed <${stack.at(-1)}>`);
  return tags;
}

function checkSvg(file, svg, slug, kind) {
  let tags;
  try { tags = parse(svg); } catch (e) { return fail(file, e.message); }
  const top = tags[0];
  if (!top || top.name !== 'svg') return fail(file, 'root element is not <svg>');
  if (top.attrs.xmlns !== 'http://www.w3.org/2000/svg') fail(file, 'missing SVG xmlns');
  const vb = (top.attrs.viewBox || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(Number.isNaN) || vb[2] <= 0 || vb[3] <= 0) fail(file, 'missing or bad viewBox');
  else if (kind === 'icon' && Math.abs(vb[2] - vb[3]) > 0.01) fail(file, `icon viewBox is not square (${vb[2]} x ${vb[3]})`);

  if (/<!DOCTYPE|<!ENTITY/i.test(svg)) fail(file, 'DOCTYPE or ENTITY');
  if (/@import/i.test(svg)) fail(file, '@import');
  if (/data:/i.test(svg)) fail(file, 'data: URI (embedded content)');
  if (/sodipodi|inkscape|rdf:|<metadata/i.test(svg)) fail(file, 'editor or tracking metadata');
  for (const m of svg.matchAll(/url\(\s*["']?([^"')]*)/g)) if (!m[1].startsWith('#')) fail(file, `external url(${m[1]})`);

  const banned = ['script', 'foreignobject', 'image', 'iframe', 'a', 'audio', 'video', 'animate', 'set', 'metadata'];
  const ids = new Set();
  for (const { name, attrs } of tags) {
    if (banned.includes(name.toLowerCase())) fail(file, `<${name}> is not allowed`);
    for (const [key, value] of Object.entries(attrs)) {
      if (/^on/i.test(key)) fail(file, `event handler ${key}`);
      if (/(^|:)href$/i.test(key) && !value.startsWith('#')) fail(file, `external reference ${key}="${value.slice(0, 60)}"`);
      if (!/^xmlns/.test(key) && /(https?:)?\/\//i.test(value)) fail(file, `URL in ${key}`);
      if (key === 'id') {
        if (!value.startsWith(`${slug}-`)) fail(file, `id "${value}" is not prefixed with "${slug}-"`);
        if (ids.has(value)) fail(file, `duplicate id "${value}"`);
        ids.add(value);
      }
      if (key === 'class') for (const c of value.split(/\s+/).filter(Boolean)) {
        if (!c.startsWith(`${slug}-`)) fail(file, `class "${c}" is not prefixed with "${slug}-"`);
      }
    }
  }
  for (const m of svg.matchAll(/(?:url\(\s*["']?|href=["'])#([^"')]+)/g)) {
    if (!ids.has(m[1])) fail(file, `reference to missing id "${m[1]}"`);
  }
  // a <style> block applies to the whole page once inlined, so it may only target prefixed classes or ids
  for (const block of svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
    for (const rule of block[1].matchAll(/([^{}]+)\{/g)) {
      for (const sel of rule[1].split(',').map((s) => s.trim())) {
        if (!sel.startsWith(`.${slug}-`) && !sel.startsWith(`#${slug}-`)) fail(file, `unscoped style selector "${sel}"`);
      }
    }
  }
}

function checkPng(file, buf, kind) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return fail(file, 'not a PNG');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (kind === 'icon' && (width !== height || width < 96)) fail(file, `icon PNG must be square and at least 96px (${width} x ${height})`);
  if (kind === 'logo' && height < 56) fail(file, `logo PNG must be at least 56px high for 2x (${height})`);
  for (let at = 8; at + 8 <= buf.length; at += 12 + buf.readUInt32BE(at)) {
    const type = buf.toString('latin1', at + 4, at + 8);
    if (['tEXt', 'zTXt', 'iTXt', 'eXIf'].includes(type)) fail(file, `metadata chunk ${type}`);
  }
}

const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
const slugs = new Set();
const aliasOwner = new Map();
const listed = new Set();

for (const entry of index) {
  const at = entry.slug || entry.name || '(unnamed)';
  for (const key of ['slug', 'name', 'category', 'aliases', 'icon', 'logo', 'source', 'sourceUrl', 'licenceNote']) {
    if (entry[key] === undefined || (entry[key] === '' && key !== 'sourceUrl')) fail(at, `missing ${key}`);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug)) fail(at, 'slug must be kebab-case');
  if (slugs.has(entry.slug)) fail(at, 'duplicate slug');
  slugs.add(entry.slug);
  if (!CATEGORIES.includes(entry.category)) fail(at, `unknown category "${entry.category}"`);
  // only glyphs drawn for this repo have no source URL
  if (entry.sourceUrl ? !entry.sourceUrl.startsWith('https://') : entry.source !== 'Drawn for this repo') fail(at, 'sourceUrl must be https');
  if (!Array.isArray(entry.aliases) || !entry.aliases.length) fail(at, 'aliases must be a non-empty array');
  else for (const alias of entry.aliases) {
    if (alias !== alias.toLowerCase() || alias !== alias.trim()) fail(at, `alias "${alias}" must be lower-case and trimmed`);
    if (alias.length <= 4 && !entry.matchWholeWord) fail(at, `short alias "${alias}" needs matchWholeWord`);
    if (aliasOwner.has(alias)) fail(at, `alias "${alias}" also belongs to ${aliasOwner.get(alias)}`);
    aliasOwner.set(alias, at);
  }
  for (const kind of ['icon', 'logo']) {
    const rel = entry[kind];
    if (typeof rel !== 'string' || !new RegExp(`^${entry.slug}/${kind}\\.(svg|png)$`).test(rel)) {
      fail(at, `${kind} must be ${entry.slug}/${kind}.svg or .png`);
      continue;
    }
    const path = join(root, rel);
    if (!existsSync(path)) { fail(rel, 'file is missing'); continue; }
    listed.add(rel);
    const buf = readFileSync(path);
    if (buf.length > MAX_BYTES) fail(rel, `${(buf.length / KB).toFixed(1)} KB is over ${MAX_BYTES / KB} KB`);
    else if (buf.length > WARN_BYTES) warnings.push(`${rel}: ${(buf.length / KB).toFixed(1)} KB (aim for under ${WARN_BYTES / KB} KB)`);
    if (rel.endsWith('.svg')) checkSvg(rel, buf.toString('utf8'), entry.slug, kind);
    else checkPng(rel, buf, kind);
  }
}

for (const name of readdirSync(root)) {
  if (!statSync(join(root, name)).isDirectory()) continue;
  for (const file of readdirSync(join(root, name))) {
    if (!listed.has(`${name}/${file}`)) fail(`${name}/${file}`, 'not listed in index.json');
  }
}

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`FAIL  ${e}`);
console.log(`${index.length} systems, ${listed.size} files, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
