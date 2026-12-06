const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseModData } = require('../lib/mod-data-parser');
const { parseModFile } = require('../lib/mod-parser');

// Minimal .mod writer: enough to exercise the header + one item with one int property.
const int = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
const str = (s) => Buffer.concat([int(Buffer.byteLength(s)), Buffer.from(s, 'utf8')]);

function header(fields, extra = Buffer.alloc(0)) {
  return Buffer.concat([int(1), str(fields.author), str(fields.description), str(fields.deps), str(fields.refs), extra]);
}

function body() {
  return Buffer.concat([
    int(100), // lastID
    int(1), // item count
    int(0), int(2), int(7), str('Espada'), str('7-test.mod'), // legacy, type WEAPON, id, name, stringID
    int(0), // flags
    int(0), int(0), // bools, floats
    int(1), str('price'), int(500), // ints
    int(0), int(0), int(0), int(0), // vec3, quat, strings, files
    int(0), int(0), // reference sections, instances
  ]);
}

function writeTmp(name, buf) {
  const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'beep-mod-')), name);
  fs.writeFileSync(p, buf);
  return p;
}

const fields = { author: 'Autor', description: 'Desc', deps: 'Base.mod', refs: '' };

test('parseModData lee un .mod v16', () => {
  const p = writeTmp('v16.mod', Buffer.concat([int(16), header(fields), body()]));
  assert.deepEqual(parseModData(p), [{ type: 'WEAPON', name: 'Espada', id: '7-test.mod', key: 'price', value: '500' }]);
});

test('parseModData lee un .mod v17 con campos extra en la cabecera', () => {
  // v17: [17][headerLen][header...] where the header ends with extra bytes after the references.
  const h = header(fields, Buffer.alloc(10, 0xab));
  const p = writeTmp('v17.mod', Buffer.concat([int(17), int(h.length), h, body()]));
  assert.deepEqual(parseModData(p), [{ type: 'WEAPON', name: 'Espada', id: '7-test.mod', key: 'price', value: '500' }]);
  // The light header parser keeps working on the same file.
  const info = parseModFile(p);
  assert.equal(info.author, 'Autor');
  assert.deepEqual(info.dependencies, ['Base.mod']);
});
