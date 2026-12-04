// 실시간 캡처 연결 점검: 플래너가 http://127.0.0.1:8772 에서 자동으로 불러오는지,
// 디스크 순서가 바뀌는 갱신에서 계획·사이트 장착 변경이 같은 디스크(id)를 계속 가리키는지 확인한다.
// 먼저 캡처를 띄운다: py -I -X utf8 ../zzz-live-capture/zzz_live_capture.py --offline --replay <zcap> --serve --out <임시 json>
// 사용: node tests/live_check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const page = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'index.html')).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'zdp-live-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 200 && !ws; i++) {
  try {
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim();
    const p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page');
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl);
  } catch { /* 대기 */ }
  if (!ws) await sleep(250);
}
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text);
};
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + msg); if (!ok) process.exitCode = 1; };

try {
  await send('Runtime.enable'); await send('Log.enable');
  await send('Page.navigate', { url: page });
  let st;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    st = await ev(`({raw: !!S.raw, discs: S.discs.length, ids: S.raw ? hasIds() : false, live: $('#liveBtn').textContent})`).catch(() => null);
    if (st?.raw) break;
  }
  check(st?.raw && st.ids, `자동 불러오기: 디스크 ${st?.discs}, id 있음 ${st?.ids}, 버튼 "${st?.live}"`);

  // 디스크 4개 이상 낀 에이전트를 골라 계획 1칸 바꾸고, 다른 디스크 하나는 사이트 장착 변경으로 둔다
  const prep = await ev(`(() => {
    const cnt = {}; for (const d of S.discs) if (d.location) cnt[d.location] = (cnt[d.location] || 0) + 1;
    const key = Object.keys(cnt).find(k => cnt[k] >= 4 && S.chars[k]);
    selectAgent(key);
    const s = S.equipped.findIndex(x => x != null);
    const alt = S.discs.find(d => d.slotKey == String(s + 1) && d.idx !== S.equipped[s] && !d.location);
    S.plan[s] = alt.idx;
    const ovDisc = S.discs.find(d => !d.location && d.idx !== alt.idx);
    localStorage.setItem(LS_EQ, JSON.stringify({ d: { [ovDisc.idx]: key }, w: {} })); applyEquipOverrides();
    return { key, s, planId: alt.id, ovId: ovDisc.id, keepSlots: S.equipped.map(i => i == null ? null : S.discs[i].id) };
  })()`);
  // 갱신 흉내: 맨 앞 디스크 삭제(번호가 하나씩 밀림), 새 디스크 추가, 계획 디스크 레벨 변경
  const res = await ev(`(() => {
    const d = JSON.parse(JSON.stringify(S.raw));
    const removed = d.discs.find(x => x.id !== ${JSON.stringify(prep.planId)} && x.id !== ${JSON.stringify(prep.ovId)} && !${JSON.stringify(prep.keepSlots)}.includes(x.id));
    d.discs = d.discs.filter(x => x !== removed);
    d.discs.push({ ...d.discs[0], id: 'zzz_disc_99999999', location: '' });
    const pd = d.discs.find(x => x.id === ${JSON.stringify(prep.planId)}); pd.level = pd.level === 15 ? 12 : pd.level + 1;
    liveApply(JSON.stringify(d), 'test:1');
    return {
      key: S.charKey, n: S.discs.length,
      plan: S.plan.map(i => i == null ? null : S.discs[i].id),
      eq: S.equipped.map(i => i == null ? null : S.discs[i].id),
      ov: Object.entries(JSON.parse(localStorage.getItem(LS_EQ)).d).map(([i, l]) => [S.discs[i].id, l]),
      toast: [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' / '),
    };
  })()`);
  check(res.key === prep.key, `에이전트 유지 ${res.key}`);
  check(res.plan[prep.s] === prep.planId, `계획 칸 ${prep.s + 1} 이 같은 디스크(${prep.planId})`);
  check(res.plan.every((p, i) => i === prep.s || p === res.eq[i]), '안 바꾼 칸은 게임 장착을 따름');
  check(res.ov.length === 1 && res.ov[0][0] === prep.ovId && res.ov[0][1] === prep.key, `사이트 장착 변경 유지 ${JSON.stringify(res.ov)}`);
  check(res.toast.includes('추가 1 · 삭제 1 · 변경 1'), `알림: ${res.toast}`);
} finally {
  if (errors.length) { console.log('콘솔 오류:', errors); process.exitCode = 1; }
  ws.close(); chrome.kill(); await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* 무시 */ }
}
