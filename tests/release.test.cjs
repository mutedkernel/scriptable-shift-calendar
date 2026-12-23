const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {script, demo} = require('./helpers.cjs');

const readme = fs.readFileSync('README.md', 'utf8');

test('README uses the project owner and links to existing local files', () => {
  const links = [...readme.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]);
  const anchors = [...readme.matchAll(/^#+ (.+)$/gm)]
    .map(m => '#' + m[1].toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-'));
  for (const link of links) {
    if (link.startsWith('#')) { assert.ok(anchors.includes(link), link); continue; }
    if (!link.startsWith('https://')) assert.ok(fs.statSync(link).isFile());
    else if (new URL(link).hostname === 'github.com')
      assert.match(link, /^https:\/\/github\.com\/mutedkernel\/scriptable-shift-calendar(\/|$)/);
  }
  assert.ok(fs.readFileSync('LICENSE','utf8').includes('Copyright (c) 2026 mutedkernel'));
});

test('README example is the complete synthetic month', () => {
  const example = JSON.parse(readme.split('```json')[1].split('```')[0]);
  assert.deepEqual(example, JSON.parse(demo));
  assert.equal(Object.keys(script().app.compileMonth('2030-04', example['2030-04'])).length, 30);
});

test('all eight screenshots are linked PNGs with only pixel and color data', () => {
  const paths = [...readme.matchAll(/<img src="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(paths.length,8);
  assert.deepEqual(paths.sort(), fs.readdirSync('screenshots').map(f=>'screenshots/'+f).sort());
  for (const path of paths) {
    const bytes = fs.readFileSync(path);
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    let offset = 8;
    const types = [];
    while (offset < bytes.length) {
      const type = bytes.toString('ascii',offset+4,offset+8);
      assert.ok(['IHDR','IDAT','IEND','iCCP'].includes(type),type);
      types.push(type);
      offset += 12 + bytes.readUInt32BE(offset);
      if (type === 'IEND') break;
    }
    assert.equal(offset,bytes.length);
    assert.equal(types[0],'IHDR');
    assert.ok(types.includes('IDAT'));
    assert.equal(types.at(-1),'IEND');
  }
});
