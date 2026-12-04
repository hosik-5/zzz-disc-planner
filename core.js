'use strict';
/* 젠존제 디스크 플래너 - 계산·탐색 (화면은 ui.js)
 * - ZOD(JSON) 데이터를 읽어 에이전트 + 엔진 + 디스크 6개의 최종 스탯을 계산한다.
 * - 목표 스탯·세트·주 스탯 조건을 만족하는 디스크 조합을 분기 한정 탐색으로 찾는다.
 * 계산식은 ZZZ 옵티마이저(frzyc/genshin-optimizer libs/zzz)와 같다. README 참고.
 */
const G = window.ZZZ_DATA;

/* ---------- 상수 ---------- */
// 탐색 벡터 키 (디스크·세트·엔진 보조·코어 % 같은 "초기 스탯" 단계 기여)
const KEYS = ['hp', 'atk', 'def', 'hp_', 'atk_', 'def_', 'pen', 'pen_', 'crit_', 'crit_dmg_', 'anomProf',
  'anomMas', 'anomMas_', 'impact', 'impact_', 'enerRegen', 'enerRegen_', 'elem_'];
const KI = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const NK = KEYS.length;

const ATTR = {
  physical: { ko: '물리', color: '#F0D12B' }, fire: { ko: '불', color: '#FF5521' }, ice: { ko: '얼음', color: '#98EFF0' },
  electric: { ko: '전기', color: '#2EB6FF' }, ether: { ko: '에테르', color: '#FE437E' }, wind: { ko: '바람', color: '#A6C5FD' },
  lumiflux: { ko: '루멘', color: '#ffd37a' },
};
const SPEC = { attack: '강공', stun: '격파', anomaly: '이상', support: '지원', defense: '방어', rupture: '명파', armorer: '단조' };

// 패널 스탯 정의 (목표·표시용). t: int | pct | dec
const STATS = [
  { k: 'hp', ko: 'HP', t: 'int' }, { k: 'atk', ko: '공격력', t: 'int' }, { k: 'def', ko: '방어력', t: 'int' },
  { k: 'impact', ko: '충격력', t: 'int' }, { k: 'crit_', ko: '치명타 확률', t: 'pct' }, { k: 'crit_dmg_', ko: '치명타 피해', t: 'pct' },
  { k: 'anomMas', ko: '이상 장악력', t: 'int' }, { k: 'anomProf', ko: '이상 마스터리', t: 'int' },
  { k: 'pen_', ko: '관통률', t: 'pct' }, { k: 'pen', ko: '관통 수치', t: 'int' }, { k: 'enerRegen', ko: '에너지 자동 회복', t: 'dec' },
  { k: 'elem_', ko: '속성 피해 보너스', t: 'pct' }, { k: 'sheerForce', ko: '관입력', t: 'int', rupture: true },
  { k: 'lac_', ko: '절상 피해 보너스', t: 'pct', armorer: true }, { k: 'sharp_', ko: '예리 피해 보너스', t: 'pct', armorer: true },
  { k: 'defIgn_', ko: '방어 무시 (예리)', t: 'pct', armorer: true },
  // 에이전트 효과(핵심 패시브·돌파·잠재력)로만 생기는 전투 값. 0 이면 표에서 숨긴다
  { k: 'defIgnAll_', ko: '방어 무시·감소', t: 'pct', extra: true }, { k: 'resIgn_', ko: '속성 저항 무시·감소', t: 'pct', extra: true },
  { k: 'dmgTaken_', ko: '적이 받는 피해 증가', t: 'pct', extra: true }, { k: 'anomTaken_', ko: '적이 받는 이상 피해 증가', t: 'pct', extra: true },
  { k: 'anomCrit_', ko: '속성 이상 치명타 확률', t: 'pct', extra: true }, { k: 'anomCritDmg_', ko: '속성 이상 치명타 피해', t: 'pct', extra: true },
];
const STAT_BY = Object.fromEntries(STATS.map(s => [s.k, s]));
// 패널 스탯 -> 영향을 주는 벡터 키 (지배 제거용)
const STAT_KEYS = {
  hp: ['hp', 'hp_'], atk: ['atk', 'atk_'], def: ['def', 'def_'], impact: ['impact', 'impact_'], crit_: ['crit_'],
  crit_dmg_: ['crit_dmg_'], anomMas: ['anomMas', 'anomMas_'], anomProf: ['anomProf'], pen_: ['pen_'], pen: ['pen'],
  enerRegen: ['enerRegen', 'enerRegen_'], elem_: ['elem_'], sheerForce: ['atk', 'atk_'], lac_: [], sharp_: [], defIgn_: [], defIgnAll_: [], resIgn_: [], dmgTaken_: [], anomTaken_: [], anomCrit_: [], anomCritDmg_: [],
};
const OBJECTIVES = [
  { k: 'dps', ko: '공격 피해 = 공격력 × 치명타 기대값 × (1 + 피해 보너스) × 방어 배율 × 저항·취약 배율', keys: ['atk', 'atk_', 'crit_', 'crit_dmg_', 'elem_', 'pen', 'pen_'] },
  { k: 'anom', ko: '속성 이상 피해 = 공격력 × 이상 마스터리/100 × 레벨 배율 × (1 + 피해 보너스) × 방어 배율 × 이상 치명타 기대값', keys: ['atk', 'atk_', 'anomProf', 'elem_', 'pen', 'pen_'] },
  { k: 'roll', ko: '유효 옵션 점수 = 유효 부옵 강화 횟수 합 (같으면 보조 부옵 수)', keys: [] },
  { k: 'sharp', ko: '예리 피해 = 방어력 × 절상 기대값 × (1 + 피해 보너스) × (1 + 예리 피해) × 방어 배율', keys: ['def', 'def_', 'crit_', 'elem_', 'pen', 'pen_'] },
  ...STATS.map(s => ({ k: s.k, ko: s.ko + ' 최대', keys: STAT_KEYS[s.k] })),
];

const SUB_LABEL = { hp: 'HP', atk: '공격력', def: '방어력', hp_: 'HP', atk_: '공격력', def_: '방어력', pen: '관통 수치', crit_: '치명타 확률', crit_dmg_: '치명타 피해', anomProf: '이상 마스터리' };
const MAIN_LABEL = {
  hp: 'HP', atk: '공격력', def: '방어력', hp_: 'HP%', atk_: '공격력%', def_: '방어력%', crit_: '치명타 확률', crit_dmg_: '치명타 피해',
  anomProf: '이상 마스터리', pen_: '관통률', anomMas_: '이상 장악력%', impact_: '충격력%', enerRegen_: '에너지 회복%',
  physical_dmg_: '물리 피해', fire_dmg_: '불 피해', ice_dmg_: '얼음 피해', electric_dmg_: '전기 피해', ether_dmg_: '에테르 피해', wind_dmg_: '바람 피해',
};
const SLOT_MAINS = {
  4: ['crit_', 'crit_dmg_', 'atk_', 'hp_', 'def_', 'anomProf'],
  5: ['atk_', 'pen_', 'elem', 'hp_', 'def_'],
  6: ['atk_', 'impact_', 'anomMas_', 'enerRegen_', 'hp_', 'def_'],
};
const PCT_KEYS = new Set(['hp_', 'atk_', 'def_', 'pen_', 'crit_', 'crit_dmg_', 'anomMas_', 'impact_', 'enerRegen_', 'elem_', 'lac_', 'sharp_']);
// 디스크 수치 (옵티마이저 consts/disc.ts 와 같음)
const SUB_BASE = {
  S: { hp: 112, atk: 19, def: 15, hp_: .03, atk_: .03, def_: .048, pen: 9, crit_: .024, crit_dmg_: .048, anomProf: 9 },
  A: { hp: 79, atk: 15, def: 10, hp_: .02, atk_: .02, def_: .032, pen: 6, crit_: .016, crit_dmg_: .032, anomProf: 6 },
  B: { hp: 39, atk: 7, def: 5, hp_: .01, atk_: .01, def_: .016, pen: 3, crit_: .008, crit_dmg_: .016, anomProf: 3 },
};
const M123 = { B: .1, A: .2, S: .3 };
const MAIN_MAX = {
  atk_: M123, hp_: M123, def_: { B: .16, A: .32, S: .48 }, hp: { B: 734, A: 1468, S: 2200 }, atk: { B: 104, A: 212, S: 316 },
  def: { B: 60, A: 124, S: 184 }, anomProf: { B: 32, A: 60, S: 92 }, crit_: { B: .08, A: .16, S: .24 }, crit_dmg_: { B: .16, A: .32, S: .48 },
  pen_: { B: .08, A: .16, S: .24 }, electric_dmg_: M123, fire_dmg_: M123, ice_dmg_: M123, physical_dmg_: M123, ether_dmg_: M123,
  wind_dmg_: M123, anomMas_: M123, enerRegen_: { B: .2, A: .4, S: .6 }, impact_: { B: .06, A: .12, S: .18 },
};
const DISC_MAX_LV = { S: 15, A: 12, B: 9 };
const WENGINE_LV_MULT = [0, 1568, 3136, 4705, 6273, 7841, 9409, 10977, 12545, 14114, 15682, 17250, 18818, 20386, 21954, 23523, 25091, 26659,
  28227, 29795, 31363, 32932, 34500, 36068, 37636, 39204, 40772, 42341, 43909, 45477, 47045, 48613, 50181, 51750, 53318, 54886, 56454,
  58022, 59590, 61159, 62727, 64295, 65863, 67431, 68999, 70568, 72136, 73704, 75272, 76840, 78408, 79977, 81545, 83113, 84681, 86249,
  87817, 89386, 90954, 92522, 94090];
// 2열 격자에 같은 스탯의 % · 고정이 한 줄에 오도록 짝지어 둔다
const BUFF_FIELDS = [
  ['hp_', 'HP %'], ['hp', 'HP (고정)'], ['atk_', '공격력 %'], ['atk', '공격력 (고정)'], ['def_', '방어력 %'], ['def', '방어력 (고정)'],
  ['impact_', '충격력 %'], ['impact', '충격력 (고정)'], ['anomMas_', '이상 장악력 %'], ['anomMas', '이상 장악력 (고정)'],
  ['crit_','치명타 확률 %'], ['crit_dmg_', '치명타 피해 %'],
  ['pen_', '관통률 %'], ['pen', '관통 수치 (고정)'], ['anomProf', '이상 마스터리 (고정)'], ['sheerForce', '관입력 (고정)'],
  ['elem_', '속성 피해 %'], ['lac_', '절상 피해 %'], ['sharp_', '예리 피해 %'],
];
// 적 상태(약화): 전투 버프와 같이 settings().buffs 에 % 값으로 저장
const ENEMY_FIELDS = [
  ['defIgnAll_', '방어력 감소·무시 %'], ['resIgn_', '속성 저항 감소 %'], ['dmgTaken_', '받는 피해 증가 %'], ['anomTaken_', '받는 이상 피해 증가 %'],
];
// 방어 배율의 레벨 계수 (옵티마이저 formula/data/common/dmg.ts)
const DEF_LEVEL_FACTOR = [-1, 50, 54, 58, 62, 66, 71, 76, 82, 88, 94, 100, 107, 114, 121, 129, 137, 145,
  153, 162, 172, 181, 191, 201, 211, 222, 233, 245, 256, 268, 281, 293, 306,
  319, 333, 347, 361, 375, 390, 405, 421, 436, 452, 469, 485, 502, 519, 537,
  555, 573, 592, 610, 629, 649, 669, 689, 709, 730, 751, 772, 794];

/* ---------- 계산 (워커에도 그대로 넘기므로 바깥 변수를 쓰지 않는다: KI 만 사용) ----------
 * 두 단계로 계산한다.
 *  장비창(town): 기본 + 디스크·세트·엔진 보조·코어 스탯 + "초기 스탯"을 바꾸는 고유 효과(B.town)
 *  전투 진입(combat): 장비창 값에 엔진 고유 효과·전투 버프(B.c) + 전투 중 고유 효과(B.combat)
 * B.stage 가 'town' 이면 장비창 값을, 아니면 전투 값을 돌려준다.
 */
function applyFx(F, T, list, B) {
  for (const e of list) {
    let val;
    if (e.src === undefined) {
      val = e.add + (e.perLvl || 0) * B.lvl;
    } else if (e.steps) { // 계단: 원천 스탯이 문턱 이상이면 그 값 (가시 돋친 장미 초기 방어력 1000/1800)
      const s = (e.srcTown ? T : F)[e.src];
      val = 0;
      for (const st of e.steps) if (s >= st[0]) val = st[1];
    } else {
      let s = (e.srcTown ? T : F)[e.src];
      if (e.srcMax !== undefined && s > e.srcMax) s = e.srcMax;
      val = e.ratio * Math.max(0, s - (e.thr || 0));
    }
    if (e.cap !== undefined && val > e.cap) val = e.cap;
    const d = e.dst;
    if (e.src === 'sheerForce' && (d === 'atk' || d === 'atk_')) F.sfAtk += d === 'atk' ? val : T.atk * val; // 관입력 → 공격력은 관입력에 다시 들어가지 않게
    if (d === 'atk_' || d === 'hp_' || d === 'def_' || d === 'impact_' || d === 'anomMas_' || d === 'enerRegen_') {
      const base = d.slice(0, -1);
      F[base] += T[base] * val;
    } else {
      F[d] += val;
    }
  }
}
function calcFinal(v, B, f4) {
  const atkI = B.atk * (1 + v[KI.atk_]) + v[KI.atk];
  const T = {
    hp: B.hp * (1 + v[KI.hp_]) + v[KI.hp], atk: atkI, def: B.def * (1 + v[KI.def_]) + v[KI.def],
    impact: B.impact * (1 + v[KI.impact_]) + v[KI.impact], anomMas: B.anomMas * (1 + v[KI.anomMas_]) + v[KI.anomMas],
    anomProf: B.anomProf + v[KI.anomProf], enerRegen: B.enerRegen * (1 + v[KI.enerRegen_]) + v[KI.enerRegen],
    crit_: B.crit_ + v[KI.crit_], crit_dmg_: B.crit_dmg_ + v[KI.crit_dmg_],
    pen_: B.pen_ + v[KI.pen_], pen: v[KI.pen], elem_: v[KI.elem_],
    sheerForce: B.rupture ? atkI * 0.3 : 0, lac_: 1.5, sharp_: 0, defIgn_: 0, defIgnAll_: 0, resIgn_: 0, dmgTaken_: 0, anomTaken_: 0, anomCrit_: 0, anomCritDmg_: 0, sfAtk: 0, // 절상 피해 보너스 기본 150%
  };
  applyFx(T, T, B.town, B);
  const C = B.c;
  const F = {
    hp: T.hp * (1 + C.hp_) + C.hp, atk: T.atk * (1 + C.atk_) + C.atk, def: T.def * (1 + C.def_) + C.def,
    impact: T.impact * (1 + C.impact_) + C.impact, anomMas: T.anomMas * (1 + C.anomMas_) + C.anomMas,
    anomProf: T.anomProf + C.anomProf, enerRegen: T.enerRegen * (1 + C.enerRegen_) + C.enerRegen,
    crit_: T.crit_ + C.crit_, crit_dmg_: T.crit_dmg_ + C.crit_dmg_, pen_: T.pen_ + C.pen_, pen: T.pen + C.pen,
    elem_: T.elem_ + C.elem_, sheerForce: T.sheerForce + C.sheerForce, lac_: T.lac_ + C.lac_, sharp_: T.sharp_ + C.sharp_, defIgn_: C.defIgn_,
    defIgnAll_: C.defIgnAll_, resIgn_: C.resIgn_, dmgTaken_: C.dmgTaken_, anomTaken_: C.anomTaken_, anomCrit_: C.anomCrit_, anomCritDmg_: C.anomCritDmg_, sfAtk: 0,
  };
  if (f4) applyFx(F, T, f4, B); // 세트 4개 효과(전투 중)
  applyFx(F, T, B.combat, B);
  // 관입력은 전투 중 오른 공격력·HP(엔진·전투 효과 포함)까지 따라간다
  if (B.rupture) F.sheerForce += (F.atk - T.atk - F.sfAtk) * 0.3;
  for (const e of B.live) F[e.dst] += e.ratio * (F[e.src] - T[e.src]); // 항상 성립하는 관계(HP → 관입력)
  if (B.stage === 'town') { T.cmb = F; return T; } // 피해 지수는 장비창을 보고 있어도 전투 값으로 계산한다
  return F;
}
// 방어 배율 = 레벨 계수 / (적 방어력 × (1 − 관통률) − 관통 수치 + 레벨 계수). 관입(명파) 피해는 방어를 무시한다.
// 방어 무시(별의 비석 4세트는 예리 피해에만, 에이전트 효과는 모든 피해)는 옵티마이저 dmg.ts 와 같이
// (1 − 방어 무시 합) × (1 − 관통률) 로 곱한다.
function defMultOf(f, B, ign) {
  if (B.rupture) return 1;
  const g = Math.min((ign || 0) + (f.defIgnAll_ || 0), 1);
  return B.ld / (Math.max(B.edef * (1 - g) * (1 - Math.min(Math.max(f.pen_, 0), 1)) - f.pen, 0) + B.ld);
}
// 속성 저항 배율 = 1 − (적 저항 − 저항 무시). 적 저항은 0 으로 둔다(약점·내성 몹은 따로 다르다)
function resMultOf(f) { return 1 + (f.resIgn_ || 0); }
function scoreOf(f0, obj, B) {
  // 피해 지수(공격·이상·예리)는 항상 전투 진입 값, 단일 스탯 기준은 고른 단계 값
  const f = (obj === 'dps' || obj === 'anom' || obj === 'sharp') && f0.cmb ? f0.cmb : f0;
  const elem = (1 + f.elem_) * resMultOf(f) * (1 + (f.dmgTaken_ || 0)); // 적이 받는 피해 증가(취약)는 따로 곱한다
  if (obj === 'dps') return (B.rupture ? f.sheerForce : f.atk) * (1 + Math.min(Math.max(f.crit_, 0), 1) * f.crit_dmg_) * elem * defMultOf(f, B);
  // 이상 피해의 레벨 배율 1 + (레벨 − 1)/59 (옵티마이저 common/prep.ts)
  if (obj === 'anom') return f.atk * f.anomProf / 100 * (1 + (B.lvl - 1) / 59) * elem * (1 + (f.anomTaken_ || 0))
    * (1 + Math.min(Math.max(f.anomCrit_ || 0, 0), 1) * (f.anomCritDmg_ || 0)) * defMultOf(f, B); // 속성 이상 치명타(제인·피닉스 등)
  if (obj === 'sharp') {
    // 절상: 치명타 시 치명타 피해 대신 절상 피해 보너스, 치명타 확률 100% 초과분으로 한 번 더 판정 (옵티마이저 laceration_mult_ avg)
    const cr = Math.max(f.crit_, 0), L = f.lac_;
    const lac = (1 + Math.min(cr, 1) * L) * (1 + Math.min(Math.max(cr - 1, 0), 1) * L);
    return f.def * lac * elem * (1 + f.sharp_) * defMultOf(f, B, f.defIgn_ || 0);
  }
  if (obj === 'roll') return f0.roll || 0;
  if (obj === 'crit_') return Math.min(f.crit_, 1);
  return f[obj];
}
function deficitOf(f, targets) {
  let d = 0;
  for (const t of targets) { const val = f[t.k]; if (val < t.min - 1e-9) d += (t.min - val) / Math.abs(t.min || 1); }
  return d;
}

/* 분기 한정 탐색. job 은 워커 메시지로 넘길 수 있는 순수 데이터. emit(type, payload) 로 진행·결과를 알린다. */
function runSearch(job, emit) {
  const { cands, rem, remR, setTwo, setOpt, setFour, fourOpt, fixed, B, targets, obj, topK, need4, need2, mode } = job;
  const canMeet = (need, m, cnt, left) => { if (!need.length) return true; for (const i of need) if (cnt[i] + left >= m) return true; return false; };
  const floor = job.floor ?? -Infinity; // 세트 비교: 앞에서 찾은 1위 이하 갈래는 볼 필요 없음
  const n = cands.length; // 6
  const cur = new Float64Array(NK_LEN);
  const ub = new Float64Array(NK_LEN);
  const leafV = new Float64Array(NK_LEN);
  const cnt = new Int32Array(setTwo.length);
  const pick = new Int32Array(n);
  // best: 좋은 순 정렬. key 가 클수록 좋고, 같으면 sc 가 클수록 좋다.
  // strict: key = 점수. near: key = -목표 부족분 합(1e-6 단위로 반올림), sc = 점수
  const best = [];
  let nodes = 0, leaves = 0, lastEmit = 0, aborted = false;
  const prog = new Float64Array(n);
  const near = mode === 'near';
  const roll = obj === 'roll'; // 유효 옵션 점수: 스탯 계산과 따로 후보마다 c.r 을 더한다
  let curR = 0;
  function better(k1, s1, k2, s2) { return k1 > k2 || (k1 === k2 && s1 > s2); }
  function push(key, sc, f) {
    const full = best.length >= topK;
    if (full) { const w = best[best.length - 1]; if (!better(key, sc, w.key, w.sc)) return; }
    const item = { key, sc, ids: Array.from(pick), f };
    let i = best.length;
    best.push(item);
    while (i > 0 && better(key, sc, best[i - 1].key, best[i - 1].sc)) { best[i] = best[i - 1]; i--; }
    best[i] = item;
    if (best.length > topK) best.pop();
  }
  function dfs(d) {
    nodes++;
    if ((nodes & 0x3ffff) === 0) {
      const now = Date.now();
      if (now - lastEmit > 120) {
        lastEmit = now;
        let p = 0, w = 1;
        for (let i = 0; i < d; i++) { w /= cands[i].length; p += prog[i] * w; }
        if (emit('progress', { p, nodes, leaves, found: best.length }) === false) aborted = true;
      }
    }
    if (aborted) return;
    // 상한 검사
    const rd = rem[d];
    for (let k = 0; k < NK_LEN; k++) ub[k] = fixed[k] + cur[k] + rd[k] + setOpt[k];
    const fu = calcFinal(ub, B, fourOpt);
    if (near) {
      if (best.length >= topK) {
        // 상한 벡터의 부족분은 실제 부족분의 하한, 상한 점수는 실제 점수의 상한
        const lbKey = -Math.round(deficitOf(fu, targets) * 1e6);
        const w = best[best.length - 1];
        if (!better(lbKey, roll ? curR + remR[d] : scoreOf(fu, obj, B), w.key, w.sc)) return;
      }
    } else {
      for (let t = 0; t < targets.length; t++) if (fu[targets[t].k] < targets[t].min - 1e-9) return;
      const ubs = roll ? curR + remR[d] : scoreOf(fu, obj, B);
      if (ubs <= floor || (best.length >= topK && ubs <= best[best.length - 1].key)) return;
    }
    if (d === n) {
      leaves++;
      if (need4.length || need2.length) { // 고른 4세트 중 하나가 4개 이상, 고른 2세트 중 (그 4세트가 아닌) 하나가 2개 이상
        let s4 = -1;
        for (const i of need4) if (cnt[i] >= 4) { s4 = i; break; }
        if (need4.length && s4 < 0) return;
        if (need2.length) {
          let ok = false;
          for (const j of need2) if (cnt[j] >= 2 && (j !== s4 || cnt[j] >= 6)) { ok = true; break; }
          if (!ok) return;
        }
      }
      for (let k = 0; k < NK_LEN; k++) leafV[k] = fixed[k] + cur[k];
      for (let s = 0; s < cnt.length; s++) if (cnt[s] >= 2) { const tw = setTwo[s]; for (let k = 0; k < NK_LEN; k++) leafV[k] += tw[k]; }
      let f4 = null;
      for (let s = 0; s < cnt.length; s++) if (cnt[s] >= 4) f4 = setFour[s];
      const f = calcFinal(leafV, B, f4);
      const sc = roll ? curR : scoreOf(f, obj, B);
      if (near) {
        push(-Math.round(deficitOf(f, targets) * 1e6), sc, f);
      } else {
        for (let t = 0; t < targets.length; t++) if (f[targets[t].k] < targets[t].min - 1e-9) return;
        push(sc, sc, f);
      }
      return;
    }
    const list = cands[d];
    const left = n - d - 1;
    for (let i = 0; i < list.length; i++) {
      prog[d] = i;
      const c = list[i];
      cnt[c.s]++;
      if (canMeet(need4, 4, cnt, left) && canMeet(need2, 2, cnt, left)) {
        const v = c.v;
        for (let k = 0; k < NK_LEN; k++) cur[k] += v[k];
        curR += c.r;
        pick[d] = c.id;
        dfs(d + 1);
        curR -= c.r;
        for (let k = 0; k < NK_LEN; k++) cur[k] -= v[k];
      }
      cnt[c.s]--;
      if (aborted) return;
    }
  }
  const t0 = Date.now();
  dfs(0);
  emit('done', { best, nodes, leaves, ms: Date.now() - t0, aborted });
}

function workerSource() {
  return [
    `const KI=${JSON.stringify(KI)};const NK_LEN=${NK};`,
    applyFx.toString(), calcFinal.toString(), defMultOf.toString(), resMultOf.toString(), scoreOf.toString(), deficitOf.toString(), runSearch.toString(),
    `let stop=false;self.onmessage=e=>{if(e.data==='stop'){stop=true;return;}stop=false;
      runSearch(e.data,(type,p)=>{self.postMessage({type,p});return !stop;});};`,
  ].join('\n');
}
const NK_LEN = NK; // 메인 스레드 대체 실행용

/* ---------- 데이터 ---------- */
const S = {
  raw: null, discs: [], weng: [], chars: {}, charKey: null,
  lvl: 60, promotion: 5, core: 6, engine: null, // {key, level, mod, phase, label}
  mind: 0, pot: 0, skill: { basic: 1, dodge: 1, assist: 1, special: 1, chain: 1 }, // 의식·스킬 레벨(의식 보너스 빼고). 성장 계산에서 바꿔 본다
  plan: [null, null, null, null, null, null], equipped: [null, null, null, null, null, null],
  results: [], selRes: -1, worker: null, running: false,
};
const LS_JSON = 'zdp_json', LS_SET = 'zdp_settings_', LS_EQ = 'zdp_equip';

// live: 실시간 캡처 갱신일 때 이전 계획·장착 변경을 id로 옮겨 오는 정보(liveKeep). 없으면 새 JSON 으로 본다
function loadJsonText(text, fromStorage, live) {
  let d;
  try { d = JSON.parse(text); } catch (e) { toast('JSON 형식이 아닙니다: ' + e.message); return; }
  if (!d || !Array.isArray(d.discs) || !Array.isArray(d.characters)) { toast('ZOD 형식(characters·discs·wengines)이 아닙니다.'); return; }
  S.raw = d;
  S.discs = d.discs.map((x, i) => ({ ...x, idx: i, substats: (x.substats || []).filter(s => s.key) }));
  S.weng = (d.wengines || []).map((x, i) => ({ ...x, idx: i }));
  S.chars = {};
  for (const c of d.characters) S.chars[c.key] = c;
  if (!fromStorage) { try { localStorage.setItem(LS_JSON, text); } catch (e) { toast('브라우저 저장 공간이 부족해 다음 실행 때 다시 불러와야 합니다.'); } }
  // 사이트에서 바꾼 장착(원본 JSON 은 그대로 두고 따로 저장). 새 JSON 을 불러오면 버린다(실시간 갱신은 id로 옮긴다)
  if (live) restoreEquipById(live.ov);
  else if (!fromStorage) localStorage.removeItem(LS_EQ); else applyEquipOverrides();
  const unknown = [
    ...new Set([...d.characters.map(c => c.key).filter(k => !G.chars[k]),
      ...S.weng.map(w => w.key).filter(k => !G.wengines[k]), ...S.discs.map(x => x.setKey).filter(k => !G.discs[k])]),
  ];
  renderStatus(unknown);
  renderAgentFilters();
  renderAgentList();
  if (live && S.charKey && S.chars[S.charKey]) { refreshAgentLive(live); return; }
  const last = localStorage.getItem('zdp_last');
  selectAgent(S.chars[last] ? last : (S.charKey && S.chars[S.charKey] ? S.charKey : null));
}

/* ---------- 실시간 캡처 갱신: 디스크·엔진 id(zzz_disc_<uid>, zzz_wengine_<uid>)로 이어 붙인다 ---------- */
function hasIds() { return S.discs.length > 0 && S.discs.every(d => d.id) && S.weng.every(w => w.id); }
// 갱신 전 상태를 id 기준으로 떠 둔다. id 가 없는 JSON 이면 null(새 JSON 처럼 처리)
function liveKeep() {
  if (!S.raw || !hasIds()) return null;
  const o = equipOverrides(), byIdx = (arr, m) => Object.fromEntries(Object.entries(m).map(([i, l]) => [arr[i]?.id, l]).filter(([k]) => k));
  return {
    ov: { d: byIdx(S.discs, o.d), w: byIdx(S.weng, o.w) },
    plan: S.plan.map(i => (i == null ? null : S.discs[i]?.id)),
    planned: S.plan.map((p, s) => p !== S.equipped[s]), // 사용자가 바꾼 칸만 유지, 나머지는 게임 장착을 따른다
    discs: new Map(S.discs.map(d => [d.id, JSON.stringify(d.substats) + d.level + d.location])),
    hadResults: S.results.length > 0,
  };
}
function restoreEquipById(ov) {
  const di = new Map(S.discs.map(d => [d.id, d.idx])), wi = new Map(S.weng.map(w => [w.id, w.idx]));
  const o = { d: {}, w: {} };
  for (const [id, l] of Object.entries(ov.d)) if (di.has(id)) o.d[di.get(id)] = l;
  for (const [id, l] of Object.entries(ov.w)) if (wi.has(id)) o.w[wi.get(id)] = l;
  try { localStorage.setItem(LS_EQ, JSON.stringify(o)); } catch (e) { /* 무시 */ }
  applyEquipOverrides();
}
function refreshAgentLive(live) {
  const key = S.charKey, c = S.chars[key];
  setGrowth(baseGrowth());
  S.equipped = [null, null, null, null, null, null];
  for (const d of S.discs) if (d.location === key) S.equipped[+d.slotKey - 1] = d.idx;
  const di = new Map(S.discs.map(d => [d.id, d.idx]));
  S.plan = S.equipped.map((e, s) => (live.planned[s] ? (live.plan[s] == null ? null : di.get(live.plan[s]) ?? e) : e));
  stopSearch();
  S.results = []; S.cmpSel = []; S.setCmp = null; S.engCmp = null; S.selRes = -1;
  S.runInfo = live.hadResults ? '게임 데이터가 바뀌어 결과를 지웠습니다. 다시 찾아 주세요.' : '';
  render();
}
// 바뀐 디스크 수(알림용)
function liveDiff(live) {
  let add = 0, chg = 0;
  const now = new Set();
  for (const d of S.discs) {
    now.add(d.id);
    const old = live.discs.get(d.id);
    if (old === undefined) add++;
    else if (old !== JSON.stringify(d.substats) + d.level + d.location) chg++;
  }
  let del = 0;
  for (const id of live.discs.keys()) if (!now.has(id)) del++;
  return { add, chg, del };
}

/* ---------- 계획으로 장착 (사이트 안의 장착 기록만 바꾼다. 게임과는 연결되지 않음) ---------- */
function equipOverrides() { try { return JSON.parse(localStorage.getItem(LS_EQ) || 'null') || { d: {}, w: {} }; } catch (e) { return { d: {}, w: {} }; } }
function applyEquipOverrides() {
  const o = equipOverrides();
  for (const [i, l] of Object.entries(o.d)) if (S.discs[i]) S.discs[i].location = l;
  for (const [i, l] of Object.entries(o.w)) if (S.weng[i]) S.weng[i].location = l;
}
function equipChangeCount() { const o = equipOverrides(); return Object.keys(o.d).length + Object.keys(o.w).length; }
// 계획 엔진에 맞는 보유 엔진 하나 (가정·미보유면 없음). 이미 내 것 → 빈 것 → 남의 것 순
function ownedEngineFor(e) {
  if (!e || e.virtual || e.assumed) return null;
  const me = S.charKey, rank = (w) => (w.location === me ? 0 : !w.location ? 1 : 2);
  return S.weng.filter(w => w.key === e.key && w.level === e.level && w.modification === e.mod && w.phase === e.phase).sort((a, b) => rank(a) - rank(b))[0] || null;
}
function equippedEngine() { return S.weng.find(w => w.location === S.charKey) || null; }
// 바뀌는 내용: 칸마다 {slot, from, to, owner}, 엔진 {from, to, owner, skip}
function equipChanges() {
  const me = S.charKey, discs = [];
  for (let s = 0; s < 6; s++) {
    const from = S.equipped[s], to = S.plan[s];
    if (from === to) continue;
    const owner = to != null && S.discs[to].location && S.discs[to].location !== me ? S.discs[to].location : '';
    discs.push({ slot: s + 1, from, to, owner });
  }
  let eng = null;
  const cur = equippedEngine();
  if (S.engine) {
    const tgt = ownedEngineFor(S.engine);
    if (!tgt) eng = { skip: true };
    else if (tgt !== cur) eng = { from: cur, to: tgt, owner: tgt.location && tgt.location !== me ? tgt.location : '' };
  }
  return { discs, eng };
}
// 다른 에이전트가 끼던 디스크·엔진을 가져오면 그 에이전트에게 내 기존 것을 끼워 준다(맞교환, 게임과 같은지 미확인)
function doEquip() {
  const me = S.charKey, o = equipOverrides(), { discs, eng } = equipChanges();
  for (const c of discs) {
    if (c.to != null) { S.discs[c.to].location = me; o.d[c.to] = me; }
    if (c.from != null) { S.discs[c.from].location = c.owner; o.d[c.from] = c.owner; }
  }
  if (eng && !eng.skip) {
    eng.to.location = me; o.w[eng.to.idx] = me;
    if (eng.from) { eng.from.location = eng.owner; o.w[eng.from.idx] = eng.owner; }
  }
  try { localStorage.setItem(LS_EQ, JSON.stringify(o)); } catch (e) { /* 무시 */ }
  S.equipped = S.plan.slice(); S.selRes = -1;
}
function resetEquip() {
  localStorage.removeItem(LS_EQ);
  const t = localStorage.getItem(LS_JSON);
  if (t) loadJsonText(t, true);
}

/* ---------- 성장 계산: 레벨·돌파·코어·의식·스킬 레벨 ----------
 * 불러온 값(baseGrowth) 대비 지금 화면 값(S)을 바꿔 보면 피해 지수와 스킬 배율이 얼마나 바뀌는지 계산한다.
 * 스킬 배율(L) = a + g × (L − 1) %, L = 스킬 레벨 + 의식 보너스(의식 3 +2, 의식 5 +4). 옵티마이저 entriesForChar·dmgDazeAndAnom 과 같다.
 */
const SKILL_CATS = ['basic', 'dodge', 'assist', 'special', 'chain'];
const SKILL_KO = { basic: '일반 공격', dodge: '회피', assist: '지원 스킬', special: '특수 스킬', chain: '콤보 스킬·궁극기' };
const SKILL_MAX = 12;
function mindSkillBonus(mind) { return mind >= 5 ? 4 : mind >= 3 ? 2 : 0; }
function skillMult(h, lvl) { return h[1] + h[2] * (lvl - 1); }
function baseGrowth() {
  const c = S.chars[S.charKey] || {};
  const lvl = c.level || 60;
  return { lvl, promotion: c.promotion ?? Math.min(5, Math.floor(lvl / 10)), core: c.core ?? 0, mind: c.mindscape ?? 0, pot: c.potential ?? 0,
    skill: Object.fromEntries(SKILL_CATS.map(k => [k, clampInt(c[k] ?? 1, 1, SKILL_MAX)])) };
}
function clampInt(v, a, b) { v = Math.round(+v); return Math.max(a, Math.min(b, Number.isFinite(v) ? v : a)); }
function curGrowth() { return { lvl: S.lvl, promotion: S.promotion, core: S.core, mind: S.mind, pot: S.pot, skill: { ...S.skill } }; }
function setGrowth(g) { S.lvl = g.lvl; S.promotion = g.promotion; S.core = g.core; S.mind = g.mind; S.pot = g.pot || 0; S.skill = { ...g.skill }; }
function sameGrowth(a, b) { return a.lvl === b.lvl && a.promotion === b.promotion && a.core === b.core && a.mind === b.mind && (a.pot || 0) === (b.pot || 0) && SKILL_CATS.every(k => a.skill[k] === b.skill[k]); }
// 레벨 L 에서 가능한 돌파 단계: 돌파 p 는 레벨 10p-10(p+1) (p=0 은 1-10)
// 레벨을 바꾸면 그 레벨에서 가능한 가장 높은 승급 단계로 둔다(승급은 화면에서 고르지 않음)
function promoFor(lvl) { return promoRange(lvl)[1]; }
function promoRange(lvl) { return [Math.max(0, Math.ceil(lvl / 10) - 1), Math.min(5, Math.floor(lvl / 10))]; }
function withGrowth(g, fn) { const keep = curGrowth(); setGrowth(g); try { return fn(); } finally { setGrowth(keep); } }
// 직접 피해 지수 종류: 단조 = 예리(방어력), 나머지 = 공격(명파는 관입력)
function directObj() { return charInfo()?.specialty === 'armorer' ? 'sharp' : 'dps'; }
// 지금 계획 디스크·엔진으로 성장 상태 하나의 값들 (전투 진입 피해 지수 + 장비창 스탯)
// 기술 한정 효과까지 넣은 타격별 점수: { "스킬종류|블록|타격": 점수 }. 목록에 없는 타격은 기본 점수(direct)
function hitScores(ids, obj) {
  const bf = baseFor('combat');
  const { v, cnt } = vecOfDiscs(ids, bf.fixed);
  const k4 = Object.keys(cnt).find(k => cnt[k] >= 4);
  const list = [...effectList(), ...(k4 ? set4List(k4) : [])].filter(x => x.on && x.skillOnly);
  const by = {};
  for (const x of list) for (const t of x.targets) (by[t] = by[t] || []).push(x);
  const memo = {}, out = {};
  for (const [t, xs] of Object.entries(by)) {
    const key = xs.map(x => x.id).sort().join(',');
    if (!(key in memo)) {
      const comb = [...bf.B.combat, ...xs.flatMap(x => x.fx)];
      const B2 = { ...bf.B, combat: [...comb.filter(e => e.src === undefined), ...comb.filter(e => e.src !== undefined)] };
      memo[key] = scoreOf(calcFinal(v, B2, four(cnt)), obj, B2);
    }
    out[t] = memo[key];
  }
  return out;
}
function growthSnap(ids) {
  const town = statsOfDiscs(ids, baseFor('town'));
  const cmb = statsOfDiscs(ids, baseFor('combat'));
  return { town: town.f, cmb: cmb.f, direct: scoreOf(cmb.f, directObj(), cmb.B), anom: scoreOf(cmb.f, 'anom', cmb.B), hit: hitScores(ids, directObj()) };
}
// 스킬 종류마다 [블록 {n, hits: [{name, m0, m1}]}] (m0 = 불러온 값, m1 = 지금 값 기준 배율 %)
function skillTable(g0, g1) {
  const ci = charInfo(), out = {};
  for (const k of SKILL_CATS) {
    const L0 = g0.skill[k] + mindSkillBonus(g0.mind), L1 = g1.skill[k] + mindSkillBonus(g1.mind);
    // 잠재력: p = 그 단계부터 생기는 기술, p0 = 잠재력이 없을 때만 있는 기술. 한쪽에만 있으면 m0 또는 m1 이 null
    const has = (b, pot) => (b.p ? pot >= b.p : true) && (b.p0 ? !pot : true);
    out[k] = { L0, L1, blocks: (ci.skills?.[k] || []).map((b, bi) => ({ ...b, bi })).filter(b => has(b, g0.pot || 0) || has(b, g1.pot || 0)).map(b => ({ n: b.n, p: b.p, bi: b.bi,
      hits: b.h.map(h => ({ name: h[0], m0: has(b, g0.pot || 0) ? skillMult(h, L0) : null, m1: has(b, g1.pot || 0) ? skillMult(h, L1) : null, next: skillMult(h, L1 + 1) / skillMult(h, L1) })) })) };
  }
  return out;
}

/* ---------- 계산 도우미 ---------- */
function mainVal(key, rarity, level) {
  const t = MAIN_MAX[key]; if (!t) return 0;
  const r = rarity || 'S';
  return t[r] * (0.25 + 0.75 * Math.min(level, DISC_MAX_LV[r]) / DISC_MAX_LV[r]);
}
function subVal(key, rarity, upgrades) { return (SUB_BASE[rarity || 'S'][key] || 0) * upgrades; }
const ELEM_DMG = new Set(['physical_dmg_', 'fire_dmg_', 'ice_dmg_', 'electric_dmg_', 'ether_dmg_', 'wind_dmg_']);
function vecKey(key, attr) {
  if (ELEM_DMG.has(key)) return key === attr + '_dmg_' ? KI.elem_ : -1; // crit_dmg_ 는 속성 피해가 아니다
  return KI[key] ?? -1;
}
function discVec(d, attr) {
  const v = new Float64Array(NK);
  const mi = vecKey(d.mainStatKey, attr);
  if (mi >= 0) v[mi] += mainVal(d.mainStatKey, d.rarity, d.level);
  for (const s of d.substats) { const i = vecKey(s.key, attr); if (i >= 0) v[i] += subVal(s.key, d.rarity, s.upgrades); }
  return v;
}
function setTwoVec(setKey, attr) {
  const v = new Float64Array(NK);
  const two = G.discs[setKey]?.two || {};
  for (const [k, val] of Object.entries(two)) { if (k === 'dmg_') continue; const i = vecKey(k, attr); if (i >= 0) v[i] += val; }
  return v;
}
function charInfo() { return G.chars[S.charKey]; }
function settings() {
  if (!S._set || S._set.char !== S.charKey) {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(LS_SET + S.charKey) || 'null'); } catch (e) { /* 무시 */ }
    const ci = charInfo();
    S._set = Object.assign({
      char: S.charKey, targets: {}, obj: ci?.specialty === 'anomaly' ? 'anom' : ci?.specialty === 'stun' ? 'impact' : ci?.specialty === 'armorer' ? 'sharp' : isPartySpec(ci) ? 'roll' : 'dps',
      set4: '', set2: '', mains: { 4: [], 5: [], 6: [] }, others: false, maxOnly: false, noTrash: true, buffs: {}, topK: 30,
      stage: 'town', fx: {}, enemyDef: 953, grades: {},
    }, st || {}, { char: S.charKey });
  }
  return S._set;
}
// 세트 조건: 4세트·2세트 모두 여러 개를 고를 수 있다(목록 중 하나를 맞추면 됨). set4/set2 는 첫 항목(엔진 비교 등)
function setLists(st = settings()) { return [st.set4s || (st.set4 ? [st.set4] : []), st.set2s || (st.set2 ? [st.set2] : [])]; }
function setSel(a4, a2) { return { set4s: a4, set2s: a2, set4: a4[0] || '', set2: a2[0] || '' }; }
/* ---------- 유효 옵션 점수 ----------
 * 디스크 부옵 하나의 점수 = 강화 횟수(처음 붙은 1회 포함, ZOD upgrades). 유효(2)는 본 점수, 보조(1)는 따로 센다.
 * 기본값: 특성별 기본 + 고유 효과가 쓰는 원천 스탯(벤 방어력, 관입력 HP 등) + 에이전트별 예외. 화면에서 바꾸면 settings().grades 에 저장.
 */
const SUB_KEYS = Object.keys(SUB_BASE.S);
const GRADE_SPEC = {
  anomaly: { v: ['atk_', 'anomProf'], s: ['atk', 'pen'] },
  armorer: { v: ['def_', 'crit_'], s: ['def', 'pen'] },
  rupture: { v: ['atk_', 'crit_', 'crit_dmg_'], s: ['atk'] }, // 관입 피해는 방어 무시라 관통 수치는 쓸모 없음
  _: { v: ['atk_', 'crit_', 'crit_dmg_'], s: ['atk', 'pen'] },
};
const GRADE_CHAR = { // 에이전트별 예외 (유효 추가)
  Miyabi: { v: ['crit_', 'crit_dmg_'] }, // 이상 특성이지만 직접 피해 비중이 커 치명타도 챙김
};
// 고유 효과 원천 스탯 → 부옵 (% 는 유효, 고정값은 보조)
const SRC_SUB = { hp: ['hp_', 'hp'], def: ['def_', 'def'], atk: ['atk_', 'atk'], crit_: ['crit_'], crit_dmg_: ['crit_dmg_'], anomProf: ['anomProf'] };
// 이잘키 "세팅" 탭의 에이전트별 권장 부옵(후순위 = 보조). 시트에 없으면 null
function izGradeSubs(key) {
  const subs = (window.IZALKI?.tabs?.['세팅']?.chars?.[key]?.subs || []).filter(x => SUB_KEYS.includes(x.key));
  return subs.length ? subs : null;
}
function defaultGrades(key) {
  const ci = G.chars[key]; if (!ci) return {};
  const g = Object.fromEntries(SUB_KEYS.map(k => [k, 0]));
  const iz = izGradeSubs(key);
  if (iz) { for (const x of iz) g[x.key] = x.low ? Math.max(g[x.key], 1) : 2; return g; }
  // 시트에 권장 부옵이 없는 에이전트(새 에이전트 등): 특성 기준 + 고유 효과 원천 스탯
  const sp = GRADE_SPEC[ci.specialty] || GRADE_SPEC._;
  sp.s.forEach(k => g[k] = 1); sp.v.forEach(k => g[k] = 2);
  for (const r of ci.rules || []) for (const e of r.fx.flat()) {
    const m = SRC_SUB[e.src]; if (!m) continue;
    if (m[0]) g[m[0]] = 2; if (m[1] && !g[m[1]]) g[m[1]] = 1;
  }
  const ex = GRADE_CHAR[key];
  if (ex) { (ex.s || []).forEach(k => g[k] = Math.max(g[k], 1)); (ex.v || []).forEach(k => g[k] = 2); }
  return g;
}
function grades() { return Object.assign(defaultGrades(S.charKey), settings().grades || {}); }
// 디스크 하나: { v: 유효 점수, s: 보조 점수 }
function discRoll(d, g) {
  let v = 0, s = 0;
  for (const x of d.substats) { const q = g[x.key]; if (q === 2) v += x.upgrades; else if (q === 1) s += x.upgrades; }
  return { v, s };
}
// 정렬용 한 숫자: 유효 × 100 + 보조 (보조는 6칸 합이 100 을 넘지 않음)
function rollKey(d, g) { const r = discRoll(d, g); return r.v * 100 + r.s; }
function rollOf(ids) {
  const g = grades(); let v = 0, s = 0;
  for (const id of ids) { if (id == null) continue; const r = discRoll(S.discs[id], g); v += r.v; s += r.s; }
  return { v, s };
}
function enemyDefOf() { const v = settings().enemyDef; return v !== '' && v != null && Number.isFinite(+v) ? Math.max(0, +v) : 953; }
function saveSettings() { try { localStorage.setItem(LS_SET + S.charKey, JSON.stringify(settings())); } catch (e) { /* 무시 */ } }

// 에이전트·엔진·버프로 기본값 B 와 고정 벡터 fixed 를 만든다
function baseFor(stage) {
  const ci = charInfo();
  const st = ci.stats, p = ci.promotionStats[Math.min(S.promotion, ci.promotionStats.length - 1)] || { hp: 0, atk: 0, def: 0 };
  const core = (k) => (ci.core[k] ? ci.core[k][Math.min(S.core, ci.core[k].length - 1)] : 0);
  const lv = S.lvl - 1;
  const B = {
    hp: st.hp_base + p.hp + lv * st.hp_growth + core('hp'),
    atk: st.atk_base + p.atk + lv * st.atk_growth + core('atk'),
    def: st.def_base + p.def + lv * st.def_growth + core('def'),
    impact: st.impact + core('impact'), anomMas: st.anomMas + core('anomMas'), anomProf: st.anomProf + core('anomProf'),
    enerRegen: st.enerRegen + core('enerRegen'), crit_: 0.05 + core('crit_'), crit_dmg_: 0.5 + core('crit_dmg_'), pen_: core('pen_'),
    rupture: ci.specialty === 'rupture', c: {},
  };
  const fixed = new Float64Array(NK);
  fixed[KI.hp_] += core('hp_'); fixed[KI.atk_] += core('atk_');
  const e = S.engine && G.wengines[S.engine.key];
  if (e) {
    const baseV = e.base_statvalue * (1 + WENGINE_LV_MULT[S.engine.level] / 10000 + 0.8922 * S.engine.mod);
    B[e.base_statkey] += baseV;
    const i = vecKey(e.second_statkey, ci.attribute);
    if (i >= 0) fixed[i] += e.second_statvalue * (1 + 0.3 * S.engine.mod);
  }
  // 전투 버프(직접 입력)
  const bf = settings().buffs;
  for (const k of ['hp', 'atk', 'def', 'impact', 'anomMas', 'anomProf', 'enerRegen', 'crit_', 'crit_dmg_', 'pen_', 'pen', 'elem_', 'sheerForce', 'lac_', 'sharp_', 'defIgn_', 'defIgnAll_', 'resIgn_', 'dmgTaken_', 'anomTaken_', 'anomCrit_', 'anomCritDmg_',
    'hp_', 'atk_', 'def_', 'impact_', 'anomMas_', 'enerRegen_']) B.c[k] = 0;
  for (const [k] of BUFF_FIELDS) { const v = +bf[k] || 0; B.c[k] = PCT_KEYS.has(k) ? v / 100 : v; }
  for (const [k] of ENEMY_FIELDS) B.c[k] = (+bf[k] || 0) / 100;
  // 고유 효과
  const on = effectList().filter(x => x.on && !x.skillOnly); // 기술 한정 효과는 그 기술 타격에만(hitScores)
  B.town = on.filter(x => x.stage === 'town').flatMap(x => x.fx);
  B.live = B.town.filter(e => e.live);
  const cfx = on.filter(x => x.stage === 'combat').flatMap(x => x.fx);
  B.combat = [...cfx.filter(e => e.src === undefined), ...cfx.filter(e => e.src !== undefined)]; // 고정 증가 먼저, 전환은 나중
  B.lvl = S.lvl;
  B.ld = DEF_LEVEL_FACTOR[Math.max(1, Math.min(60, S.lvl))];
  B.edef = enemyDefOf();
  B.stage = stage || settings().stage || 'town';
  return { B, fixed };
}

// 기술 한정 효과의 대상 타격: "스킬종류|블록 번호|타격 번호" 목록. 블록 이름(일반 공격: 서리와 달), 기술 종류(궁극기), 타격 이름(합창 피해 배율)으로 찾는다
const normN = (t) => (t || '').replace(/[\s「」〈〉]/g, '');
function skillTargets(x, ci) {
  const out = [];
  if (!x.skill || !x.refs?.length) return out;
  const cand = (ref) => {
    const r = [normN(ref)];
    if (x.phrase) { r.push(normN(ref.replace(/의 (?:일격|공격)$/, ''))); r.push(normN(ref.split(' ').pop())); }
    return r.filter(Boolean);
  };
  for (const k of SKILL_CATS) (ci.skills?.[k] || []).forEach((b, bi) => {
    const head = b.n.split(':')[0].trim(), tail = normN(b.n.split(':').slice(1).join(':'));
    b.h.forEach((h, hi) => {
      const hit = normN(h[0]);
      const ok = x.refs.some(ref => ref.includes(':') ? (normN(b.n) === normN(ref) || normN(b.n).startsWith(normN(ref)))
        : head === ref.trim() || cand(ref).some(c => hit.includes(c) || (tail && tail.includes(c))));
      if (ok) out.push(`${k}|${bi}|${hi}`);
    });
  });
  return out;
}
// 기술 한정 처리: { only: 그 타격에만 적용, targets, why: 계산 불가 사유 }
function skillScope(x, ci) {
  if (!x.skill) return { only: false, targets: [] };
  const t = skillTargets(x, ci);
  if (t.length) return { only: true, targets: t };
  if (x.soft) return { only: false, targets: [] }; // 괄호가 조건뿐: 모든 피해에
  return { only: false, targets: [], why: `스킬 배율표에 없는 피해${x.refs?.length ? '(' + x.refs.join(', ') + ')' : ''}라 계산할 수 없음` };
}
function scopeNote(sc, ci) {
  if (!sc.only) return '';
  const names = [...new Set(sc.targets.map(t => { const [k, bi] = t.split('|'); return ci.skills[k][bi].n; }))];
  return '스킬 표의 ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' 등' : '') + '에만 적용';
}
// 원문 자동 효과 한 줄 → 계산 칸·해당 없음 사유
function autoDst(x, ci) {
  const dst = x.stat === 'dmg_' ? 'elem_' : ELEM_DMG.has(x.stat) ? (x.stat === ci.attribute + '_dmg_' ? 'elem_' : null) : x.stat;
  const sp = x.spec, mine = ci.specialty;
  const why = x.why ? x.why : !dst || (x.attr && x.attr !== ci.attribute) ? '다른 속성이라 해당 없음'
    : sp && (sp.startsWith('!') ? sp.slice(1) === mine : sp !== mine) ? '다른 특성 대상이라 해당 없음'
    : x.need && !(ci.terms || []).includes(x.need) ? `이 에이전트에게 [${x.need}]이 없어 발동 안 함` : '';
  return { dst, why };
}
function autoFx(x, dst, val, conv) {
  if (!dst || !(val > 0)) return [];
  if (conv) return [{ dst, src: conv.src, srcTown: !!conv.srcTown, ratio: val, thr: conv.thr || 0, ...(conv.cap != null ? { cap: conv.cap } : {}) }];
  // 레벨 비례: 값 + 레벨당 × (레벨 − 1), 원문 최대치가 있으면 상한 (applyFx 의 add + perLvl × 레벨)
  if (x.lvl) return [{ dst, add: val - x.lvl.per, perLvl: x.lvl.per, ...(x.lvl.cap != null ? { cap: x.lvl.cap } : {}) }];
  return [{ dst, add: val }];
}
// 지금 에이전트·코어·의식·엔진에서 쓸 수 있는 고유 효과 목록 (화면 표시와 계산에 같이 쓴다)
function effectList() {
  const ci = charInfo(), st = settings(), out = [];
  if (!ci) return out;
  const mind = S.mind;
  for (const r of ci.rules || []) {
    const fx = r.fx[Math.min(S.core, r.fx.length - 1)] || [];
    const id = 'c:' + r.id;
    const why = !fx.length ? '이 핵심 스킬 단계에는 없음' : mind < (r.minMind || 0) ? `${r.minMind}돌파 필요` : '';
    out.push({ id, kind: 'char', name: r.name, stage: r.stage, cond: r.cond, note: r.note, defOn: r.on, avail: !why, why,
      on: !why && (st.fx[id] ?? r.on), fx });
  }
  // 원문에서 자동으로 뽑은 효과: 핵심 패시브·추가 능력(핵심 스킬 단계별), 돌파 n, 잠재력 n
  for (const r of ci.auto || []) {
    const id = 'a:' + r.id;
    const vals = r.pot || r.core, idx = r.pot ? (S.pot || 0) : S.core;
    const val = vals[Math.min(idx, vals.length - 1)];
    const conv = r.convs ? r.convs[Math.min(r.pot ? Math.max(0, idx - (r.minPot || 0)) : idx, r.convs.length - 1)] : null;
    const a = autoDst(r, ci), sc = skillScope(r, ci);
    const why = a.why || sc.why || (mind < (r.minMind || 0) ? `${r.minMind}돌파 필요` : r.pot && !(val > 0) ? `잠재력 ${r.minPot}단계 필요` : !(val > 0) ? '이 핵심 스킬 단계에는 없음' : '');
    out.push({ id, kind: 'auto', src: r.src, name: r.text, stage: 'combat', cond: [r.cond, scopeNote(sc, ci)].filter(Boolean).join(' · '), note: '', defOn: r.on, avail: !why, why,
      on: !why && (st.fx[id] ?? r.on), fx: autoFx(r, a.dst, val, conv), skillOnly: sc.only, targets: sc.targets });
  }
  const e = S.engine && G.wengines[S.engine.key];
  if (e) {
    const ph = Math.max(1, Math.min(5, S.engine.phase || 1));
    (e.fx || []).forEach((x, i) => {
      const id = `w:${S.engine.key}:${i}`;
      const a = autoDst(x, ci), sc = skillScope(x, ci);
      const why = e.type !== ci.specialty ? '엔진 특성이 달라 발동 안 함' : a.why || sc.why || '';
      const conv = x.convs ? x.convs[Math.min(ph - 1, x.convs.length - 1)] : null;
      out.push({ id, kind: 'engine', name: x.texts[ph - 1], stage: 'combat', cond: [x.cond, scopeNote(sc, ci)].filter(Boolean).join(' · '), note: '', defOn: x.on, avail: !why, why,
        on: !why && (st.fx[id] ?? x.on), fx: autoFx(x, a.dst, x.vals[ph - 1], conv), skillOnly: sc.only, targets: sc.targets });
    });
  }
  return out;
}
// 세트 4개 효과 (전투 진입 단계). 조건 없는 것은 기본 켜짐, 조건부는 기본 꺼짐. 켜고 끄기는 고유 효과와 같은 settings().fx
function set4List(setKey) {
  const ci = charInfo(), st = settings(), g = G.discs[setKey];
  return (g?.fx4 || []).map((x, i) => {
    const id = `s:${setKey}:${i}`;
    // 모든 피해 증가(dmg_)는 속성 피해 보너스와 같은 합산 칸
    const a = autoDst(x, ci), dst = a.dst, sc = skillScope(x, ci);
    const why = a.why || sc.why || (x.sharpOnly && ci.specialty !== 'armorer' ? '예리 피해에만 적용' : '');
    const conv = x.convs ? x.convs[0] : null;
    return { id, kind: 'set', name: x.text, setKey, stage: 'combat', cond: x.sharpOnly ? '예리 피해에만' : [x.cond, scopeNote(sc, ci)].filter(Boolean).join(' · '), note: '',
      skillOnly: sc.only, targets: sc.targets,
      avail: !why, why, on: !why && (st.fx[id] ?? x.on),
      // 계단 효과의 add 는 탐색 상한용 최댓값 (계산은 steps 로)
      fx: !dst ? [] : x.steps ? [{ dst, src: x.src, srcTown: true, steps: x.steps, add: x.val }] : autoFx(x, dst, x.val, conv) };
  });
}
function set4Fx(setKey) { return set4List(setKey).filter(x => x.on && !x.skillOnly).flatMap(x => x.fx); }
function vecOfDiscs(ids, fixed) {
  const ci = charInfo();
  const v = Float64Array.from(fixed);
  const cnt = {};
  for (const id of ids) {
    if (id == null) continue;
    const d = S.discs[id];
    const dv = discVec(d, ci.attribute);
    for (let k = 0; k < NK; k++) v[k] += dv[k];
    cnt[d.setKey] = (cnt[d.setKey] || 0) + 1;
  }
  for (const [sk, c] of Object.entries(cnt)) if (c >= 2) { const tv = setTwoVec(sk, ci.attribute); for (let k = 0; k < NK; k++) v[k] += tv[k]; }
  return { v, cnt };
}
// 디스크 스탯 가치: 지금 계획에서 보조 스탯 1회 강화(S급 1회분)·주 스탯 교체가 정렬 기준 값을 몇 % 바꾸는지 (전투 진입 기준)
function statValues(ids, obj) {
  const ci = charInfo();
  const { B, fixed } = baseFor('combat');
  const { v, cnt } = vecOfDiscs(ids, fixed);
  const f4 = four(cnt);
  const base = scoreOf(calcFinal(v, B, f4), obj, B);
  const pct = (w) => (scoreOf(calcFinal(w, B, f4), obj, B) / base - 1) * 100;
  const subs = Object.keys(SUB_BASE.S).map(k => {
    const w = Float64Array.from(v); w[KI[k]] += SUB_BASE.S[k];
    return { k, pct: pct(w) };
  }).sort((a, b) => b.pct - a.pct);
  const mains = [4, 5, 6].map(slot => {
    const id = ids[slot - 1];
    if (id == null) return { slot, list: [] };
    const d = S.discs[id];
    const keys = SLOT_MAINS[slot].map(k => k === 'elem' ? ci.attribute + '_dmg_' : k).filter(k => MAIN_MAX[k]);
    const list = keys.map(k => {
      const w = Float64Array.from(v);
      const ci0 = vecKey(d.mainStatKey, ci.attribute); if (ci0 >= 0) w[ci0] -= mainVal(d.mainStatKey, d.rarity, d.level);
      const ci1 = vecKey(k, ci.attribute); if (ci1 >= 0) w[ci1] += mainVal(k, 'S', 15);
      return { k, pct: pct(w), cur: k === d.mainStatKey };
    }).sort((a, b) => b.pct - a.pct);
    return { slot, list };
  });
  return { base, subs, mains };
}
function four(cnt) { const k = Object.keys(cnt).find(k => cnt[k] >= 4); return k ? set4Fx(k) : null; }
function statsOfDiscs(ids, bf) {
  const { B, fixed } = bf || baseFor();
  const { v, cnt } = vecOfDiscs(ids, fixed);
  const f = calcFinal(v, B, four(cnt));
  const r = rollOf(ids); f.roll = r.v * 100 + r.s;
  return { f, B, cnt, roll: r };
}
function targetList() {
  const t = settings().targets, out = [];
  for (const s of STATS) {
    const raw = t[s.k];
    if (raw === undefined || raw === '' || isNaN(+raw)) continue;
    out.push({ k: s.k, min: s.t === 'pct' ? +raw / 100 : +raw });
  }
  return out;
}


// 슬롯별 후보 (조건 필터 + 같은 세트 안에서 관련 스탯이 모두 같거나 낮은 디스크 제거)
function buildCandidates() {
  const ci = charInfo(), st = settings();
  const rel = [...relevantKeys()].map(k => KI[k]).filter(i => i !== undefined);
  const [l4, l2] = setLists(st);
  const only = l4.length && l2.length ? new Set([...l4, ...l2]) : null; // 4세트·2세트를 모두 정하면 그 세트 디스크만
  const g = grades(), byRoll = st.obj === 'roll';
  const slots = [];
  for (let s = 1; s <= 6; s++) {
    const mains = st.mains[s] || [];
    let list = S.discs.filter(d => +d.slotKey === s)
      .filter(d => st.others || !d.location || d.location === S.charKey)
      .filter(d => !st.maxOnly || d.level >= DISC_MAX_LV[d.rarity || 'S'])
      .filter(d => !st.noTrash || !d.trash)
      .filter(d => s < 4 || !mains.length || mains.includes(d.mainStatKey))
      .filter(d => !only || only.has(d.setKey))
      .map(d => ({ d, v: discVec(d, ci.attribute), r: rollKey(d, g) }));
    const kept = [];
    const bySet = {};
    for (const x of list) (bySet[x.d.setKey] ||= []).push(x);
    for (const arr of Object.values(bySet)) {
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i]; let dominated = false;
        for (let j = 0; j < arr.length && !dominated; j++) {
          if (i === j) continue;
          const b = arr[j]; let ge = !byRoll || b.r >= a.r, gt = byRoll && b.r > a.r;
          for (const k of rel) { if (b.v[k] < a.v[k] - 1e-12) { ge = false; break; } if (b.v[k] > a.v[k] + 1e-12) gt = true; }
          if (ge && (gt || j < i)) dominated = true;
        }
        if (!dominated) kept.push(a);
      }
    }
    slots.push({ slot: s, total: list.length, list: kept });
  }
  return slots;
}
function updateEstimate() {
  const el = $('#est'); if (!el || !charInfo()) return;
  const slots = buildCandidates();
  const prod = slots.reduce((p, s) => p * Math.max(1, s.list.length), 1);
  const empty = slots.filter(s => !s.list.length).map(s => s.slot + '번');
  el.innerHTML = `후보 디스크 ${slots.map(s => `${s.slot}번 ${s.list.length}<span class="muted">/${s.total}</span>`).join(' · ')}<br>` +
    (empty.length ? `<span class="ng">${empty.join(', ')} 칸에 조건에 맞는 디스크가 없습니다.</span>` :
      `최대 조합 수 ${prod.toExponential(1)} <span class="muted">(가지치기로 실제 계산은 훨씬 적음)</span>`);
}

// 설정 일부를 잠깐 바꿔 fn 을 실행한다(저장하지 않음). 세트 비교에서 4세트를 하나씩 고정할 때 쓴다.
function withSettings(over, fn) { const keep = settings(); S._set = Object.assign({}, keep, over); try { return fn(); } finally { S._set = keep; } }
// 지금 설정으로 탐색 작업을 만든다. 못 만들면 { err }
// pin: { set, slots } 이면 그 칸들에는 그 세트 디스크만 후보로 둔다(세트 비교에서 4세트 자리를 고정)
// pre: 미리 만든 후보(세트 비교에서 한 번만 만든다)
function prepareJob(pin, pre) {
  const ci = charInfo();
  const st = settings();
  let slots = pre || buildCandidates();
  if (pin) slots = slots.map(s => pin.slots.includes(s.slot) ? { ...s, list: s.list.filter(x => x.d.setKey === pin.set) } : s);
  if (slots.some(s => !s.list.length)) return { err: '조건에 맞는 디스크가 없는 칸이 있습니다.' };
  const order = slots.slice().sort((a, b) => a.list.length - b.list.length);
  { // 칸마다 혼자 더했을 때 정렬 기준이 큰 디스크부터: 좋은 조합을 일찍 찾아 가지치기가 빨라진다
    const { B: B0, fixed: fx0 } = baseFor();
    const w = new Float64Array(NK);
    for (const s of order) {
      for (const x of s.list) {
        for (let k = 0; k < NK; k++) w[k] = fx0[k] + x.v[k];
        x.h = st.obj === 'roll' ? x.r : scoreOf(calcFinal(w, B0), st.obj, B0);
      }
      s.list.sort((a, b) => b.h - a.h);
    }
  }
  const setIdx = {}; const setKeys = [];
  for (const s of order) for (const x of s.list) if (setIdx[x.d.setKey] === undefined) { setIdx[x.d.setKey] = setKeys.length; setKeys.push(x.d.setKey); }
  const cands = order.map(s => s.list.map(x => ({ v: x.v, r: x.r, s: setIdx[x.d.setKey], id: x.d.idx })));
  const remR = [];
  for (let d = 0; d <= 6; d++) { let t = 0; for (let j = d; j < 6; j++) t += Math.max(0, ...cands[j].map(c => c.r)); remR.push(t); }
  // 남은 칸 최대치 합
  const rem = [];
  for (let d = 0; d <= 6; d++) {
    const r = new Float64Array(NK);
    for (let j = d; j < 6; j++) for (let k = 0; k < NK; k++) { let m = 0; for (const c of cands[j]) if (c.v[k] > m) m = c.v[k]; r[k] += m; }
    rem.push(r);
  }
  const setTwo = setKeys.map(k => setTwoVec(k, ci.attribute));
  // 세트 2개 효과 상한: 스탯마다 가장 큰 3개 세트 효과의 합
  const setOpt = new Float64Array(NK);
  for (let k = 0; k < NK; k++) { const vals = setTwo.map(v => v[k]).sort((a, b) => b - a); setOpt[k] = (vals[0] || 0) + (vals[1] || 0) + (vals[2] || 0); }
  const { B, fixed } = baseFor();
  const [l4, l2] = setLists(st);
  const need4 = l4.map(k => setIdx[k]).filter(i => i !== undefined), need2 = l2.map(k => setIdx[k]).filter(i => i !== undefined);
  if ((l4.length && !need4.length) || (l2.length && !need2.length)) return { err: '고른 세트의 디스크가 후보에 없습니다.' };
  const targets = targetList();
  // 세트 4개 효과: 6칸에 4세트는 하나뿐이라 상한은 스탯마다 가장 큰 효과
  const setFour = setKeys.map(k => set4Fx(k));
  const fourOpt = (() => {
    const m = {}; // 세트마다 같은 스탯 효과를 합한 뒤, (고른) 세트들 중 가장 큰 값
    for (const fx of need4.length ? need4.map(i => setFour[i]) : setFour) { const t = {}; for (const e of fx) t[e.dst] = (t[e.dst] || 0) + e.add; for (const [k, v] of Object.entries(t)) m[k] = Math.max(m[k] || 0, v); }
    return Object.entries(m).map(([dst, add]) => ({ dst, add }));
  })();
  return { job: { cands, rem, remR, setTwo, setOpt, setFour, fourOpt, fixed, B, targets, obj: st.obj, topK: st.topK || 30, need4, need2, mode: 'strict', slotOrder: order.map(s => s.slot) } };
}
function startSearch() {
  if (!charInfo() || S.running) return;
  // 세트를 하나도 고르지 않으면 모든 디스크 조합이라 수 분 걸린다: 찾지 않고 고르게 한다
  const [l4, l2] = setLists();
  if (!l4.length && !l2.length) { toast('디스크 세트(4세트 또는 2세트)를 하나 이상 골라 주세요.'); return; }
  const pj = prepareJob();
  if (pj.err) { toast(pj.err); return; }
  const job = pj.job, targets = job.targets;
  S.running = true; S.results = []; S.selRes = -1; S.cmpSel = []; S.runInfo = '계산 중…';
  S.resKey = resultKey();
  onSearchStart();
  runJob(job, (out) => {
    if (!out.best.length && targets.length && !out.aborted) {
      S.runInfo = '목표를 모두 채우는 조합이 없어, 목표에 가장 가까운 조합을 찾는 중…';
      $('#runInfo').textContent = S.runInfo;
      runJob({ ...job, mode: 'near' }, (out2) => finishSearch(job, out2, true, out.nodes));
    } else finishSearch(job, out, false, 0);
  });
}
// prog: 진행도 표시를 바꿀 때 (세트 비교는 전체 진행도로 바꿔 그린다)
function runJob(job, done, prog) {
  const onMsg = (type, p) => {
    if (type === 'progress') {
      if (prog) prog(p);
      else { const b = $('#prog'); if (b) b.style.width = (p.p * 100).toFixed(1) + '%'; const ri = $('#runInfo'); if (ri) ri.textContent = `탐색 ${fmtBig(p.nodes)} · 찾은 조합 ${p.found}`; }
    }
    if (type === 'done') done(p);
    return S.running;
  };
  // 워커는 한 번 만들어 재사용한다(세트 비교는 탐색을 수백 번 돌려 매번 만들면 느림). 중지하면 버리고 다음에 새로 만든다
  let w = S.idleWorker || null;
  S.idleWorker = null;
  if (!w) try { w = new Worker(URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }))); } catch (e) { w = null; }
  if (w) {
    S.worker = w;
    w.onmessage = (e) => { if (e.data.type === 'done') { S.worker = null; S.idleWorker = w; } onMsg(e.data.type, e.data.p); };
    w.onerror = (e) => { toast('계산 오류: ' + e.message); S.running = false; onSearchDone(); };
    w.postMessage(job);
  } else {
    setTimeout(() => runSearch(job, onMsg), 30); // 워커를 못 쓰면 화면이 잠깐 멈출 수 있음
  }
}
/* ---------- 세트 비교: 4세트 후보마다 (2세트는 자유) 정렬 기준 1위 조합 ---------- */
function slotIdsOf(job, b) { const ids = [null, null, null, null, null, null]; b.ids.forEach((id, i) => { ids[job.slotOrder[i] - 1] = id; }); return ids; }
function runJobP(job, prog) { return new Promise(res => { S.cmpWake = res; runJob(job, (o) => { S.cmpWake = null; res(o); }, prog); }); }
// 세트 비교 진행도 = (끝난 세트 + 지금 세트 진행도) / 전체. 줄어들지 않게 최댓값을 유지한다
function cmpProgress(part) {
  const C = S.bar; if (!C) return;
  C.pv = Math.max(C.pv || 0, (C.done + Math.min(Math.max(part, 0), 1)) / C.total);
  const b = $('#prog'); if (b) b.style.width = (C.pv * 100).toFixed(1) + '%';
  const ri = $('#runInfo'); if (ri) ri.textContent = `${C.label} ${C.done} / ${C.total}`;
}
// 엔진을 잠깐 바꿔 fn 실행 (엔진 비교)
function withEngine(e, fn) { const keep = S.engine; S.engine = e; try { return fn(); } finally { S.engine = keep; } }
// 4세트를 k 로 고정한 최선 조합. 4세트가 들어갈 4칸을 정해(6칸 중 4칸) 그 칸엔 이 세트만, 나머지 2칸은 자유로 찾는다.
// ctx: 엔진 등 상황을 바꿔 작업을 만들 때 감싸는 함수, prog: 0-1 진행도
async function bestForSet4(k, pre, prog, ctx = (fn) => fn(), set2s = []) {
  const sel = { ...setSel([k], set2s.filter(x => x !== k)), topK: 1 };
  const own = pre.filter(s => s.list.some(x => x.d.setKey === k)).map(s => s.slot);
  const picks = [];
  (function rec(i, cur) { if (cur.length === 4) { picks.push(cur.slice()); return; } for (let j = i; j < own.length; j++) { cur.push(own[j]); rec(j + 1, cur); cur.pop(); } })(0, []);
  let best = null;
  for (let pi = 0; pi < picks.length && S.running; pi++) {
    const pj = ctx(() => withSettings(sel, () => prepareJob({ set: k, slots: picks[pi] }, pre)));
    if (pj.err) continue;
    pj.job.need4 = []; // 4칸을 이미 이 세트로 고정함
    if (best) pj.job.floor = best.sc;
    const out = await runJobP(pj.job, (p) => prog((pi + p.p) / picks.length));
    const b = out.best[0];
    if (b && (!best || b.sc > best.sc)) best = { sc: b.sc, ids: slotIdsOf(pj.job, b) };
  }
  if (!best && S.running && targetList().length) { // 목표를 못 채우면 가까운 조합(전체 후보로 한 번)
    const pj = ctx(() => withSettings(sel, prepareJob));
    if (!pj.err) { const out = await runJobP({ ...pj.job, mode: 'near' }, (p) => prog(p.p)); if (out.best[0]) return { ids: slotIdsOf(pj.job, out.best[0]), near: true }; }
  }
  return best && { ids: best.ids, near: false };
}
// 4세트 후보: 세트 조건 없이 후보에 남은 디스크로 4칸 이상 채울 수 있는 세트
function set4Candidates() {
  const slots = withSettings(setSel([], []), buildCandidates);
  const by = {};
  for (const s of slots) for (const x of s.list) (by[x.d.setKey] ||= new Set()).add(s.slot);
  return Object.keys(by).filter(k => by[k].size >= 4);
}
async function compareSets() {
  if (!charInfo() || S.running) return;
  const pre = withSettings(setSel([], []), buildCandidates); // 후보 정리는 한 번만
  const sets = set4Candidates();
  if (!sets.length) { toast('4세트를 맞출 수 있는 세트가 없습니다.'); return; }
  S.running = true;
  S.setCmp = { key: resultKey(), rows: [], total: sets.length, done: 0, t0: Date.now() };
  S.bar = { label: '세트 비교', total: sets.length, done: 0 };
  onSearchStart();
  for (const k of sets) {
    if (!S.running) break;
    const best = await bestForSet4(k, pre, cmpProgress);
    if (best) S.setCmp.rows.push({ set4: k, ids: best.ids, near: best.near });
    S.setCmp.done++; S.bar.done++;
    S.runInfo = `세트 비교 ${S.setCmp.done} / ${S.setCmp.total}`;
    cmpProgress(0);
    renderSetCmp();
  }
  const aborted = !S.running;
  S.running = false;
  S.runInfo = `${aborted ? '중지됨 · ' : ''}세트 비교 ${S.setCmp.done} / ${S.setCmp.total} · ${((Date.now() - S.setCmp.t0) / 1000).toFixed(1)}초`;
  onSearchDone(true);
}
/* ---------- 엔진 비교: 같은 특성 엔진마다 (지금 디스크 그대로 / 디스크 다시 맞춤) ---------- */
function engineCandidates(withVirtual) {
  const ci = charInfo(), { owned, virtual } = engineGroups();
  const best = new Map(); // 같은 엔진 여러 개면 레벨·재련 높은 것 하나
  for (const o of owned) {
    if (G.wengines[o.key].type !== ci.specialty) continue;
    const b = best.get(o.key);
    if (!b || o.level > b.level || (o.level === b.level && (o.phase > b.phase || (o.phase === b.phase && o.mod > b.mod)))) best.set(o.key, o);
  }
  // maxLv: 키우지 않은 보유 엔진은 Lv60·돌파 5로 가정(재련은 보유한 그대로)
  const list = [...best.values()].map(o => UI.engMaxLv && (o.level < 60 || o.mod < 5)
    ? { key: o.key, level: 60, mod: 5, phase: o.phase, virtual: false, assumed: true }
    : { key: o.key, level: o.level, mod: o.mod, phase: o.phase, virtual: false });
  if (withVirtual) for (const o of virtual) if (G.wengines[o.key].type === ci.specialty && G.wengines[o.key].rarity !== 'B') list.push({ key: o.key, level: 60, mod: 5, phase: 1, virtual: true });
  return list;
}
/* ---------- 파티 기여 (지원·방어): 엔진·4세트의 파티 버프가 메인 딜러 피해(배율 100%)를 몇 % 올리는지 ----------
 * 파티 버프 = 원문에 "파티 내 (다른) 모든 캐릭터/아군 유닛/에이전트"가 있는 효과. 발동 조건(특성·속성·착용자 전용 상태)은 착용자(지금 에이전트) 기준,
 * 받는 쪽은 딜러의 지금 장착(디스크·엔진·성장 값·전투 버프)으로 계산한다. 기술 한정·스탯 비례·계단 효과는 넣지 않는다.
 * 같은 버프를 딜러가 이미 받고 있어도(같은 세트 등) 겹치지 않는 게임 규칙은 반영하지 않는다. */
const PARTY_RE = /파티 내 (?:다른 )?모든 (?:캐릭터|아군 유닛|에이전트)/;
function isPartySpec(ci) { return ci?.specialty === 'support' || ci?.specialty === 'defense'; }
function partyOk(x, ci) { return x.on && PARTY_RE.test(x.text) && !x.skill && !x.convs && !x.steps && !x.sharpOnly && !autoDst(x, ci).why; }
function partyItemsEngine(e) {
  const g = e && G.wengines[e.key], ci = charInfo(); if (!g || g.type !== ci.specialty) return [];
  const ph = Math.max(1, Math.min(5, e.phase || 1));
  return (g.fx || []).filter(x => partyOk(x, ci)).map(x => ({ x, val: x.vals[ph - 1] }));
}
function partyItemsSet4(k) { const ci = charInfo(); return (G.discs[k]?.fx4 || []).filter(x => partyOk(x, ci)).map(x => ({ x, val: x.val })); }
// 파티 딜러 후보: 보유 에이전트 중 지원·방어가 아닌 에이전트, 레벨 높은 순
function partyDealers() {
  return Object.keys(S.chars).filter(k => k !== S.charKey && G.chars[k] && !isPartySpec(G.chars[k]))
    .sort((a, b) => (S.chars[b].level || 0) - (S.chars[a].level || 0));
}
function partyDealer() { const st = settings(), l = partyDealers(); return l.includes(st.partyDps) ? st.partyDps : l[0] || ''; }
// 다른 에이전트의 지금 장착 상태로 잠깐 바꿔 fn 실행 (화면은 그리지 않음)
function withAgent(key, fn) {
  const keep = { charKey: S.charKey, _set: S._set, plan: S.plan, equipped: S.equipped, engine: S.engine, g: curGrowth() };
  try {
    S.charKey = key; S._set = null; setGrowth(baseGrowth());
    const eq = [null, null, null, null, null, null];
    for (const d of S.discs) if (d.location === key) eq[+d.slotKey - 1] = d.idx;
    S.equipped = eq; S.plan = eq.slice();
    const st = settings(), w = S.weng.find(x => x.location === key);
    S.engine = st.engine && G.wengines[st.engine.key] && (st.engine.virtual || S.weng.some(x => x.key === st.engine.key)) ? st.engine
      : w ? { key: w.key, level: w.level, mod: w.modification, phase: w.phase } : null;
    return fn();
  } finally {
    S.charKey = keep.charKey; S._set = keep._set; S.plan = keep.plan; S.equipped = keep.equipped; S.engine = keep.engine; setGrowth(keep.g);
  }
}
// items 의 파티 버프를 딜러가 받았을 때 피해 지수 변화 비율 (0.1 = +10%). 딜러가 없으면 null
function partyGain(items, dealer = partyDealer()) {
  if (!dealer) return null;
  if (!items.length) return 0;
  return withAgent(dealer, () => {
    const ci = charInfo(), so = settings().obj;
    const obj = ['dps', 'anom', 'sharp'].includes(so) ? so : ci.specialty === 'anomaly' ? 'anom' : ci.specialty === 'armorer' ? 'sharp' : 'dps';
    const { B, fixed } = baseFor('combat');
    const { v, cnt } = vecOfDiscs(S.plan, fixed), f4 = four(cnt);
    const s0 = scoreOf(calcFinal(v, B, f4), obj, B);
    const add = items.flatMap(({ x, val }) => {
      const dst = x.stat === 'dmg_' ? 'elem_' : ELEM_DMG.has(x.stat) ? (x.stat === ci.attribute + '_dmg_' ? 'elem_' : null) : x.stat;
      return autoFx(x, dst, val, null);
    });
    B.combat = [...add, ...B.combat];
    return s0 > 0 ? scoreOf(calcFinal(v, B, f4), obj, B) / s0 - 1 : 0;
  });
}
function sameEngine(a, b) { return !!a && !!b && a.key === b.key && a.level === b.level && a.mod === b.mod && a.phase === b.phase && !!a.virtual === !!b.virtual && !!a.assumed === !!b.assumed; }
async function compareEngines() {
  if (!charInfo() || S.running) return;
  const st = settings();
  const engs = engineCandidates(UI.engVirtual);
  if (S.engine && !engs.some(e => sameEngine(e, S.engine))) engs.unshift({ ...S.engine });
  // 4세트: 조건에서 고른 세트, 없으면 지금 계획의 4세트
  const cnt = statsOfDiscs(S.plan).cnt;
  const [l4, l2] = setLists(st);
  const set4 = l4[0] || Object.keys(cnt).find(k => cnt[k] >= 4) || '';
  S.running = true;
  S.engCmp = { key: resultKey(), set4, rows: [], total: engs.length, done: 0, t0: Date.now() };
  S.bar = { label: '엔진 비교', total: engs.length, done: 0 };
  onSearchStart();
  for (const e of engs) {
    if (!S.running) break;
    const ctx = (fn) => withEngine(e, fn);
    let best = null;
    if (set4) {
      const pre = ctx(() => withSettings(setSel([], []), buildCandidates));
      best = await bestForSet4(set4, pre, cmpProgress, ctx, l4.length ? l2 : []);
    } else { // 4세트 조건이 없으면 지금 조건 그대로 1위 (느릴 수 있음)
      const pj = ctx(() => withSettings({ topK: 1 }, prepareJob));
      if (!pj.err) { const out = await runJobP(pj.job, (p) => cmpProgress(p.p)); if (out.best[0]) best = { ids: slotIdsOf(pj.job, out.best[0]), near: false }; }
    }
    S.engCmp.rows.push({ e, ids: best?.ids || null, near: !!best?.near });
    S.engCmp.done++; S.bar.done++;
    S.runInfo = `엔진 비교 ${S.engCmp.done} / ${S.engCmp.total}`;
    cmpProgress(0);
    renderEngCmp();
  }
  const aborted = !S.running;
  S.running = false;
  S.runInfo = `${aborted ? '중지됨 · ' : ''}엔진 비교 ${S.engCmp.done} / ${S.engCmp.total} · ${((Date.now() - S.engCmp.t0) / 1000).toFixed(1)}초`;
  onSearchDone('eng');
}
function fmtBig(n) { return n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : n >= 1e4 ? (n / 1e4).toFixed(1) + '만' : String(n); }
function finishSearch(job, out, near, prevNodes) {
  S.running = false;
  const slotOrder = job.slotOrder;
  S.results = out.best.map(b => {
    const ids = [null, null, null, null, null, null];
    b.ids.forEach((id, i) => { ids[slotOrder[i] - 1] = id; });
    return { ids, f: b.f, near };
  });
  S.runInfo = `${out.aborted ? '중지됨 · ' : ''}탐색 ${fmtBig(out.nodes + prevNodes)} · ${(out.ms / 1000).toFixed(1)}초 · ` +
    (near ? `목표를 모두 채우는 조합이 없습니다. 가까운 순 ${S.results.length}개` : `조건을 채우는 상위 ${S.results.length}개`);
  const p = $('#prog'); if (p) p.style.width = '100%';
  const rs = $('#btnRun'); if (rs) rs.disabled = false;
  const sb = $('#btnStop'); if (sb) sb.disabled = true;
  $('#runInfo').textContent = S.runInfo;
  renderResults();
  onSearchDone();
}
function stopSearch() {
  if (!S.running) return;
  S.running = false;
  if (S.cmpWake) { const w = S.cmpWake; S.cmpWake = null; setTimeout(() => w({ best: [], nodes: 0, ms: 0, aborted: true }), 0); }
  if (S.worker) { S.worker.terminate(); S.worker = null; S.runInfo = '중지됨'; }
  const rs = $('#btnRun'); if (rs) rs.disabled = false;
  const sb = $('#btnStop'); if (sb) sb.disabled = true;
  const ri = $('#runInfo'); if (ri) ri.textContent = S.runInfo;
}
function applyResult(i) {
  S.selRes = i; S.plan = S.results[i].ids.slice();
  renderBuild(); renderResults();
}
