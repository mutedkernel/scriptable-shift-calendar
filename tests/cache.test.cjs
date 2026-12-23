const {test} = require('node:test');
const assert = require('node:assert/strict');
const {script, demo, filename} = require('./helpers.cjs');

test('offline folder, failed listing and unavailable file reuse only the same source', async () => {
  for (const condition of ['offline','noCloud','listError','blocked','readError']) {
    const {app, load, state} = script();
    await load();
    state[condition] = true;
    const cache = JSON.parse(state.cache);
    cache.months['2030-04'].time -= 25 * 3600000;
    state.cache = JSON.stringify(cache);
    assert.equal((await load()).index['2030-04-01'][0].type,'early');
    assert.match(app.cacheLabel,/Stale cache 25 h/);
    state.dir = 'folder-b';
    await assert.rejects(load());
    assert.equal(state.cache, null);
  }
});

test('same bookmark, different accessible directory cannot reuse plans', async () => {
  const {load, state} = script();
  await load();
  state.dir = 'folder-b';
  state.files[filename] = demo.replace('early','day');
  assert.equal((await load()).index['2030-04-01'][0].type,'day');
  state.offline = true;
  assert.equal((await load()).index['2030-04-01'][0].type,'day');
});

test('unresolved bookmarks and invalid or legacy caches fail closed', async () => {
  const {state,load} = script();
  await load();
  state.unresolved = true;
  await assert.rejects(load());
  state.unresolved = false;
  state.offline = true;
  const cache = JSON.parse(state.cache);
  cache.months['2030-04'].plan.free.push(1);
  for (const raw of [JSON.stringify(cache), JSON.stringify({...cache,format:1}), '{', null]) {
    state.cache = raw;
    await assert.rejects(load());
  }
});

test('accessible empty folder clears the offline copy, as do invalid replacement files', async () => {
  for (const files of [{}, {[filename]:'{'}, {[filename]:null}, {[filename]:'{}'},
    {'unrelated.json':demo}, {[filename]:demo.replace('"free"', '"unexpected"')}]) {
    const {state,load} = script();
    await load();
    state.files = files;
    await assert.rejects(load());
    assert.equal(state.cache,null);
    state.offline = true;
    await assert.rejects(load());
  }
});

test('deleted months do not reappear offline', async () => {
  const {state,load} = script();
  state.files['2030-06.json'] = demo.replace('2030-04','2030-06');
  await load();
  delete state.files['2030-06.json'];
  await load();
  state.offline = true;
  assert.equal((await load()).index['2030-06-01'],undefined);
});

test('cache clearing requires in-app confirmation and leaves iCloud intact', async () => {
  const {app,load,state,config} = script();
  await load();
  app.CONFIG.clearCache = true;
  await app.main();
  assert.ok(state.cache);
  config.runsInWidget = false;
  config.runsInApp = true;
  await app.main();
  assert.ok(state.cache);
  state.confirmation = 0;
  await app.main();
  assert.equal(state.cache,null);
  assert.deepEqual(state.removed,['library/shift-calendar-cache.json']);
  assert.equal(state.files[filename],demo);
});

test('limits apply before file reads and after reads without size information', async () => {
  const {app,load,state,cloud} = script();
  state.files[filename] = demo.padEnd(app.LIMITS.bytes);
  await load();
  state.files[filename] += ' '.repeat(2048);
  let reads = 0;
  cloud.readString = key => {reads++; return state.files[key];};
  await assert.rejects(load());
  assert.equal(reads,0);
  delete cloud.fileSize;
  state.files[filename] = demo.padEnd(app.LIMITS.bytes + 1);
  await assert.rejects(load());
  assert.equal(reads,1);
  state.files = {};
  for (let i=0;i<=app.LIMITS.months;i++) state.files[(2030+i)+'-01.json'] = '{}';
  await assert.rejects(load(),/Too many/);
  assert.equal(reads,1);
  assert.throws(() => app.compileMonth('2030-04',{free:[],shifts:Array(129).fill([])}),/oversized/);
});

test('invalid file names cannot escape the folder or leak into diagnostics', async () => {
  const {state,load} = script();
  for (const key of ['../SENSITIVE.json','2030-04/SENSITIVE.json','SENSITIVE.json','2030-13.json']) {
    state.files[key] = '{}';
  }
  const {issues} = await load();
  assert.equal(issues.length,1);
  assert.doesNotMatch(issues.join(''),/SENSITIVE/);
});

test('widget and logs omit exception details, paths and schedule content', async () => {
  for (const condition of ['unresolved', 'readError', 'invalid']) {
    const {app,state} = script();
    state[condition] = true;
    state.files[filename] = '{"SENSITIVE":"09:23"';
    await app.main();
    assert.ok(state.texts.includes('Check schedule'));
    assert.doesNotMatch(state.texts.join(' '),/SENSITIVE|09:23|folder-a|2030-04/);
    assert.deepEqual(state.logs,[]);
  }
});
