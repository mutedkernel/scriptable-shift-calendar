const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync('Shift Calendar.js', 'utf8');
const demo = fs.readFileSync('examples/2030-04.json', 'utf8');
const today = new Date('2030-04-01T04:00Z');
const filename = '2030-04.json';

// Run the shipped script without its final Scriptable entry point.
function script(zone = 'UTC') {
  const state = {
    dir: 'folder-a', files: {[filename]: demo}, offline: false,
    cache: null, blocked: false, removed: [], texts: [], logs: [], confirmation: -1,
  };
  const local = {
    isDirectory: () => false,
    bookmarkedPath: () => state.dir,
    libraryDirectory: () => 'library',
    joinPath: (dir, name) => dir + '/' + name,
    fileExists: () => state.cache !== null,
    readString: () => state.cache,
    writeString: (_, value) => { state.cache = value; },
    remove(path) { state.removed.push(path); state.cache = null; },
  };
  const cloud = {
    bookmarkedPath() {
      if (state.unresolved) throw Error('SENSITIVE');
      return state.dir;
    },
    fileExists: () => !state.offline,
    listContents() {
      if (state.listError) throw Error('SENSITIVE');
      return Object.keys(state.files);
    },
    joinPath(dir, name) {
      assert.equal(dir, state.dir);
      assert.match(name, /^\d{4}-\d{2}\.json$/);
      return name;
    },
    isDirectory: file => state.files[file] === null,
    isFileDownloaded: () => !state.blocked,
    async downloadFileFromiCloud() { throw Error('SENSITIVE'); },
    fileSize: file => Buffer.byteLength(state.files[file]) / 1024,
    readString(file) {
      if (state.readError) throw Error('SENSITIVE');
      return state.files[file];
    },
  };
  class Widget {
    addText(value) { state.texts.push(value); return {}; }
    addStack() { return this; }
    addSpacer() {}
    layoutHorizontally() {}
    layoutVertically() {}
    centerAlignContent() {}
    setPadding() {}
  }
  class Alert {
    addAction() {}
    addDestructiveAction() {}
    addCancelAction() {}
    async presentAlert() { return state.confirmation; }
  }
  const log = (...args) => state.logs.push(...args);
  const context = {
    zone, Alert, FileManager: {local: () => local, iCloud() { if (state.noCloud) throw Error("offline"); return cloud; }},
    config: {runsInWidget: true, runsInApp: false},
    Script: {name: () => 'Shift Calendar', complete() {}, setWidget(w) { state.widget = w; }},
    ListWidget: Widget, Size: class {}, SFSymbol: {named: () => null},
    Color: class { static dynamic(light, dark) { return {light, dark}; } },
    Font: {systemFont() {}, boldSystemFont() {}, semiboldSystemFont() {}},
    console: {warn: log, error: log, log},
  };
  const body = source.replace(/await main\(\);\s*$/, '').replace('timeZone: null', 'timeZone: zone');
  const app = vm.runInNewContext(body + `
    ({ CONFIG, LIMITS, compileMonth, mergeMonth, addDays, zonedParts, localInstant,
       entryFor, shiftTitle, shiftTime, nextShift, nextRefresh, createWidget,
       loadPlans, calendarHTML, main, get cacheLabel() { return cacheLabel; } })
  `, context);
  return {app, state, cloud, config: context.config, load: () => app.loadPlans(today)};
}

// Exercise the embedded calendar code and its real click handlers.
function calendar(html) {
  function element(tag) {
    return {
      tag, children: [], style: {setProperty() {}},
      appendChild(child) { this.children.push(child); },
      setAttribute(k, v) { this[k] = v; },
      set textContent(value) { this.text = String(value); this.children = []; },
      get textContent() { return this.text; },
    };
  }
  const nodes = {};
  for (const [, id] of html.matchAll(/ id="(\w+)"/g)) nodes[id] = element(id);
  const document = {getElementById: id => nodes[id], createElement: element};
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  vm.runInNewContext(scripts[0][1], {document}, {timeout: 2000});
  return nodes;
}

module.exports = {script, calendar, demo, today, filename};
