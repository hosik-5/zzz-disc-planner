// 헤드리스 크롬으로 페이지를 열어 JSON 불러오기·에이전트 선택·조합 찾기를 실행하고
// 콘솔 오류, 화면 캡처, 탐색 결과 = 전수 조사 결과인지 확인한다.
// 사용: node tests/browser_check.mjs <ZOD json 경로> <캡처 저장 폴더> [에이전트 키]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [jsonPath, outDir, agent = 'Yidhari'] = process.argv.slice(2);
if (!jsonPath || !outDir) { console.error('사용: node tests/browser_check.mjs <json> <outDir> [agent]'); process.exit(2); }
const page = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href;
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'zdp-check-'));
// 포트는 크롬이 비어 있는 것을 고르고 프로필의 DevToolsActivePort 에 적는다
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 200 && !ws; i++) {
  try {
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim();
    const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page');
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl);
  } catch { /* 대기 */ }
  if (!ws) await sleep(250);
}
if (!ws) { chrome.kill(); throw Error('크롬 디버깅 포트에 연결하지 못함'); }
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
};
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, name), Buffer.from(s.result.data, 'base64'));
};
const waitFor = async (expr, ms = 120000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr)) return true; await sleep(200); } throw Error('시간 초과: ' + expr); };

try {
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: page }); await sleep(800);
  await shot('0_landing.png');
  const doc = await send('DOM.getDocument');
  const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#fileInput' });
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [resolve(jsonPath)] });
  await waitFor(`!!(S.raw && S.discs.length)`);
  console.log('상태:', await ev(`document.querySelector('#dataStatus').innerText`));
  await ev(`closeModal(); openAgentPicker()`); await sleep(2500); await shot('0b_agents.png');
  await ev(`closeModal(); selectAgent(${JSON.stringify(agent)})`); await sleep(2500);
  // 이미지: onerror 로 img 가 지워지면 못 읽은 것
  console.log('이미지:', await ev(`JSON.stringify({ 표시: document.querySelectorAll('.pic img').length, 실패: [...document.querySelectorAll('.pic')].filter(p => !p.querySelector('img') && !p.classList.contains('none')).length })`));
  await shot('1_current.png');
  await ev(`settings().stage='combat'; render()`); await sleep(800); await shot('1b_combat.png');
  console.log('전투 진입 스탯:', await ev(`JSON.stringify(Object.fromEntries(Object.entries(statsOfDiscs(S.equipped).f).filter(([k,v])=>typeof v==="number").map(([k,v])=>[k,+v.toFixed(4)])))`));
  console.log('고유 효과:', await ev(`JSON.stringify(effectList().map(x => [x.name.slice(0,30), x.stage, x.on, x.why]))`));
  console.log('스탯 가치:', await ev(`(()=>{const r=statValues(S.equipped, settings().obj);return JSON.stringify({obj:settings().obj, base:Math.round(r.base), subs:r.subs.map(x=>[x.k,+x.pct.toFixed(2)]), mains:r.mains.map(m=>[m.slot,m.list.map(x=>[x.k,+x.pct.toFixed(2),x.cur])])})})()`));
  await ev(`document.querySelector('.vlist')?.closest('.card')?.scrollIntoView()`); await sleep(300); await shot('1c_values.png');
  await ev(`settings().stage='town'; render()`);
  // 디스크 관리: 중복·상위호환 배지가 보이고, 누르면 비교 창이 열리는지
  console.log('디스크 관리 배지:', await ev(`(() => { setView('discs'); const f = dmState(); Object.assign(f, { mode: 'all', set: '', slot: 0, main: '', noEq: false, noLock: false }); f.grades = agentGrades(S.charKey); renderDiscView();
    const n = (q) => document.querySelectorAll('#discView ' + q).length; return JSON.stringify({ 상위호환: n('[data-cmp=dom]'), 중복: n('[data-cmp=same]') }); })()`));
  await shot('5_discmgr.png');
  for (const k of ['same', 'dom']) {
    const r = await ev(`(() => { const b = document.querySelector('#discView [data-cmp=${k}]'); if (!b) return '배지 없음'; b.click();
      return document.querySelector('#modalTitle').textContent + ' · 열 ' + (document.querySelectorAll('#modalBody .dccmp th').length - 1) + ' · 행 ' + document.querySelectorAll('#modalBody .dccmp tr').length; })()`);
    console.log('비교 창', k, ':', r); await sleep(800); await shot(`5_cmp_${k}.png`); await ev(`closeModal()`);
  }
  await ev(`dmState().mode = 'same'; renderDiscView()`); console.log('중복 보기 배지:', await ev(`document.querySelectorAll('#discView [data-cmp=same]').length`));
  await ev(`dmState().mode = 'all'; renderDiscView(); setView('plan')`);
  console.log('장비창 스탯:', await ev(`JSON.stringify(Object.fromEntries(Object.entries(statsOfDiscs(S.equipped).f).filter(([k,v])=>typeof v==="number").map(([k,v])=>[k,+v.toFixed(4)])))`));

  // 탐색 정확도: 세트를 고정하고 전수 조사와 비교한다.
  // (1) 후보 디스크(같은 세트·칸에서 관련 스탯이 모두 같거나 낮은 디스크를 뺀 것)만의 전수 조사 상위 30 = 탐색 결과 30
  // (2) 모든 디스크 전수 조사 1위 = 탐색 1위
  const check = await ev(`(() => {
    const st = settings();
    st.others = true; Object.assign(st, setSel([], [])); st.mains = {4:[],5:[],6:[]};
    const cnt = {}; for (const d of S.discs) cnt[d.setKey] = (cnt[d.setKey]||0)+1;
    const top = Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
    // 4세트 효과 계산도 확인하도록, 지금 장착에 4세트가 있으면 그 세트를 4세트로 쓴다
    const eq = statsOfDiscs(S.equipped).cnt; const eq4 = Object.keys(eq).find(k => eq[k] >= 4);
    Object.assign(st, setSel([eq4 || top[0]], [top.find(k => k !== (eq4 || top[0]))]));
    const base = statsOfDiscs(S.equipped).f;
    st.targets = { crit_: String(Math.round(base.crit_*100) - 5) };
    const only = new Set([st.set4, st.set2]);
    const all = [1,2,3,4,5,6].map(s => S.discs.filter(d => +d.slotKey===s && only.has(d.setKey) && !(st.noTrash && d.trash)).map(d=>d.idx));
    const cand = buildCandidates().map(s => s.list.map(x => x.d.idx));
    const tl = targetList(); const bf = baseFor();
    const brute = (pool) => { const res = []; const pick = [];
      (function rec(i){ if (i===6){ const c={}; for(const id of pick){const k=S.discs[id].setKey;c[k]=(c[k]||0)+1;}
          if((c[st.set4]||0)<4||(c[st.set2]||0)<2) return;
          const r = statsOfDiscs(pick, bf); if (deficitOf(r.f, tl) > 0) return;
          res.push(+scoreOf(r.f, st.obj, r.B).toFixed(3)); return; }
        for (const id of pool[i]) { pick[i]=id; rec(i+1); } })(0);
      return res.sort((a,b)=>b-a); };
    const full = brute(all), part = brute(cand);
    return JSON.stringify({ set4: st.set4, set2: st.set2, fullFeasible: full.length, fullTop1: full[0], candTop30: part.slice(0,30), cand: cand.map(x=>x.length).join('/') });
  })()`);
  const chk = JSON.parse(check);
  console.log('전수 조사:', JSON.stringify({ ...chk, candTop30: chk.candTop30.slice(0, 5) }));
  await ev(`renderSearch()`);
  await ev(`startSearch()`);
  await waitFor(`!S.running`);
  const got = JSON.parse(await ev(`JSON.stringify({ info: S.runInfo, top: S.results.map(r => +scoreOf(statsOfDiscs(r.ids).f, settings().obj, baseFor().B).toFixed(3)) })`));
  console.log('탐색 결과:', got.info, JSON.stringify(got.top.slice(0, 5)));
  const diff = got.top.findIndex((v, i) => v !== chk.candTop30[i]);
  console.log('후보 전수 조사 30개 일치:', diff < 0 && got.top.length === chk.candTop30.length ? '예' :
    `아니오 (${diff + 1}위부터: 탐색 ${JSON.stringify(got.top.slice(diff, diff + 4))} / 전수 ${JSON.stringify(chk.candTop30.slice(diff, diff + 4))})`);
  console.log('전체 1위 일치:', got.top[0] === chk.fullTop1 ? '예' : '아니오');
  await sleep(800); await shot('2_search.png');

  // 유효 옵션 점수 정렬도 같은 세트·목표로 전수 조사와 비교
  const rchk = JSON.parse(await ev(`(() => {
    const st = settings(); const keepObj = st.obj; st.obj = 'roll';
    const only = new Set([st.set4, st.set2]);
    const all = [1,2,3,4,5,6].map(s => S.discs.filter(d => +d.slotKey===s && only.has(d.setKey) && !(st.noTrash && d.trash)).map(d=>d.idx));
    const cand = buildCandidates().map(s => s.list.map(x => x.d.idx));
    const tl = targetList(); const bf = baseFor();
    const brute = (pool) => { const res = []; const pick = [];
      (function rec(i){ if (i===6){ const c={}; for(const id of pick){const k=S.discs[id].setKey;c[k]=(c[k]||0)+1;}
          if((c[st.set4]||0)<4||(c[st.set2]||0)<2) return;
          const r = statsOfDiscs(pick, bf); if (deficitOf(r.f, tl) > 0) return;
          res.push(r.f.roll); return; }
        for (const id of pool[i]) { pick[i]=id; rec(i+1); } })(0);
      return res.sort((a,b)=>b-a); };
    const full = brute(all), part = brute(cand);
    return JSON.stringify({ fullTop1: full[0], candTop30: part.slice(0,30), keepObj });
  })()`));
  await ev(`renderSearch(); startSearch()`);
  await waitFor(`!S.running`);
  const rgot = JSON.parse(await ev(`JSON.stringify(S.results.map(r => statsOfDiscs(r.ids).f.roll))`));
  console.log('유효 옵션 정렬:', JSON.stringify(rgot.slice(0, 5)), '후보 전수 30개 일치:', JSON.stringify(rgot) === JSON.stringify(rchk.candTop30) ? '예' : '아니오 ' + JSON.stringify(rchk.candTop30.slice(0, 5)), '전체 1위 일치:', rgot[0] === rchk.fullTop1 ? '예' : '아니오 ' + rchk.fullTop1);
  await ev(`UI.tab='res'; renderSearch(); renderResults()`); await sleep(800); await shot('2b_roll.png');
  await ev(`settings().obj = ${JSON.stringify(rchk.keepObj)}`);

  // 기술 조합: (1) 지금 장착 점수 = Σ 횟수 × 배율 × 타격별 점수(성장 계산 hitScores 와 같은 식)
  // (2) 같은 세트·목표로 탐색 상위 30 = 후보 전수 조사. 기술 한정 효과가 붙는 타격 + 아닌 타격 + 속성 이상 1회를 섞는다
  const rot = JSON.parse(await ev(`(() => {
    const st = settings(), ci = charInfo(); const keepObj = st.obj;
    const hits = []; for (const k of SKILL_CATS) (ci.skills?.[k] || []).forEach((b, bi) => { if (!b.p && !b.p0) b.h.forEach((h, hi) => hits.push(k + '|' + bi + '|' + hi)); });
    const sk = new Set([...effectList(), ...Object.keys(G.discs).flatMap(k => set4List(k))].filter(x => x.on && x.skillOnly).flatMap(x => x.targets));
    const pickT = [hits.find(t => sk.has(t)), hits.find(t => !sk.has(t))].filter(Boolean);
    st.rot = [...pickT.map((t, i) => ({ t, n: i + 1 })), { t: 'anom', n: 2 }];
    st.obj = 'rot';
    const it = rotItems(), ids = S.equipped;
    const hs = hitScores(ids, directObj()), x = statsOfDiscs(ids, baseFor('combat'));
    const base = scoreOf(x.f, directObj(), x.B), an = scoreOf(x.f, 'anom', x.B);
    const manual = it.reduce((s, r) => s + r.w * (r.obj === 'anom' ? an : (hs[r.t] ?? base)), 0);
    const only = new Set([st.set4, st.set2]);
    const cand = buildCandidates().map(s => s.list.map(x => x.d.idx));
    const tl = targetList(), bf = baseFor();
    const res = [], pick = [];
    (function rec(i){ if (i===6){ const c={}; for(const id of pick){const k=S.discs[id].setKey;c[k]=(c[k]||0)+1;}
        if((c[st.set4]||0)<4||(c[st.set2]||0)<2) return;
        const r = statsOfDiscs(pick, bf); if (deficitOf(r.f, tl) > 0) return;
        res.push(+scoreOf(r.f, 'rot', r.B).toFixed(3)); return; }
      for (const id of cand[i]) { pick[i]=id; rec(i+1); } })(0);
    return JSON.stringify({ items: it.map(r => [r.t, +r.w.toFixed(3)]), skillHit: !!pickT[0] && sk.has(pickT[0]), got: +scoreOf(x.f, 'rot', x.B).toFixed(3), manual: +manual.toFixed(3),
      candTop30: res.sort((a, b) => b - a).slice(0, 30), keepObj });
  })()`));
  await ev(`renderSearch(); startSearch()`);
  await waitFor(`!S.running`);
  const rotGot = JSON.parse(await ev(`JSON.stringify(S.results.map(r => +scoreOf(statsOfDiscs(r.ids).f, 'rot', baseFor().B).toFixed(3)))`));
  console.log('기술 조합:', JSON.stringify(rot.items), '기술 한정 타격 포함:', rot.skillHit ? '예' : '아니오', '점수 = 타격별 합:', Math.abs(rot.got - rot.manual) < 1e-6 * Math.max(1, rot.manual) ? '예' : `아니오 (${rot.got} / ${rot.manual})`,
    '후보 전수 30개 일치:', JSON.stringify(rotGot) === JSON.stringify(rot.candTop30) ? '예' : '아니오 ' + JSON.stringify([rotGot.slice(0, 3), rot.candTop30.slice(0, 3)]));
  await ev(`UI.tab='cond'; renderSearch()`); await sleep(500); await shot('2c_rot.png');
  await ev(`settings().obj = ${JSON.stringify(rot.keepObj)}; settings().rot = []`);

  // 파티원 버프: 켜진 파티 버프가 가장 많은 보유 에이전트 2명을 파티원으로 넣고, 버프 목록·점수 변화, 탐색 상위 30 = 후보 전수 조사
  const team = JSON.parse(await ev(`(() => {
    const st = settings();
    const cnt = Object.keys(S.chars).filter(k => k !== S.charKey && G.chars[k]).map(k => { st.team = [k]; return [k, teamBuffs().filter(b => b.on).length]; }).sort((a, b) => b[1] - a[1]);
    st.team = cnt.slice(0, 2).map(x => x[0]);
    const list = teamBuffs().map(b => [charName(b.from), b.kind, b.on, b.why, b.fx.map(e => e.dst + '+' + +e.add.toFixed(4)).join(',')]);
    const sc = () => { const x = statsOfDiscs(S.equipped); return scoreOf(x.f, st.obj, x.B); };
    const s1 = sc(); const s0 = withSettings({ team: [] }, sc);
    const only = new Set([st.set4, st.set2]);
    const cand = buildCandidates().map(s => s.list.map(x => x.d.idx));
    const tl = targetList(), bf = baseFor();
    const res = [], pick = [];
    (function rec(i){ if (i===6){ const c={}; for(const id of pick){const k=S.discs[id].setKey;c[k]=(c[k]||0)+1;}
        if((c[st.set4]||0)<4||(c[st.set2]||0)<2) return;
        const r = statsOfDiscs(pick, bf); if (deficitOf(r.f, tl) > 0) return;
        res.push(+scoreOf(r.f, st.obj, r.B).toFixed(3)); return; }
      for (const id of cand[i]) { pick[i]=id; rec(i+1); } })(0);
    return JSON.stringify({ team: st.team.map(charName), list, gain: +(s1 / s0 - 1).toFixed(4), candTop30: res.sort((a, b) => b - a).slice(0, 30) });
  })()`));
  await ev(`renderSearch(); startSearch()`);
  await waitFor(`!S.running`);
  const teamGot = JSON.parse(await ev(`JSON.stringify(S.results.map(r => +scoreOf(statsOfDiscs(r.ids).f, settings().obj, baseFor().B).toFixed(3)))`));
  console.log('파티원:', team.team.join(', '), '버프', team.list.length, '개, 지금 장착 점수 변화', (team.gain * 100).toFixed(2) + '%');
  for (const b of team.list) console.log('   ', JSON.stringify(b));
  console.log('파티원 포함 후보 전수 30개 일치:', JSON.stringify(teamGot) === JSON.stringify(team.candTop30) ? '예' : '아니오 ' + JSON.stringify([teamGot.slice(0, 3), team.candTop30.slice(0, 3)]));
  await ev(`UI.tab='cond'; render()`); await sleep(500);
  await ev(`document.querySelector('#secTeam')?.scrollIntoView()`); await sleep(300); await shot('2d_team.png');
  await ev(`settings().team = []; render()`);

  // 세트 여러 개: 4세트 {A,B}·2세트 {B,C} 탐색 상위 30 = 세트 쌍(A-B, A-C, B-B, B-C)마다 탐색한 결과를 합친 상위 30
  const multi = JSON.parse(await ev(`(() => { const st = settings(); const cnt = {}; for (const d of S.discs) cnt[d.setKey] = (cnt[d.setKey]||0)+1;
    const top = Object.entries(cnt).sort((a,b)=>b[1]-a[1]).map(x=>x[0]); const A = setLists(st)[0][0], B = top.find(k => k !== A), C = top.find(k => k !== A && k !== B); return JSON.stringify([[A, B], [B, C]]); })()`));
  const sc = `S.results.map(r => +scoreOf(statsOfDiscs(r.ids).f, settings().obj, baseFor().B).toFixed(3))`;
  let pairs = [];
  for (const a of multi[0]) for (const b of multi[1]) {
    await ev(`Object.assign(settings(), setSel([${JSON.stringify(a)}], [${JSON.stringify(b)}])); renderSearch(); startSearch()`);
    await waitFor(`!S.running`);
    pairs.push(...JSON.parse(await ev(`JSON.stringify(${sc})`)));
  }
  pairs = pairs.sort((x, y) => y - x).slice(0, 30);
  await ev(`Object.assign(settings(), setSel(${JSON.stringify(multi[0])}, ${JSON.stringify(multi[1])})); renderSearch(); startSearch()`);
  await waitFor(`!S.running`);
  const mgot = JSON.parse(await ev(`JSON.stringify(${sc})`));
  console.log('세트 여러 개:', JSON.stringify(multi), JSON.stringify(mgot.slice(0, 5)), '세트 쌍별 탐색 합친 30개 일치:', JSON.stringify(mgot) === JSON.stringify(pairs) ? '예' : '아니오 ' + JSON.stringify(pairs.slice(0, 5)));
  // 병렬 탐색 = 워커 1개 탐색: 4세트만 고정(2세트 자유)한 큰 탐색을 둘 다 돌려 상위 30 점수와 시간을 비교한다
  const par = {};
  for (const [name, n] of [['단일', 1], ['병렬', 0]]) {
    await ev(`S.poolMax = ${n}; Object.assign(settings(), setSel([${JSON.stringify(multi[0][0])}], [])); renderSearch(); startSearch()`);
    await waitFor(`!S.running`, 600000);
    par[name] = JSON.parse(await ev(`JSON.stringify({ info: S.runInfo, top: ${sc} })`));
  }
  // 목표를 못 채울 때(가까운 조합 모드)도 같은지: 치명타 확률 목표를 크게 잡는다
  const nearSc = `S.results.map(r => { const x = statsOfDiscs(r.ids); return [+deficitOf(x.f, targetList()).toFixed(6), +scoreOf(x.f, settings().obj, x.B).toFixed(3)]; })`;
  const nearR = {};
  for (const [name, n] of [['단일', 1], ['병렬', 0]]) {
    await ev(`S.poolMax = ${n}; settings().targets = { ...settings().targets, crit_: '150' }; renderSearch(); startSearch()`);
    await waitFor(`!S.running`, 600000);
    nearR[name] = await ev(`JSON.stringify(${nearSc})`);
  }
  await ev(`delete settings().targets.crit_`);
  console.log('가까운 조합 병렬 = 단일:', nearR['단일'] === nearR['병렬'] && nearR['병렬'] !== '[]' ? '예' : '아니오 ' + nearR['단일'].slice(0, 120) + ' / ' + nearR['병렬'].slice(0, 120));
  await ev(`S.poolMax = 0`);
  // 중지: 탐색 중 중지하면 워커가 모두 멈추고, 다시 찾으면 결과가 나온다
  await ev(`(() => { startSearch(); return new Promise(r => setTimeout(() => { stopSearch(); r(); }, 300)); })()`);
  const stopped = await ev(`JSON.stringify({ running: S.running, workers: S.workers })`);
  await ev(`startSearch()`); await waitFor(`!S.running`, 600000);
  console.log('중지 뒤 다시 찾기:', stopped, await ev(`S.results.length`) === 30 ? '결과 30개' : '결과 이상');
  console.log('병렬 탐색:', `단일 ${par['단일'].info} / 병렬 ${par['병렬'].info}`, '상위 30 일치:', JSON.stringify(par['단일'].top) === JSON.stringify(par['병렬'].top) && par['병렬'].top.length ? '예' : '아니오 ' + JSON.stringify([par['단일'].top.slice(0, 3), par['병렬'].top.slice(0, 3)]));
  await ev(`Object.assign(settings(), setSel([], []))`);

  // 세트를 하나도 고르지 않으면 찾지 않고 고르라는 안내만 띄운다(모든 디스크 조합은 수 분 걸림)
  await ev(`(() => { const st = settings(); Object.assign(st, setSel([], [])); st.others=false; st.targets = {crit_:'70', crit_dmg_:'140'}; renderSearch(); startSearch(); })()`);
  console.log('세트 미선택 안내:', await ev(`!S.running && [...document.querySelectorAll('.toast')].some(t => t.textContent.includes('디스크 세트')) ? '예' : '아니오'`));
  await sleep(3000); await shot('3_free.png');
  console.log('결과 화면 이미지 실패:', await ev(`[...document.querySelectorAll('.pic')].filter(p => !p.querySelector('img') && !p.classList.contains('none')).length`));
  // 후보 비교: 결과 1·2·5위를 골라 비교 창
  await ev(`(() => { UI.tab = 'res'; renderSearch(); for (const i of [0, 1, 4]) document.querySelector('.res[data-i="' + i + '"]').click(); document.querySelector('#selCmp').click(); })()`);
  await sleep(1500); await shot('11_compare.png');
  console.log('후보 비교 열:', await ev(`[...document.querySelectorAll('.cmptab th')].map(t => t.textContent.trim()).join(' | ')`));
  await ev(`closeModal()`);
  // 세트 비교 (목표는 앞 단계 그대로)
  await ev(`(() => { UI.tab = 'set'; renderSearch(); compareSets(); })()`);
  await waitFor(`!S.running`, 300000);
  console.log('세트 비교:', await ev(`S.runInfo`), await ev(`(() => { const st = settings(), bf = baseFor(); return JSON.stringify(S.setCmp.rows.map(r => { const x = statsOfDiscs(r.ids, bf); return [r.set4, Math.round(scoreOf(x.f, st.obj, x.B)), r.near]; }).sort((a, b) => b[1] - a[1]).slice(0, 8)); })()`));
  await sleep(1500); await shot('9_setcmp.png');
  // 엔진 비교 (미보유 포함)
  await ev(`(() => { UI.tab = 'eng'; UI.engVirtual = true; renderSearch(); compareEngines(); })()`);
  await waitFor(`!S.running`, 300000);
  console.log('엔진 비교:', await ev(`S.runInfo`), await ev(`(() => { const st = settings(); return JSON.stringify(S.engCmp.rows.map(r => [r.e.key, r.e.virtual ? '미보유' : '보유', r.ids ? Math.round(withEngine(r.e, () => { const x = statsOfDiscs(r.ids); return scoreOf(x.f, st.obj, x.B); })) : null, Math.round(withEngine(r.e, () => { const x = statsOfDiscs(S.plan); return scoreOf(x.f, st.obj, x.B); }))]).sort((a, b) => b[2] - a[2]).slice(0, 8)); })()`));
  await sleep(1500); await shot('10_engcmp.png');
  await ev(`openPicker(3)`); await sleep(1500); await shot('4_picker.png');
  await ev(`closeModal(); openEnginePicker()`); await sleep(2500); await shot('6_engine.png');
  console.log('엔진 이미지 실패:', await ev(`[...document.querySelectorAll('#modalBody .pic')].filter(p => !p.querySelector('img')).length`));
  await ev(`closeModal(); openSetPicker(4)`); await sleep(1500); await shot('7_sets.png');
  console.log('세트 이미지 실패:', await ev(`[...document.querySelectorAll('#modalBody .pic')].filter(p => !p.querySelector('img') && !p.classList.contains('none')).length`));
  await ev(`closeModal(); openGrades()`); await sleep(300); await shot('8_grades.png');
  await ev(`closeModal()`);
  console.log('콘솔 오류:', errors.length ? errors : '없음');
} finally {
  chrome.kill(); await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch { /* 무시 */ }
}
