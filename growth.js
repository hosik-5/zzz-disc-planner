'use strict';
/* 젠존제 디스크 플래너 - 성장 계산 카드와 이잘키 세팅 연동 (계산식은 core.js, 공통 표시 도우미는 ui.js) */

/* ---------- 성장 계산 카드 ----------
 * 불러온 값(레벨·돌파·코어·의식·스킬 레벨) 대비 지금 화면 값으로 바꿨을 때
 *  - 피해 지수(전투 진입, 지금 계획 디스크·엔진 그대로)
 *  - 스킬 타격마다 피해 = 배율 비 × 직접 피해 지수 비
 *  - 코어 패시브 원문 수치
 * 가 얼마나 바뀌는지 보여 준다. 로테이션(타격 횟수)은 모르므로 전체 딜 합은 내지 않는다.
 */
const ROMAN_N = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];
const pct1 = (r) => { const d = (r - 1) * 100; return (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(Math.abs(d) < 10 ? 2 : 1) + '%'; };
const pctCls = (r) => (r > 1 + 1e-9 ? 'up' : r < 1 - 1e-9 ? 'down' : 'muted');
function rangeText(rs) {
  const lo = Math.min(...rs), hi = Math.max(...rs);
  if (Math.abs(hi - lo) < 5e-5 || pct1(lo) === pct1(hi)) return `<span class="${pctCls(lo)}">${pct1(lo)}</span>`;
  return `<span class="${pctCls(hi)}">${pct1(lo)} ‒ ${pct1(hi)}</span>`;
}

function growthCard() {
  const ci = charInfo(); if (!ci) return '';
  const g0 = baseGrowth(), g1 = curGrowth();
  const changed = !sameGrowth(g0, g1);
  const s0 = withGrowth(g0, () => growthSnap(S.plan)), s1 = growthSnap(S.plan);
  const rD = s0.direct > 0 ? s1.direct / s0.direct : 1, rA = s0.anom > 0 ? s1.anom / s0.anom : 1;
  // 타격별 스탯 비: 기술 한정 효과가 붙는 타격은 그 효과까지 넣은 점수로
  const hr = (k, b, hi) => { const t = `${k}|${b.bi}|${hi}`; const a = s0.hit[t] ?? s0.direct, c = s1.hit[t] ?? s1.direct; return a > 0 ? c / a : 1; };
  const catR = (k) => tbl[k].blocks.flatMap(b => b.hits.map((h, hi) => h.m0 != null && h.m1 != null ? (h.m1 / h.m0) * hr(k, b, hi) : null)).filter(r => r != null);
  const tbl = skillTable(g0, g1);
  const iz = izEntry(), izSk = iz?.skills;
  const mb = mindSkillBonus(S.mind);
  const dObj = directObj();

  // 스킬 줄: 이름 | 레벨 조절 | 실제 레벨 | 다음 1레벨 배율 | 불러온 값 대비 피해
  const skRows = SKILL_CATS.map((k, i) => {
    const t = tbl[k], hits = t.blocks.flatMap(b => b.hits);
    const lv = S.skill[k], base = g0.skill[k];
    const nx = lv < SKILL_MAX && hits.length ? rangeText(hits.map(h => h.next)) : `<span class="muted">${hits.length ? '최대' : '배율 없음'}</span>`;
    const rs = catR(k);
    const dmg = rs.length ? rangeText(rs) : '';
    const tgt = izSk ? izSk[i] : null;
    return `<tr class="${lv !== base ? 'chg' : ''}">
      <td>${SKILL_KO[k]}</td>
      <td class="stp"><button data-sk="${k}" data-d="-1" ${lv <= 1 ? 'disabled' : ''}>−</button><b>${lv}</b><button data-sk="${k}" data-d="1" ${lv >= SKILL_MAX ? 'disabled' : ''}>＋</button>
        ${lv !== base ? `<span class="was" title="불러온 값">${base}</span>` : ''}</td>
      <td class="muted xs" title="실제 레벨 = 스킬 레벨 + 돌파 보너스(3돌파 +2, 5돌파 +4)">${mb ? `실제 ${lv + mb}` : ''}</td>
      <td title="이 스킬 레벨을 1 올리면 늘어나는 배율">${nx}</td>
      <td title="불러온 값 대비 이 스킬 타격 피해 (배율 × 스탯)">${changed ? dmg : ''}</td>
      <td>${tgt ? `<span class="izt ${lv >= tgt ? 'ok' : ''}" title="이잘키 ${esc(izTab())} 목표">${lv >= tgt ? '✓' : ''} ${tgt}</span>` : ''}</td></tr>`;
  }).join('');

  // 바뀐 장비창 스탯
  const statChg = changed ? STATS.filter(s => statShown(s, ci)).map(s => [s.k, s1.town[s.k] - s0.town[s.k]]).filter(([k, d]) => fmtDelta(k, d, true))
    .map(([k, d]) => `<span class="gchip">${statLabel(k)} <b class="${d > 0 ? 'up' : 'down'}">${fmtDelta(k, d, true)}</b></span>`).join('') : '';
  // 코어 패시브 원문 수치
  const pn = (ci.pnum || []).filter(x => x.v[Math.min(g0.core, 6)] !== x.v[Math.min(g1.core, 6)]);
  const pnHtml = pn.length ? `<div class="subh">핵심 패시브 수치 <span class="muted xs">원문 그대로</span></div>` +
    pn.map(x => `<div class="pnrow"><span class="xs muted">${esc(x.name.split(':')[0])}</span><span class="xs">…${esc(x.ctx)}</span>
      <b>${esc(x.v[Math.min(g0.core, 6)])} → ${esc(x.v[Math.min(g1.core, 6)])}</b></div>`).join('') : '';
  const showAnom = ci.specialty === 'anomaly';
  const potHtml = ci.pot && (g0.pot || 0) !== S.pot ? `<div class="subh">잠재력 각성 효과 <span class="muted xs">원문</span></div>` +
    `<div class="pnrow"><span class="xs muted">${g0.pot ? esc(ci.pot[g0.pot - 1].n) : '없음'} →</span><span class="xs">${S.pot ? esc(ci.pot[S.pot - 1].d || '(효과 없음 · 기술 추가)') : '없음'}</span><b>${S.pot ? esc(ci.pot[S.pot - 1].n) : ''}</b></div>` : '';

  return `<div class="card growth" id="growthCard">
    <div class="card-h" title="불러온 JSON 값과 비교합니다. 디스크·엔진·전투 버프는 지금 계획 그대로"><span class="ct">성장 계산</span> <span class="muted xs">불러온 값 대비</span><span class="spacer"></span>
      ${izSk ? '<button class="btn small ghost" id="gIz" title="이잘키 목표 스킬 레벨로 바꿔 보기">이잘키 스킬 목표</button>' : ''}
      <button class="btn small ghost" id="gReset" ${changed ? '' : 'disabled'}>불러온 값으로</button></div>
    <div class="gctl">
      <label class="field">레벨 <input type="number" id="gLvl" min="1" max="60" value="${S.lvl}">${S.lvl !== g0.lvl ? `<span class="was">${g0.lvl}</span>` : ''}</label>
      <div class="field" title="핵심 스킬 단계(A-F)">핵심 스킬 <div class="seg" id="gCore">${['-', 'A', 'B', 'C', 'D', 'E', 'F'].map((t, i) => `<button data-v="${i}" class="${i === S.core ? 'on' : ''} ${i === g0.core && i !== S.core ? 'was-on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="field" title="에이전트 돌파(중복 획득) 단계. 3·5돌파에서 스킬 레벨 +2">돌파 <div class="seg" id="gMind">${[0, 1, 2, 3, 4, 5, 6].map(i => `<button data-v="${i}" class="${i === S.mind ? 'on' : ''} ${i === g0.mind && i !== S.mind ? 'was-on' : ''}">${i}</button>`).join('')}</div></div>
      ${ci.pot ? `<div class="field" title="잠재력 단계. 잠재력으로 생기는 기술의 배율을 계산에 넣고, 각성 효과는 원문만 보여 줌. 캡처에 잠재력 정보가 없어 불러온 값은 0">잠재력 <div class="seg" id="gPot">${[0, ...ci.pot.map(x => x.lv)].map(i => `<button data-v="${i}" class="${i === S.pot ? 'on' : ''} ${i === (g0.pot || 0) && i !== S.pot ? 'was-on' : ''}" title="${i ? esc(ci.pot[i - 1].n) : '없음'}">${i ? ROMAN_N[i] : '-'}</button>`).join('')}</div></div>` : ''}
    </div>
    <table class="gsk"><colgroup><col style="width:20%"><col style="width:112px"><col style="width:64px"><col><col><col style="width:64px"></colgroup><tr><th>스킬</th><th>레벨</th><th></th><th>+1레벨 배율</th><th>${changed ? '타격 피해' : ''}</th><th>${izSk ? '이잘키' : ''}</th></tr>${skRows}</table>
    ${changed && (Math.abs(rD - 1) > 1e-9 || Math.abs(rA - 1) > 1e-9 || statChg) ? `<div class="gres">
      <div class="gk"><span>${OBJ_LABEL(dObj)}</span><b class="${pctCls(rD)}">${pct1(rD)}</b></div>
      ${showAnom ? `<div class="gk"><span>${OBJ_LABEL('anom')}</span><b class="${pctCls(rA)}">${pct1(rA)}</b></div>` : ''}
      <div class="gchips">${statChg || '<span class="muted xs">장비창 스탯 변화 없음</span>'}</div></div>
      ${pnHtml}${potHtml}` : pnHtml}
  </div>`;
}
function bindGrowth(root) {
  const c = $('#growthCard', root); if (!c) return;
  const rer = () => render();
  $('#gLvl', c).onchange = (e) => { S.lvl = clampInt(e.target.value, 1, 60); S.promotion = S.lvl === baseGrowth().lvl ? baseGrowth().promotion : promoFor(S.lvl); rer(); };
  c.querySelectorAll('#gPot button').forEach(b => b.onclick = () => { S.pot = +b.dataset.v; rer(); });
  c.querySelectorAll('#gCore button').forEach(b => b.onclick = () => { S.core = +b.dataset.v; rer(); });
  c.querySelectorAll('#gMind button').forEach(b => b.onclick = () => { S.mind = +b.dataset.v; rer(); });
  c.querySelectorAll('.stp button').forEach(b => b.onclick = () => { const k = b.dataset.sk; S.skill[k] = clampInt(S.skill[k] + +b.dataset.d, 1, SKILL_MAX); rer(); });
  $('#gReset', c).onclick = () => { setGrowth(baseGrowth()); rer(); };
  const iz = $('#gIz', c); if (iz) iz.onclick = izApplySkills;
}

/* ---------- 이잘키 세팅 (build_izalki.py → izalki.js) ----------
 * 시트 기준은 "마을 스탯창"(장비창)이라 비교는 항상 장비창 값으로 한다. 스킬 레벨은 의식 보너스를 빼고 비교(시트 1번 설명).
 * 조건이 붙은 목표(5번 주옵 공퍼, 전엔 등)는 지금 계획으로 판정해 맞는 줄을 고르고, 판정할 수 없는 조건(팀 구성 등)은 고르지 않는다.
 */
const IZ = window.IZALKI || null;
const IZ_TABS = ['세팅', '응애', '악귀'];
function izTab() { const t = localStorage.getItem('zdp_iz'); return t === null ? '세팅' : t; }
function izEntry(tab) { tab = tab ?? izTab(); return (IZ && tab && IZ.tabs[tab]?.chars[S.charKey]) || null; }
// 판정 문맥: 지금 계획의 주 스탯·세트 수·엔진·의식
function izCtx(e) {
  const cnt = statsOfDiscs(S.plan).cnt;
  const mains = {}; for (const s of [4, 5, 6]) { const id = S.plan[s - 1]; mains[s] = id == null ? null : S.discs[id].mainStatKey; }
  const sig = (e?.eng || []).find(x => x.sig && x.key)?.key || null;
  return { cnt, mains, eng: S.engine?.key || null, sig, mind: S.mind };
}
// true / false / null(판정 불가)
function izEval(c, x) {
  if (!c) return true;
  switch (c.kind) {
    case 'main': return c.keys ? c.keys.includes(x.mains[c.slot]) : x.mains[c.slot] === c.key;
    case 'sig': return x.sig ? (x.eng === x.sig) === c.on : null;
    case 'mind': return (c.min === undefined || x.mind >= c.min) && (c.max === undefined || x.mind <= c.max);
    case 'eng': return x.eng === c.key;
    case 'engStat': return x.eng ? G.wengines[x.eng]?.second_statkey === c.key : false;
    case 'set': return (x.cnt[c.key] || 0) >= c.n;
    case 'any': { const r = c.parts.map(p => izEval(p, x)); return r.includes(true) ? true : r.includes(null) ? null : false; }
    case 'all': { const r = c.parts.map(p => izEval(p, x)); return r.includes(false) ? false : r.includes(null) ? null : true; }
    default: return null;
  }
}
// 같은 스탯의 줄들 중 지금 계획에 맞는 줄: 조건이 맞는 줄(의식 조건은 높은 단계 우선) → 조건 없는 줄. 없으면 null
function izChoose(opts, x) {
  const ev = opts.map(o => ({ o, r: izEval(o.cond, x) }));
  const hit = ev.filter(v => v.o.cond && v.r === true);
  if (hit.length) return hit.sort((a, b) => (b.o.cond.min || 0) - (a.o.cond.min || 0))[0].o;
  return ev.find(v => !v.o.cond)?.o || null;
}
// 목표 줄: [{k, min, max, line, pick, opts}] (pick = 고른 줄, 없으면 판정 필요)
function izTargets(e) {
  if (!e) return [];
  const x = izCtx(e), by = {};
  for (const o of e.stats) if (o.k) (by[o.k] ||= []).push(o);
  const out = Object.entries(by).map(([k, opts]) => { const p = izChoose(opts, x); return { k, min: p?.min, max: p?.max, pick: p, opts }; });
  const cOpts = e.crit.filter(o => o.cr != null);
  if (cOpts.length) {
    const p = izChoose(cOpts, x);
    out.push({ k: 'crit_', min: p?.cr, pick: p, opts: cOpts, crit: true });
    if (cOpts.some(o => o.cd != null)) out.push({ k: 'crit_dmg_', min: p?.cd ?? undefined, pick: p?.cd != null ? p : null, opts: cOpts, crit: true });
  }
  return out;
}
// 목표를 채운 장비창 스탯으로 피해 지수가 몇 배가 되는지. 장비창 값에 부족분만큼 고정값을 더한다
// (전투 값은 장비창 값에만 의존하므로 어떤 디스크로 채우든 결과가 같다). 관입력은 원천(공격력·HP)이 정해지지 않아 뺀다.
const IZ_VEC = { atk: 'atk', hp: 'hp', def: 'def', anomProf: 'anomProf', crit_: 'crit_', crit_dmg_: 'crit_dmg_', impact: 'impact', anomMas: 'anomMas', enerRegen: 'enerRegen' };
function izGain(tl) {
  const ci = charInfo();
  const town = statsOfDiscs(S.plan, baseFor('town')).f;
  const { B, fixed } = baseFor('combat');
  const { v, cnt } = vecOfDiscs(S.plan, fixed);
  const four = (c) => { const k = Object.keys(c).find(k => c[k] >= 4); return k ? set4Fx(k) : null; };
  const w = Float64Array.from(v);
  let used = 0;
  for (const t of tl) {
    if (t.min == null || !IZ_VEC[t.k]) continue;
    const need = t.min - town[t.k];
    if (need > 0) { w[KI[IZ_VEC[t.k]]] += need; used++; }
  }
  if (!used) return null;
  // 직접 피해 지수(공격·예리)와, 이상 특성이면 이상 지수도
  const objs = [directObj(), ...(ci.specialty === 'anomaly' ? ['anom'] : [])];
  const f0 = calcFinal(v, B, four(cnt)), f1 = calcFinal(w, B, four(cnt));
  const out = objs.map(obj => { const a = scoreOf(f0, obj, B); return { obj, r: a > 0 ? scoreOf(f1, obj, B) / a : 1 }; });
  // 위쪽 지표에 쓸 것: 지금 정렬 기준이 피해 지수면 그것, 아니면 첫째
  out.main = out.find(x => x.obj === settings().obj) || out[out.length - 1];
  return out;
}
const OBJ_SHORT = { dps: '공격 피해', anom: '속성 이상 피해', sharp: '예리 피해' };
function OBJ_LABEL(o) { return o === 'dps' && charInfo()?.specialty === 'rupture' ? '관입 피해' : OBJ_SHORT[o]; }
function izCondText(o, x) {
  if (!o.cond) return '';
  const r = izEval(o.cond, x);
  return `<span class="izc ${r === true ? 'ok' : r === false ? 'no' : 'q'}" title="${r === true ? '지금 계획에 해당' : r === false ? '지금 계획에 해당 안 함' : '자동 판정 불가(팀 구성 등)'}">${esc(o.cond.text)}</span>`;
}
// 스탯 표의 이잘키 칸
function izKpi() { // 위쪽 버튼: 눌러서 이잘키 세팅 비교 창
  return IZ ? '<button class="btn izbtn" id="izOpen" title="이잘키 세팅 시트와 지금 계획 비교">이잘키 비교하기</button>' : '';
}
function izApplySkills() {
  const e = izEntry() || IZ_TABS.map(t => izEntry(t)).find(Boolean);
  if (e?.skills) izApplySkillsFrom(e);
}

function openIzalki() {
  let tab = izTab() || '세팅';
  const draw = () => {
    const e = izEntry(tab);
    const x = izCtx(e);
    const town = statsOfDiscs(S.plan, baseFor('town')).f;
    const segs = `<div class="seg" id="izTabs">${IZ_TABS.map(t => `<button data-t="${t}" class="${t === tab ? 'on' : ''} ${izEntry(t) ? '' : 'dim'}">${t}</button>`).join('')}</div>`;
    const tinfo = IZ.tabs[tab];
    const head = `<div class="row2">${segs}<span class="muted xs">${esc(tinfo?.title || '')} · ${esc(tinfo?.fetched || '')} 받음</span><span class="spacer"></span>
      <label class="switch"><input type="checkbox" id="izOn" ${izTab() ? 'checked' : ''}><span></span>화면에 표시</label></div>`;
    if (!e) { $('#modalBody').innerHTML = head + `<p class="muted">이 탭에 ${esc(charName(S.charKey))} 항목이 없습니다.</p>`; bind(); return; }
    const ok = (b) => (b ? '<span class="izok">✓</span>' : '<span class="izng">✗</span>');
    const card = (title, body, { btn = '', cls = '' } = {}) => body ? `<section class="izcard ${cls}"><div class="izch"><b>${title}</b><span class="spacer"></span>${btn}</div>${body}</section>` : '';
    // 목표 스탯: 줄마다 목표·지금 막대 (조건이 맞지 않는 줄은 흐리게)
    const tl = izTargets(e);
    const tRows = [...e.stats.filter(o => o.k).map(o => ({ o, k: o.k, v: o.min, max: o.max })),
      ...e.crit.filter(o => o.cr != null).map(o => ({ o, k: 'crit_', v: o.cr, cd: o.cd }))].map(({ o, k, v, max, cd }) => {
      const pick = tl.find(t => t.k === k)?.pick === o;
      const met = town[k] >= v - 1e-9 && (cd == null || town.crit_dmg_ >= cd - 1e-9);
      const ratio = Math.min(1, town[k] / v, cd != null ? town.crit_dmg_ / cd : 1);
      const lbl = cd != null ? '치명타' : statLabel(k);
      const goal = `${fmt(k, v)}${max ? ' ‒ ' + fmt(k, max) : ''}${cd != null ? ' / ' + fmt('crit_dmg_', cd) : ''}`;
      const now = `${fmt(k, town[k])}${cd != null ? ' / ' + fmt('crit_dmg_', town.crit_dmg_) : ''}`;
      const lack = !met && cd == null ? `<em class="izlack">${fmtDelta(k, town[k] - v, true)}</em>` : '';
      return `<div class="iztr ${pick ? 'pick' : 'nopick'}">
        <div class="iztl"><b>${lbl}</b>${izCondText(o, x)}</div>
        <div class="izbar ${met ? 'met' : ''}"><i style="width:${(ratio * 100).toFixed(1)}%"></i></div>
        <div class="iztv"><span class="muted xs">지금</span> ${now} <span class="muted xs">/ 목표</span> <b>${goal}</b> ${lack}</div>
        <div class="izst">${pick ? ok(met) : '<span class="muted xs">해당 없음</span>'}</div></div>`;
    }).join('');
    const free = e.stats.filter(o => !o.k && !o.asCond).map(o => esc(o.text)).join(' · ');
    const tPick = tl.filter(t => t.min != null), tMet = tPick.filter(t => town[t.k] >= t.min - 1e-9).length;
    // 스킬 레벨: 칸마다 목표·지금
    const g0 = baseGrowth();
    const skMet = e.skills ? SKILL_CATS.filter((k, i) => g0.skill[k] >= e.skills[i]).length : 0;
    const sk = e.skills ? `<div class="izskg">${SKILL_CATS.map((k, i) => { const cur = g0.skill[k], m = cur >= e.skills[i]; return `<div class="izsb ${m ? 'met' : 'lack'}"><span class="xs">${SKILL_KO[k]}</span><b>${e.skills[i]}</b><span class="xs">지금 ${cur}</span></div>`; }).join('')}</div>` : (e.skillsText ? `<div class="iznote">${esc(e.skillsText)}</div>` : '');
    const tGrowth = (() => {
      if (!e.skills) return '';
      const g1 = { ...g0, skill: Object.fromEntries(SKILL_CATS.map((k, i) => [k, Math.max(g0.skill[k], e.skills[i])])) };
      if (sameGrowth(g0, g1)) return '';
      const tb = skillTable(g0, g1);
      return `<div class="izgain">${SKILL_CATS.filter(k => tb[k].L0 !== tb[k].L1 && tb[k].blocks.length).map(k => `<span class="gchip">${SKILL_KO[k]} 배율 <b>${rangeText(tb[k].blocks.flatMap(b => b.hits.map(h => h.m1 / h.m0)))}</b></span>`).join('')}</div>`;
    })();
    // 엔진·세트: 큰 아이콘 타일, 지금 쓰는 것에 테두리
    const tile = (on, pic, name, extra = '') => `<div class="iztile ${on ? 'cur' : ''}">${pic}<div><div class="izn">${name}</div>${extra}</div></div>`;
    const engOn = (e.eng || []).some(w => w.key && w.key === x.eng);
    const eng = (e.eng || []).map(w => tile(w.key && w.key === x.eng, w.key ? engPic(w.key, 'eng sm') : '', esc(w.name), `${w.tag ? `<span class="izi-tag">${esc(w.tag)}</span>` : ''}${w.note ? `<span class="muted xs">${esc(w.note)}</span>` : ''}`)).join('');
    const setTiles = (arr, need) => arr.map(l => l.alts.map(a => tile(a.key && (x.cnt[a.key] || 0) >= need, a.key ? setPic(a.key, 'set sm') : '', esc(a.text), l.note ? `<span class="muted xs">${esc(l.note)}</span>` : '')).join('<span class="izor">또는</span>')).join('');
    const has = (arr, need) => arr.some(l => l.alts.some(a => a.key && (x.cnt[a.key] || 0) >= need));
    const sets = (e.set4.length ? `<div class="izsub">4세트 ${ok(has(e.set4, 4))}</div><div class="iztiles">${setTiles(e.set4, 4)}</div>` : '') +
      (e.set2.length ? `<div class="izsub">2세트 ${ok(has(e.set2, 2))}</div><div class="iztiles">${setTiles(e.set2, 2)}</div>` : '');
    // 주 스탯: 4·5·6번 칸
    let mOk = 0, mN = 0;
    const mains = e.mains ? `<div class="izslots">${[4, 5, 6].map(sl => {
      const list = e.mains[sl].filter(m => m.text); if (!list.length) return '';
      const keyed = list.some(m => m.key), hit = list.some(m => m.key && m.key === x.mains[sl]);
      if (keyed) { mN++; if (hit) mOk++; }
      return `<div class="izslot ${keyed ? (hit ? 'met' : 'lack') : ''}"><div class="izslh"><span class="slotno sm">${sl}</span>${keyed ? ok(hit) : ''}</div>
        <div class="izchips">${list.map(m => `<span class="${m.key && x.mains[sl] === m.key ? 'cur' : ''}">${esc(m.text)}${m.note ? ` <em class="xs">${esc(m.note)}</em>` : ''}</span>`).join('')}</div>
        <div class="muted xs">지금 ${x.mains[sl] ? esc(mainLabel(x.mains[sl])) : '없음'}</div></div>`;
    }).join('')}</div>` : '';
    const gr = grades();
    const subs = (e.subs || []).length ? `<div class="izchips">${e.subs.map(u => `<span class="${u.key && gr[u.key] === 2 ? 'cur' : ''}" title="${u.key && gr[u.key] === 2 ? '지금 점수 기준에서 유효' : ''}">${esc(u.text)}${u.low ? ' <em class="xs">후순위</em>' : ''}</span>`).join('')}</div>` : '';
    // 요약
    const gain = izGain(tPick);
    const sum = [
      tPick.length ? `<span class="izs ${tMet === tPick.length ? 'met' : 'lack'}">목표 스탯 <b>${tMet}/${tPick.length}</b></span>` : '',
      e.skills ? `<span class="izs ${skMet === 5 ? 'met' : 'lack'}">스킬 <b>${skMet}/5</b></span>` : '',
      (e.eng || []).some(w => w.key) ? `<span class="izs ${engOn ? 'met' : 'lack'}">엔진 ${ok(engOn)}</span>` : '',
      e.set4.length ? `<span class="izs ${has(e.set4, 4) ? 'met' : 'lack'}">4세트 ${ok(has(e.set4, 4))}</span>` : '',
      e.set2.length ? `<span class="izs ${has(e.set2, 2) ? 'met' : 'lack'}">2세트 ${ok(has(e.set2, 2))}</span>` : '',
      mN ? `<span class="izs ${mOk === mN ? 'met' : 'lack'}">주 스탯 <b>${mOk}/${mN}</b></span>` : '',
      gain ? gain.map(g => `<span class="izs gain">목표를 채우면 ${OBJ_LABEL(g.obj)} <b class="up">${rangeText([g.r])}</b></span>`).join('') : '',
    ].join('');
    const ref = [['특성·포지션', [e.spec, e.pos].filter(Boolean).map(esc).join(' · ')], ['핵심 돌파', e.mind ? esc(e.mind) : ''], ['메모', free], ['기타', e.note ? `<div class="iznote">${esc(e.note)}</div>` : '']].filter(([, v]) => v);
    $('#modalBody').innerHTML = head + `
      <div class="izsum">${sum}</div>
      <div class="izgrid">
        ${card('목표 스탯 <span class="muted xs">장비창 기준</span>', tRows, { cls: 'wide', btn: `<button class="btn small" id="izTg" ${tPick.length ? '' : 'disabled'}>목표 스탯에 넣기</button>` })}
        ${card('스킬 레벨', sk + tGrowth, { btn: e.skills ? '<button class="btn small" id="izSk">성장 계산에 넣기</button>' : '' })}
        ${card('W-엔진', eng ? `<div class="iztiles">${eng}</div>` : '')}
        ${card('디스크 세트', sets, { btn: '<button class="btn small" id="izSet">세트·주 스탯 조건에 넣기</button>' })}
        ${card('주 스탯', mains)}
        ${card('유효 부옵', subs, { btn: `<button class="btn small" id="izSub" ${(e.subs || []).some(u => u.key) ? '' : 'disabled'}>점수 기준으로</button>` })}
      </div>
      ${ref.length ? `<details class="izref"><summary>참고 (${ref.map(([t]) => t).join(' · ')})</summary>${ref.map(([t, v]) => `<div class="izsec"><div class="izh">${t}</div><div>${v}</div></div>`).join('')}</details>` : ''}
      <div class="muted xs izsrc">출처: <a href="${esc(IZ.url)}" target="_blank" rel="noopener">이잘키 세팅 시트</a> ${esc(tab)} 탭 ${e.row}행 · 초록 = 지금 계획에 해당</div>`;
    bind();
  };
  const bind = () => {
    $('#izTabs').querySelectorAll('button').forEach(b => b.onclick = () => { tab = b.dataset.t; if (izTab()) localStorage.setItem('zdp_iz', tab); draw(); render(); });
    $('#izOn').onchange = (ev) => { localStorage.setItem('zdp_iz', ev.target.checked ? tab : ''); render(); };
    const e = izEntry(tab); if (!e) return;
    const sk = $('#izSk'); if (sk) sk.onclick = () => { closeModal(); izApplySkillsFrom(e); };
    if ($('#izTg')) $('#izTg').onclick = () => {
      const st = settings();
      for (const t of izTargets(e)) if (t.min != null) st.targets[t.k] = String(STAT_BY[t.k].t === 'pct' ? +(t.min * 100).toFixed(1) : t.min);
      st.stage = 'town'; saveSettings(); closeModal(); UI.tab = 'cond'; render(); flashTo(['#secTargets']); toast('이잘키 목표를 목표 스탯에 넣었습니다(장비창 기준).');
    };
    if ($('#izSet')) $('#izSet').onclick = () => {
      const st = settings();
      const all = (arr) => [...new Set(arr.flatMap(l => l.alts.map(a => a.key)).filter(Boolean))]; // 이잘키가 적은 세트 후보 모두
      Object.assign(st, setSel(all(e.set4), all(e.set2)));
      if (e.mains) for (const s of [4, 5, 6]) { const ks = e.mains[s].map(m => m.key).filter(Boolean); if (ks.length) st.mains[s] = [...new Set(ks)]; }
      saveSettings(); closeModal(); UI.tab = 'cond'; render(); flashTo(['#secSets', '#secMains']); toast('이잘키 세트·주 스탯을 조건에 넣었습니다.');
    };
    if ($('#izSub')) $('#izSub').onclick = () => {
      const st = settings(), def = defaultGrades(S.charKey), gr = {};
      for (const k of SUB_KEYS) gr[k] = def[k] === 2 ? 1 : def[k]; // 시트에 없는 것: 기본 유효 → 보조, 나머지는 기본값
      for (const u of e.subs || []) if (u.key) gr[u.key] = u.low ? 1 : 2;
      st.grades = gr; saveSettings(); closeModal(); render(); flashTo(['#discCard']); toast('이잘키 유효 부옵을 점수 기준에 넣었습니다(후순위는 보조).');
    };
  };
  openModal(`${charName(S.charKey)} · 이잘키 세팅`, true);
  draw();
}
// 목표보다 낮은 스킬만 목표로 올린다(이미 높은 스킬은 그대로)
function izApplySkillsFrom(e) {
  const b = baseGrowth();
  SKILL_CATS.forEach((k, i) => { S.skill[k] = clampInt(Math.max(b.skill[k], e.skills[i]), 1, SKILL_MAX); });
  UI.btab = 'grow'; render(); flashTo(['#growthCard']); toast('이잘키 목표보다 낮은 스킬을 목표 레벨로 올렸습니다. 성장 계산의 "불러온 값으로"로 되돌립니다.');
}
