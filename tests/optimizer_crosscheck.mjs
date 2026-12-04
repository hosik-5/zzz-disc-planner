// ZZZ 옵티마이저(frzyc/genshin-optimizer libs/zzz)가 손으로 적은 효과 시트와 플래너가 원문에서 뽑은 효과를 수치로 맞대 본다.
// 옵티마이저 코드는 실행하지 않고 글자로 읽는다(수치 매핑 dm 객체와 시트의 registerBuff 블록).
// 사용: node tests/optimizer_crosscheck.mjs <옵티마이저 libs/zzz 폴더> [--all]
//   옵티마이저 받기(필요한 부분만): git clone --depth 1 --filter=blob:none --sparse https://github.com/frzyc/genshin-optimizer.git <폴더>
//     → 그 폴더에서 git sparse-checkout set libs/zzz/stats libs/zzz/formula/src/data
// 출력: 대상(에이전트·엔진·세트)마다
//   [옵티마이저만] 옵티마이저에 있는 자기 자신 대상 피해 관련 버프인데 같은 스탯·같은 수치(스택 배수 포함)의 플래너 효과가 없음
//   [플래너만]     플래너 효과인데 옵티마이저에 같은 스탯·수치가 없음(잘못 읽었거나 옵티마이저에 없음)
// 수치 판정이라 우연히 같은 수치가 겹치면 놓칠 수 있고, 조건·대상까지는 비교하지 않는다. 결과는 사람이 원문과 함께 확인한다.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const [zzzDir, ...flags] = process.argv.slice(2);
if (!zzzDir || !existsSync(join(zzzDir, 'stats', 'src', 'allStat_gen.json'))) {
  console.error('사용: node tests/optimizer_crosscheck.mjs <옵티마이저 libs/zzz 폴더> [--all]'); process.exit(2);
}
const ALL = flags.includes('--all');
const here = dirname(fileURLToPath(import.meta.url));
const ctx = { window: {} };
vm.runInNewContext(readFileSync(resolve(here, '..', 'gamedata.js'), 'utf8'), ctx);
const G = ctx.window.ZZZ_DATA;
const allStat = JSON.parse(readFileSync(join(zzzDir, 'stats', 'src', 'allStat_gen.json'), 'utf8'));

/* ---------- dm 객체 읽기 (data_gen.경로 · data_gen[o++] 만 쓰는 단순한 객체 리터럴) ---------- */
function parseDm(text, dataGen, file) {
  const at = text.indexOf('const dm = {');
  if (at < 0) return {};
  let i = text.indexOf('{', at), o = 0;
  const bad = [];
  const ws = () => { for (;;) { while (/\s/.test(text[i])) i++; if (text.startsWith('//', i)) { i = text.indexOf('\n', i); continue; } return; } };
  function evalExpr(src) {
    src = src.replace(/\s+as\s+const\s*$/, '').replace(/\s+/g, '');
    const m = /^data_gen((?:\??\.\w+|\??\.?\[(?:\d+|o\+\+|'[^']*')\])*)(?:\?\?(.+))?$/s.exec(src);
    if (!m) { bad.push(src.slice(0, 40)); return undefined; }
    let v = dataGen;
    for (const p of m[1].match(/\??\.\w+|\??\.?\[[^\]]+\]/g) || []) {
      const k = p.replace(/^\?/, '').replace(/^\./, '');
      const key = k.startsWith('[') ? k.slice(1, -1) : k;
      const idx = key === 'o++' ? o++ : /^\d+$/.test(key) ? +key : key.replace(/'/g, '');
      v = v == null ? undefined : v[idx];
    }
    if (v === undefined && m[2]) { try { v = JSON.parse(m[2].trim()); } catch { v = undefined; } }
    return v;
  }
  function obj() {
    const out = {}; i++; // '{'
    for (;;) {
      ws();
      if (text[i] === '}') { i++; return out; }
      if (text[i] === ',') { i++; continue; }
      const km = /^(?:'([^']*)'|"([^"]*)"|(\w+))\s*:/.exec(text.slice(i, i + 200));
      if (!km) { bad.push('키 읽기 실패 ' + text.slice(i, i + 30)); return out; }
      const key = km[1] ?? km[2] ?? km[3];
      i += km[0].length; ws();
      if (text[i] === '{') { out[key] = obj(); continue; }
      let d = 0, s = i;
      for (; i < text.length; i++) {
        const ch = text[i];
        if ('([{'.includes(ch)) d++;
        else if (')]}'.includes(ch)) { if (d === 0) break; d--; } else if (ch === ',' && d === 0) break;
      }
      out[key] = evalExpr(text.slice(s, i));
    }
  }
  const dm = obj();
  if (bad.length) console.error(`dm 읽기 실패(${file}): ${bad.slice(0, 3).join(' | ')}`);
  return dm;
}
function wengineParams(key) {
  const ph = allStat.wengine[key]?.phase || [];
  if (!ph.length) return [];
  return ph[0].params.map((_, j) => [-1, ...ph.map(p => p.params[j])]);
}

/* ---------- 시트의 registerBuff 블록 ---------- */
function argsOf(text, open) { // open = '(' 위치. 최상위 쉼표로 나눈 인자 문자열들과 닫는 위치
  let d = 0, s = open + 1; const args = [];
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') { const e = text.indexOf(ch, i + 1); i = e; continue; }
    if ('([{'.includes(ch)) d++;
    else if (')]}'.includes(ch)) { d--; if (d === 0) { args.push(text.slice(s, i)); return { args, end: i }; } }
    else if (ch === ',' && d === 1) { args.push(text.slice(s, i)); s = i + 1; }
  }
  return { args, end: text.length };
}
function constDef(text, id) { // const id = <식> 의 식
  const m = new RegExp(`const\\s+${id}\\s*=`).exec(text);
  if (!m) return '';
  let i = m.index + m[0].length, d = 0;
  for (; i < text.length; i++) { const ch = text[i]; if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--; else if (ch === '\n' && d === 0 && !/^\s*[.)]/.test(text.slice(i + 1, i + 40))) break; }
  return text.slice(m.index + m[0].length, i);
}
function getPath(dm, path) { let v = dm; for (const k of path.split('.').filter(Boolean)) v = v?.[k]; return v; }
function nums(v, out) {
  if (typeof v === 'number') { if (v !== -1) out.push(v); }
  else if (Array.isArray(v)) v.forEach(x => nums(x, out));
  return out;
}
const RELEVANT = new Set(['buff_', 'atk', 'atk_', 'hp', 'hp_', 'def', 'def_', 'crit_', 'crit_dmg_', 'dmg_', 'common_dmg_', 'sheer_dmg_', 'resIgn_', 'resRed_',
  'defRed_', 'defIgn_', 'dmgInc_', 'pen', 'pen_', 'anomProf', 'anomMas', 'anomMas_', 'impact', 'impact_', 'sheerForce', 'laceration_dmg_', 'sharp_dmg_',
  'anom_crit_', 'anom_crit_dmg_']);
// 플래너에 계산 칸이 없는 피해 관련 버프 (따로 센다)
const NO_SLOT = new Set(['anom_mv_mult_', 'mv_mult_', 'flat_dmg', 'anom_flat_dmg', 'anom_base_', 'direct_dmg_', 'addl_disorder_']);
const ATTRS = new Set(['physical', 'fire', 'ice', 'electric', 'ether', 'wind', 'lumiflux']);
function readSheet(file, dm) {
  const text = readFileSync(file, 'utf8');
  // 스택 수 후보: allNumConditionals(key, true, 0, N) 의 N, dm 이름에 stack/max 가 든 정수
  const stacks = new Set([2, 3, 4, 5, 6, 8, 10, 12, 15, 20]);
  for (const m of text.matchAll(/allNumConditionals\([^)]*\)/g)) for (const r of m[0].matchAll(/dm((?:\.\w+)+)|(\d+)\s*\)/g)) nums(r[1] ? getPath(dm, r[1]) : +r[2], []).forEach(n => Number.isInteger(n) && stacks.add(n));
  const buffs = [];
  for (const m of text.matchAll(/registerBuff\(/g)) {
    const { args } = argsOf(text, m.index + m[0].length - 1);
    const name = (args[0] || '').trim().replace(/^['"]|['"]$/g, '');
    let expr = args[1] || '';
    if (/^\s*\w+\s*$/.test(expr)) expr = constDef(text, expr.trim());
    // 버프 대상: ownBuff.combat.crit_.add(...) · teamBuff.combat.dmg_.fire.add(...) · 세트 시트는 own.combat...add(...)
    const t = /\b(own|team|notOwn|enemy)(Buff|Debuff)?\.(\w+)\.(\w+)(?:\.(\w+))?\.add(?:With\w+)?\(/.exec(expr);
    if (!t) continue;
    const who = t[1], q = t[4], attr = ATTRS.has(t[5]) ? t[5] : null;
    const dt = /add(?:With(?:Dmg|Skill)Type)\(\s*'(\w+)'/.exec(expr)?.[1] || null;
    const vals = [];
    for (const r of expr.matchAll(/\bdm((?:\.\w+)+)/g)) nums(getPath(dm, r[1]), vals);
    for (const r of expr.matchAll(/(?<![\w.])(\d*\.\d+|\d+)(?![\w.])/g)) { const n = +r[1]; if (n !== 0 && n !== 1) vals.push(n); }
    const mind = /cmpGE\(\s*char\.mindscape\s*,\s*(\d)/.exec(expr)?.[1];
    buffs.push({ name, who, q, attr, dt, vals: [...new Set(vals)], mind: mind ? +mind : 0, expr });
  }
  return { buffs, stacks: [...stacks] };
}

/* ---------- 비교 ---------- */
// 같은 계산 칸으로 묶는다
// 피해 보너스는 속성까지 구분한다(dmg = 속성 없음, dmg.fire = 불 속성). 속성 없는 쪽은 어느 속성과도 맞는 것으로 본다(sameStat)
function canon(s, attr) {
  if (!s) return s;
  if (s === 'dmg_' || s === 'common_dmg_' || s === 'elem_' || s === 'sheer_dmg_') return attr ? 'dmg.' + attr : 'dmg';
  // 플래너 anomDmg_(속성 이상 피해 증가, 따로 곱함) = 옵티마이저 buff_(피해 종류 태그가 붙은 별도 곱 구간)
  if (s === 'anomDmg_' || s === 'buff_') return 'anomDmg_';
  const em = /^(physical|fire|ice|electric|ether|wind|lumiflux)_dmg_$/.exec(s);
  if (em) return 'dmg.' + em[1];
  return { resRed_: 'res', resIgn_: 'res', defRed_: 'defign', defIgn_: 'defign', defIgnAll_: 'defign', dmgInc_: 'taken', dmgTaken_: 'taken', anomTaken_: 'taken',
    laceration_dmg_: 'lac_', lac_: 'lac_', sharp_dmg_: 'sharp_', sharp_: 'sharp_', anom_crit_: 'anomCrit_', anomCrit_: 'anomCrit_', anom_crit_dmg_: 'anomCritDmg_', anomCritDmg_: 'anomCritDmg_' }[s] || s;
}
const sameStat = (a, b) => a === b || (a.startsWith('dmg') && b.startsWith('dmg') && (a === 'dmg' || b === 'dmg'));
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
function valMatch(pv, ov, stacks) {
  for (const p of pv) for (const x of ov) {
    if (near(p, x)) return true;
    for (const k of stacks) if (near(p, x * k)) return true;
    if (near(p * 100, x) || near(p, x * 100)) return true; // % 표기 차이
  }
  return false;
}
// 플래너 효과 → [{stat, vals, text}]
function plannerChar(c) {
  const out = [];
  for (const r of c.auto || []) {
    const vals = [...(r.core || []), ...(r.pot || [])];
    for (const cv of r.convs || []) if (cv?.cap != null) vals.push(cv.cap);
    out.push({ stat: canon(r.stat, r.attr), vals: [...new Set(vals)], text: r.text, src: r.src, why: r.why || '' });
  }
  for (const r of c.rules || []) {
    const by = {};
    for (const fx of r.fx || []) for (const e of fx || []) { const k = canon(e.dst); (by[k] ||= new Set()); for (const v of [e.add, e.ratio, e.cap, e.perLvl]) if (typeof v === 'number' && v) by[k].add(v); }
    for (const [k, s] of Object.entries(by)) out.push({ stat: k, vals: [...s], text: r.name, src: '규칙(CHAR_RULES)', why: '' });
  }
  return out;
}
function plannerEngine(w) { return (w.fx || []).map(x => ({ stat: canon(x.stat, x.attr), vals: x.vals || [], text: x.text, why: x.why || '' })); }
function plannerSet(d) { return (d.fx4 || []).map(x => ({ stat: canon(x.stat, x.attr), vals: [x.val, ...(x.steps || []).map(s => s[1])].filter(v => typeof v === 'number'), text: x.text, why: x.why || '' })); }

function compare(label, sheet, mine, selfOnly) {
  // 옵티마이저가 아직 틀만 만든 시트(m6_dmg_·team_dmg_·enemy_defRed_ 자리표시)는 비교하지 않는다
  const stub = sheet.buffs.length && sheet.buffs.every(b => ['m6_dmg_', 'team_dmg_', 'enemy_defRed_'].includes(b.name));
  if (stub) return { label, stub: true, optOnly: [], plOnly: [], noSlot: [], total: 0, mineN: mine.length };
  const own = sheet.buffs.filter(b => RELEVANT.has(b.q) && (b.who !== 'notOwn'));
  const noSlot = sheet.buffs.filter(b => NO_SLOT.has(b.q));
  const optOnly = own.filter(b => !mine.some(p => sameStat(p.stat, canon(b.q, b.attr)) && valMatch(p.vals, b.vals, sheet.stacks)));
  const plOnly = mine.filter(p => p.vals.length && !sheet.buffs.some(b => sameStat(canon(b.q, b.attr), p.stat) && valMatch(p.vals, b.vals, sheet.stacks)));
  return { label, optOnly, plOnly, noSlot, total: own.length, mineN: mine.length };
}

const zf = (p) => join(zzzDir, ...p.split('/'));
const reports = [];
const fmt = (v) => v.slice(0, 6).map(x => +x.toFixed(4)).join('/');
// 에이전트
for (const f of readdirSync(zf('formula/src/data/char/sheets')).filter(f => f.endsWith('.ts'))) {
  const key = f.slice(0, -3);
  if (!G.chars[key] || !allStat.char[key]) continue;
  const mp = zf(`stats/src/mappedStats/char/maps/${key}.ts`);
  const dm = existsSync(mp) ? parseDm(readFileSync(mp, 'utf8'), allStat.char[key], key) : {};
  reports.push({ kind: '에이전트', key, ko: G.chars[key].ko, ...compare(key, readSheet(zf(`formula/src/data/char/sheets/${f}`), dm), plannerChar(G.chars[key])) });
}
// W-엔진
for (const f of readdirSync(zf('formula/src/data/wengine/sheets')).filter(f => f.endsWith('.ts'))) {
  const key = f.slice(0, -3);
  if (!G.wengines[key] || !allStat.wengine[key]) continue;
  const mp = zf(`stats/src/mappedStats/wengine/maps/${key}.ts`);
  const dm = existsSync(mp) ? parseDm(readFileSync(mp, 'utf8'), wengineParams(key), key) : {};
  reports.push({ kind: '엔진', key, ko: G.wengines[key].ko, ...compare(key, readSheet(zf(`formula/src/data/wengine/sheets/${f}`), dm), plannerEngine(G.wengines[key])) });
}
// 디스크 세트 (4세트 효과, 수치는 시트에 직접 적혀 있음)
for (const f of readdirSync(zf('formula/src/data/disc/sheets')).filter(f => f.endsWith('.ts'))) {
  const key = f.slice(0, -3);
  if (!G.discs[key]) continue;
  const sh = readSheet(zf(`formula/src/data/disc/sheets/${f}`), {});
  sh.buffs = sh.buffs.filter(b => /set4|4/.test(b.name) || /cmpGE\([^,]+,\s*4/.test(b.expr));
  reports.push({ kind: '세트', key, ko: G.discs[key].ko, ...compare(key, sh, plannerSet(G.discs[key])) });
}

let nOpt = 0, nPl = 0, nNo = 0;
const stubs = reports.filter(r => r.stub).map(r => r.ko);
for (const r of reports) {
  nOpt += r.optOnly.length; nPl += r.plOnly.length; nNo += r.noSlot.length;
  if (!r.optOnly.length && !r.plOnly.length && !(ALL && r.noSlot.length)) continue;
  console.log(`\n## ${r.kind} ${r.ko} (${r.key}) 옵티마이저 ${r.total} · 플래너 ${r.mineN}`);
  for (const b of r.optOnly) console.log(`  [옵티마이저만] ${b.name}: ${b.who} ${b.q}${b.attr ? '.' + b.attr : ''}${b.dt ? ' (' + b.dt + ')' : ''} = ${fmt(b.vals)}${b.mind ? ` · ${b.mind}돌파` : ''}`);
  for (const p of r.plOnly) console.log(`  [플래너만] ${p.stat} = ${fmt(p.vals)}${p.why ? ' (' + p.why + ')' : ''} · ${(p.src ? p.src + ' · ' : '')}${(p.text || '').slice(0, 70)}`);
  if (ALL) for (const b of r.noSlot) console.log(`  [계산 칸 없음] ${b.name}: ${b.q}${b.dt ? ' (' + b.dt + ')' : ''} = ${fmt(b.vals)}`);
}
if (stubs.length) console.log(`\n옵티마이저 시트가 빈 틀이라 비교하지 않음: ${stubs.join(', ')}`);
console.log(`\n합계: 대상 ${reports.length} · 옵티마이저만 ${nOpt} · 플래너만 ${nPl} · 계산 칸 없음 ${nNo}`);
