'use strict';
/* 젠존제 디스크 플래너 - 화면. 계산·탐색은 core.js */

/* ---------- 이미지 ---------- */
// 이미지는 내려받아 두지 않고 브라우저가 원본에서 바로 읽는다. 못 읽으면 글자(data-t)가 대신 보인다.
const IMG_BASE = 'https://static.nanoka.cc/assets/zzz/';
function pic(name, cls, text, style = '') {
  const t = esc((text || '?').replace(/[「」\[\]]/g, '').slice(0, 1));
  return `<span class="pic ${cls}" data-t="${t}" style="${style}">${name ? `<img src="${IMG_BASE}${esc(name)}.webp" alt="" loading="lazy" onerror="imgRetry(this)">` : ''}</span>`;
}
// 한꺼번에 많이 읽을 때 일부 요청이 실패할 수 있어 두 번까지 다시 읽는다
function imgRetry(img) {
  const n = +(img.dataset.retry || 0);
  if (n >= 2) { img.remove(); return; }
  img.dataset.retry = n + 1;
  const src = img.src.split('?')[0];
  setTimeout(() => { img.src = src + '?r=' + (n + 1); }, 700 * (n + 1));
}
const charPic = (k, cls = 'circle', style = '') => pic((G.chars[k]?.icon || '').replace('IconRole', 'IconRoleCircle'), cls, charName(k), style);
const charPortrait = (k) => pic((G.chars[k]?.icon || '').replace('IconRole', 'IconRoleSelect'), 'portrait', charName(k));
const engPic = (k, cls = 'eng') => pic(G.wengines[k]?.icon, cls, engName(k));
const setPic = (k, cls = 'set') => pic(G.discs[k]?.icon, cls, setName(k), `--sc:${setColor(k)}`);

/* ---------- 표시 도우미 ---------- */
const $ = (q, el = document) => el.querySelector(q);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fmt(k, v) {
  const s = STAT_BY[k];
  if (!s) return (+v).toFixed(2);
  if (s.t === 'pct') return (v * 100).toFixed(1) + '%';
  if (s.t === 'dec') return v.toFixed(2);
  return Math.floor(v + 1e-6).toLocaleString();
}
function fmtDelta(k, d, plain) {
  const s = STAT_BY[k];
  if (Math.abs(d) < (s?.t === 'pct' ? 0.0005 : s?.t === 'dec' ? 0.005 : 0.5)) return '';
  const a = Math.abs(d);
  const txt = s?.t === 'pct' ? (a * 100).toFixed(1) + (plain ? '%' : '%p') : s?.t === 'dec' ? a.toFixed(2) : Math.round(a).toLocaleString();
  if (plain) return (d > 0 ? '+' : '−') + txt;
  return `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${txt}</span>`;
}
function rollText(v, sv) { return `${v}<span class="rs2"> + ${sv}</span>`; }
function fmtScore(obj, v) { if (obj === 'roll') return rollText(Math.floor(v / 100), Math.round(v % 100)); return obj === 'dps' || obj === 'anom' || obj === 'sharp' ? Math.round(v).toLocaleString() : fmt(obj, v); }
// 정렬 기준 값 차이: 유효 옵션 점수는 점수 차, 나머지는 % 차
function scDelta(obj, a, b) {
  if (obj !== 'roll') return pctDelta(a, b);
  const dv = Math.floor(a / 100) - Math.floor(b / 100), ds = Math.round(a % 100 - b % 100);
  if (!dv && !ds) return '';
  const sg = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x);
  return `<span class="${dv > 0 || (!dv && ds > 0) ? 'up' : 'down'}">${sg(dv)} / 보조 ${sg(ds)}</span>`;
}
function pctDelta(a, b) {
  if (!b) return '';
  const d = (a / b - 1) * 100;
  if (Math.abs(d) < 0.05) return '';
  return `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)}%</span>`;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, isNaN(v) ? a : v)); }
// 효과 대상 이름: 계산 스탯이면 그 이름, % 스탯(atk_ 등)이면 주 스탯 이름(공격력%)
function fxLabel(k) { return STAT_BY[k] ? statLabel(k) : MAIN_LABEL[k] || k; }
function statLabel(k) {
  if (k === 'elem_') { const a = ATTR[charInfo()?.attribute]; return (a ? a.ko + ' ' : '') + '피해 보너스'; }
  return STAT_BY[k]?.ko || k;
}
function mainLabel(k) { return MAIN_LABEL[k] || k; }
function mainValText(d) {
  const v = mainVal(d.mainStatKey, d.rarity, d.level);
  return d.mainStatKey.endsWith('_') ? (v * 100).toFixed(1) + '%' : Math.round(v).toLocaleString();
}
function subParts(s, rarity) {
  const v = subVal(s.key, rarity, s.upgrades);
  const pct = s.key.endsWith('_');
  return { label: SUB_LABEL[s.key] + (['hp_', 'atk_', 'def_'].includes(s.key) ? '%' : ''), val: '+' + (pct ? (v * 100).toFixed(1) + '%' : Math.round(v)) };
}
function setName(k) { return G.discs[k]?.ko || k; }
function setColor(k) { let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h},70%,64%)`; }
function charName(k) { return G.chars[k]?.ko || k; }
function engName(k) { return G.wengines[k]?.ko || k; }
const STAGE_KO = { town: '장비창', combat: '전투 진입' };
const COMBAT_PCT = new Set(['atk_', 'hp_', 'def_', 'impact_', 'anomMas_', 'enerRegen_']);
const OBJ_STATS = { dps: ['atk', 'crit_', 'crit_dmg_', 'elem_', 'sheerForce', 'pen', 'pen_'], anom: ['atk', 'anomProf', 'elem_', 'pen', 'pen_'], sharp: ['def', 'crit_', 'elem_', 'lac_', 'sharp_', 'defIgn_', 'pen', 'pen_'] };
for (const k in OBJ_STATS) OBJ_STATS[k].push('defIgnAll_', 'resIgn_', 'dmgTaken_', ...(k === 'anom' ? ['anomTaken_', 'anomCrit_', 'anomCritDmg_'] : [])); // 에이전트 효과로 생기는 방어 무시·저항 무시
// 명파 전용(관입력)·단조 전용(절상·예리) 스탯은 그 특성에서만 보인다
function statShown(s, ci) {
  if (s.k === 'enerRegen' && !ci.stats.enerRegen) return false; // 명파·단조 일부는 에너지를 쓰지 않는다(기본값 0)
  return (!s.rupture || ci.specialty === 'rupture') && (!s.armorer || ci.specialty === 'armorer');
}
// 목표·정렬 기준에 쓰는 스탯 + 고유 효과로 그 스탯에 영향을 주는 원천 스탯
function relevantStats() {
  const st = settings();
  const set = new Set(OBJ_STATS[st.obj] || [st.obj]);
  for (const t of targetList()) set.add(t.k);
  const fxs = [...effectList(), ...Object.keys(G.discs).flatMap(k => set4List(k))].filter(x => x.on).flatMap(x => x.fx).filter(e => e.src);
  for (let changed = true; changed;) {
    changed = false;
    for (const e of fxs) { const d = COMBAT_PCT.has(e.dst) ? e.dst.slice(0, -1) : e.dst; if (set.has(d) && !set.has(e.src)) { set.add(e.src); changed = true; } }
  }
  return set;
}
function relevantKeys() {
  const ks = new Set();
  for (const s of relevantStats()) for (const k of STAT_KEYS[s] || []) ks.add(k);
  return ks;
}
const DMG_OBJ = new Set(['dps', 'anom', 'sharp']);
// 정렬 기준 값이 어느 단계 값인지: 피해 지수는 항상 전투 진입
function objStage(obj) { return DMG_OBJ.has(obj) ? '전투 기준' : obj === 'roll' ? '' : STAGE_KO[settings().stage || 'town']; }
// 정렬 기준 목록 순서: 이 캐릭터에 맞는 피해 지수 → 유효 옵션 점수 → 주요 스탯, 나머지는 "그 외"
function objOrder(ci) {
  const sp = ci.specialty, g = grades();
  const idx = sp === 'anomaly' ? ['anom'] : sp === 'armorer' ? ['sharp'] : sp === 'stun' ? ['impact', 'dps'] : ['dps'];
  if (sp === 'anomaly' && g.crit_dmg_ === 2) idx.push('dps'); // 미야비처럼 직접 피해도 챙기는 이상 캐릭터
  const SUB2STAT = { atk_: 'atk', atk: 'atk', def_: 'def', def: 'def', hp_: 'hp', hp: 'hp', crit_: 'crit_', crit_dmg_: 'crit_dmg_', anomProf: 'anomProf', pen: 'pen' };
  const stats = [...(OBJ_STATS[idx.find(k => OBJ_STATS[k])] || []), ...Object.keys(g).filter(k => g[k] === 2).map(k => SUB2STAT[k])];
  if (sp === 'anomaly') stats.push('anomMas');
  if (sp === 'rupture') stats.push('sheerForce');
  const PEN = ['pen', 'pen_']; // 관통은 추천 묶음 맨 뒤
  for (const k of PEN) { const i = stats.indexOf(k); if (i >= 0) { stats.splice(i, 1); if (sp !== 'rupture') stats.push(k); } }
  const NO_DISC = new Set(['lac_', 'sharp_', 'defIgn_']); // 디스크로 바뀌지 않는 값은 정렬 기준으로 쓸모없음
  const ok = (k) => OBJECTIVES.some(o => o.k === k) && !NO_DISC.has(k) && (!STAT_BY[k] || statShown(STAT_BY[k], ci));
  const rec = [...new Set([...idx, 'roll', ...stats])].filter(ok);
  const rest = OBJECTIVES.map(o => o.k).filter(k => ok(k) && !rec.includes(k));
  return { rec, rest };
}
function objName(k) { if (k === 'roll') return '유효 옵션 점수'; if (k === 'dps' && charInfo()?.specialty === 'rupture') return '관입 피해'; return (OBJECTIVES.find(o => o.k === k)?.ko || '').split(' = ')[0].replace(' 최대', '').replace('속성 피해 보너스', statLabel('elem_')); }
function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
// 강화 횟수: 인게임처럼 "+2" 숫자 (처음 붙은 1회는 빼고 센다)
function pips(n) { return n > 1 ? `<span class="upn">+${n - 1}</span>` : ''; }
function upg(s) { return s.upgrades > 1 ? ' upg' : ''; }
function stageSeg(id) {
  const st = settings().stage || 'town';
  return `<div class="seg stage" id="${id}">${['town', 'combat'].map(s => `<button data-stage="${s}" class="${st === s ? 'on' : ''}">${STAGE_KO[s]}</button>`).join('')}</div>`;
}
function bindStage(root) {
  root.querySelectorAll('.seg.stage button').forEach(b => b.onclick = () => { settings().stage = b.dataset.stage; saveSettings(); render(); });
}
const UI = { engMaxLv: true, tab: 'cond', attr: '', spec: '', q: '', onlyEq: false };

/* ---------- 상단 ---------- */
function renderStatus(unknown) {
  if (unknown) S.unknown = unknown; else unknown = S.unknown || [];
  const d = S.raw, nEq = equipChangeCount();
  $('#dataStatus').innerHTML = `<span class="pill">에이전트 <b>${d.characters.length}</b></span><span class="pill">엔진 <b>${S.weng.length}</b></span>` +
    `<button class="pill pbtn" id="btnDiscs" title="디스크 목록 · 분해 판단">디스크 <b>${S.discs.length}</b></button>` +
    (unknown.length ? `<span class="pill bad" title="${esc(unknown.join(', '))}">수치 없는 항목 ${unknown.length}</span>` : '') +
    (nEq ? `<button class="pill eqp" id="btnEqReset" title="사이트에서 바꾼 장착을 버리고 불러온 JSON 그대로 되돌립니다">장착 변경 ${nEq}개 · 되돌리기</button>` : '');
  $('#btnDiscs').onclick = openDiscList;
  const b = $('#btnEqReset'); if (b) b.onclick = () => { if (confirm('사이트에서 바꾼 장착을 모두 버리고 불러온 JSON 그대로 되돌릴까요?')) resetEquip(); };
}
function renderAgentButton() { /* 에이전트는 프로필 사진(#heroPick)으로 바꾼다 */ }
function renderAgentFilters() { /* 에이전트 선택은 창에서 한다(openAgentPicker) */ }
function renderAgentList() { renderAgentButton(); }

/* ---------- 에이전트 고르기 창 ---------- */
function openAgentPicker() {
  if (!S.raw) return;
  const eqSet = new Set(S.discs.filter(d => d.location).map(d => d.location));
  const attrs = [...new Set(Object.values(S.chars).map(c => G.chars[c.key]?.attribute).filter(Boolean))];
  const specs = [...new Set(Object.values(S.chars).map(c => G.chars[c.key]?.specialty).filter(Boolean))];
  const draw = () => {
    const q = UI.q.trim().toLowerCase();
    const list = Object.values(S.chars).map(c => ({ c, g: G.chars[c.key] }))
      .filter(({ c, g }) => (!UI.onlyEq || eqSet.has(c.key)) && (!UI.attr || g?.attribute === UI.attr) && (!UI.spec || g?.specialty === UI.spec))
      .filter(({ c, g }) => !q || [c.key, g?.ko, g?.en, ATTR[g?.attribute]?.ko, SPEC[g?.specialty]].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (eqSet.has(b.c.key) - eqSet.has(a.c.key)) || ((b.g?.rarity === 'S') - (a.g?.rarity === 'S')) || (b.c.level - a.c.level) ||
        (a.g?.ko || a.c.key).localeCompare(b.g?.ko || b.c.key, 'ko'));
    $('#apGrid').innerHTML = list.map(({ c, g }) => `
      <button class="atile ${c.key === S.charKey ? 'sel' : ''} ${eqSet.has(c.key) ? '' : 'dim'}" data-k="${esc(c.key)}">
        ${charPic(c.key, 'circle', `--ring:${ATTR[g?.attribute]?.color || '#555'}`)}
        ${g?.rarity === 'S' ? '<span class="rkS">S</span>' : ''}
        <span class="an">${esc((g?.ko || c.key).replace(/[「」]/g, ''))}</span>
        <span class="al">${g ? (ATTR[g.attribute]?.ko || '') + '·' + (SPEC[g.specialty] || '') : ''} · Lv${c.level}</span>
      </button>`).join('') || '<div class="empty small">조건에 맞는 에이전트가 없습니다.</div>';
    $('#apGrid').querySelectorAll('.atile').forEach(t => t.onclick = () => { closeModal(); selectAgent(t.dataset.k); });
    $('#apFilters').querySelectorAll('[data-attr]').forEach(b => b.classList.toggle('on', UI.attr === b.dataset.attr));
    $('#apFilters').querySelectorAll('[data-spec]').forEach(b => b.classList.toggle('on', UI.spec === b.dataset.spec));
  };
  openModal('에이전트 고르기', true);
  $('#modalBody').innerHTML = `
    <div class="pick-filters" id="apFilters">
      <div class="row2"><input class="search" id="apQ" placeholder="이름·속성·특성 검색" value="${esc(UI.q)}">
        <label class="switch"><input type="checkbox" id="apEq" ${UI.onlyEq ? 'checked' : ''}><span></span>디스크 장착한 에이전트만</label></div>
      <div class="fchips">${attrs.map(a => `<button class="fc" data-attr="${a}" style="--fc:${ATTR[a]?.color}"><i></i>${ATTR[a]?.ko || a}</button>`).join('')}
        <span class="sep"></span>${specs.map(s => `<button class="fc" data-spec="${s}">${SPEC[s] || s}</button>`).join('')}</div>
    </div>
    <div class="agent-grid" id="apGrid"></div>`;
  $('#apQ').oninput = (e) => { UI.q = e.target.value; draw(); };
  $('#apEq').onchange = (e) => { UI.onlyEq = e.target.checked; draw(); };
  $('#apFilters').querySelectorAll('[data-attr]').forEach(b => b.onclick = () => { UI.attr = UI.attr === b.dataset.attr ? '' : b.dataset.attr; draw(); });
  $('#apFilters').querySelectorAll('[data-spec]').forEach(b => b.onclick = () => { UI.spec = UI.spec === b.dataset.spec ? '' : b.dataset.spec; draw(); });
  draw();
  setTimeout(() => $('#apQ')?.focus(), 0);
}

function selectAgent(key) {
  stopSearch();
  S.charKey = key; S._set = null; S.results = []; S.cmpSel = []; S.setCmp = null; S.engCmp = null; S.selRes = -1; S.runInfo = ''; UI.tab = 'cond';
  if (!key) { renderAgentButton(); renderBuild(); renderSearch(); if (S.raw) openAgentPicker(); return; }
  localStorage.setItem('zdp_last', key);
  const c = S.chars[key];
  setGrowth(baseGrowth());
  S.equipped = [null, null, null, null, null, null];
  for (const d of S.discs) if (d.location === key) S.equipped[+d.slotKey - 1] = d.idx;
  S.plan = S.equipped.slice();
  const st = settings();
  const eq = S.weng.find(w => w.location === key);
  S.engine = null;
  if (st.engine && G.wengines[st.engine.key] && (st.engine.virtual || S.weng.some(w => w.key === st.engine.key))) S.engine = st.engine;
  else if (eq) S.engine = { key: eq.key, level: eq.level, mod: eq.modification, phase: eq.phase };
  renderAgentButton();
  render();
}

/* ---------- 가운데: 빌드 ---------- */
function render() { renderBuild(); renderSearch(); }

function landing() {
  return `<div class="landing">
    <div class="drop-card">
      <h2>캡처 JSON 불러오기</h2>
      <p>ZOD 형식 JSON을 끌어다 놓거나 파일을 고르세요. <a href="https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip">실시간 캡처</a>를 켜 두면 자동으로 읽습니다.</p>
      <label class="btn primary lg">JSON 파일 고르기<input type="file" accept=".json,application/json" hidden id="landingFile"></label>
    </div></div>`;
}

function renderBuild() {
  const el = $('#buildPanel');
  if (!S.raw) { el.innerHTML = landing(); $('#landingFile').onchange = (e) => { const f = e.target.files[0]; if (f) f.text().then(loadFileText); }; return; }
  const ci = charInfo();
  if (!S.charKey) { el.innerHTML = '<div class="empty"><button class="btn primary lg" id="pickFirst">에이전트 고르기</button></div>'; $('#pickFirst').onclick = openAgentPicker; return; }
  if (!ci) { el.innerHTML = `<div class="empty">${esc(S.charKey)}: 게임 데이터에 수치가 없습니다. build_data.py 를 다시 실행해 보세요.</div>`; return; }
  const st = settings();
  const stage = st.stage || 'town';
  const bf = baseFor();
  const cur = statsOfDiscs(S.equipped, bf);
  const plan = statsOfDiscs(S.plan, bf);
  const targets = Object.fromEntries(targetList().map(t => [t.k, t.min]));
  const relS = relevantStats();
  const ac = ATTR[ci.attribute]?.color || '#888';
  const changed = S.plan.some((p, i) => p !== S.equipped[i]);
  const engDiff = (() => { const t = ownedEngineFor(S.engine); return !!t && t !== equippedEngine(); })();
  const tl = targetList();
  const metCount = tl.filter(t => plan.f[t.k] >= t.min - 1e-9).length;
  const sc = (x) => scoreOf(x.f, st.obj, x.B);
  // 이잘키 비교(izKpi)는 장비창 값 기준
  const town = stage === 'town' ? plan.f : statsOfDiscs(S.plan, baseFor('town')).f;
  const g0 = baseGrowth(), grown = !sameGrowth(g0, curGrowth());

  // 엔진 카드
  const e = S.engine && G.wengines[S.engine.key];
  // W-엔진: 디스크 판 가운데 (인게임 드라이버처럼)
  let engHtml = `<div class="drv-en"><b>W-엔진 없음</b><div class="muted xs">눌러서 고르기</div></div>`;
  if (e) {
    const bv = e.base_statvalue * (1 + WENGINE_LV_MULT[S.engine.level] / 10000 + 0.8922 * S.engine.mod);
    const sv = e.second_statvalue * (1 + 0.3 * S.engine.mod);
    const sk = e.second_statkey;
    engHtml = `<div class="drv-en"><div class="eng-name">${esc(e.ko)}</div>
        <div class="muted xs">Lv${S.engine.level} · 재련 ${S.engine.phase}${S.engine.virtual ? ' · <span class="warn">미보유</span>' : S.engine.assumed ? ' · <span class="warn">레벨 가정</span>' : ''}</div>
        <div class="eng-stats"><span>${e.base_statkey === 'def' ? '방어력' : '공격력'} <b>${Math.floor(bv)}</b></span>
          <span>${mainLabel(sk).replace('%', '')} <b>${sk.endsWith('_') ? (sv * 100).toFixed(1) + '%' : Math.round(sv)}</b></span></div>
        ${e.type !== ci.specialty ? '<div class="ng xs">특성이 달라 고유 효과 없음</div>' : ''}</div>`;
  }

  // 스탯 표 (선택한 단계)
  const rows = STATS.filter(s => statShown(s, ci) && (!s.extra || Math.abs(cur.f[s.k]) + Math.abs(plan.f[s.k]) > 1e-9)).map(s => {
    const a = cur.f[s.k], b = plan.f[s.k], t = targets[s.k];
    let tcell = '';
    if (t !== undefined) {
      const ok = b >= t - 1e-9;
      const r = t > 0 ? Math.max(0, Math.min(1, b / t)) : 1;
      tcell = `<div class="tgt ${ok ? 'ok' : 'ng'}"><span>${ok ? '✓' : '✗'} ${fmt(s.k, t)}</span><div class="tbar"><i style="width:${(r * 100).toFixed(1)}%"></i></div></div>`;
    }
    return `<tr class="${relS.has(s.k) ? 'rel' : 'dimrow'} ${t !== undefined ? 'has-t' : ''}"><td>${statLabel(s.k)}</td>${changed ? `<td class="c">${fmt(s.k, a)}</td>` : ''}
      <td class="p">${fmt(s.k, b)}</td>${changed ? `<td class="d">${fmtDelta(s.k, b - a)}</td>` : ''}${tl.length ? `<td>${tcell}</td>` : ''}</tr>`;
  }).join('');

  // 디스크: 위 한 줄에 W-엔진·세트 효과, 아래 2열은 인게임 드라이버 순서(왼쪽 1·2·3, 오른쪽 6·5·4). 모든 칸은 같은 높이
  const rel = relevantKeys();
  const discCards = [0, 1, 2, 3, 4, 5].map(i => discCard(i, S.plan[i], rel, S.plan[i] !== S.equipped[i])).join('');
  const engCore = `<button class="engine-card" id="engineCard" title="눌러서 W-엔진 바꾸기">
      <span class="drv-core ${e ? 'r' + e.rarity : ''}">${e ? engPic(S.engine.key, 'eng') : '<span class="muted xs">W-엔진<br>없음</span>'}</span>${engHtml}</button>`;
  const res = S.selRes >= 0 ? S.results[S.selRes] : null;

  el.innerHTML = `
    <div class="hero" style="--ac:${ac}">
      <button class="portrait-btn" id="heroPick" title="에이전트 바꾸기">${charPortrait(S.charKey)}</button>
      <div class="hero-main">
        <div class="name-row"><h2>${esc(ci.ko)}</h2><span class="rk ${ci.rarity}">${ci.rarity}</span>
          <span class="chip attr"><i></i>${ATTR[ci.attribute]?.ko}</span><span class="chip">${SPEC[ci.specialty]}</span>
          <span class="chip muted">Lv${S.lvl} · 핵심 스킬 ${'-ABCDEF'[S.core]} · ${S.mind}돌파</span>
          ${grown ? '<button class="chip warn-chip" id="growJump" title="성장 계산에서 바꾼 값으로 모든 스탯을 계산 중입니다. 눌러서 성장 계산으로">성장 값 바꿔 보는 중</button>' : ''}</div>
        <div class="kpis">
          <div class="kpi"><span>${esc(objName(st.obj))}${objStage(st.obj) ? ' · ' + objStage(st.obj) : ''}</span><b>${fmtScore(st.obj, sc(plan))}</b>${changed ? `<em>${scDelta(st.obj, sc(plan), sc(cur))}</em>` : ''}</div>
          ${st.obj !== 'roll' ? `<div class="kpi"><span>유효 옵션 점수</span><b>${rollText(plan.roll.v, plan.roll.s)}</b>${changed ? `<em>${scDelta('roll', plan.f.roll, cur.f.roll)}</em>` : ''}</div>` : ''}
          ${tl.length ? `<div class="kpi ${metCount === tl.length ? 'okk' : 'ngk'}"><span>목표 달성</span><b>${metCount} / ${tl.length}</b></div>` : ''}
          ${izKpi(town)}
        </div>
      </div>
      ${engCore}
    </div>
    ${(changed || engDiff) && !res ? `<div class="plan-bar alt"><span class="plan-tag">직접 바꾼 계획</span>
      <span class="muted small">노란 테두리 = 바뀐 디스크</span><span class="spacer"></span>
      <button class="btn small primary" id="btnEquip">이 계획으로 장착</button>
      ${changed ? '<button class="btn small" id="btnReset">↺ 현재 장착으로</button>' : ''}</div>` : ''}
    <div class="build-grid">
      <div class="card">
        <div class="card-h" title="${stage === 'town' ? '게임 장비창에 보이는 값(초기 스탯을 바꾸는 고유 효과 포함)' : '장비창 값 + 엔진 고유 효과·전투 진입 효과·켠 조건부 효과·전투 버프'}">스탯 ${stageSeg('stageA')}</div>
        <table class="stats">
          ${changed || tl.length ? `<tr><th></th>${changed ? '<th>지금</th>' : ''}<th>${changed ? '계획' : ''}</th>${changed ? '<th>변화</th>' : ''}${tl.length ? '<th>목표</th>' : ''}</tr>` : ''}
          ${rows}
        </table>
      </div>
      <div class="card">
        <div class="card-h" title="칸을 눌러 디스크 바꾸기">디스크<span class="spacer"></span><button class="btn small ghost" id="btnGrades">점수 기준</button></div>
        <div class="dlay">${discCards}</div>
      </div>
    </div>
    ${bottomTabs(st.obj)}
    </div>`;
  $('#heroPick').onclick = openAgentPicker;
  bindGrowth(el);
  for (const id of ['#izOpen']) { const b = $(id); if (b) b.onclick = openIzalki; }
  const gj = $('#growJump'); if (gj) gj.onclick = () => { UI.btab = 'grow'; renderBuild(); $('#growthCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  el.querySelectorAll('[data-bt]').forEach(b => b.onclick = () => { UI.btab = b.dataset.bt; renderBuild(); });
  $('#engineCard').onclick = openEnginePicker;
  $('#btnGrades').onclick = openGrades;
  const eb = $('#btnEquip'); if (eb) eb.onclick = openEquip;
  const rb = $('#btnReset'); if (rb) rb.onclick = () => { S.plan = S.equipped.slice(); S.selRes = -1; renderBuild(); renderResults(); };
  el.querySelectorAll('.disc').forEach(c => c.onclick = () => openPicker(+c.dataset.slot));
  el.querySelectorAll('.fxrow input').forEach(inp => inp.onchange = () => { settings().fx[inp.dataset.id] = inp.checked; saveSettings(); render(); });
  bindStage(el);
}

// 아래쪽 탭 카드: 성장 계산 · 고유 효과 · 디스크 스탯 가치 (한 번에 하나만 펼친다)
function bottomTabs(obj) {
  const tabs = [['grow', '성장 계산'], ['fx', '고유 효과'], ['val', '디스크 스탯 가치']];
  const t = UI.btab || 'grow';
  const body = t === 'grow' ? growthCard() : t === 'fx' ? effectsCard() : (valueCard(obj) || '<div class="muted small">정렬 기준이 피해일 때만 계산합니다.</div>');
  return `<div class="card tabcard"><div class="tabs sm">${tabs.map(([k, l]) => `<button data-bt="${k}" class="${t === k ? 'on' : ''}">${l}</button>`).join('')}</div>${body}</div>`;
}
// 고유 효과 카드: 줄마다 [켜기] [단계] [출처] 효과 이름 …… 지금 계획에서 더하는 값. 원문은 마우스를 올리면 보인다.
function effectsCard() {
  const cnt = statsOfDiscs(S.plan).cnt;
  const all = [...effectList(), ...Object.keys(cnt).filter(k => cnt[k] >= 4).flatMap(k => set4List(k))];
  if (!all.length) return `<div class="card"><div class="card-h"><span class="ct">고유 효과</span></div><div class="muted small">고유 효과 없음</div></div>`;
  const st = settings();
  const short = (x) => {
    // 엔진·세트 효과는 원문 대신 "스탯 +값"으로 줄인다
    if (x.kind === 'char' || x.fx.length !== 1 || x.fx[0].src !== undefined) return x.name;
    const e = x.fx[0];
    return `${fxLabel(e.dst)} +${STAT_BY[e.dst]?.t === 'pct' || !STAT_BY[e.dst] ? +(e.add * 100).toFixed(1) + '%' : e.add}`;
  };
  const srcChip = (x) => x.kind === 'engine' ? `<span class="src">${esc(engName(S.engine.key))}</span>` : x.kind === 'set' ? `<span class="src">${esc(setName(x.setKey))} 4</span>` : x.kind === 'auto' ? `<span class="src">${esc(x.src.split(':')[0])}</span>` : `<span class="src">에이전트</span>`;
  const row = (x) => {
    let contrib = '';
    if (x.on) {
      const keep = st.fx[x.id];
      st.fx[x.id] = false;
      const off = statsOfDiscs(S.plan, baseFor(x.stage)).f;
      st.fx[x.id] = keep;
      const on = statsOfDiscs(S.plan, baseFor(x.stage)).f;
      contrib = STATS.map(s => s.k).filter(k => Math.abs(on[k] - off[k]) > 1e-9).map(k => `${statLabel(k)} <b>${fmtDelta(k, on[k] - off[k], true)}</b>`).join('<br>');
    }
    const name = short(x);
    if (name !== x.name && contrib.split('<br>').length === 1 && contrib.replace(/<[^>]+>/g, '').replace(/\.0%/, '%') === name) contrib = '';
    const sub = [x.why, x.cond, x.note && `<span class="warn">${esc(x.note)}</span>`].filter(Boolean).map(t => t.startsWith('<') ? t : esc(t)).join(' · ');
    return `<label class="fxrow ${x.avail ? '' : 'na'} ${x.on ? 'is-on' : ''}" title="${esc(x.kind === 'char' ? '' : x.name)}">
      <span class="switch"><input type="checkbox" data-id="${x.id}" ${x.on ? 'checked' : ''} ${x.avail ? '' : 'disabled'}><span></span></span>
      <span class="fxmain"><span class="fxname"><span class="stg ${x.stage}">${STAGE_KO[x.stage]}</span>${srcChip(x)}${esc(name)}</span>${sub ? `<span class="fxsub">${sub}</span>` : ''}</span>
      ${contrib ? `<span class="fxval">${contrib}</span>` : ''}</label>`;
  };
  const avail = all.filter(x => x.avail), na = all.filter(x => !x.avail);
  return `<div class="card"><div class="card-h" title="조건부 효과도 켜서 계산(끄면 빠짐) · 줄에 마우스를 올리면 원문"><span class="ct">고유 효과</span></div>
    <div class="fxlist">${avail.map(row).join('')}</div>
    ${na.length ? `<details class="fxna"><summary>해당 없음 ${na.length}개</summary><div class="fxlist">${na.map(row).join('')}</div></details>` : ''}</div>`;
}

// 디스크 스탯 가치: 지금 계획에서 보조 스탯 1회 강화·4-6번 주 스탯 교체가 정렬 기준(피해 지수)을 몇 % 바꾸는지
function valueCard(obj) {
  if (!['dps', 'anom', 'sharp'].includes(obj)) return '';
  if (S.plan.every(x => x == null)) return '';
  const r = statValues(S.plan, obj);
  if (!(r.base > 0)) return '';
  const max = Math.max(...r.subs.map(x => x.pct), 0.01);
  const pc = (v) => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  const subLbl = (k) => SUB_LABEL[k] + (['hp_', 'atk_', 'def_'].includes(k) ? '%' : '');
  const subOne = (k) => { const v = SUB_BASE.S[k]; return k.endsWith('_') ? (v * 100).toFixed(1) + '%' : v; };
  const zero = r.subs.filter(x => x.pct < 0.005);
  const subs = r.subs.filter(x => x.pct >= 0.005).map(x => `<div class="vrow"><span class="vl">${subLbl(x.k)} <em>+${subOne(x.k)}</em></span>
    <span class="vbar"><i style="width:${Math.max(0, x.pct / max * 100).toFixed(1)}%"></i></span><b>${pc(x.pct)}</b></div>`).join('');
  const mains = r.mains.filter(m => m.list.length).map(m => `<div class="vmain"><span class="slotno sm">${m.slot}</span><div class="vchips">${
    m.list.filter(x => x.cur || x.pct > -10).map(x => `<span class="vc ${x.cur ? 'cur' : ''} ${x.pct > 0.005 && !x.cur ? 'better' : ''}" title="${x.cur ? '지금 주 스탯(15레벨 기준 차이)' : ''}">${mainLabel(x.k)} <b>${x.cur ? (Math.abs(x.pct) < 0.005 ? '지금' : pc(x.pct)) : pc(x.pct)}</b></span>`).join('')
    }${m.list.some(x => !x.cur && x.pct <= -10) ? `<span class="vc dim" title="${esc(m.list.filter(x => !x.cur && x.pct <= -10).map(x => mainLabel(x.k) + ' ' + pc(x.pct)).join(', '))}">그 외 ${m.list.filter(x => !x.cur && x.pct <= -10).length}개 −10% 이하</span>` : ''}</div></div>`).join('');
  const st = settings();
  return `<div class="card"><div class="card-h" title="지금 계획에서 바꿨을 때 피해가 몇 % 달라지는지(스킬 배율·적 저항은 모든 스탯에 같아서 빠짐)"><span class="ct">디스크 스탯 가치</span> <span class="muted small">${esc(objName(obj))} · 전투 진입 · 적 방어력 ${Math.round(enemyDefOf())}</span></div>
    <div class="subh">부옵 1회 강화(S급)</div>
    <div class="vlist">${subs}</div>${zero.length ? `<div class="muted xs">효과 없음: ${zero.map(x => subLbl(x.k)).join(', ')}</div>` : ''}
    <div class="subh">주 스탯 바꾸면 (15레벨)</div>${mains}</div>`;
}

function discCard(i, id, rel, changed) {
  const g = grades();
  if (id == null) return `<button class="disc empty-slot s${i + 1}" data-slot="${i}"><span class="dno" title="${i + 1}번 디스크">${i + 1}</span><span>비어 있음<br><span class="muted small">눌러서 고르기</span></span></button>`;
  const d = S.discs[id];
  const owner = d.location && d.location !== S.charKey ? `<span class="owner" title="${esc(charName(d.location))} 장착 중">${charPic(d.location, 'circle xs')}${esc(charName(d.location))}</span>` : '';
  const subs = d.substats.map(s => {
    const p = subParts(s, d.rarity);
    return `<div class="${rel.has(s.key) ? 'rel' : ''} g${g[s.key] || 0}${upg(s)}"><span>${p.label}${pips(s.upgrades)}</span><span>${p.val}</span></div>`;
  }).join('');
  const r = discRoll(d, g);
  return `<button class="disc s${i + 1} ${changed ? 'changed' : ''}" data-slot="${i}" style="--sc:${setColor(d.setKey)}">
    <div class="dh"><span class="dno" title="${i + 1}번 디스크">${i + 1}</span>${setPic(d.setKey, 'set dsock r' + (d.rarity || 'S'))}
      <div class="dht"><div class="dset">${esc(setName(d.setKey))}</div><div class="muted xs">Lv${d.level}${d.lock ? ' · 🔒' : ''}</div></div>${owner}<span class="dscore" title="유효 + 보조">${rollText(r.v, r.s)}</span></div>
    <div class="dmain ${rel.has(vecKeyName(d.mainStatKey)) ? 'rel' : ''}"><span>${mainLabel(d.mainStatKey)}</span><b>${mainValText(d)}</b></div>
    <div class="subs">${subs}</div></button>`;
}
function vecKeyName(k) { const i = vecKey(k, charInfo().attribute); return i >= 0 ? KEYS[i] : ''; }

/* ---------- 모달 ---------- */
function openModal(title, wide) { $('#modalTitle').textContent = title; $('#modal').classList.remove('hidden'); $('#modal .modal-box').classList.toggle('wide', !!wide); }
function closeModal() { $('#modal').classList.add('hidden'); }

/* 디스크 한 칸 고르기 */
function openPicker(slot) {
  const ci = charInfo(); if (!ci) return;
  const st = settings();
  const pf = { set: '', main: '', others: st.others, sort: 'obj' };
  const draw = () => {
    const bf = baseFor();
    const baseIds = S.plan.slice();
    const before = statsOfDiscs(baseIds, bf);
    const scoreB = scoreOf(before.f, st.obj, before.B);
    const tl = targetList();
    const g = grades();
    const slotDiscs = S.discs.filter(d => +d.slotKey === slot + 1);
    const list = slotDiscs.filter(d => (!pf.set || d.setKey === pf.set) && (!pf.main || d.mainStatKey === pf.main) && (pf.others || !d.location || d.location === S.charKey))
      .map(d => { const ids = baseIds.slice(); ids[slot] = d.idx; const r = statsOfDiscs(ids, bf); return { d, f: r.f, sc: scoreOf(r.f, st.obj, r.B), def: deficitOf(r.f, tl) }; })
      .map(x => ({ ...x, rk: rollKey(x.d, g) }))
      .sort((a, b) => pf.sort === 'roll' ? (b.rk - a.rk) || (b.sc - a.sc) : (a.def - b.def) || (b.sc - a.sc)).slice(0, 200);
    const sets = [...new Set(slotDiscs.map(d => d.setKey))].sort((a, b) => setName(a).localeCompare(setName(b), 'ko'));
    const mains = [...new Set(slotDiscs.map(d => d.mainStatKey))];
    const rel = relevantKeys();
    $('#modalBody').innerHTML = `
      <div class="pick-filters">
        <div class="seticons"><button class="si ${!pf.set ? 'on' : ''}" data-set="">전체</button>${sets.map(k => `<button class="si ${pf.set === k ? 'on' : ''}" data-set="${k}" title="${esc(setName(k))}">${setPic(k, 'set sm')}</button>`).join('')}</div>
        <div class="row2">
          <div class="chips">${['', ...mains].map(k => `<button class="c ${pf.main === k ? 'on' : ''}" data-main="${k}">${k ? mainLabel(k) : '모든 주 스탯'}</button>`).join('')}</div>
          <label class="switch"><input type="checkbox" id="pfOthers" ${pf.others ? 'checked' : ''}><span></span>다른 에이전트 장착 포함</label>
          <div class="seg" id="pfSort"><button data-v="obj" class="${pf.sort === 'obj' ? 'on' : ''}">${esc(objName(st.obj))} 순</button><button data-v="roll" class="${pf.sort === 'roll' ? 'on' : ''}">유효 옵션 순</button></div>
          <button class="btn small" id="pfClear">이 칸 비우기</button>
        </div>
        <div class="muted small">${list.length}개</div>
      </div>
      <div class="plist">${list.map(x => {
        const subs = x.d.substats.map(s => { const p = subParts(s, x.d.rarity); return `<span class="${rel.has(s.key) ? 'rel' : ''} g${g[s.key] || 0}${upg(s)}">${p.label}${pips(s.upgrades)} <b>${p.val}</b></span>`; }).join('');
        return `<button class="prow ${x.d.idx === S.plan[slot] ? 'cur' : ''}" data-id="${x.d.idx}" style="--sc:${setColor(x.d.setKey)}">
          ${setPic(x.d.setKey, 'set sm')}
          <div class="pm"><div class="dset">${esc(setName(x.d.setKey))}</div><div><b>${mainLabel(x.d.mainStatKey)} ${mainValText(x.d)}</b> <span class="muted xs">Lv${x.d.level}</span></div></div>
          <div class="ps">${subs}</div>
          <div class="pr" title="유효 + 보조">${rollText(Math.floor(x.rk / 100), x.rk % 100)}</div>
          <div class="po">${x.d.idx === S.plan[slot] ? '<span class="pill">지금</span>' : x.d.location ? charPic(x.d.location, 'circle xs') + `<span class="xs">${esc(charName(x.d.location))}</span>` : ''}</div>
          <div class="pd">${scDelta(st.obj, x.sc, scoreB) || '<span class="muted">±0</span>'}
            ${tl.map(t => `<div class="xs ${x.f[t.k] >= t.min - 1e-9 ? 'ok' : 'ng'}">${statLabel(t.k)} ${fmt(t.k, x.f[t.k])}</div>`).join('')}</div>
        </button>`;
      }).join('') || '<div class="empty small">조건에 맞는 디스크가 없습니다.</div>'}</div>`;
    $('#modalBody').querySelectorAll('[data-set]').forEach(b => b.onclick = () => { pf.set = b.dataset.set; draw(); });
    $('#modalBody').querySelectorAll('[data-main]').forEach(b => b.onclick = () => { pf.main = b.dataset.main; draw(); });
    $('#pfOthers').onchange = (e) => { pf.others = e.target.checked; draw(); };
    $('#pfSort').querySelectorAll('button').forEach(b => b.onclick = () => { pf.sort = b.dataset.v; draw(); });
    $('#pfClear').onclick = () => { S.plan[slot] = null; S.selRes = -1; closeModal(); renderBuild(); renderResults(); };
    $('#modalBody').querySelectorAll('.prow').forEach(tr => tr.onclick = () => { S.plan[slot] = +tr.dataset.id; S.selRes = -1; closeModal(); renderBuild(); renderResults(); });
  };
  openModal(`${slot + 1}번 디스크 고르기`, true);
  draw();
}

/* 유효 옵션 점수 기준 (부옵마다 유효·보조·제외) */
function openGrades() {
  const st = settings();
  const draw = () => {
    const g = grades(), def = defaultGrades(S.charKey);
    const lbl = (k) => SUB_LABEL[k] + (['hp_', 'atk_', 'def_'].includes(k) ? '%' : '');
    const custom = Object.keys(st.grades || {}).some(k => st.grades[k] !== def[k]);
    $('#modalBody').innerHTML = `
      <p class="muted small">점수 = 강화 횟수(+1). 유효는 본 점수, 보조는 "+ N".</p>
      ${(() => {
        const row = (k) => `<div class="grow"><span>${lbl(k)}</span>
          <div class="seg" data-k="${k}">${[[2, '유효'], [1, '보조'], [0, '제외']].map(([v, t]) => `<button data-v="${v}" class="${g[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
        const use = SUB_KEYS.filter(k => g[k]), off = SUB_KEYS.filter(k => !g[k]);
        return `<div class="grades">${use.map(row).join('')}</div>` +
          (off.length ? `<details class="grx" ${UI.grOpen ? 'open' : ''}><summary>제외 ${off.length}개</summary><div class="grades">${off.map(row).join('')}</div></details>` : '');
      })()}
      <div class="row2"><span class="muted small">기본값: ${izGradeSubs(S.charKey) ? '이잘키 권장' : SPEC[charInfo().specialty] + ' 특성 기준'}</span><span class="spacer"></span>
        <button class="btn small" id="grReset" ${custom ? '' : 'disabled'}>기본값으로</button></div>`;
    $('#modalBody').querySelectorAll('.grow .seg button').forEach(b => b.onclick = () => {
      st.grades = { ...(st.grades || {}), [b.parentElement.dataset.k]: +b.dataset.v }; saveSettings(); draw(); render();
    });
    $('#grReset').onclick = () => { st.grades = {}; saveSettings(); draw(); render(); };
    const gx = $('#modalBody .grx'); if (gx) gx.ontoggle = () => { UI.grOpen = gx.open; };
  };
  openModal(`${charInfo().ko} 유효 옵션`);
  draw();
}

/* 계획으로 장착: 바뀌는 내용을 보여 주고 확인받는다 */
function openEquip() {
  const { discs, eng } = equipChanges();
  const nm = (id) => { const d = S.discs[id]; return `${esc(setName(d.setKey))} · ${mainLabel(d.mainStatKey)}`; };
  const rows = discs.map(c => `<tr><td><span class="slotno sm">${c.slot}</span></td><td>${c.from != null ? nm(c.from) : '<span class="muted">없음</span>'}</td><td>→</td>
    <td>${c.to != null ? nm(c.to) : '<span class="muted">비움</span>'}</td>
    <td class="xs">${c.owner ? `<span class="warn">${esc(charName(c.owner))}에게서 가져옴</span>${c.from != null ? ` · 기존 디스크는 ${esc(charName(c.owner))}에게` : ''}` : ''}</td></tr>`).join('');
  const engRow = eng ? (eng.skip ? `<p class="warn small">계획 엔진(${esc(engName(S.engine.key))})은 ${S.engine.virtual ? '미보유' : '레벨을 가정한'} 엔진이라 장착을 바꾸지 않습니다.</p>`
    : `<p class="small">W-엔진: ${eng.from ? esc(engName(eng.from.key)) : '없음'} → <b>${esc(engName(eng.to.key))}</b>${eng.owner ? ` <span class="warn">(${esc(charName(eng.owner))}에게서 가져옴${eng.from ? ', 기존 엔진은 그 에이전트에게' : ''})</span>` : ''}</p>`) : '';
  $('#modalBody').innerHTML = `
    <p class="muted small">사이트 기록만 바뀝니다. 게임 장비는 직접 교체하세요.</p>
    ${rows ? `<table class="eqtab">${rows}</table>` : '<p class="small">디스크는 바뀌지 않습니다.</p>'}${engRow}
    ${discs.some(c => c.owner) || eng?.owner ? '<p class="muted xs">다른 에이전트 것을 가져오면 맞교환으로 처리합니다(게임 동작과 같은지 미확인).</p>' : ''}
    <div class="row2"><span class="spacer"></span><button class="btn" id="eqNo">취소</button><button class="btn primary" id="eqYes">장착</button></div>`;
  $('#eqNo').onclick = closeModal;
  $('#eqYes').onclick = () => { doEquip(); closeModal(); renderStatus(); render(); toast('계획대로 장착했습니다(사이트 안 기록).'); };
  openModal('이 계획으로 장착');
}

/* W-엔진 고르기 */
function engineGroups() {
  const ci = charInfo();
  const seen = new Map();
  for (const w of S.weng) {
    if (!G.wengines[w.key]) continue;
    const id = `${w.key}|${w.level}|${w.modification}|${w.phase}`;
    if (!seen.has(id)) seen.set(id, { key: w.key, level: w.level, mod: w.modification, phase: w.phase, n: 0, eq: [] });
    const o = seen.get(id); o.n++; if (w.location) o.eq.push(w.location);
  }
  const rr = { S: 0, A: 1, B: 2 };
  const sortF = (a, b) => { const ga = G.wengines[a.key], gb = G.wengines[b.key]; return ((gb.type === ci.specialty) - (ga.type === ci.specialty)) || (rr[ga.rarity] - rr[gb.rarity]) || ((b.level || 0) - (a.level || 0)) || ga.ko.localeCompare(gb.ko, 'ko'); };
  const owned = [...seen.values()].sort(sortF);
  const ownedKeys = new Set(owned.map(o => o.key));
  const virtual = Object.keys(G.wengines).filter(k => !ownedKeys.has(k)).map(k => ({ key: k, level: 60, mod: 5, phase: 1, virtual: true, n: 0, eq: [] })).sort(sortF);
  return { owned, virtual };
}
function openEnginePicker() {
  const ci = charInfo(); if (!ci) return;
  const f = { q: '', mine: true, rar: '' };
  const { owned, virtual } = engineGroups();
  const card = (o) => {
    const g = G.wengines[o.key];
    const sv = g.second_statvalue * (1 + 0.3 * o.mod), sk = g.second_statkey;
    const isCur = S.engine && S.engine.key === o.key && S.engine.level === o.level && S.engine.mod === o.mod && !!S.engine.virtual === !!o.virtual;
    const fx = (g.fx || []).filter(x => x.on).map(x => { const v = x.vals[Math.max(0, (o.phase || 1) - 1)]; const k = ELEM_DMG.has(x.stat) ? 'elem_' : x.stat.replace(/_$/, '') in STAT_BY ? x.stat.replace(/_$/, '') : x.stat; return `${ELEM_DMG.has(x.stat) ? mainLabel(x.stat) : statLabel(k)} +${x.stat.endsWith('_') ? (v * 100).toFixed(1) + '%' : v}`; }).join(' · ');
    return `<button class="ecard ${isCur ? 'cur' : ''} r${g.rarity}" data-v='${esc(JSON.stringify({ key: o.key, level: o.level, mod: o.mod, phase: o.phase, virtual: !!o.virtual }))}'>
      ${engPic(o.key, 'eng md')}<div class="en">${esc(g.ko)}</div>
      <div class="xs muted">${g.rarity} · ${SPEC[g.type] || g.type} · Lv${o.level} · 재련 ${o.phase}${o.n > 1 ? ' ×' + o.n : ''}</div>
      <div class="xs">${mainLabel(sk).replace('%', '')} ${sk.endsWith('_') ? (sv * 100).toFixed(1) + '%' : Math.round(sv)}</div>
      ${fx ? `<div class="xs efx">고유: ${esc(fx)}</div>` : ''}
      ${o.eq.length ? `<div class="eq">${o.eq.slice(0, 3).map(k => charPic(k, 'circle xs')).join('')}</div>` : ''}</button>`;
  };
  const draw = () => {
    const filt = (o) => { const g = G.wengines[o.key]; return (!f.mine || g.type === ci.specialty) && (!f.rar || g.rarity === f.rar) && (!f.q || (g.ko + g.en).toLowerCase().includes(f.q)); };
    const a = owned.filter(filt), b = virtual.filter(filt);
    $('#modalBody').innerHTML = `
      <div class="pick-filters row2">
        <input class="search" id="efQ" placeholder="엔진 이름 검색" value="${esc(f.q)}">
        <label class="switch"><input type="checkbox" id="efMine" ${f.mine ? 'checked' : ''}><span></span>${SPEC[ci.specialty]} 엔진만</label>
        <div class="chips">${['', 'S', 'A', 'B'].map(r => `<button class="c ${f.rar === r ? 'on' : ''}" data-r="${r}">${r || '전체 등급'}</button>`).join('')}</div>
        <button class="btn small" id="efNone">엔진 빼기</button>
      </div>
      <h4 class="gh">보유 엔진 <span class="muted small">${a.length}</span></h4><div class="egrid">${a.map(card).join('') || '<div class="muted small">없음</div>'}</div>
      <h4 class="gh">미보유 <span class="muted small">Lv60·돌파 5·재련 1 가정 · ${b.length}</span></h4><div class="egrid">${b.map(card).join('') || '<div class="muted small">없음</div>'}</div>`;
    const q = $('#efQ'); q.oninput = () => { f.q = q.value.trim().toLowerCase(); draw(); const n = $('#efQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    $('#efMine').onchange = (e) => { f.mine = e.target.checked; draw(); };
    $('#modalBody').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { f.rar = b.dataset.r; draw(); });
    $('#efNone').onclick = () => pickEngine(null);
    $('#modalBody').querySelectorAll('.ecard').forEach(c => c.onclick = () => pickEngine(JSON.parse(c.dataset.v)));
  };
  openModal('W-엔진 고르기', true);
  draw();
}
function pickEngine(v) { S.engine = v; settings().engine = v; saveSettings(); closeModal(); render(); }

/* 세트 고르기: 한 창에서 세트마다 4세트·2세트 버튼. 여러 개 고르면 그중 하나를 맞추는 조합을 모두 찾아 점수순으로 보여 준다 */
function openSetPicker() {
  const st = settings();
  const cnt = {}; for (const d of S.discs) cnt[d.setKey] = (cnt[d.setKey] || 0) + 1;
  const keys = Object.keys(G.discs).filter(k => cnt[k]).sort((a, b) => cnt[b] - cnt[a]);
  const draw = () => {
    const [l4, l2] = setLists(st);
    $('#modalBody').innerHTML = `<div class="spick-top"><span class="muted small">4세트 ${l4.length}개 · 2세트 ${l2.length}개</span><span class="spacer"></span><button class="btn small ghost" id="setClear" ${l4.length || l2.length ? '' : 'disabled'}>초기화</button></div>
    <div class="sgrid">${keys.map(k => { const g = G.discs[k], on4 = l4.includes(k), on2 = l2.includes(k); return `<div class="scard ${on4 || on2 ? 'cur' : ''}" style="--sc:${setColor(k)}">
      ${setPic(k, 'set md')}<div class="sn">${esc(g.ko)}</div><div class="xs muted">보유 ${cnt[k]}개</div>
      <div class="xs sd">2세트 · ${esc(g.desc2)}</div><div class="xs sd4">${esc(g.desc4)}</div>
      <div class="spick"><button class="${on4 ? 'on' : ''}" data-k="${k}" data-w="4">4세트</button><button class="${on2 ? 'on' : ''}" data-k="${k}" data-w="2">2세트</button></div></div>`; }).join('')}</div>`;
    $('#setClear').onclick = () => { Object.assign(st, setSel([], [])); done(); };
    $('#modalBody').querySelectorAll('.spick button').forEach(b => b.onclick = () => {
      const k = b.dataset.k, tog = (l) => l.includes(k) ? l.filter(x => x !== k) : [...l, k];
      const [a4, a2] = setLists(st);
      Object.assign(st, b.dataset.w === '4' ? setSel(tog(a4), a2) : setSel(a4, tog(a2)));
      done();
    });
  };
  const done = () => { saveSettings(); renderSearch(); draw(); };
  draw();
  openModal('디스크 세트', true);
}

/* ---------- 디스크 목록: 분해해도 되는 디스크 찾기 ----------
 * 같은 세트·칸·주 스탯·등급끼리, 고른 부옵(안 고르면 모든 부옵)의 강화 수치로만 비교한다.
 * 중복: 고른 부옵 중 가진 부옵이 같고 강화 수치도 모두 같다.
 * 상위호환: 다른 디스크가 이 디스크의 고른 부옵을 모두 가지고, 강화 수치가 모두 같거나 높으며 하나 이상 높다.
 */
function discDominance(pick = []) {
  const sel = pick.length ? new Set(pick) : null;
  const groups = {};
  for (const d of S.discs) (groups[`${d.setKey}|${d.slotKey}|${d.mainStatKey}|${d.rarity || 'S'}`] ||= []).push(d);
  const dom = new Map(), same = new Map();
  const subsOf = (d) => d.substats.filter(s => !sel || sel.has(s.key));
  const up = (d, k) => d.substats.find(s => s.key === k)?.upgrades || 0;
  const beats = (b, a) => { // b 가 a 의 상위호환인가
    let gt = false;
    for (const s of subsOf(a)) { const u = up(b, s.key); if (u < s.upgrades) return false; if (u > s.upgrades) gt = true; }
    if (!gt) for (const s of subsOf(b)) if (!up(a, s.key)) { gt = true; break; } // a 에 없는 고른 부옵을 b 가 더 가짐
    return gt;
  };
  const sig = (d) => subsOf(d).map(s => s.key + ':' + s.upgrades).sort().join();
  for (const arr of Object.values(groups)) {
    for (const a of arr) {
      const ws = arr.filter(b => b !== a && beats(b, a));
      if (ws.length) dom.set(a.idx, ws);
      const sa = sig(a), sm = arr.filter(b => b !== a && sig(b) === sa);
      if (sm.length) same.set(a.idx, sm);
    }
  }
  return { dom, same };
}
function openDiscList() {
  if (!S.raw) return;
  const ci = charInfo();
  const f = UI.dl || (UI.dl = { slot: 0, set: '', mode: 'all', subs: [], noEq: false, noLock: false, open: -1 });
  f.mode = 'all'; f.open = -1; // 열 때마다 '전체'부터
  const draw = () => {
    const { dom, same } = discDominance(f.subs);
    const g = ci ? grades() : {};
    const pool = S.discs.filter(d => (!f.slot || +d.slotKey === f.slot) && (!f.set || d.setKey === f.set));
    const list = pool.filter(d => (f.mode === 'all' || (f.mode === 'dom' ? dom.has(d.idx) : same.has(d.idx)))
      && (!f.noEq || !d.location) && (!f.noLock || !d.lock))
      .sort((a, b) => setName(a.setKey).localeCompare(setName(b.setKey), 'ko') || a.slotKey - b.slotKey || a.mainStatKey.localeCompare(b.mainStatKey) || rollKey(b, g) - rollKey(a, g));
    const sets = [...new Set(S.discs.map(d => d.setKey))].sort((a, b) => setName(a).localeCompare(setName(b), 'ko'));
    const row = (d, sub) => {
      const subs = d.substats.map(s => { const p = subParts(s, d.rarity); return `<span class="g${f.subs.length ? (f.subs.includes(s.key) ? 2 : 0) : g[s.key] || 0}">${p.label}${pips(s.upgrades)} <b>${p.val}</b></span>`; }).join('');
      const r = ci ? discRoll(d, g) : null;
      const n = dom.get(d.idx)?.length || 0, m = same.get(d.idx)?.length || 0;
      const tag = sub === 'grp' ? '' : sub ? `<span class="dl-tag ${sub === 'dom' ? 'good' : ''}">${sub === 'dom' ? '상위' : '중복'}</span>` : n ? `<span class="dl-tag bad">상위호환 ${n}</span>` : m ? `<span class="dl-tag">중복 ${m + 1}개</span>` : '';
      return `<div class="prow dl ${sub ? 'sub' : ''} ${f.open === d.idx && !sub ? 'cur' : ''}" ${sub ? '' : `data-id="${d.idx}" role="button"`} style="--sc:${setColor(d.setKey)}">
        ${setPic(d.setKey, 'set sm')}
        <div class="pm"><div class="dset">${esc(setName(d.setKey))} <span class="muted xs">${d.slotKey}번</span></div><div><b>${mainLabel(d.mainStatKey)}</b> <span class="muted xs">${d.rarity || 'S'} · Lv${d.level}${d.lock ? ' · 🔒' : ''}${d.trash ? ' · 버림' : ''}</span></div></div>
        <div class="ps">${subs}</div>
        <div class="pr">${r ? `<span class="dscore">${rollText(r.v, r.s)}</span>` : ''}</div>
        <div class="po">${d.location ? charPic(d.location, 'circle xs') + `<span class="xs">${esc(charName(d.location))}</span>` : ''}</div>
        <div class="pd">${tag}</div></div>`;
    };
    // 중복 보기: 같은 디스크끼리 한 묶음으로(목록 순서대로 첫 디스크 기준)
    const groups = [];
    if (f.mode === 'same') {
      const seen = new Set(), ord = new Map(list.map((d, i) => [d.idx, i]));
      for (const d of list) {
        if (seen.has(d.idx)) continue;
        const mem = [d, ...same.get(d.idx)].sort((a, b) => (ord.get(a.idx) ?? 1e9) - (ord.get(b.idx) ?? 1e9));
        mem.forEach(x => seen.add(x.idx));
        groups.push(mem);
      }
    }
    const shown = list.slice(0, 300);
    $('#modalBody').innerHTML = `
      <div class="pick-filters">
        <div class="seticons"><button class="si ${!f.set ? 'on' : ''}" data-set="">전체</button>${sets.map(k => `<button class="si ${f.set === k ? 'on' : ''}" data-set="${k}" title="${esc(setName(k))}">${setPic(k, 'set sm')}</button>`).join('')}</div>
        <div class="row2">
          <div class="seg" id="dlSlot">${[0, 1, 2, 3, 4, 5, 6].map(i => `<button data-v="${i}" class="${f.slot === i ? 'on' : ''}">${i || '모든 칸'}</button>`).join('')}</div>
          <div class="seg" id="dlMode">${[['all', '전체'], ['same', '중복'], ['dom', '상위호환']].map(([v, t]) => `<button data-v="${v}" class="${f.mode === v ? 'on' : ''}">${t}</button>`).join('')}</div>
        </div>
        <div class="chips" id="dlSubs" title="고른 부옵만 비교 (안 고르면 모든 부옵)">${SUB_KEYS.map(k => `<button class="c ${f.subs.includes(k) ? 'on' : ''}" data-k="${k}">${subParts({ key: k, upgrades: 1 }, 'S').label}</button>`).join('')}</div>
        <div class="row2"><button class="btn small dl-reset" id="dlSubClr" ${f.subs.length ? '' : 'disabled'}>↺ 부옵 선택 초기화</button><span class="muted small">${f.subs.length ? `고른 부옵 ${f.subs.length}개로 비교` : '부옵 미선택: 부옵이 완전히 같은 중복·완전한 상위호환만'}</span></div>
        <div class="row2">
          <label class="switch"><input type="checkbox" id="dlNoEq" ${f.noEq ? 'checked' : ''}><span></span>장착 중 제외</label>
          <label class="switch"><input type="checkbox" id="dlNoLock" ${f.noLock ? 'checked' : ''}><span></span>잠금 제외</label>
          <span class="spacer"></span><span class="muted small">${f.mode === 'same' ? `${groups.length}묶음 · 디스크 ${groups.reduce((t, g) => t + g.length, 0)}개` : `${list.length}개${list.length > shown.length ? ` · 앞 ${shown.length}개 표시` : ''}`}</span>
        </div>
      </div>
      <div class="plist">${f.mode === 'same' ? groups.slice(0, 150).map(mem => `<div class="dl-grp"><div class="dl-gh"><span class="dl-tag">중복 ${mem.length}개</span></div>${mem.map(x => row(x, 'grp')).join('')}</div>`).join('') || '<div class="empty small">해당하는 디스크가 없습니다.</div>' : shown.map(d => {
        const ws = f.open === d.idx ? dom.get(d.idx) || [] : [];
        const sm = f.open === d.idx ? (same.get(d.idx) || []).filter(x => !ws.includes(x)) : [];
        return row(d) + (ws.length || sm.length ? `<div class="dl-ex">${ws.map(x => row(x, 'dom')).join('')}${sm.map(x => row(x, 'same')).join('')}</div>` : '');
      }).join('') || '<div class="empty small">해당하는 디스크가 없습니다.</div>'}</div>`;
    const m = $('#modalBody');
    m.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { f.set = b.dataset.set; draw(); });
    m.querySelectorAll('#dlSlot button').forEach(b => b.onclick = () => { f.slot = +b.dataset.v; draw(); });
    m.querySelectorAll('#dlMode button').forEach(b => b.onclick = () => { f.mode = b.dataset.v; draw(); });
    m.querySelectorAll('#dlSubs [data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; f.subs = f.subs.includes(k) ? f.subs.filter(x => x !== k) : [...f.subs, k]; draw(); });
    const sc = $('#dlSubClr'); if (sc) sc.onclick = () => { f.subs = []; draw(); };
    $('#dlNoEq').onchange = (e) => { f.noEq = e.target.checked; draw(); };
    $('#dlNoLock').onchange = (e) => { f.noLock = e.target.checked; draw(); };
    m.querySelectorAll('.prow.dl[data-id]').forEach(r => r.onclick = () => { f.open = f.open === +r.dataset.id ? -1 : +r.dataset.id; draw(); });
  };
  draw();
  openModal('디스크 목록', true);
}

/* ---------- 오른쪽: 조건·결과 ---------- */
function renderSearch() {
  const el = $('#searchPanel');
  const ci = charInfo();
  if (!ci) { el.innerHTML = ''; return; }
  const st = settings();
  const cur = statsOfDiscs(S.equipped, baseFor()).f;
  const elemKey = ci.attribute + '_dmg_';
  const statsShown = STATS.filter(s => statShown(s, ci) && !s.armorer && !s.extra); // 절상·예리 피해는 디스크로 바뀌지 않아 목표에서 뺌
  const isSet = (k) => st.targets[k] !== undefined && st.targets[k] !== '';
  const setBtn = () => {
    const [l4, l2] = setLists(st);
    const one = (w, l) => l.length ? `<span class="sone"><span class="xs muted">${w}세트</span>${l.map(k => `<span class="sitem">${setPic(k, 'set sm')}<b>${esc(setName(k))}</b></span>`).join('')}</span>` : '';
    const body = one(4, l4) + one(2, l2);
    return `<button class="setbtn ${body ? 'on' : ''}" id="setPick">${body || '<span class="pic set sm none" data-t="+"></span><b>제한 없음</b>'}</button>`;
  };
  const mainChips = (slot) => SLOT_MAINS[slot].filter(k => k !== 'elem' || MAIN_MAX[elemKey]).map(k => {
    const key = k === 'elem' ? elemKey : k;
    return `<button class="c ${st.mains[slot].includes(key) ? 'on' : ''}" data-slot="${slot}" data-k="${key}">${mainLabel(key)}</button>`;
  }).join('');
  const nRes = S.results.length;
  el.innerHTML = `
    <div class="tabs">
      <button class="${UI.tab === 'cond' ? 'on' : ''}" data-tab="cond">조건 설정</button>
      <button class="${UI.tab === 'res' ? 'on' : ''}" data-tab="res">결과 ${nRes ? `<span class="badge">${nRes}</span>` : ''}</button>
      <button class="${UI.tab === 'set' ? 'on' : ''}" data-tab="set">세트 비교</button>
      <button class="${UI.tab === 'eng' ? 'on' : ''}" data-tab="eng">엔진 비교</button>
    </div>
    <div class="tabbody" ${UI.tab === 'cond' ? '' : 'hidden'}>
      <section class="sec">
        <h3>정렬 기준</h3>
        <select id="inObj" class="inp wide">${(() => {
          const { rec, rest } = objOrder(ci);
          const opt = (k) => { const o = OBJECTIVES.find(x => x.k === k); return `<option value="${k}" ${k === st.obj ? 'selected' : ''}>${esc(k === 'elem_' ? statLabel('elem_') + ' 최대' : o.ko.split(' = ')[0])}</option>`; };
          return `<optgroup label="이 캐릭터 추천">${rec.map(opt).join('')}</optgroup><optgroup label="그 외">${rest.map(opt).join('')}</optgroup>`;
        })()}</select>
      </section>
      <section class="sec">
        <h3>디스크 세트</h3>
        ${setBtn()}
      </section>
      <section class="sec">
        <h3>주 스탯</h3>
        ${[4, 5, 6].map(s => `<div class="mainrow"><span class="slotno sm">${s}</span><div class="chips">${mainChips(s)}</div></div>`).join('')}
      </section>
      <section class="sec">
        <h3>목표 스탯 <span class="muted">최소값</span><span class="spacer"></span>${stageSeg('stageB')}</h3>
        <div class="targets">
          ${statsShown.filter(s => isSet(s.k)).map(s => `<div class="trow">
            <span>${statLabel(s.k)}</span>
            <span class="tin"><input class="inp tgt" data-k="${s.k}" type="number" step="any" value="${esc(st.targets[s.k])}"><em>${s.t === 'pct' ? '%' : ''}</em></span>
            <span class="curv" title="현재 장착 값">지금 ${fmt(s.k, cur[s.k])}</span>
            <button class="x" data-k="${s.k}" title="목표 빼기">✕</button></div>`).join('') || ''}
        </div>
        ${statsShown.some(s => !isSet(s.k)) ? `<select class="inp addsel" id="addTarget"><option value="">＋ 목표 스탯 추가</option>${statsShown.filter(s => !isSet(s.k)).map(s => `<option value="${s.k}">${statLabel(s.k)}</option>`).join('')}</select>` : ''}
      </section>
      <section class="sec">
        <h3>디스크 범위</h3>
        <label class="switch"><input type="checkbox" id="inOthers" ${st.others ? 'checked' : ''}><span></span>다른 에이전트가 장착한 디스크도 사용</label>
        <label class="switch"><input type="checkbox" id="inMaxOnly" ${st.maxOnly ? 'checked' : ''}><span></span>15레벨(최대) 디스크만</label>
        <label class="switch"><input type="checkbox" id="inNoTrash" ${st.noTrash ? 'checked' : ''}><span></span>버림 표시한 디스크 제외</label>
      </section>
      <details class="sec more"><summary>적 상태</summary>
        <div class="buffgrid"><label><span>방어력 <em class="muted xs">기본 953</em></span><input class="inp" id="inEnemyDef" type="number" step="any" min="0" value="${esc(st.enemyDef ?? 953)}"></label>${ENEMY_FIELDS.map(([k, l]) => `<label><span>${l}</span><input class="inp buff" data-k="${k}" type="number" step="any" value="${esc(st.buffs[k] ?? '')}"></label>`).join('')}</div>
      </details>
      <details class="sec more"><summary>전투 버프</summary>
        <div class="buffgrid">${BUFF_FIELDS.map(([k, l]) => `<label><span>${l}</span><input class="inp buff" data-k="${k}" type="number" step="any" value="${esc(st.buffs[k] ?? '')}"></label>`).join('')}</div>
      </details>
    </div>
    <div class="tabbody" ${UI.tab === 'res' ? '' : 'hidden'}>
      <div class="results" id="results"></div>
    </div>
    <div class="tabbody" ${UI.tab === 'set' ? '' : 'hidden'}>
      <div class="results" id="setCmp"></div>
    </div>
    <div class="tabbody" ${UI.tab === 'eng' ? '' : 'hidden'}>
      <div class="results" id="engCmp"></div>
    </div>
    <div class="runbar">
      <div class="runrow">
        <button class="btn primary lg" id="btnRun" ${S.running ? 'disabled' : ''}>${UI.tab === 'set' ? '세트 비교' : UI.tab === 'eng' ? '엔진 비교' : '조합 찾기'}</button>
        <button class="btn danger" id="btnStop" ${S.running ? '' : 'disabled'}>중지</button>
        <div class="progwrap"><div class="progress"><i id="prog" style="width:${(UI.tab === 'set' && S.setCmp) || (UI.tab === 'eng' && S.engCmp) ? (S.running ? (S.bar?.pv || 0) * 100 : 100) : S.running ? 0 : nRes ? 100 : 0}%"></i></div><div class="est oneline" id="runInfo" title="${esc(S.runInfo || '')}">${esc(S.runInfo || '')}</div></div>
      </div>
      <details class="est-d"><summary class="est">후보 디스크 수</summary><div class="est" id="est"></div></details>
    </div>`;

  el.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { UI.tab = b.dataset.tab; renderSearch(); });
  el.querySelectorAll('.tgt').forEach(inp => inp.oninput = () => { st.targets[inp.dataset.k] = inp.value; saveSettings(); renderBuild(); updateEstimate(); });
  el.querySelectorAll('.trow .x').forEach(b => b.onclick = () => { delete st.targets[b.dataset.k]; saveSettings(); render(); });
  const addSel = $('#addTarget'); if (addSel) addSel.onchange = () => {
    const k = addSel.value; if (!k) return;
    const s = STAT_BY[k], v = cur[k];
    st.targets[k] = String(s.t === 'pct' ? Math.floor(v * 1000 + 1e-6) / 10 : s.t === 'dec' ? Math.floor(v * 100 + 1e-6) / 100 : Math.floor(v)); // 내림: 지금 값이 목표를 채우게
    saveSettings(); render();
    const inp = $(`.tgt[data-k="${k}"]`); if (inp) { inp.focus(); inp.select(); }
  };
  $('#inObj').onchange = (e) => { st.obj = e.target.value; saveSettings(); renderBuild(); renderSearch(); };
  $('#setPick').onclick = openSetPicker;
  el.querySelectorAll('.mainrow .c').forEach(c => c.onclick = () => {
    const arr = st.mains[c.dataset.slot]; const i = arr.indexOf(c.dataset.k);
    if (i >= 0) arr.splice(i, 1); else arr.push(c.dataset.k);
    c.classList.toggle('on'); saveSettings(); updateEstimate();
  });
  $('#inOthers').onchange = (e) => { st.others = e.target.checked; saveSettings(); updateEstimate(); };
  $('#inMaxOnly').onchange = (e) => { st.maxOnly = e.target.checked; saveSettings(); updateEstimate(); };
  $('#inEnemyDef').onchange = (e) => { st.enemyDef = Math.max(0, +e.target.value || 0); saveSettings(); renderBuild(); };
  $('#inNoTrash').onchange = (e) => { st.noTrash = e.target.checked; saveSettings(); updateEstimate(); };
  el.querySelectorAll('.buff').forEach(inp => inp.oninput = () => { st.buffs[inp.dataset.k] = inp.value; saveSettings(); renderBuild(); });
  $('#btnRun').onclick = () => (UI.tab === 'set' ? compareSets() : UI.tab === 'eng' ? compareEngines() : startSearch());
  $('#btnStop').onclick = () => { stopSearch(); renderSearch(); };
  bindStage(el);
  updateEstimate();
  renderResults();
  renderSetCmp();
  renderEngCmp();
}
function onSearchStart() {
  const r = $('#btnRun'), s = $('#btnStop');
  if (r) r.disabled = true; if (s) s.disabled = false;
  renderResults();
  renderSetCmp();
  renderEngCmp();
}
function onSearchDone(cmp) { UI.tab = cmp === 'eng' ? 'eng' : cmp ? 'set' : S.results.length ? 'res' : UI.tab; renderSearch(); }

// 결과를 찾을 때의 정렬 기준·단계·목표. 바뀌면 결과 순서가 맞지 않으니 다시 찾으라고 알린다
function resultKey() { const st = settings(); return JSON.stringify([st.obj, st.stage || 'town', targetList(), st.grades, enemyDefOf(), st.fx, st.buffs]); }
// 세트 비교 표: 4세트마다 1위 조합, 정렬 기준 큰 순. 4세트 효과 칩을 눌러 조건부 효과를 켜고 끈다.
function set4Short(x) {
  const g = G.discs[x.setKey].fx4[+x.id.split(':')[2]];
  const lbl = g.stat === 'dmg_' ? '모든 피해' : fxLabel(x.fx[0]?.dst || g.stat);
  const pct = (v) => +(v * 100).toFixed(1) + '%';
  return g.steps ? `${lbl} +${g.steps.map(s => pct(s[1])).join('/')} (초기 ${g.src === 'def' ? '방어력' : g.src === 'atk' ? '공격력' : 'HP'} ${g.steps.map(s => s[0]).join('/')}↑)` : `${lbl} +${pct(g.val)}`;
}
function renderSetCmp() {
  const el = $('#setCmp'); if (!el) return;
  const st = settings(), C = S.setCmp;
  const head = `<div class="est">4세트를 하나씩 고정하고(2세트는 자유) 지금 목표·디스크 범위로 ${esc(objName(st.obj))}${objStage(st.obj) ? '(' + objStage(st.obj) + ')' : ''}이 가장 높은 조합을 찾습니다. 행을 누르면 가운데에 적용됩니다.</div>`;
  if (!C) { el.innerHTML = head + `<div class="empty small">아래 <b>세트 비교</b>를 누르세요.</div>`; return; }
  const bf = baseFor();
  const rows = C.rows.map(r => { const x = statsOfDiscs(r.ids, bf); return { ...r, x, sc: scoreOf(x.f, st.obj, x.B) }; })
    .sort((a, b) => (a.near - b.near) || (b.sc - a.sc));
  const top = rows.find(r => !r.near)?.sc || rows[0]?.sc || 0;
  const curSc = scoreOf(statsOfDiscs(S.equipped, bf).f, st.obj, bf.B);
  const stale = C.key !== resultKey();
  el.innerHTML = head + (stale ? `<div class="stale">조건·효과가 비교할 때와 달라졌습니다. <b>세트 비교</b>를 다시 누르세요.</div>` : '') +
    `<div class="muted xs cmpnote">지금 장착 ${esc(fmtScore(st.obj, curSc).replace(/<[^>]+>/g, ''))}</div>` +
    rows.map((r, i) => {
      const fold = i === 3 ? `<details class="cmpmore" ${UI.cmpOpen ? 'open' : ''}><summary>나머지 ${rows.length - 3}개 세트 보기</summary>` : '';
      const two = Object.entries(r.x.cnt).filter(([k, c]) => k !== r.set4 && c >= 2).map(([k]) => k);
      const fx = set4List(r.set4);
      const chips = fx.filter(x => x.avail).map(x => `<button class="fx4 ${x.on ? 'on' : ''}" data-fx="${x.id}" title="${esc(x.name)}">${esc(set4Short(x))}</button>`).join('') +
        (fx.some(x => x.avail) ? '' : `<span class="fx4 na" title="${esc(G.discs[r.set4].desc4 || '')}">4세트 효과 미반영</span>`);
      const d = scDelta(st.obj, r.sc, top);
      return `<div class="cmprow ${i === 0 ? 'best' : ''}" data-i="${C.rows.indexOf(C.rows.find(y => y.set4 === r.set4))}">
        <span class="rank">${i + 1}</span>${setPic(r.set4, 'set')}
        <div class="cm"><div class="cn">${esc(setName(r.set4))} <span class="cnt">4</span>${two.map(k => ` + ${esc(setName(k))} <span class="cnt">2</span>`).join('')}</div>
          <div class="chips4">${chips}</div></div>
        <div class="cs"><b>${fmtScore(st.obj, r.sc)}</b>${i === 0 ? '<span class="muted xs">최고</span>' : d}${r.near ? '<span class="ng xs">목표 미달</span>' : ''}</div></div>`.replace(/^/, fold);
    }).join('') + (rows.length > 3 ? '</details>' : '') + (S.running ? '' : C.rows.length < C.total ? `<div class="muted xs">${C.total - C.rows.length}개 세트는 조건에 맞는 조합이 없었습니다.</div>` : '');
  el.querySelectorAll('.fx4[data-fx]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const x = set4List(b.dataset.fx.split(':')[1]).find(y => y.id === b.dataset.fx); st.fx[b.dataset.fx] = !x.on; saveSettings(); renderBuild(); renderSetCmp(); });
  const more = el.querySelector('.cmpmore'); if (more) more.ontoggle = () => { UI.cmpOpen = more.open; };
  el.querySelectorAll('.cmprow').forEach(row => row.onclick = () => { S.plan = C.rows[+row.dataset.i].ids.slice(); S.selRes = -1; renderBuild(); renderResults(); });
}
// 엔진 비교 표: 지금 디스크 그대로(바로 계산) / 디스크 다시 맞춤(엔진 비교 실행 후). 기준은 지금 엔진 + 지금 디스크
function engFxText(e) {
  const g = G.wengines[e.key], ph = Math.max(1, Math.min(5, e.phase || 1));
  return (g.fx || []).filter(x => x.on).map(x => { const v = x.vals[ph - 1]; return `${ELEM_DMG.has(x.stat) ? mainLabel(x.stat) : fxLabel(x.stat)} +${x.stat.endsWith('_') ? +(v * 100).toFixed(1) + '%' : v}`; }).join(' · ');
}
function renderEngCmp() {
  const el = $('#engCmp'); if (!el) return;
  if (!charInfo()) { el.innerHTML = ''; return; }
  const st = settings(), C = S.engCmp, obj = st.obj;
  const scoreWith = (e, ids) => withEngine(e, () => { const x = statsOfDiscs(ids); return scoreOf(x.f, obj, x.B); });
  const engs = engineCandidates(UI.engVirtual);
  if (S.engine && !engs.some(e => sameEngine(e, S.engine))) engs.unshift({ ...S.engine });
  const base = scoreWith(S.engine, S.plan);
  const rows = engs.map(e => {
    const r = C?.rows.find(y => sameEngine(y.e, e));
    return { e, now: scoreWith(e, S.plan), opt: r?.ids ? scoreWith(e, r.ids) : null, ids: r?.ids || null, near: r?.near };
  }).sort((a, b) => ((b.opt ?? b.now) - (a.opt ?? a.now)));
  const stale = C && C.key !== resultKey();
  const set4 = st.set4 || (() => { const c = statsOfDiscs(S.plan).cnt; return Object.keys(c).find(k => c[k] >= 4) || ''; })();
  const cell = (v) => v == null ? '<span class="muted xs">—</span>' : `<b>${fmtScore(obj, v)}</b>${scDelta(obj, v, base) || '<span class="muted xs">±0</span>'}`;
  el.innerHTML = `<div class="est">기준 ±0 = 지금 엔진·디스크${set4 ? ` · 다시 맞춤은 4세트 ${esc(setName(set4))} 고정` : ''}</div>
    <div class="row2"><label class="switch"><input type="checkbox" id="inEngMaxLv" ${UI.engMaxLv ? 'checked' : ''}><span></span>보유 엔진도 Lv60·돌파 5로 가정</label>
    <label class="switch"><input type="checkbox" id="inEngVirtual" ${UI.engVirtual ? 'checked' : ''}><span></span>미보유 엔진도 (Lv60·돌파 5·재련 1)</label></div>
    ${stale ? `<div class="stale">조건·효과가 비교할 때와 달라졌습니다. <b>엔진 비교</b>를 다시 누르세요.</div>` : ''}
` +
    rows.map((r, i) => {
      const g = G.wengines[r.e.key], cur = sameEngine(r.e, S.engine);
      const fold = i === 3 ? `<details class="cmpmore" ${UI.engOpen ? 'open' : ''}><summary>나머지 ${rows.length - 3}개 엔진 보기</summary>` : '';
      return fold + `<div class="engrow ${i === 0 ? 'best' : ''} ${cur ? 'cur' : ''}" data-i="${engs.indexOf(r.e)}">
        <span class="rank">${i + 1}</span>${engPic(r.e.key, 'eng sm')}
        <div class="cm"><div class="cn">${esc(g.ko)} ${cur ? '<span class="pill">지금</span>' : ''}${r.e.virtual ? '<span class="warn xs">미보유</span>' : r.e.assumed ? '<span class="warn xs">레벨 가정</span>' : ''}</div>
          <div class="xs muted ef" title="${esc(engFxText(r.e))}">${g.rarity} · Lv${r.e.level} · 재련 ${r.e.phase}${engFxText(r.e) ? ' · ' + esc(engFxText(r.e)) : ''}</div>
          <div class="ecs"><span><em>지금 디스크</em>${cell(r.now)}</span><span><em>다시 맞춤</em>${cell(r.opt)}${r.near ? '<span class="ng xs">목표 미달</span>' : ''}</span></div></div></div>`;
    }).join('') + (rows.length > 3 ? '</details>' : '');
  $('#inEngVirtual').onchange = (e) => { UI.engVirtual = e.target.checked; renderEngCmp(); };
  $('#inEngMaxLv').onchange = (e) => { UI.engMaxLv = e.target.checked; renderEngCmp(); };
  const more = el.querySelector('.cmpmore'); if (more) more.ontoggle = () => { UI.engOpen = more.open; };
  el.querySelectorAll('.engrow[data-i]').forEach(row => row.onclick = () => {
    const e = engs[+row.dataset.i], r = rows.find(y => y.e === e);
    S.engine = e; settings().engine = e; saveSettings();
    if (r.ids) { S.plan = r.ids.slice(); S.selRes = -1; }
    render();
  });
}
function renderResults() {
  const el = $('#results'); if (!el) return;
  const st = settings();
  if (!S.results.length) { el.innerHTML = `<div class="empty small">${S.running ? '계산 중…' : '조건을 정하고 아래 "조합 찾기"를 누르세요.'}</div>`; return; }
  const bf = baseFor();
  const tl = targetList();
  const curSc = scoreOf(statsOfDiscs(S.equipped, bf).f, st.obj, bf.B);
  // 목표 스탯 + 정렬 기준 스탯 중 결과마다 값이 달라지는 것만 (모두 같은 값은 비교에 쓸모없어 뺀다)
  const fs = S.results.map(r => statsOfDiscs(r.ids, bf).f);
  const varies = (k) => { const v = fs.map(f => f[k]); return Math.max(...v) - Math.min(...v) > 1e-6; };
  const ci = charInfo();
  const show = [...new Set([...tl.map(t => t.k), ...(STAT_BY[st.obj] ? [st.obj] : OBJ_STATS[st.obj] || [])])]
    .filter(k => STAT_BY[k] && statShown(STAT_BY[k], ci) && (tl.some(t => t.k === k) || varies(k))).slice(0, 5);
  const stale = S.resKey && S.resKey !== resultKey();
  const sel = S.cmpSel || (S.cmpSel = []);
  const selBar = `<div class="selbar"><span class="xs muted">${sel.length ? `${sel.length}개 선택` : '카드를 눌러 비교할 후보 선택(최대 4)'}</span><span class="spacer"></span>
    ${sel.length ? '<button class="btn small ghost" id="selClear">해제</button>' : ''}<button class="btn small ${sel.length ? 'primary' : ''}" id="selCmp" ${sel.length ? '' : 'disabled'}>비교</button></div>`;
  el.innerHTML = (stale ? `<div class="stale">정렬 기준·목표·효과가 찾을 때와 달라 순서가 맞지 않을 수 있습니다. <b>조합 찾기</b>를 다시 누르세요.</div>` : '') + selBar + S.results.map((r, i) => {
    const { f, B, cnt } = statsOfDiscs(r.ids, bf);
    const sc = scoreOf(f, st.obj, B);
    const sets = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, c]) =>
      `<span class="rs" title="${esc(setName(k))} ${c}개" style="--sc:${setColor(k)}">${setPic(k, 'set xs')}<b>${c}</b></span>`).join('');
    const setText = Object.entries(cnt).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${esc(setName(k))} ${c >= 4 ? 4 : 2}`).join(' + ') || '세트 효과 없음';
    const borrow = [...new Set(r.ids.map(id => S.discs[id]).filter(d => d.location && d.location !== S.charKey).map(d => d.location))];
    const changes = r.ids.filter((id, s) => id !== S.equipped[s]).length;
    const def = deficitOf(f, tl);
    return `<div class="res ${sel.includes(i) ? 'sel' : ''}" data-i="${i}" role="button" tabindex="0">
      <div class="r1"><span class="rank">${i + 1}</span><span class="rsets">${sets}</span>
        ${st.obj !== 'roll' ? `<span class="dscore big" title="유효 옵션 점수 (유효 + 보조)">${rollText(Math.floor(f.roll / 100), f.roll % 100)}</span>` : ''}
        <span class="rscore ${st.obj === 'roll' ? 'ml' : ''}"><b>${fmtScore(st.obj, sc)}</b>${scDelta(st.obj, sc, curSc)}</span></div>
      <div class="r2">${esc(setText)}</div>
      <div class="r3">${[3, 4, 5].map(s => `<span class="mc"><i>${s + 1}</i>${mainLabel(S.discs[r.ids[s]].mainStatKey)}</span>`).join('')}</div>
      <div class="r4">${show.map(k => { const t = tl.find(x => x.k === k); return `<span class="${t ? (f[k] >= t.min - 1e-9 ? 'ok' : 'ng') : ''}">${statLabel(k)} <b>${fmt(k, f[k])}</b></span>`; }).join('')}</div>
      <div class="r5"><span>${changes}칸 변경</span>${borrow.length ? `<span class="borrow">가져옴 ${borrow.map(k => charPic(k, 'circle xs')).join('')}</span>` : ''}
        ${r.near ? `<span class="ng">목표 부족 ${(def * 100).toFixed(1)}%</span>` : ''}
        ${changes ? `<button class="btn small swap ${i === S.selRes ? 'primary' : ''}" data-apply="${i}" title="${i === S.selRes ? '다시 누르면 해제(지금 장착으로)' : '가운데 스탯·디스크에 적용해 지금 장착과 비교'}">${i === S.selRes ? '적용됨' : '적용'}</button><button class="btn small" data-swap="${i}" title="지금 장착과 교체(확인 창이 뜸)">교체</button>` : '<span class="swap xs">장착 중</span>'}</div>
    </div>`;
  }).join('');
  // 카드 = 비교 선택 토글, 교체 버튼 = 이 조합으로 장착
  el.querySelectorAll('.res').forEach(x => x.onclick = () => {
    const i = +x.dataset.i, at = sel.indexOf(i);
    if (at >= 0) sel.splice(at, 1); else if (sel.length < 4) sel.push(i); else { toast('최대 4개까지 비교합니다.'); return; }
    renderResults();
  });
  el.querySelectorAll('[data-swap]').forEach(b => b.onclick = (e) => { e.stopPropagation(); applyResult(+b.dataset.swap); openEquip(); });
  // 적용 ↔ 해제(지금 장착으로)
  el.querySelectorAll('[data-apply]').forEach(b => b.onclick = (e) => {
    e.stopPropagation(); const i = +b.dataset.apply;
    if (i === S.selRes) { S.plan = S.equipped.slice(); S.selRes = -1; renderBuild(); renderResults(); } else applyResult(i);
  });
  $('#selCmp').onclick = () => openCompare();
  const sc = $('#selClear'); if (sc) sc.onclick = () => { S.cmpSel = []; renderResults(); };
}

/* 후보 비교 창: 열 = 지금 장착 + 고른 후보, 행 = 디스크 1-6번 · 달라지는 스탯 · 점수 */
function openCompare() {
  const st = settings(), ci = charInfo(), g = grades(), bf = baseFor();
  const withCur = UI.cmpCur !== false; // 지금 장착 열 켜기/끄기
  const cols = [...(withCur ? [{ name: '지금 장착', ids: S.equipped, cur: true }] : []), ...S.cmpSel.slice().sort((a, b) => a - b).map(i => ({ name: `후보 #${i + 1}`, ids: S.results[i].ids, i }))];
  cols.forEach(c => { const x = statsOfDiscs(c.ids, bf); c.f = x.f; c.B = x.B; c.cnt = x.cnt; c.roll = x.roll; c.sc = scoreOf(x.f, st.obj, x.B); });
  const disc = (id, same) => {
    if (id == null) return '<div class="cd empty">비어 있음</div>';
    const d = S.discs[id], r = discRoll(d, g);
    const subs = d.substats.map(s => { const p = subParts(s, d.rarity); return `<div class="g${g[s.key] || 0}${upg(s)}"><span>${p.label}${pips(s.upgrades)}</span><span>${p.val}</span></div>`; }).join('');
    const owner = d.location && d.location !== S.charKey ? `<span class="xs warn">${esc(charName(d.location))} 장착</span>` : '';
    return `<div class="cd ${same ? 'same' : ''}" style="--sc:${setColor(d.setKey)}">
      <div class="cdh">${setPic(d.setKey, 'set xs')}<span class="cds">${esc(setName(d.setKey))}</span><span class="dscore">${rollText(r.v, r.s)}</span></div>
      <div class="cdm"><span>${mainLabel(d.mainStatKey)}</span><b>${mainValText(d)}</b></div>
      <div class="subs">${subs}</div>${owner}${same ? '<div class="xs muted">지금과 같음</div>' : ''}</div>`;
  };
  const best = (vals, low) => { const m = low ? Math.min(...vals) : Math.max(...vals); return vals.map(v => Math.abs(v - m) < 1e-9 && vals.some(x => Math.abs(x - m) > 1e-9)); };
  const statKeys = STATS.filter(s => statShown(s, ci)).map(s => s.k).filter(k => { const v = cols.map(c => c.f[k]); return Math.max(...v) - Math.min(...v) > 1e-6; });
  const tl = targetList();
  const scB = best(cols.map(c => c.sc)), rlB = best(cols.map(c => c.f.roll));
  const head = `<tr><th><button class="btn small ${withCur ? 'primary' : ''}" id="cmpCur">장착 비교 ${withCur ? 'ON' : 'OFF'}</button></th>${cols.map(c => `<th>${esc(c.name)}${c.cur ? '' : ` <button class="btn small" data-apply="${c.i}">적용</button> <button class="btn small primary" data-equip="${c.i}">장착</button>`}</th>`).join('')}</tr>`;
  const rowScore = `<tr class="sum"><td>${esc(objName(st.obj))}${objStage(st.obj) ? `<div class="xs muted">${objStage(st.obj)}</div>` : ''}</td>${cols.map((c, j) => `<td class="${scB[j] ? 'bestv' : ''}"><b>${fmtScore(st.obj, c.sc)}</b> ${c.cur || !withCur ? '' : scDelta(st.obj, c.sc, cols[0].sc)}</td>`).join('')}</tr>`;
  const rowRoll = `<tr class="sum"><td>유효 옵션</td>${cols.map((c, j) => `<td class="${rlB[j] ? 'bestv' : ''}">${rollText(c.roll.v, c.roll.s)}</td>`).join('')}</tr>`;
  const rowSet = `<tr><td>세트</td>${cols.map(c => `<td class="xs">${Object.entries(c.cnt).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(setName(k))} ${n >= 4 ? 4 : 2}`).join(' + ') || '없음'}</td>`).join('')}</tr>`;
  const rowsStat = statKeys.map(k => {
    const rel = relevantStats().has(k), B2 = rel ? best(cols.map(c => c.f[k])) : cols.map(() => false), t = tl.find(x => x.k === k);
    return `<tr><td>${statLabel(k)}${t ? `<div class="xs muted">목표 ${fmt(k, t.min)}</div>` : ''}</td>${cols.map((c, j) => `<td class="${B2[j] ? 'bestv' : ''} ${t ? (c.f[k] >= t.min - 1e-9 ? 'ok' : 'ng') : ''}">${fmt(k, c.f[k])}${c.cur || !withCur ? '' : ` <span class="xs">${fmtDelta(k, c.f[k] - cols[0].f[k])}</span>`}</td>`).join('')}</tr>`;
  }).join('');
  const rowsDisc = [0, 1, 2, 3, 4, 5].map(s => `<tr class="drow"><td><span class="slotno sm">${s + 1}</span></td>${cols.map(c => `<td>${disc(c.ids[s], withCur && !c.cur && c.ids[s] === S.equipped[s])}</td>`).join('')}</tr>`).join('');
  $('#modalBody').innerHTML = `<div class="cmpwrap"><table class="cmptab">${head}${rowScore}${rowRoll}${rowSet}
    <tr class="sec"><td colspan="${cols.length + 1}">스탯 <span class="xs muted">${STAGE_KO[st.stage || 'town']}</span></td></tr>${rowsStat || `<tr><td colspan="${cols.length + 1}" class="muted xs">스탯이 모두 같습니다.</td></tr>`}
    <tr class="sec"><td colspan="${cols.length + 1}">디스크${withCur ? ' <span class="xs muted">흐린 칸 = 지금 장착과 같은 디스크</span>' : ''}</td></tr>${rowsDisc}</table></div>`;
  $('#cmpCur').onclick = () => { UI.cmpCur = !withCur; openCompare(); };
  $('#modalBody').querySelectorAll('[data-apply]').forEach(b => b.onclick = () => { closeModal(); applyResult(+b.dataset.apply); });
  $('#modalBody').querySelectorAll('[data-equip]').forEach(b => b.onclick = () => { applyResult(+b.dataset.equip); openEquip(); });
  openModal('후보 비교', true);
}

/* ---------- 도움말 ---------- */
function showHelp() {
  openModal('도움말');
  $('#modalBody').innerHTML = `<div class="help">
    <h4>사용 순서</h4><ol>
      <li><b>JSON 불러오기</b>로 패킷 캡처 JSON(ZOD 형식)을 엽니다. 한 번 불러오면 다음에 열 때 자동으로 다시 읽습니다.</li>
      <li><b>실시간</b>: <a href="https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip">실시간 캡처</a>(받아서 압축을 풀고 run.bat 실행, 파이썬 설치 불필요)를 켜 두면 게임에서 바뀐 디스크·엔진·에이전트를 몇 초 안에 자동으로 반영합니다. 짜 둔 계획과 사이트에서 바꾼 장착은 유지되고, 조합 찾기 결과는 지워집니다. 버튼을 눌러 끄고 켭니다.</li>
      <li>위쪽 에이전트 버튼(또는 초상)을 눌러 에이전트를 고릅니다. 엔진 카드와 디스크 칸을 눌러 바꿔 볼 수 있습니다.</li>
      <li>오른쪽에서 목표 스탯·세트·주 스탯을 정하고 <b>조합 찾기</b>를 누릅니다. 결과 카드의 적용 버튼으로 가운데에서 지금 장착과 비교하고, 교체 버튼으로 장착합니다.</li></ol>
    <h4>장비창 / 전투 진입</h4><ul>
      <li><b>장비창</b>: 게임 장비창에 보이는 값입니다. 선브링어의 "초기 치명타 피해 1%당 초기 치명타 확률 0.35%"처럼 초기 스탯을 바꾸는 효과가 여기 들어갑니다.</li>
      <li><b>전투 진입</b>: 장비창 값에 W-엔진 고유 효과, 교전 진입 효과(선브링어 [백야] 등), 켠 조건부 효과, 직접 넣은 전투 버프를 더한 값입니다.</li>
      <li>목표 스탯과 정렬 기준은 선택한 쪽 값으로 계산합니다. 가운데 표와 오른쪽 목표 위의 전환 버튼은 같은 설정입니다.</li>
      <li>고유 효과는 원문에서 수치를 읽어 핵심 스킬 단계·돌파·잠재력·엔진 재련 단계에 맞춥니다. 핵심 패시브·추가 능력·돌파·잠재력의 스탯·피해 증가·방어 무시·속성 저항 무시와 적 약화(방어력·저항 감소, 받는 피해 증가)는 자동으로 뽑아 넣습니다. 조건부·특정 기술 한정 효과도 모두 켜서 계산하고(스택형은 최대 스택, 스탯 비례는 지금 스탯으로 환산), 고유 효과 탭에서 끌 수 있습니다.  장비창·전투 구분은 ZZZ 옵티마이저와 같고, "단계 미확인"이라고 적힌 효과는 옵티마이저에도 없어 확인하지 못한 것입니다.</li></ul>
    <h4>성장 계산</h4><ul>
      <li>레벨·핵심 스킬·돌파·잠재력(있는 에이전트만)·스킬 레벨(돌파 보너스 뺀 값)을 바꾸면 페이지 전체가 그 값으로 계산되고, 카드에 불러온 값 대비 스킬별 타격 피해, 스탯·버프 기준 피해, 핵심 패시브 수치 변화가 보입니다. 디스크·엔진은 지금 계획 그대로입니다.</li>
      <li>스킬 배율은 게임 원문 표의 레벨별 값이고, 3돌파·5돌파에서 스킬 레벨이 각각 +2 됩니다. 타격 피해 변화 = 배율 비 × 스탯·버프 비이고, 특정 기술에만 붙는 효과는 그 기술 타격에만 곱합니다.</li>
      <li>타격 횟수(로테이션)는 알 수 없어 전체 딜 합이나 딜 지분은 계산하지 않습니다.</li></ul>
    <h4>이잘키 세팅</h4><ul>
      <li>스탯 표의 "이잘키" 열과 위쪽 지표는 이잘키 시트의 목표(장비창 기준)입니다. 조건이 붙은 줄(5번 주옵 공퍼, 전엔 등)은 지금 계획에 맞는 줄을 고르고, 팀 구성처럼 판정할 수 없으면 "?"로 둡니다.</li>
      <li>지표를 누르면 탭(세팅·응애·악귀)과 전체 내용, 목표·세트·주 스탯·유효 부옵을 조건에 넣는 버튼이 있습니다. 표시를 끌 수도 있습니다.</li></ul>
    <h4>결과 순서</h4><ul>
      <li>목표를 모두 채우는 조합 중 정렬 기준이 큰 순서로 최대 30개를 보여 줍니다. 없으면 목표에 가장 가까운 조합을 보여 줍니다.</li>
      <li>같은 칸·같은 세트에서 목표·정렬 기준 스탯이 모두 같거나 낮은 디스크는 후보에서 빼므로 같은 값의 하위 호환 조합은 나오지 않습니다.</li>
      <li><b>공격·예리·속성 이상·관입 피해</b>: 배율 100% 공격 한 번의 평균 피해입니다. 디스크·엔진·세트를 바꿔도 스킬 배율은 그대로라, 이 값의 차이 %가 곧 전체 피해 차이 %입니다(디스크 비교용). 스킬 레벨은 배율을 바꾸므로 여기에 나오지 않고 성장 계산의 스킬별 타격 피해에 나옵니다. 특정 기술에만 붙는 효과도 여기에는 넣지 않고 그 기술 타격에만 넣습니다. 속성 이상은 속성 이상 배율 100%, 단조는 예리 피해, 명파는 관입 피해 기준입니다. HP 등은 들어가지 않습니다. 지켜야 할 스탯은 목표로 넣으세요.</li>
      <li><b>세트 비교</b> 탭: 4세트를 하나씩 고정하고(2세트는 자유) 지금 목표·디스크 범위에서 정렬 기준 1위 조합을 찾아 세트끼리 비교합니다. 4세트 효과 칩을 눌러 조건부 효과(불지옥 메탈 연소 시 등)를 켜고 끌 수 있습니다. 줄 그은 칩은 계산에 넣지 못한 효과입니다.</li>
      <li><b>엔진 비교</b> 탭: 같은 특성 엔진마다 지금 디스크 그대로 끼웠을 때와, 그 엔진에 맞춰 디스크를 다시 찾았을 때(4세트 고정)의 값을 지금 엔진과 비교합니다. 키우지 않은 보유 엔진은 기본으로 Lv60·돌파 5로 가정합니다.</li>
      <li><b>후보 비교</b>: 결과 카드를 눌러 최대 4개를 고르고(노란 테두리) "비교"를 누르면 지금 장착과 나란히 점수·스탯·디스크를 비교합니다. 왼쪽 위 <b>장착 비교</b> 버튼으로 지금 장착 열을 끄면 후보끼리만 봅니다. 카드의 <b>적용</b>은 그 조합을 가운데에 놓아 지금 장착과 비교하고, <b>교체</b>는 그 조합으로 장착합니다(확인 창이 뜸).</li>
      <li><b>이 계획으로 장착</b>: 가운데에서 직접 바꾸거나 세트·엔진 비교에서 적용한 계획을(결과 카드는 교체 버튼) 사이트 안의 "지금 장착"으로 바꿉니다. 게임 장비는 바뀌지 않습니다. 위쪽 "장착 변경 · 되돌리기"로 불러온 JSON 상태로 돌립니다.</li>
      <li><b>유효 옵션 점수</b>: 유효 부옵의 강화 횟수 합(처음 붙은 1회 포함) + 보조 부옵 횟수입니다. 디스크 카드의 "점수 기준"에서 에이전트마다 부옵별 유효·보조·제외를 바꿀 수 있고, 정렬 기준으로도 고를 수 있습니다(같은 점수면 보조가 많은 순).</li></ul>
    <h4>계산하지 않는 것</h4><ul>
      <li>스택형 세트 4개 효과, 스택·조건이 복잡한 엔진 효과, 파티원에게 주는 버프. 필요하면 "전투 버프"에 넣으세요.</li>
      <li>스킬 한정 피해 보너스, 잠재력(캡처에 없음), 핵심 패시브의 피해·버프 수치(원문 수치 변화만 표시).</li>
      <li>15레벨 미만 디스크의 주 스탯은 선형 근사값입니다. 이미지는 인터넷(static.nanoka.cc)에서 바로 읽습니다.</li></ul>
  </div>`;
}

/* ---------- 실시간 캡처 연결 (zzz-live-capture 의 http://127.0.0.1:8772) ---------- */
const LIVE_URL = 'http://127.0.0.1:8772';
const LIVE = { on: localStorage.getItem('zdp_live') !== 'off', ok: false, st: null, tag: localStorage.getItem('zdp_live_tag') || '', busy: false };
function liveTag(st) { return `${st.login_at || 0}:${st.revision}`; }
async function livePoll() {
  if (!LIVE.on || LIVE.busy) { renderLive(); return; }
  LIVE.busy = true;
  try {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 1500);
    const st = await (await fetch(LIVE_URL + '/status', { cache: 'no-store', signal: ctl.signal })).json();
    clearTimeout(tm);
    LIVE.ok = true; LIVE.st = st;
    const ready = st.revision > 0 && ['agents', 'discs', 'weapons'].every(k => (st.loaded || []).includes(k));
    // 탐색 중이거나 고르기 창이 열려 있으면 디스크 번호가 바뀌지 않게 다음 확인으로 미룬다
    const busy = S.running || !$('#modal').classList.contains('hidden');
    if (ready && LIVE.on && !busy && (liveTag(st) !== LIVE.tag || !S.raw)) {
      const text = await (await fetch(LIVE_URL + '/zod.json', { cache: 'no-store' })).text();
      liveApply(text, liveTag(st));
    }
  } catch (e) { LIVE.ok = false; }
  LIVE.busy = false;
  renderLive();
}
function liveApply(text, tag) {
  const keep = liveKeep();
  if (!keep && S.raw && equipChangeCount() > 0 &&
    !confirm('실시간 캡처 데이터로 바꾸면 사이트에서 바꾼 장착 기록이 사라집니다(지금 JSON에 디스크 id가 없음). 바꿀까요?')) {
    liveSet(false); return;
  }
  LIVE.tag = tag; localStorage.setItem('zdp_live_tag', tag);
  loadJsonText(text, false, keep);
  if (keep) {
    const d = liveDiff(keep), parts = [d.add && `추가 ${d.add}`, d.del && `삭제 ${d.del}`, d.chg && `변경 ${d.chg}`].filter(Boolean);
    if (parts.length) toast(`게임 데이터 반영 · 디스크 ${parts.join(' · ')}`);
  } else toast('실시간 캡처 데이터를 불러왔습니다.');
}
function liveSet(on) {
  LIVE.on = on; localStorage.setItem('zdp_live', on ? 'on' : 'off');
  if (on) { LIVE.tag = ''; livePoll(); } else renderLive();
}
function renderLive() {
  const b = $('#liveBtn'); if (!b) return;
  const st = LIVE.st, t = st?.updated_at ? new Date(st.updated_at * 1000).toTimeString().slice(0, 8) : '';
  b.className = 'pill live ' + (!LIVE.on ? 'off' : LIVE.ok ? 'ok' : 'wait');
  b.innerHTML = !LIVE.on ? '<i></i>실시간 꺼짐' : !LIVE.ok ? '<i></i>실시간 대기' : `<i></i>실시간 연결${t ? ` · ${t}` : ''}`;
  b.title = !LIVE.on ? '눌러서 켜기: 실시간 캡처(zzz-live-capture)가 켜져 있으면 게임 변경을 자동으로 반영합니다'
    : !LIVE.ok ? '실시간 캡처 프로그램이 꺼져 있습니다(켜지면 자동 연결). 눌러서 끄기'
    : `${st.state || ''} · 에이전트 ${st.counts?.agents ?? '-'} · 디스크 ${st.counts?.discs ?? '-'} · 엔진 ${st.counts?.engines ?? '-'}. 눌러서 끄기`;
}
// 파일을 직접 불러오면 실시간 반영을 끈다(덮어쓰지 않게)
function loadFileText(t) {
  if (LIVE.on && LIVE.ok) { liveSet(false); toast('파일을 불러와 실시간 반영을 껐습니다. 위쪽 "실시간" 버튼으로 다시 켤 수 있습니다.'); }
  loadJsonText(t);
}

/* ---------- 시작 ---------- */
function init() {
  if (!G) { document.body.innerHTML = '<div class="empty">gamedata.js 를 읽지 못했습니다. build_data.py 를 먼저 실행하세요.</div>'; return; }
  $('#fileInput').onchange = (e) => { const f = e.target.files[0]; if (f) f.text().then(loadFileText); e.target.value = ''; };
  $('#liveBtn').onclick = () => liveSet(!LIVE.on);
  $('#modalClose').onclick = closeModal;
  $('#modal').onclick = (e) => { if (e.target.id === 'modal') closeModal(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  $('#helpBtn').onclick = showHelp;
  let dragN = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragN++; $('#dropHint').classList.remove('hidden'); });
  window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#dropHint').classList.add('hidden'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); dragN = 0; $('#dropHint').classList.add('hidden');
    const f = e.dataTransfer.files[0]; if (f) f.text().then(loadFileText);
  });
  const saved = localStorage.getItem(LS_JSON);
  if (saved) loadJsonText(saved, true); else { renderBuild(); renderAgentButton(); }
  renderLive(); livePoll(); setInterval(livePoll, 3000);
}
init();
