// Decides which asset-file "conflicts" are worth showing.
//
// Two mods shipping the same relative path is only a real conflict when the game
// actually loads that file and the copies differ. This module filters out:
//   - documentation / source files the game never loads (credits.txt, license.pdf, .psd…)
//   - paths the user chose to ignore (Settings → Files to ignore)
//   - byte-identical copies (it does not matter which mod "wins")

const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

// Files Kenshi never loads from a mod folder: docs, source art, archives, OS clutter.
const DOCUMENTATION_EXTENSIONS = new Set([
  '.txt', '.md', '.pdf', '.rtf', '.doc', '.docx', '.odt', '.html', '.htm', '.url', '.lnk',
  '.psd', '.xcf', '.kra', '.blend', '.blend1', '.max', '.zip', '.rar', '.7z', '.bak', '.log',
]);
const DOCUMENTATION_NAMES = new Set(['thumbs.db', 'desktop.ini']);

function normalize(p) {
  return String(p).trim().replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '').toLowerCase();
}

function isDocumentationFile(relPath) {
  const lower = normalize(relPath);
  const base = path.posix.basename(lower);
  return DOCUMENTATION_NAMES.has(base) || DOCUMENTATION_EXTENSIONS.has(path.posix.extname(base));
}

/** Clean a user ignore list: trimmed, lowercase, forward slashes, no blanks or # comments. */
function normalizeIgnoreList(patterns) {
  if (!Array.isArray(patterns)) return [];
  const seen = new Set();
  for (const p of patterns) {
    const n = normalize(p);
    if (n && !n.startsWith('#')) seen.add(n);
  }
  return [...seen];
}

function toRegExp(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') { re += '.*'; i++; }
    else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/**
 * Build a matcher for the user's ignore list.
 * A plain name ("credits.txt", "*.jpg") matches that file in any folder;
 * a pattern with "/" ("textures/ui/icon.dds", "docs/**") matches the path from the mod root.
 */
function compileIgnoreList(patterns) {
  const rules = normalizeIgnoreList(patterns).map((p) => ({ byPath: p.includes('/'), re: toRegExp(p) }));
  if (rules.length === 0) return () => false;
  return (relPath) => {
    const lower = normalize(relPath);
    const base = path.posix.basename(lower);
    return rules.some((r) => r.re.test(r.byPath ? lower : base));
  };
}

function fileHash(filePath) {
  return crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('hex');
}

/** True when every file has the same bytes. Unreadable files count as different. */
function filesIdentical(filePaths) {
  if (filePaths.length < 2) return true;
  try {
    const size = fs.statSync(filePaths[0]).size;
    if (!filePaths.every((p) => fs.statSync(p).size === size)) return false;
    const first = fileHash(filePaths[0]);
    return filePaths.slice(1).every((p) => fileHash(p) === first);
  } catch {
    return false;
  }
}

module.exports = {
  DOCUMENTATION_EXTENSIONS,
  isDocumentationFile,
  normalizeIgnoreList,
  compileIgnoreList,
  filesIdentical,
};
