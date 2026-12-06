const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  isDocumentationFile,
  normalizeIgnoreList,
  compileIgnoreList,
  filesIdentical,
} = require('../lib/asset-filter');

test('documentation files are recognised by extension and name', () => {
  for (const p of ['credits.txt', 'docs/LICENSE.TXT', 'readme.md', 'manual.pdf', 'src/body.psd', 'Thumbs.db']) {
    assert.equal(isDocumentationFile(p), true, p);
  }
  for (const p of ['armor.dds', 'meshes/sword.mesh', 'ui/icon.png', 'sounds/hit.wav', 'license']) {
    assert.equal(isDocumentationFile(p), false, p);
  }
});

test('ignore list is trimmed, lowercased, deduplicated and skips blanks/comments', () => {
  assert.deepEqual(
    normalizeIgnoreList([' Credits.TXT ', 'credits.txt', '', '  ', '# comment', 'Textures\\UI\\Icon.dds', './a.dds']),
    ['credits.txt', 'textures/ui/icon.dds', 'a.dds'],
  );
  assert.deepEqual(normalizeIgnoreList(undefined), []);
});

test('a plain name matches in any folder; a path matches only that path', () => {
  const ignored = compileIgnoreList(['icon.dds', 'textures/ui/logo.dds']);
  assert.equal(ignored('icon.dds'), true);
  assert.equal(ignored('textures/ui/ICON.dds'), true);
  assert.equal(ignored('textures/ui/logo.dds'), true);
  assert.equal(ignored('other/ui/logo.dds'), false);
  assert.equal(ignored('textures/ui/icon2.dds'), false);
});

test('wildcards: * stays inside a folder, ** crosses folders', () => {
  const ignored = compileIgnoreList(['preview_*.jpg', 'docs/*', 'extras/**']);
  assert.equal(ignored('preview_1.jpg'), true);
  assert.equal(ignored('img/preview_big.jpg'), true);
  assert.equal(ignored('docs/a.dds'), true);
  assert.equal(ignored('docs/sub/a.dds'), false);
  assert.equal(ignored('extras/sub/deep/a.dds'), true);
  assert.equal(ignored('textures/a.dds'), false);
});

test('an empty ignore list matches nothing', () => {
  assert.equal(compileIgnoreList([])('anything.dds'), false);
});

test('filesIdentical compares content, not just size', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beep-filter-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, data) => {
    const p = path.join(dir, name);
    fs.writeFileSync(p, data);
    return p;
  };
  const a = write('a', 'same bytes');
  const b = write('b', 'same bytes');
  const c = write('c', 'diff bytes'); // same size, different content
  const d = write('d', 'longer content');

  assert.equal(filesIdentical([a, b]), true);
  assert.equal(filesIdentical([a, c]), false);
  assert.equal(filesIdentical([a, d]), false);
  assert.equal(filesIdentical([a, path.join(dir, 'missing')]), false);
});
