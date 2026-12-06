const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveDir, gameModsDir } = require('../lib/mod-discovery');

function tempGame(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beep-game-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('gameModsDir reuses the existing folder whatever its case (#5)', (t) => {
  const game = tempGame(t);
  fs.mkdirSync(path.join(game, 'mods'));
  // On Linux a second "Mods" folder would be created next to "mods" if this were case-sensitive.
  assert.equal(path.basename(gameModsDir(game)).toLowerCase(), 'mods');
  assert.ok(fs.existsSync(gameModsDir(game)));
});

test('gameModsDir finds a capitalised folder too', (t) => {
  const game = tempGame(t);
  fs.mkdirSync(path.join(game, 'MODS'));
  assert.ok(fs.existsSync(gameModsDir(game)));
});

test('with no folder yet, gameModsDir proposes Kenshi\'s own "mods"', (t) => {
  const game = tempGame(t);
  assert.equal(gameModsDir(game), path.join(game, 'mods'));
});

test('resolveDir falls back to the requested path when nothing matches', (t) => {
  const game = tempGame(t);
  assert.equal(resolveDir(game, 'Data'), path.join(game, 'Data'));
  assert.equal(resolveDir(path.join(game, 'missing'), 'x'), path.join(game, 'missing', 'x'));
});
