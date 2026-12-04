// gamedata.js 의 효과 목록을 한 줄씩 적는다(효과 추출을 고친 전후 비교용).
// 사용: node tests/effects_dump.mjs [gamedata.js 경로] > 전.txt  (고친 뒤 build_data.py, 다시 > 후.txt, 두 파일을 diff)
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const ctx = { window: {} };
vm.runInNewContext(readFileSync(process.argv[2] || resolve(dirname(fileURLToPath(import.meta.url)), '..', 'gamedata.js'), 'utf8'), ctx);
const G = ctx.window.ZZZ_DATA;
const r4 = (v) => (Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? +v.toFixed(5) : v);
const line = (head, x, vals) => [head, x.stat, JSON.stringify(r4(vals)), x.skill ? 'skill:' + (x.refs || []).join('/') : '', x.attr ? 'attr:' + x.attr : '', x.spec ? 'spec:' + x.spec : '', x.wattr ? 'wattr:' + x.wattr : '', x.wspec ? 'wspec:' + x.wspec : '', x.party ? 'party:' + x.party : '', x.why || '', x.cond || '',
  x.convs ? 'conv:' + JSON.stringify(r4(x.convs[x.convs.length - 1])) : '', x.lvl ? 'lvl:' + JSON.stringify(x.lvl) : '', (x.text || '').slice(0, 60)].join(' | ');
const out = [];
for (const [k, c] of Object.entries(G.chars)) {
  for (const r of c.auto || []) out.push(line(`char ${k} ${r.src}`, r, r.core || r.pot));
  for (const r of c.rules || []) out.push(`char ${k} rule ${r.id} | ${JSON.stringify(r4(r.fx[r.fx.length - 1]))}`);
}
for (const [k, w] of Object.entries(G.wengines)) for (const x of w.fx || []) out.push(line(`weng ${k}`, x, x.vals));
for (const [k, d] of Object.entries(G.discs)) for (const x of d.fx4 || []) out.push(line(`set ${k}`, x, x.steps || x.val));
console.log(out.sort().join('\n'));
