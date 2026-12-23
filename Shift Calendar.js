// Variables used by Scriptable.
// icon-color: deep-blue; icon-glyph: calendar-alt;
// Copyright (c) 2026 mutedkernel
// SPDX-License-Identifier: MIT
const CONFIG = {
  name: "Shifts",
  bookmark: "Shifts",
  timeZone: null, // Device time zone by default
  calendarInApp: true,
  previewSize: "medium",
  previewDate: null,
  showNextShift: true,
  refreshMinutes: 30,
  minNightHours: 1, maxNightHours: 24,
  staleHours: 24,
  clearCache: false, // Set true and run in the app to confirm removal.
  palette: {
    background: ["#F6F7FA", "#101827"],
    text: ["#172337", "#F3F6FC"],
    secondary: ["#536479", "#A6B4C9"],
    surface: ["#FFFFFF", "#192436"],
    line: ["#E0E5EC", "#2E3A4E"],
    early:   { ink: ["#19568A", "#9DD1FF"], card: ["#E3F0FC", "#203C58"] },
    late:    { ink: ["#955009", "#FFC48A"], card: ["#FFF0DD", "#493422"] },
    night:   { ink: ["#6743A4", "#D1B9FF"], card: ["#F0E8FC", "#372C51"] },
    day:     { ink: ["#176B4B", "#91E2B9"], card: ["#E1F4E9", "#1B4038"] },
    free:    { ink: ["#59677A", "#B6C2D3"], card: ["#E9EDF2", "#293445"] },
    unknown: { ink: ["#59677A", "#B6C2D3"], card: ["#E9EDF2", "#293445"] },
  },
};

const LIMITS = { months: 36, bytes: 32768, shifts: 128, cacheBytes: 2 * 1024 * 1024 };
const cacheName = "shift-calendar-cache.json";

let cacheLabel = "";
const monthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const MAX_OVERNIGHT_LATE = 12 * 60; // Longer late shifts are treated as typos.
const minutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3));
const isLateEnd = e => e.phase==="end" && e.type==="late";
// The end of a late shift alone does not say what is planned for that day.
const isPlanned = list => Boolean(list) && !list.every(isLateEnd);
// Split overnight shifts at midnight so each calendar day can be checked for overlaps.
// A free day may still begin with the end of the previous day's shift.
function compileMonth(m, plan) {
  if (!monthPattern.test(m) || !plan || !Array.isArray(plan.free) || !Array.isArray(plan.shifts))
    throw Error("Invalid month format");
  if (plan.free.length > 31 || plan.shifts.length > LIMITS.shifts ||
      Object.keys(plan).some(k => !["shifts", "free", "schemaVersion"].includes(k)))
    throw Error("Unexpected or oversized month");
  if ("schemaVersion" in plan && plan.schemaVersion !== 1) throw Error("Unsupported schemaVersion");
  const days = {};
  function put(k,e) {
    const list = days[k] || (days[k]=[]);
    if (list.some(x => e.type==="free" || x.type==="free"
        ? e.phase!=="end" && x.phase!=="end" : e.from<x.to && x.from<e.to))
      throw Error("Overlap or duplicate on "+k);
    list.push(e);
    const order=x=>x.type==="free"?1440:x.from;
    list.sort((a,b)=>order(a)-order(b));
  }
  for(const d of plan.free) put(checkedKey(m,d),{type:"free",phase:"free"});
  for(const row of plan.shifts) {
    if(!Array.isArray(row) || row.length!==4) throw Error("Invalid shift format");
    const [day,type,start,end]=row, key=checkedKey(m,day);
    if(!["early","late","night","day"].includes(type)||!validTime(start)||!validTime(end))
      throw Error("Check shift on "+key);
    const night=type==="night", from=minutes(start), to=minutes(end);
    const overnight=night||(type==="late" && to<from);
    const duration=to-from+(overnight?1440:0);
    if(duration<=0 || (!night && overnight && duration>MAX_OVERNIGHT_LATE) || (night && (duration<CONFIG.minNightHours*60 || duration>CONFIG.maxNightHours*60)))
      throw Error("Invalid duration");
    const e={key,type,start,end,from,to:overnight?1440:to,phase:overnight?"start":"shift"};
    put(key,e);
    if(overnight && to>0) put(addDays(key,1),{...e,phase:"end",from:0,to});
  }
  if(!Object.keys(days).length) throw Error("Empty month");
  return days;
}
// Merge months in chronological order to preserve overnight entries.
function mergeMonth(index,m,days) {
  const first=m+"-01", prior=index[first];
  if(prior && days[first] && days[first][0].type!=="free" && days[first][0].from<prior[0].to)
    throw Error("Conflict with previous month's overnight shift on "+first);
  for(const k of Object.keys(days)) index[k]=(index[k]||[]).concat(days[k]);
}

// Only these fixed messages may appear on the Home Screen.
class ScheduleError extends Error {}

function checkSize(fm, path, limit) {
  // Scriptable reports kilobytes, possibly rounded or unavailable.
  if (typeof fm.fileSize === "function" && fm.fileSize(path) > Math.ceil(limit / 1000))
    throw new ScheduleError("File too large");
}
function readLimited(fm, path, limit) {
  checkSize(fm, path, limit);
  const raw = fm.readString(path);
  try {
    // Count UTF-8 bytes even when fileSize returns null.
    if (typeof raw === "string" && raw.length <= limit &&
        encodeURIComponent(raw).replace(/%../g, ".").length <= limit)
      return JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (_) { /* Do not expose parser errors containing file contents. */ }
  throw new ScheduleError("Invalid or oversized file");
}

// Return null for unavailable data. Invalid data must never revive an older copy.
async function readMonth(fm, dir, m) {
  const file = fm.joinPath(dir, m + ".json");
  try {
    if (fm.isDirectory(file)) throw new ScheduleError("Expected a schedule file");
    if (!fm.isFileDownloaded(file)) {
      checkSize(fm, file, LIMITS.bytes);
      await fm.downloadFileFromiCloud(file);
      if (!fm.isFileDownloaded(file)) return null;
    }
    const obj = readLimited(fm, file, LIMITS.bytes);
    if (!obj || Array.isArray(obj) || Object.keys(obj).length !== 1 || !obj[m])
      throw new ScheduleError("Invalid monthly schedule");
    return { plan: obj[m], time: Date.now() };
  } catch (error) {
    if (error instanceof ScheduleError) throw error;
    return null;
  }
}

function cacheLocation(local) {
  return local.joinPath(local.libraryDirectory(), cacheName);
}
function removeCache(local, path) {
  if (local.fileExists(path) && !local.isDirectory(path)) local.remove(path);
}
async function clearCache() {
  const alert = new Alert();
  alert.title = "Clear offline schedules?";
  alert.message = "This removes the local cache only. Your schedule files will stay in iCloud.";
  alert.addDestructiveAction("Clear cache");
  alert.addCancelAction("Cancel");
  if (await alert.presentAlert() !== 0) return;
  const local = FileManager.local();
  removeCache(local, cacheLocation(local));
  const done = new Alert();
  done.title = "Cache cleared";
  done.message = "Set clearCache to false to load schedules again.";
  done.addAction("OK");
  await done.presentAlert();
}

// Keep the warning list bounded even when two files are years apart.
function missingMonths(months, today) {
  const gaps = [];
  const number = m => Number(m.slice(0,4)) * 12 + Number(m.slice(5,7)) - 1;
  const label = n => Math.floor(n / 12) + "-" + pad(n % 12 + 1);
  function add(first, last) {
    gaps.push("Missing schedule: " + label(first) + (first === last ? "" : " to " + label(last)));
  }
  for (let i = 1; i < months.length; i++) {
    const first = number(months[i-1]) + 1, last = number(months[i]) - 1;
    if (first <= last) add(first, last);
  }
  // Also cover today and the large widget's full forecast outside the file range.
  for (let n = number(today); n <= number(addDays(today, 6)); n++) {
    if (n < number(months[0]) || n > number(months[months.length-1])) add(n, n);
  }
  return gaps;
}

async function loadPlans(now = new Date()) {
  cacheLabel = "";
  const local = FileManager.local(), path = cacheLocation(local);
  let fm = null;
  try { fm = FileManager.iCloud(); } catch (_) { /* iCloud offline */ }
  // Never guess which folder owns a cache if the bookmark cannot be resolved.
  const dir = (fm || local).bookmarkedPath(CONFIG.bookmark);
  if (!dir || typeof dir !== "string") throw new ScheduleError("Check folder access");
  const source = JSON.stringify([CONFIG.bookmark, dir, CONFIG.minNightHours, CONFIG.maxNightHours]);
  const issues = [], index = {}, saved = {}, copies = [];
  let old = {};
  try {
    if (local.fileExists(path)) {
      const cache = readLimited(local, path, LIMITS.cacheBytes);
      if (cache.format === 2 && cache.source === source && cache.months &&
          typeof cache.months === "object" && !Array.isArray(cache.months)) {
        old = cache.months;
      } else {
        removeCache(local, path);
      }
    }
  } catch (_) { issues.push("Cannot read the local cache."); }

  let names = null;
  try {
    if (fm && fm.fileExists(dir)) names = fm.listContents(dir);
  } catch (_) { /* A known folder may be temporarily offline. */ }
  const offline = names === null;
  const months = offline ? Object.keys(old).filter(m => monthPattern.test(m)) : [];
  if (!offline) {
    for (const name of names) {
      if (!/\.json$/i.test(name)) continue;
      const m = name.slice(0, 7);
      if (!monthPattern.test(m) || name !== m + ".json") {
        if (!issues.includes("Ignored unexpected JSON filenames."))
          issues.push("Ignored unexpected JSON filenames.");
        continue;
      }
      months.push(m);
      if (months.length > LIMITS.months) break;
    }
  }
  if (months.length > LIMITS.months) throw new ScheduleError("Too many monthly schedules");
  if (!months.length) {
    if (offline) throw new ScheduleError("Folder unavailable and no offline schedule");
    removeCache(local, path);
    throw new ScheduleError("No monthly schedules in folder");
  }

  const time = Date.now();
  for (const m of months.sort()) {
    try {
      const live = offline ? null : await readMonth(fm, dir, m);
      const rec = live || old[m];
      if (!rec || !Number.isFinite(rec.time) || rec.time < 0 || (!live && rec.time > time)) {
        issues.push(m + ": unavailable.");
        continue;
      }
      // Validate cached input exactly like live input. Never trust a cached index.
      mergeMonth(index, m, compileMonth(m, rec.plan));
      saved[m] = rec;
      if (!live) copies.push(rec.time);
    } catch (error) {
      issues.push(m + ": " + (error instanceof ScheduleError ? error.message : "Invalid or conflicting schedule"));
    }
  }
  const loaded = Object.keys(saved);
  if (!offline) {
    try {
      if (loaded.length) local.writeString(path, JSON.stringify({format: 2, source, months: saved}));
      else removeCache(local, path);
    } catch (_) { issues.push("Cannot update the local cache."); }
  }
  if (!loaded.length) throw new ScheduleError("No valid schedules available");
  issues.push(...missingMonths(loaded, zonedParts(now).key));
  for (const m of loaded) {
    const gaps = [];
    for (let k = m + "-01"; k.startsWith(m + "-"); k = addDays(k, 1))
      if (!isPlanned(index[k])) gaps.push(k.slice(-2));
    if (gaps.length) issues.push(m + " missing days: " + gaps.join(", "));
  }
  if (copies.length) {
    const hours = Math.floor((time - Math.min(...copies)) / 3600000);
    cacheLabel = (hours >= CONFIG.staleHours ? "⚠ Stale cache " : "Cache ") + (hours < 1 ? "<1 h" : hours + " h");
    if (issues.length) cacheLabel += " ⚠";
  } else if (issues.length) {
    cacheLabel = "⚠ " + issues.length + (issues.length === 1 ? " warning" : " warnings");
  }
  return { index, issues };
}

const TYPES = {
  early: { label: "Early", icon: "sunrise.fill" },
  late: { label: "Late shift", icon: "sunset.fill" },
  night: { label: "Night shift", icon: "moon.stars.fill" },
  day: { label: "Day shift", icon: "sun.max.fill" },
  free: { label: "Off", icon: "leaf.fill" },
  unknown: { label: "No schedule", icon: "questionmark.circle" },
};
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = n => String(n).padStart(2, "0");
function keyFromUTC(d) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;
}
function utcDay(key) { return new Date(`${key}T00:00:00Z`); }
function addDays(key, n) {
  const d = utcDay(key); d.setUTCDate(d.getUTCDate() + n); return keyFromUTC(d);
}
function weekday(key, long = false) {
  return (long ? WEEKDAYS_LONG : WEEKDAYS)[utcDay(key).getUTCDay()];
}
function shortDate(key) { return `${key.slice(8,10)}/${key.slice(5,7)}`; }
function monthLabel(key) { return `${MONTHS[Number(key.slice(5,7))-1]} ${key.slice(0,4)}`; }

let zonedFormatter = null;
try {
  zonedFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: CONFIG.timeZone || undefined, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
} catch (_) { /* Use local date methods below */ }
function zonedParts(date) {
  if (zonedFormatter && typeof zonedFormatter.formatToParts === "function") {
    const p = {};
    for (const part of zonedFormatter.formatToParts(date)) p[part.type] = part.value;
    return { key: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24,
      minute: Number(p.minute), second: Number(p.second) };
  }
  if (CONFIG.timeZone) throw new ScheduleError("Check the time zone and Intl support.");
  return { key: [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join("-"),
    hour:date.getHours(), minute:date.getMinutes(), second:date.getSeconds() };
}
// Interpret wall times consistently, including overnight offset changes.
// In a fold use the first occurrence. In a gap advance by the size of the gap.
function localInstant(key, time) {
  const target = Date.parse(key + "T" + time + ":00Z");
  if (!Number.isFinite(target) || keyFromUTC(new Date(target)) !== key)
    throw new ScheduleError("Check the calendar date");
  function wall(instant) {
    const p = zonedParts(new Date(instant));
    return Date.parse(p.key + "T" + pad(p.hour) + ":" + pad(p.minute) + ":" + pad(p.second) + "Z");
  }
  const span = 36 * 3600000;
  const before = wall(target - span) - (target - span);
  const after = wall(target + span) - (target + span);
  const first = target - Math.max(before, after);
  if (before === after || wall(first) === target) return new Date(first);
  return new Date(target - Math.min(before, after));
}
function validTime(t) { return typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t); }
function checkedKey(month, day) {
  const key = `${month}-${pad(day)}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Number.isInteger(day) ||
      !Number.isFinite(utcDay(key).getTime()) || keyFromUTC(utcDay(key)) !== key) {
    throw new Error(`Invalid date: ${key}`);
  }
  return key;
}
function entryFor(data,key,now=null) {
  let list=data.index[key]||[];
  // Show a running shift until it ends, then the day's own entry.
  const tail=list[0];
  if(tail && (isLateEnd(tail) || (tail.phase==="end" && list[1] && list[1].type==="free"))) {
    if(now && localInstant(key,tail.end)>now) return tail;
    list=list.slice(1);
  }
  if(!list.length) return {type:"unknown",phase:"unknown"};
  if(list.length===1) return list[0];
  const e=list.find(x=>!now || x.phase==="start" || localInstant(key,x.end)>now)||list[list.length-1];
  return {...e,multiple:list};
}
function shiftTitle(e) {
  if(e.multiple) return e.multiple.length===2 && e.multiple[0].phase==="end"
    ? "Night + "+TYPES[e.multiple[1].type].label : e.multiple.length+" entries";
  return TYPES[e.type].label+(e.phase==="end"?" ends":"");
}
function shiftTime(e,includeNextDay=false) {
  if(e.multiple) {
    if(e.multiple.length>2) return shiftTime({...e,multiple:null},true)+" · …";
    return e.multiple.map(x=>shiftTime(x,true)).join(" / ");
  }
  if(e.phase==="free") return TYPES.free.label;
  if(e.phase==="unknown") return TYPES.unknown.label;
  if(e.phase==="end") return "until "+e.end;
  return e.start+"–"+e.end+(includeNextDay && e.phase==="start"?" (+1)":"");
}
function nextShift(data,now) {
  const p=zonedParts(now);
  for(let i=0;i<370;i++) {
    const list=data.index[addDays(p.key,i)];
    if(!isPlanned(list)) return null;
    const next=list.find(e=>(e.phase==="start"||e.phase==="shift") &&
      (i>0 || localInstant(p.key,e.start)>now));
    if(next) return next;
  }
  return null;
}
function nextRefresh(data,now) {
  const key=zonedParts(now).key;
  const times=[localInstant(addDays(key,1),"00:00"),new Date(now.getTime()+Math.max(5,CONFIG.refreshMinutes)*60000)];
  for(const e of data.index[key]||[]) {
    if(e.phase==="shift"||e.phase==="start") times.push(localInstant(key,e.start));
    if(e.phase==="shift"||e.phase==="end") times.push(localInstant(key,e.end));
  }
  return new Date(Math.min(...times.filter(t=>t>now).map(t=>t.getTime())));
}
async function details(data) {
  const rows=data.issues.slice();
  for(const key of Object.keys(data.index).sort()) {
    const list=data.index[key];
    if(list.length>1 && !list.some(e=>e.type==="free")) rows.push(key+"\n"+list.map(e=>shiftTitle(e)+" "+shiftTime(e,true)).join("\n"));
  }
  if(!rows.length) return;
  for(let i=0;i<rows.length;i+=6) {
    const a=new Alert();
    a.title="Schedule · Details";
    a.message=rows.slice(i,i+6).join("\n\n");
    if(i+6<rows.length) a.addAction("Next");
    a.addCancelAction("Close");
    if(await a.presentAlert()===-1) break;
  }
}
// Escape the embedded schedule before inserting it into the WebView script.
function calendarHTML(data,now) {
  const payload=JSON.stringify({name:CONFIG.name,today:zonedParts(now).key,index:data.index,
    issues:data.issues,cache:cacheLabel,types:TYPES}).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
:root{color-scheme:light dark;--bg:#f4f6fb;--paper:white;--ink:#17243c;--sub:#576781;--accent:#245ac9;--line:#dce3ee;--early:#2570cf;--late:#b65405;--night:#7645c2;--day:#00805f;--free:#667488;--unknown:#8793a7}
@media(prefers-color-scheme:dark){:root{--bg:#101624;--paper:#1c2639;--ink:#f2f5fc;--sub:#afbdd4;--accent:#91b7ff;--line:#344259;--early:#82bfff;--late:#ffb561;--night:#c4a4ff;--day:#69dbad;--free:#b4bfd0;--unknown:#8491a8}}
*{box-sizing:border-box}body{margin:auto;max-width:620px;padding:calc(16px + env(safe-area-inset-top)) 14px calc(28px + env(safe-area-inset-bottom));background:var(--bg);color:var(--ink);font:15px -apple-system,system-ui,sans-serif}
button{color:inherit;font:inherit;border:0;background:var(--paper);border-radius:12px;padding:0;cursor:pointer;touch-action:manipulation}
header,nav,.row,.keys{display:flex;align-items:center;gap:6px}header{justify-content:space-between;color:var(--sub);font-weight:600}header button{color:var(--accent);padding:10px 15px}
nav{margin:8px 0 12px}nav button{width:44px;height:44px;font-size:26px}h1{font-size:clamp(18px,5.6vw,25px);letter-spacing:-.6px;flex:1;text-align:center;margin:0}h2{font-size:17px;margin:0 0 9px}
.grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;text-align:center;font-variant-numeric:tabular-nums}
#week{font-weight:600;font-size:12px;color:var(--sub);margin-bottom:7px}
#days button{height:clamp(44px,12.6vw,60px);font-size:16px;font-weight:600;border-radius:11px;position:relative}
#days button[aria-current]{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
#days button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--accent)}
.marks{display:flex;justify-content:center;gap:2px;margin-top:6px;height:7px}
i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
i.end{background:linear-gradient(90deg,var(--c) 50%,transparent 50%);border:1px solid var(--c)}
i.unknown{background:none;border:1px dashed var(--unknown)}
.keys{flex-wrap:wrap;gap:7px 12px;font-size:12px;color:var(--sub);margin:14px 2px}
.keys span,.row{display:flex;gap:5px;align-items:center}
section,details{background:var(--paper);padding:15px;border-radius:17px;margin-top:12px}
.row{padding:9px 0 2px;flex-wrap:wrap}.row strong{margin-left:auto;font-variant-numeric:tabular-nums}
#stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 4px;color:var(--sub);font-size:12px}b{color:var(--ink);display:block;font-size:19px}
summary{font-weight:600;cursor:pointer}p{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;color:var(--sub)}
#warning{border:1px solid var(--late);margin:0 0 12px;padding:11px}
</style></head><body>
<header><span id="name"></span><button id="today">Today</button></header>
<nav><button id="prev" aria-label="Previous month">‹</button><h1 id="month" aria-live="polite"></h1><button id="next" aria-label="Next month">›</button></nav>
<details id="warning" hidden><summary id="status"></summary><p id="issues"></p></details>
<div id="week" class="grid"></div><div id="days" class="grid"></div><div id="legend" class="keys"></div>
<section aria-live="polite"><h2 id="date"></h2><div id="entries"></div></section>
<section><h2>Monthly summary</h2><div id="stats"></div></section>
<script>
const data=__PAYLOAD__;
const $=id=>document.getElementById(id);
const labels={early:data.types.early.label,day:"Day",late:"Late",night:"Night",end:"Night end",free:data.types.free.label,unknown:"Unknown"};
const months="January February March April May June July August September October November December".split(" ");
const week="Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split(" ");
const pad=n=>String(n).padStart(2,"0");
let selected=data.today;
function add(parent,tag,text,cls){
 const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;parent.appendChild(node);return node
}
function dot(parent,k,color=k){const node=add(parent,"i",undefined,k);node.style.setProperty("--c","var(--"+color+")")}
function kind(e){return e.phase==="end"?"end":e.type}
function title(e){return data.types[e.type].label+(e.phase==="end"?" ends":"")}
function time(e){return e.phase==="end"?"until "+e.end:e.start?e.start+"–"+e.end+(e.phase==="start"?" (+1)":""):""}
function lengthOf(y,m){return new Date(Date.UTC(y,m,0)).getUTCDate()}
function move(delta){
 const [y,m,d]=selected.split("-").map(Number), date=new Date(Date.UTC(y,m-1+delta,1));
 const year=date.getUTCFullYear(),month=date.getUTCMonth()+1;
 if(year<1000||year>9999)return;
 selected=year+"-"+pad(month)+"-"+pad(Math.min(d,lengthOf(year,month)));render()
}
function render(){
 const [y,m,d]=selected.split("-").map(Number),base=selected.slice(0,8),offset=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
 $("month").textContent=months[m-1]+" "+y;
 const grid=$("days");grid.textContent="";
 for(let n=0;n<offset;n++)add(grid,"span");
 const counts={early:0,day:0,late:0,night:0,free:0,unknown:0};
 for(let i=1;i<=lengthOf(y,m);i++){
  const key=base+pad(i),list=data.index[key]||[{type:"unknown"}],btn=add(grid,"button",i);
  btn.setAttribute("aria-label",i+" "+$("month").textContent+", "+list.map(e=>title(e)+" "+time(e)).join(", "));
  btn.setAttribute("aria-pressed",String(key===selected));
  if(key===data.today)btn.setAttribute("aria-current","date");
  const marks=add(btn,"span",undefined,"marks");
  list.forEach((e,j)=>{if(j<3)dot(marks,kind(e),e.type);if(kind(e)!=="end")counts[kind(e)]++});
  if(list.every(e=>e.phase==="end"&&e.type==="late"))counts.unknown++;
  btn.onclick=()=>{selected=key;render()};
 }
 $("date").textContent=(selected===data.today?"Today · ":"")+week[(offset+d-1)%7]+", "+d+" "+months[m-1];
 $("entries").textContent="";
 for(const e of data.index[selected]||[{type:"unknown"}]){
  const row=add($("entries"),"div",undefined,"row");dot(row,kind(e),e.type);add(row,"span",title(e));add(row,"strong",time(e))
 }
 $("stats").textContent="";
 for(const k in counts){const cell=add($("stats"),"div");add(cell,"b",counts[k]);add(cell,"span",labels[k])}
}
$("name").textContent=data.name;
if(data.issues.length||data.cache){$("warning").hidden=false;$("status").textContent=data.cache||"warnings";$("issues").textContent=data.issues.join("\\n\\n")}
week.forEach(w=>add($("week"),"span",w.slice(0,2)));
for(const k in labels){const cell=add($("legend"),"span");dot(cell,k,k==="end"?"night":k);add(cell,"span",labels[k])}
$("prev").onclick=()=>move(-1);$("next").onclick=()=>move(1);$("today").onclick=()=>{selected=data.today;render()};
render();
</script></body></html>
`.replace("__PAYLOAD__",()=>payload);
}
async function showCalendar(data,now) {
  const view=new WebView();
  await view.loadHTML(calendarHTML(data,now));
  await view.present(true);
}

function dynamic(pair) { return Color.dynamic(new Color(pair[0]), new Color(pair[1])); }
const col = name => dynamic(CONFIG.palette[name]);
const ink = type => dynamic(CONFIG.palette[type].ink);
const cardColor = type => dynamic(CONFIG.palette[type].card);
function text(parent, value, size, color, weight="regular", lines=1) {
  const t = parent.addText(value);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.72;
  return t;
}
function icon(parent, name, size, color) {
  const symbol = SFSymbol.named(name);
  if (!symbol) return;
  const img = parent.addImage(symbol.image);
  img.imageSize = new Size(size,size); img.tintColor = color;
}
function horizontal(parent) { const s=parent.addStack(); s.layoutHorizontally(); s.centerAlignContent(); return s; }
function vertical(parent) { const s=parent.addStack(); s.layoutVertically(); return s; }
function header(widget, key, small) {
  const row=horizontal(widget); row.spacing=5;
  if(cacheLabel) {
    text(row,cacheLabel,small?10:11,col("text"),"bold");
    return;
  }
  icon(row,"calendar",13,col("secondary"));
  text(row, CONFIG.name, small?12:11,col("text"),"bold");
  row.addSpacer();
  if (!small) text(row,monthLabel(key),10,col("secondary"),"semibold");
}
function smallRow(widget, key, e, today) {
  const panel=vertical(widget); panel.cornerRadius=9;
  panel.backgroundColor=today?cardColor(e.type):col("surface");
  panel.setPadding(4,7,4,7); panel.spacing=1;
  const top=horizontal(panel); top.spacing=3;
  text(top,`${today?"TODAY":"TOMORROW"} · ${weekday(key)} ${shortDate(key)}`,9,col("secondary"),"semibold");
  top.addSpacer();
  icon(top,TYPES[e.type].icon,10,ink(e.type));
  if (e.phase === "unknown") {
    text(panel,shiftTitle(e),10,ink(e.type),"semibold",2);
  } else {
    const label=shiftTitle(e);
    text(panel,label,10,ink(e.type),"semibold");
    if (e.phase!=="free") text(panel,shiftTime(e,true),e.multiple?10:13,col("text"),"bold");
  }
}
function mainCard(row,key,e,today,large=false) {
  const panel=vertical(row); panel.cornerRadius=12;
  panel.backgroundColor=today?cardColor(e.type):col("surface");
  if (!today) { panel.borderWidth=1; panel.borderColor=col("line"); }
  panel.setPadding(large?9:7,9,large?9:7,9); panel.spacing=2;
  panel.size=new Size(0,large?94:84);
  const top=horizontal(panel); top.spacing=3;
  text(top,`${today?"TODAY":"TOMORROW"} · ${shortDate(key)}`,10,col("secondary"),"bold");
  top.addSpacer();
  icon(top,TYPES[e.type].icon,13,ink(e.type));
  text(panel,weekday(key,true),large?12:11,col("secondary"));
  if (e.phase === "unknown") {
    text(panel,shiftTitle(e),12,ink(e.type),"semibold",2);
  } else if (e.phase === "free") {
    text(panel,TYPES.free.label,21,ink(e.type),"bold");
  } else {
    text(panel,shiftTitle(e),large?11:10,ink(e.type),"semibold");
    text(panel,shiftTime(e,true),e.multiple?11:(large?20:18),col("text"),"bold");
  }
  panel.addSpacer();
}
function nextLine(widget,data,now,large=false) {
  const row=horizontal(widget); row.spacing=6;
  if (large) {
    row.backgroundColor=col("surface"); row.cornerRadius=9;
    row.setPadding(5,8,5,8); row.size=new Size(0,26);
  }
  icon(row,"clock",11,col("secondary"));
  const next=nextShift(data,now);
  const today=zonedParts(now).key;
  let label="Next shift unknown";
  if (next) {
    const day=next.key===today?"today":next.key===addDays(today,1)?"tomorrow":`${weekday(next.key)}, ${shortDate(next.key)}`;
    label=`Next shift ${day} · ${next.start}`;
  }
  text(row,label,10,col("secondary"),"semibold");
  row.addSpacer();
}
function forecastRow(widget,key,e) {
  const row=horizontal(widget); row.spacing=6;
  row.backgroundColor=col("surface"); row.cornerRadius=7;
  row.setPadding(3,8,3,8); row.size=new Size(0,23);
  const dateCell=horizontal(row); dateCell.size=new Size(62,0);
  text(dateCell,`${weekday(key)} ${shortDate(key)}`,11,col("secondary"),"semibold");
  icon(row,TYPES[e.type].icon,12,ink(e.type));
  if (e.phase==="unknown") { text(row,shiftTitle(e),10,ink(e.type),"semibold"); row.addSpacer(); }
  else {
    text(row,shiftTitle(e),11,ink(e.type),"semibold");
    row.addSpacer();
    if (e.phase!=="free") text(row,shiftTime(e,true),e.multiple?10:12,col("text"),"semibold");
  }
}
function createWidget(data,now,family) {
  const widget=new ListWidget(); widget.backgroundColor=col("background");
  const key=zonedParts(now).key, tomorrow=addDays(key,1);
  const small=family==="small", large=family==="large";
  const padding=small?9:large?11:10;
  widget.spacing=0;
  widget.setPadding(padding,padding,padding,padding);
  header(widget,key,small);
  widget.addSpacer(small?4:6);
  if (small) {
    smallRow(widget,key,entryFor(data,key,now),true); widget.addSpacer(4);
    smallRow(widget,tomorrow,entryFor(data,tomorrow),false);
    widget.addSpacer();
  } else {
    const cards=horizontal(widget); cards.spacing=8;
    mainCard(cards,key,entryFor(data,key,now),true,large);
    mainCard(cards,tomorrow,entryFor(data,tomorrow),false,large);
    if (large) {
      widget.addSpacer(9);
      const heading=horizontal(widget);
      text(heading,"NEXT 5 DAYS",10,col("secondary"),"bold");
      heading.addSpacer();
      text(heading,`${shortDate(addDays(key,2))}–${shortDate(addDays(key,6))}`,10,col("secondary"));
      widget.addSpacer(5);
      for(let i=2;i<=6;i++) {
        const d=addDays(key,i);
        forecastRow(widget,d,entryFor(data,d));
        if(i<6) widget.addSpacer();
      }
      if (CONFIG.showNextShift) {
        widget.addSpacer();
        nextLine(widget,data,now,true);
      }
    } else {
      widget.addSpacer();
      if (CONFIG.showNextShift) nextLine(widget,data,now);
    }
  }
  widget.refreshAfterDate=nextRefresh(data,now);
  return widget;
}

async function main() {
  const family=config.runsInWidget ? (config.widgetFamily || "medium") : CONFIG.previewSize;
  const size=["small","medium","large"].includes(family)?family:"small";
  let widget;
  try {
    if (CONFIG.clearCache) {
      if (!config.runsInApp) throw new ScheduleError("Cache clearing enabled");
      await clearCache();
      Script.complete();
      return;
    }
    const now=(!config.runsInWidget && CONFIG.previewDate)?localInstant(CONFIG.previewDate,"12:00"):new Date();
    const data=await loadPlans(now);
    if(config.runsInApp && CONFIG.calendarInApp) {
      await showCalendar(data,now);
      Script.complete();
      return;
    }
    if(config.runsInApp) await details(data);
    widget=createWidget(data,now,size);
    if(config.runsInWidget) widget.url="scriptable:///run?scriptName="+encodeURIComponent(Script.name());
  } catch(error) {
    widget=new ListWidget(); widget.backgroundColor=col("background"); widget.setPadding(12,12,12,12);
    text(widget,"Check schedule",14,col("text"),"bold"); widget.addSpacer(5);
    text(widget,error instanceof ScheduleError ? error.message : "Check folder access and schedule format.",11,col("secondary"),"regular",5);
    if(config.runsInWidget) widget.url="scriptable:///run?scriptName="+encodeURIComponent(Script.name());
    widget.refreshAfterDate=new Date(Date.now()+15*60000);
  }
  if(config.runsInWidget) Script.setWidget(widget);
  else if(size==="small") await widget.presentSmall();
  else if(size==="large") await widget.presentLarge();
  else await widget.presentMedium();
  Script.complete();
}
await main();
