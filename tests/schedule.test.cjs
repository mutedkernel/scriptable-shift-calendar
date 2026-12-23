const {test} = require('node:test');
const assert = require('node:assert/strict');
const {script, demo, today, filename} = require('./helpers.cjs');

const month = '2030-04';
const early = [1, 'early', '06:00', '14:00'];
const night = [30, 'night', '22:00', '06:00'];
const shifts = (...rows) => ({free: [], shifts: rows});

test('full fictional schedule has no unknown days or warnings', async () => {
  const {load} = script();
  const data = await load();
  assert.equal(Object.keys(data.index).length, 30);
  assert.equal(data.issues.length, 0);
});

test('valid BOM and optional schema version', async () => {
  const {state, load} = script();
  state.files[filename] = '\uFEFF' + JSON.stringify({[month]: {...shifts(early), schemaVersion: 1}});
  assert.equal((await load()).index['2030-04-01'][0].type, 'early');
});

test('reject empty, malformed, mismatched and unexpected JSON', async () => {
  const {state, load} = script();
  for (const raw of ['', '{', '[]', 'null', '{}', '{"2030-03":{}}',
    '{"2030-04":{},"extra":0}', '{"2030-04":{"shifts":[],"free":[1],"__proto__":{}}}']) {
    state.files[filename] = raw;
    await assert.rejects(load(), /No valid schedules/);
  }
});

test('validate dates, lengths, times, shift types, overlap and free days', () => {
  const {app} = script();
  for (const plan of [null, {}, shifts(), {free: [0], shifts: []}, {free: [31], shifts: []},
    {free: [1, 1], shifts: []}, {free: [1], shifts: [early]}, {...shifts(early), schemaVersion: 2},
    {...shifts(early), note: 'extra'}, shifts(early, early), shifts(early, [1,'day','12:00','16:00']),
    shifts([1,'day']), shifts([1,'day','05:00','08:00','extra']), shifts([1,'free','01:00','02:00']),
    shifts(['1','day','06:00','14:00']), shifts([1.5,'late','12:00','16:00']),
    shifts([1,'day','00:60','11:00']), shifts([1,'day','08:00','24:00']),
    shifts([1,'late','22:00','14:00']), shifts([1,'late','16:00','16:00']),
    shifts([1,'day','16:00','00:30']), shifts([1,'late','16:00','00:30'],[2,'early','00:15','08:00']), shifts([1,'day','08:00','08:00']),
    shifts([2,'night','23:55','00:10']), shifts([2,'night','08:00','12:00'])]) {
    assert.throws(() => app.compileMonth(month, plan), JSON.stringify(plan));
  }
  assert.throws(() => app.compileMonth('2030-13', shifts(early)));
  assert.throws(() => app.compileMonth('2023-02', {free:[29], shifts:[]}));
  assert.ok(app.compileMonth('2024-02', {free:[29], shifts:[]})['2024-02-29']);
});

test('overnights survive month and year boundaries and reject collisions', () => {
  const {app} = script();
  for (const [m, d, next] of [['2030-04',30,'2030-05'], ['2024-02',29,'2024-03'], ['2024-12',31,'2025-01']]) {
    const index = app.compileMonth(m, shifts([d, ...night.slice(1)]));
    const key = next + '-01';
    assert.equal(app.addDays(m + '-' + d, 1), key);
    assert.equal(index[key][0].phase, 'end');
    assert.equal(app.shiftTitle(index[key][0]), 'Night shift ends');
    assert.equal(app.shiftTime(index[key][0]), 'until 06:00');
    assert.throws(() => app.mergeMonth(index, next, app.compileMonth(next, shifts([1,'early','05:00','12:00']))));
    app.mergeMonth(index, next, app.compileMonth(next, shifts(early)));
    assert.equal(index[key].length, 2);
    assert.equal(app.entryFor({index}, key, new Date(key + 'T06:00Z')).type, 'early');
  }
  assert.equal(app.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(app.addDays('2023-02-28', 1), '2023-03-01');
});

test('the day a night shift ends may be free, also across months', () => {
  const {app} = script();
  const same = app.compileMonth(month, {free: [4], shifts: [[3, ...night.slice(1)]]});
  const across = app.compileMonth(month, shifts(night));
  app.mergeMonth(across, '2030-05', app.compileMonth('2030-05', {free: [1], shifts: []}));
  for (const [index, key] of [[same, '2030-04-04'], [across, '2030-05-01']]) {
    assert.deepEqual(Array.from(index[key], e => e.phase), ['end', 'free']);
    const title = now => app.shiftTitle(app.entryFor({index}, key, now));
    assert.equal(title(new Date(key + 'T05:59Z')), 'Night shift ends');
    assert.equal(title(new Date(key + 'T06:00Z')), 'Off');
    assert.equal(title(), 'Off');
  }
  assert.throws(() => app.compileMonth(month, {free: [4, 4], shifts: [[3, ...night.slice(1)]]}));
  assert.throws(() => app.compileMonth(month, {free: [4], shifts: [[3, ...night.slice(1)], [4, 'late', '14:00', '22:00']]}));
});

test('late shifts may end at or after midnight', () => {
  const {app} = script();
  const midnight = app.compileMonth(month, shifts([3, 'late', '16:00', '00:00']));
  assert.deepEqual(Object.keys(midnight), ['2030-04-03']);
  const index = app.compileMonth(month, shifts([3, 'late', '16:00', '00:30'], [4, 'late', '16:00', '00:30']));
  const data = {index}, at = time => app.entryFor(data, '2030-04-04', new Date('2030-04-04T' + time + 'Z'));
  assert.equal(app.shiftTime(app.entryFor(data, '2030-04-03'), true), '16:00–00:30 (+1)');
  assert.equal(app.shiftTitle(at('00:10')), 'Late shift ends');
  assert.equal(app.shiftTime(at('00:30'), true), '16:00–00:30 (+1)');
  // Day 5 only holds the end of a shift, so its plan is still missing.
  assert.equal(app.entryFor(data, '2030-04-05').type, 'unknown');
  assert.equal(app.nextShift(data, new Date('2030-04-04T17:00Z')), null);
  const crossing = app.compileMonth(month, shifts([30, 'late', '16:00', '00:30']));
  app.mergeMonth(crossing, '2030-05', app.compileMonth('2030-05', shifts(early)));
  assert.equal(crossing['2030-05-01'].length, 2);
});

test('a day holding only the end of a late shift is reported as missing', async () => {
  const {state, load} = script();
  const plan = JSON.parse(demo);
  plan[month].shifts[1] = [2, 'late', '16:00', '00:30'];
  plan[month].shifts[6] = [11, 'late', '16:00', '00:30'];
  plan[month].shifts = plan[month].shifts.filter(s => s[0] !== 12);
  plan[month].free.push(13);
  state.files[filename] = JSON.stringify(plan);
  assert.deepEqual(Array.from((await load()).issues), ['2030-04 missing days: 12']);
});

test('first unknown day stops upcoming search, including gaps in the current month', () => {
  const {app} = script();
  const data = {index: app.compileMonth(month, shifts(early, [3,...early.slice(1)]))};
  assert.equal(app.nextShift(data,today).start,'06:00');
  const start = new Date('2030-04-01T06:00Z');
  assert.equal(app.nextShift(data,start),null);
  assert.equal(app.entryFor(data,'2030-04-02').type,'unknown');
  data.index['2030-04-02'] = [{type:'free',phase:'free'}];
  assert.equal(app.nextShift(data,start).key,'2030-04-03');
});

test('warn about missing months, including forecast, current month and internal ranges', async () => {
  const {app, state, load} = script();
  state.files['2030-06.json'] = JSON.stringify({'2030-06':shifts(early)});
  assert.match((await load()).issues.join(' '), /Missing schedule: 2030-05/);
  delete state.files['2030-06.json'];
  const late = new Date('2030-04-28T12:00Z');
  assert.match((await app.loadPlans(late)).issues.join(' '), /Missing schedule: 2030-05/);
  state.files = {'2030-06.json':demo.replace(month,'2030-06')};
  assert.match((await load()).issues.join(' '), /Missing schedule: 2030-04/);
  state.files['2029-12.json'] = JSON.stringify({'2029-12':shifts(early)});
  assert.match((await load()).issues.join(' '), /2030-01 to 2030-05/);
});

test('local dates follow the device or configured zone', () => {
  const date = new Date('2030-01-01T04:30Z');
  assert.equal(script('America/New_York').app.zonedParts(date).key, '2029-12-31');
  assert.equal(script('Asia/Tokyo').app.zonedParts(date).key, '2030-01-01');
  assert.equal(script(null).app.zonedParts(date).hour, date.getHours());
  assert.throws(() => script('Invalid/Zone').app.zonedParts(date));
});

test('DST gaps shift forward and folds choose the first instant, also for upcoming shifts', () => {
  for (const [zone, gap, fold, hour, gapUTC, foldUTC] of [
    ['Europe/Berlin','2024-03-31','2024-10-27','02:30','01:30','00:30'],
    ['America/New_York','2024-03-10','2024-11-03','01:30','07:30','05:30'],
  ]) {
    const {app} = script(zone);
    const instant = app.localInstant(gap,'02:30');
    assert.equal(instant.toISOString(),gap+'T'+gapUTC+':00.000Z');
    assert.equal(app.zonedParts(instant).hour,3);
    const first = app.localInstant(fold,hour);
    assert.equal(first.toISOString(),fold+'T'+foldUTC+':00.000Z');
    const data = {index: app.compileMonth(fold.slice(0,7),shifts([Number(fold.slice(-2)),'day',hour,'08:00']))};
    assert.equal(app.nextShift(data,new Date(first.getTime()+45*60000)),null);
    assert.equal(app.nextRefresh(data,new Date(first.getTime()-60000)).getTime(),first.getTime());
  }
});
