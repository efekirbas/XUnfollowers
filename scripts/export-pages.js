#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const DOCS = path.join(ROOT, 'docs');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');

function rmrf(p) {
  if (!fs.existsSync(p)) return;
  for (const entry of fs.readdirSync(p)) {
    const cur = path.join(p, entry);
    const stat = fs.lstatSync(cur);
    if (stat.isDirectory()) {
      rmrf(cur);
    } else {
      fs.unlinkSync(cur);
    }
  }
  fs.rmdirSync(p);
}

function copyDir(src, dest, skipNames = new Set()) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    if (skipNames.has(entry)) continue;
    const s = path.join(src, entry);
    const d = path.join(dest, entry);
    const stat = fs.lstatSync(s);
    if (stat.isDirectory()) {
      copyDir(s, d, skipNames);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

(function main() {
  if (fs.existsSync(DOCS)) {
    rmrf(DOCS);
  }
  fs.mkdirSync(DOCS, { recursive: true });

  // Copy public -> docs/ and dist -> docs/dist/ + public/dist/ (gitignored)
  copyDir(PUBLIC_DIR, DOCS, new Set(['dist']));
  copyDir(DIST_DIR, path.join(DOCS, 'dist'));
  copyDir(DIST_DIR, path.join(PUBLIC_DIR, 'dist'));
  fs.writeFileSync(path.join(DOCS, '.nojekyll'), '', 'utf8');

  const docsIndexPath = path.join(DOCS, 'index.html');
  if (fs.existsSync(docsIndexPath)) {
    const html = fs.readFileSync(docsIndexPath, 'utf8');
    const updated = html.replace(/\.\.?\/dist\/dist\.js/g, 'dist/dist.js');
    fs.writeFileSync(docsIndexPath, updated, 'utf8');
  }

  // Also mirror static landing assets to repository root so GitHub Pages works
  // even when configured as "Deploy from a branch -> main / (root)".
  copyDir(PUBLIC_DIR, ROOT, new Set(['dist']));
  fs.writeFileSync(path.join(ROOT, '.nojekyll'), '', 'utf8');
  const rootIndexPath = path.join(ROOT, 'index.html');
  if (fs.existsSync(rootIndexPath)) {
    const html = fs.readFileSync(rootIndexPath, 'utf8');
    const updated = html.replace(
      /const bundlePath = "[^"]*dist\/dist\.js";/,
      'const bundlePath = "docs/dist/dist.js";',
    );
    fs.writeFileSync(rootIndexPath, updated, 'utf8');
  }

  console.log('Exported GitHub Pages site to', DOCS, 'and repository root');
})();
