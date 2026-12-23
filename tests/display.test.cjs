const {test} = require('node:test');
const assert = require('node:assert/strict');
const {script, calendar, today} = require('./helpers.cjs');

for (const family of ['small','medium','large']) {
  test(family+' widget shows today, tomorrow and the correct forecast', async () => {
    const {app,load,state} = script();
    const widget = app.createWidget(await load(),today,family);
    const labels = state.texts.join(' ');
    assert.match(labels,/TODAY .*01\/04/);
    assert.match(labels,/TOMORROW .*02\/04/);
    assert.match(labels,/06:00–14:00/);
    assert.match(labels,/14:00–22:00/);
    assert.equal(labels.includes('Next shift today'),family!=='small');
    assert.equal(labels.includes('NEXT 5 DAYS'),family==='large');
    if (family==='large') {
      for (let i=3;i<=7;i++) assert.ok(state.texts.some(t=>t.endsWith(' 0'+i+'/04')));
      assert.ok(state.texts.includes('Night shift ends'));
    }
    assert.ok(widget.refreshAfterDate>today);
    assert.ok(widget.backgroundColor.light && widget.backgroundColor.dark);
  });
}

test('calendar buttons, monthly counts, overnight detail and today', async () => {
  const {app,load} = script();
  const ui = calendar(app.calendarHTML(await load(),today));
  assert.equal(ui.month.text,'April 2030');
  assert.deepEqual(ui.stats.children.map(n=>n.children[0].text),['6','4','4','4','8','0']);
  ui.days.children.filter(n=>n.tag==='button')[3].onclick();
  assert.equal(ui.entries.children[0].children[1].text,'Night shift ends');
  assert.equal(ui.entries.children[0].children[2].text,'until 06:00');
  ui.next.onclick();
  assert.equal(ui.month.text,'May 2030');
  assert.equal(ui.stats.children[5].children[0].text,'31');
  ui.prev.onclick();
  assert.equal(ui.month.text,'April 2030');
  ui.today.onclick();
  assert.match(ui.date.text,/Today .*1 April/);
});

test('calendar shows shift ends next to days off and other shifts', () => {
  const {app} = script();
  const index = app.compileMonth('2030-04', {free: [2, 5], shifts: [
    [1,'night','22:00','06:00'], [3,'late','16:00','00:30'], [4,'late','16:00','00:00']]});
  const ui = calendar(app.calendarHTML({index, issues: []}, today));
  const open = day => {
    ui.days.children.filter(n=>n.tag==='button')[day-1].onclick();
    return ui.entries.children.map(row => row.children[1].text);
  };
  assert.deepEqual(open(2), ['Night shift ends', 'Off']);
  assert.deepEqual(open(4), ['Late shift ends', 'Late shift']);
  assert.deepEqual(ui.stats.children.map(n=>n.children[0].text), ['0','0','2','1','2','25']);
});

test('calendar crosses a year and clamps to leap day', () => {
  const {app} = script();
  const ui = calendar(app.calendarHTML({index:{},issues:[]},new Date('2023-12-31T12:00Z')));
  ui.next.onclick();
  assert.equal(ui.month.text,'January 2024');
  ui.next.onclick();
  assert.match(ui.date.text,/29 February/);
  ui.prev.onclick();
  ui.prev.onclick();
  assert.equal(ui.month.text,'December 2023');
});

test('calendar embeds arbitrary labels as text and blocks external content', () => {
  const {app} = script();
  const label = '</script><div>sample</div>\u2028\u2029';
  app.CONFIG.name = label;
  const html = app.calendarHTML({index:{},issues:[label]},today);
  assert.match(html,/default-src 'none'/);
  assert.ok(!html.includes(label));
  const ui = calendar(html);
  assert.equal(ui.name.text,label);
  assert.equal(ui.issues.text,label);
});
