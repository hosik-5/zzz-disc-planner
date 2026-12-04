"""에이전트 고유 효과(코어 패시브·의식)와 W-엔진 고유 효과를 계산용 규칙으로 만든다.

규칙 한 개 = {id, name, stage, on, cond, note, minMind, fx}
- stage: town(장비창에 보이는 초기 스탯을 바꿈) | combat(전투 진입 뒤에만 붙음)
- on: 기본으로 켤지. 조건 없는 효과는 켜고, 스킬 시전 등 조건부 효과는 끈다.
- cond: 화면에 보일 조건 설명(파티 조건 등). note: 단계 추정 등 주의.
- fx: 코어 단계(0-6)별 효과 목록. 효과 하나는
    {dst, add}                       dst 스탯에 add 를 더한다
    {dst, src, ratio, thr, cap, srcTown, srcMax}
                                     dst += min(cap, ratio × max(0, min(src, srcMax) − thr))
  dst 의 atk_·hp_·def_·impact_·anomMas_·enerRegen_ 는 전투 % 버프, 나머지는 최종 스탯에 바로 더한다.
  srcTown=True 면 src 는 장비창(초기) 값을 읽는다.
- live: True 면 전투 단계에서 src 가 바뀐 만큼 다시 반영한다(관입력처럼 항상 성립하는 관계).

수치는 원문(nanoka 한국어)에서 코어 단계마다 정규식으로 뽑는다. 원문이 바뀌어 정규식이 안 맞으면 빌드가 경고를 낸다.
"""
import re

INF = 1e9


def clean(t):
    return re.sub(r"<[^>]+>", "", t or "")


def f(x):
    return float(x.replace(",", ""))


# (규칙 id, 대상 캐릭터들, 이름, 단계, 기본 켜짐, 조건 설명, 주의, 원문 위치, 정규식, 효과 만들기)
# 원문 위치: 'core' = 코어 패시브(단계별), 'M4' 등 = 의식 4
# 단계(장비창/전투)는 옵티마이저 캐릭터 시트(ownBuff.initial / ownBuff.combat)와 맞춘다:
#   HP → 관입력 = initial(StarlightBilly), 자오·록시 = combat. 주의 칸이 비어 있지 않은 것은 옵티마이저에도 없는 것.
CHAR_RULES = [
    ("crit_from_cd", ["Sunbringer", "Claret"], "치명타 피해 → 치명타 확률", "town", True, "", "",
     "core", r"초기 치명타 피해 1%당 초기 치명타 확률이 ([\d.]+)%",
     lambda m: [dict(dst="crit_", src="crit_dmg_", ratio=f(m[0]))]),
    ("sb_whitenight", ["Sunbringer"], "[백야] 교전 진입 시 치명타 확률", "combat", True, "교전 상태 진입 시", "",
     "core", r"치명타 확률이 ([\d.]+)% 증가하고, 주는 피해가 타깃 방어력",
     lambda m: [dict(dst="crit_", add=f(m[0]) / 100)]),
    ("ben_atk", ["Ben"], "방어력 → 공격력", "town", True, "", "",
     "core", r"초기 방어력의 ([\d.]+)%에 해당",
     lambda m: [dict(dst="atk", src="def", ratio=f(m[0]) / 100)]),
    ("sheer_hp", ["Yidhari", "Yixuan", "Manato", "Banyue", "StarlightBilly"], "HP → 관입력", "town", True, "",
     "",
     "core", r"HP 최대치 1pt당 관입력이 ([\d.]+)pt",
     lambda m: [dict(dst="sheerForce", src="hp", ratio=f(m[0]), live=True)]),
    ("zhao_crit", ["Zhao"], "초기 HP → 치명타 확률", "combat", True, "", "",
     "core", r"초기 HP 최대치 1,000pt당 치명타 확률이 ([\d.]+)%",
     lambda m: [dict(dst="crit_", src="hp", ratio=f(m[0]) / 100 / 1000, srcTown=True)]),
    ("qingyi_atk", ["Qingyi"], "충격력 → 공격력", "combat", True, "파티에 강공 또는 같은 진영", "",
     "core", r"충격력이 (\d+)pt보다 높으면 초과한 충격력 1pt당 자신의 공격력이 (\d+)pt 증가한다. 해당 방식으로 자신의 공격력이 최대 (\d+)pt",
     lambda m: [dict(dst="atk", src="impact", thr=f(m[0]), ratio=f(m[1]), cap=f(m[2]))]),
    ("ngy_ap", ["NangongYu"], "이상 마스터리 증가", "combat", True, "", "단계 미확인(옵티마이저에도 없음, 장비창일 수 있음)",
     "core", r"남궁우의 이상 마스터리가 (\d+)pt 증가",
     lambda m: [dict(dst="anomProf", add=f(m[0]))]),
    ("ngy_impact", ["NangongYu"], "초기 이상 장악력 → 충격력", "combat", True, "", "단계 미확인(옵티마이저에도 없음, 장비창일 수 있음)",
     "core", r"초기 이상 장악력이 (\d+)pt 초과 시, 초과한 초기 이상 장악력 1pt당 자신의 충격력이 ([\d.]+)pt",
     lambda m: [dict(dst="impact", src="anomMas", thr=f(m[0]), ratio=f(m[1]), srcTown=True)]),
    ("promeia_ap", ["Promeia"], "초기 이상 장악력 → 이상 마스터리", "combat", True, "", "단계 미확인(옵티마이저에도 없음, 장비창일 수 있음)",
     "core", r"초기 이상 장악력이 (\d+)pt 초과 시, 초과한 초기 이상 장악력 1pt당 자신의 이상 마스터리가 ([\d.]+)pt",
     lambda m: [dict(dst="anomProf", src="anomMas", thr=f(m[0]), ratio=f(m[1]), srcTown=True)]),
    ("velina_am", ["Velina"], "초기 에너지 회복 → 이상 장악력", "combat", True, "", "단계 미확인(옵티마이저에도 없음, 장비창일 수 있음)",
     "core", r"초기 에너지 자동 회복이 ([\d.]+) 초과 시, 초과한 ([\d.]+)당 .*?이상 장악력이 ([\d.]+)pt 증가한다\(최대 (\d+)pt",
     lambda m: [dict(dst="anomMas", src="enerRegen", thr=f(m[0]), ratio=f(m[2]) / f(m[1]), cap=f(m[3]), srcTown=True)]),
    ("roxy_er", ["Roxy"], "초기 에너지 회복 → 공격력·충격력", "combat", True, "", "",
     "core", r"초기 에너지 자동 회복이 ([\d.]+) 초과 시, 초과한 에너지 자동 회복 ([\d.]+)당, 공격력이 (\d+)pt 증가하며\(최대 증가: (\d+)pt\), 충격력이 ([\d.]+)pt 증가한다\(최대 증가: ([\d.]+)pt",
     lambda m: [dict(dst="atk", src="enerRegen", thr=f(m[0]), ratio=f(m[2]) / f(m[1]), cap=f(m[3]), srcTown=True),
                dict(dst="impact", src="enerRegen", thr=f(m[0]), ratio=f(m[4]) / f(m[1]), cap=f(m[5]), srcTown=True)]),
    ("kafka_am", ["Kafka"], "초기 에너지 회복 → 이상 장악력", "combat", True, "교전 상태 진입 시", "",
     "core", r"초기 에너지 자동 회복이 ([\d.]+)pt를 초과하면, 초과한 ([\d.]+)pt마다 자신의 이상 장악력이 (\d+)pt 증가한다. 최대 증가: (\d+)pt",
     lambda m: [dict(dst="anomMas", src="enerRegen", thr=f(m[0]), ratio=f(m[2]) / f(m[1]), cap=f(m[3]), srcTown=True)]),
    ("dialyn_impact", ["Dialyn"], "초기 치명타 확률 → 충격력", "combat", True, "전장 진입 시", "",
     "core", r"초기 치명타 확률이 (\d+)% 초과 시, 초과한 1%마다 충격력이 (\d+)pt씩 증가한다. 최대 증가: (\d+)pt",
     lambda m: [dict(dst="impact", src="crit_", thr=f(m[0]) / 100, ratio=f(m[1]) * 100, cap=f(m[2]), srcTown=True)]),
    ("severian_atk", ["Severian"], "치명타 확률 → 공격력", "combat", True, "파티에 지원·격파 또는 같은 진영", "",
     "core", r"치명타 확률 1%당 자신의 공격력이 ([\d.]+)pt 증가하며, 최대 치명타 확률 (\d+)%",
     lambda m: [dict(dst="atk", src="crit_", ratio=f(m[0]) * 100, srcMax=f(m[1]) / 100)]),
    ("severian_m4", ["Severian"], "4돌파: 전투 진입 시 공격력", "combat", True, "전투 진입·교체 출전 시", "",
     "M4", r"자신의 공격력이 ([\d.]+)% 증가",
     lambda m: [dict(dst="atk_", add=f(m[0]) / 100)]),
    ("norma_cd", ["Norma"], "초기 치명타 확률 → 치명타 피해", "combat", True, "", "단계 미확인(옵티마이저에도 없음, 장비창일 수 있음)",
     "core", r"초기 치명타 확률이 (\d+)%를 초과한 경우, 초과한 1%당 치명타 피해가 ([\d.]+)% 증가",
     lambda m: [dict(dst="crit_dmg_", src="crit_", thr=f(m[0]) / 100, ratio=f(m[1]), srcTown=True)]),
    ("sigrid_atk", ["Sigrid"], "레벨 비례 공격력", "combat", True, "파티에 지원 또는 격파", "",
     "core", r"시그리드의 공격력이 (\d+)pt 증가하며, 해당 효과는 캐릭터 레벨에 따라 레벨당 (\d+)pt씩, 최대 (\d+)pt",
     lambda m: [dict(dst="atk", add=f(m[0]), perLvl=f(m[1]), cap=f(m[2]))]),
    ("orphie_aim", ["OrphieMagus"], "[정조준] 공격력", "combat", False, "[정조준] 보유 시", "",
     "core", r"공격력이 (\d+)pt 증가하고, .{0,30}초기 에너지 자동 회복이 ([\d.]+)pt 이상일 때, 초과한 초기 에너지 자동 회복 ([\d.]+)pt마다 공격력이 추가로 (\d+)pt 증가한다. 초기 증가 및 추가 증가는 총 (\d+)pt",
     lambda m: [dict(dst="atk", add=f(m[0])),
                dict(dst="atk", src="enerRegen", thr=f(m[1]), ratio=f(m[3]) / f(m[2]), cap=f(m[4]) - f(m[0]), srcTown=True)]),
    ("hugo_echo", ["Hugo"], "[암연의 메아리] 치명타", "combat", False, "[암연의 메아리] 상태", "",
     "core", r"휴고의 치명타 확률이 (\d+)% 증가하고, 치명타 피해가 (\d+)% 증가",
     lambda m: [dict(dst="crit_", add=f(m[0]) / 100), dict(dst="crit_dmg_", add=f(m[1]) / 100)]),
]

# 의식이 기존 규칙의 효과를 N% 로 키우는 것: (새 규칙 id, 원래 규칙 id, 의식, 이름, 정규식(N))
# 새 규칙은 원래 효과 × (N/100 − 1) 을 더한다(옵티마이저 Zhao m6.critIncrease_ 와 같은 곱).
MIND_SCALE = [
    ("zhao_crit_m6", "zhao_crit", 6, "6돌파: 치명타 확률 증가 효과 강화", r"치명타 확률 증가 효과가 기존의 (\d+)%로 증가"),
]

# 엔진 원문 스탯 이름 -> (퍼센트일 때 키, pt일 때 키)
ENG_STAT = [
    ("치명타 확률", "crit_", None), ("치명타 피해", "crit_dmg_", None), ("공격력", "atk_", "atk"), ("방어력", "def_", "def"),
    ("HP 최대치", "hp_", "hp"), ("충격력", "impact_", "impact"), ("이상 장악력", "anomMas_", "anomMas"),
    ("이상 마스터리", None, "anomProf"), ("관통률", "pen_", None), ("에너지 자동 회복", "enerRegen_", None),
    ("관입력", None, "sheerForce"),
    ("절상 피해", "lac_", None), ("예리 피해", "sharp_", None),
    ("물리 피해", "physical_dmg_", None), ("불 속성 피해", "fire_dmg_", None), ("얼음 속성 피해", "ice_dmg_", None),
    ("전기 속성 피해", "electric_dmg_", None), ("에테르 피해", "ether_dmg_", None), ("바람 속성 피해", "wind_dmg_", None),
]
STAT_ALT = "|".join(re.escape(n) for n, _, _ in ENG_STAT)
SUBJ = r"(?:착용자의 |착용자가 주는 |자신의 |파티 내 모든 캐릭터의 )?"
HIT_RX = re.compile(r"(" + STAT_ALT + r")[이가] ([\d.]+)(%|pt) (?:증가|상승)")


def split_sents(t):
    return [s.strip() for s in re.split(r"(?<=다\.)\s*|\n", clean(t)) if s.strip()]


def char_rules(key, ko_detail, warn):
    lv = ko_detail["passive"]["level"]
    core_texts = [" ".join(clean(x) for x in lv[k]["desc"]) for k in sorted(lv, key=lambda k: lv[k]["level"])]
    talents = ko_detail.get("talent") or {}
    out = []
    for rid, chars, name, stage, on, cond, note, where, rx, build in CHAR_RULES:
        if key not in chars:
            continue
        if where == "core":
            texts = core_texts
            min_mind = 0
        else:
            t = talents.get(where[1:], {})
            texts = [clean(t.get("desc", ""))] * len(core_texts)
            min_mind = int(where[1:])
        fx = []
        for t in texts:
            m = re.search(rx, t, re.S)
            fx.append(build(m.groups()) if m else None)
        if not any(fx):
            warn.append(f"{key}:{rid} 원문에서 수치를 찾지 못함")
            continue
        first = next(i for i, x in enumerate(fx) if x)
        if any(x is None for x in fx[first:]):
            warn.append(f"{key}:{rid} 일부 코어 단계에서 수치를 찾지 못함")
        # 낮은 코어 단계에 효과가 없으면(문장 없음) 빈 목록
        fx = [x or [] for x in fx]
        out.append(dict(id=rid, name=name, stage=stage, on=on, cond=cond, note=note, minMind=min_mind, fx=fx))
    for nid, base, mind, name, rx in MIND_SCALE:
        r0 = next((r for r in out if r["id"] == base), None)
        if not r0:
            continue
        m = re.search(rx, clean(talents.get(str(mind), {}).get("desc", "")))
        if not m:
            warn.append(f"{key}:{nid} 의식 {mind} 원문에서 수치를 찾지 못함")
            continue
        k = float(m.group(1)) / 100 - 1
        fx = [[dict(e, **({"ratio": e["ratio"] * k} if "ratio" in e else {"add": e["add"] * k})) for e in lv] for lv in r0["fx"]]
        out.append(dict(r0, id=nid, name=name, minMind=mind, fx=fx))
    return out


def engine_effects(ko_detail):
    """W-엔진 고유 효과에서 착용자 스탯이 오르는 문장을 단계(재련 1-5)별 수치로 뽑는다.
    문장이 바로 스탯으로 시작하면(조건 없음) 기본 켜짐, 앞에 조건이 있으면 조건부(기본 꺼짐)."""
    tal = ko_detail.get("talents") or {}
    phases = [split_sents(tal[str(p)]["desc"]) for p in range(1, 6) if str(p) in tal]
    if len(phases) < 5:
        return []
    return auto_phase(phases, ["착용자"])


def set4_effects(desc4):
    """디스크 세트 4개 효과에서 착용자 스탯이 오르는 문장을 뽑는다(엔진과 같은 규칙, 단계 없음)."""
    sents = split_sents(desc4 or "")
    out = [dict(stat=x["stat"], val=x["vals"][0], on=x["on"], why=x["why"], cond=x["cond"], attr=x["attr"], spec=x["spec"], conv=x["conv"],
                skill=x["skill"], refs=x["refs"], soft=x["soft"], phrase=x["phrase"], convs=x["convs"], lvl=x["lvl"],
                entry=False, text=x["text"]) for x in auto_phase([sents], ["착용자"])]
    # "착용자가 불 속성 예리 피해를 줄 때 적의 방어력 20%를 무시" (별의 비석): 예리 피해의 방어 무시
    for t in sents:
        m = re.search(r"착용자가 (\S+) 속성 예리 피해를 줄 때 적의 방어력 ([\d.]+)%를 무시", t)
        if m and m.group(1) in ELEM_KO:
            out.append(dict(stat="defIgn_", val=float(m.group(2)) / 100, on=True, entry=False, text=t, attr=ELEM_KO[m.group(1)], sharpOnly=True))
        # "착용자의 초기 방어력이 1000/1800pt 이상일 때, 치명타 확률이 8/16% 증가" (가시 돋친 장미): 초기 스탯 계단
        m = re.search(r"초기 (방어력|공격력|HP 최대치)이 ([\d]+)/([\d]+)pt 이상일 때, (" + STAT_ALT + r")[이가] ([\d.]+)/([\d.]+)% 증가", t)
        if m:
            src = {"방어력": "def", "공격력": "atk", "HP 최대치": "hp"}[m.group(1)]
            key = next(p for n, p, _ in ENG_STAT if n == m.group(4))
            if key:
                out.append(dict(stat=key, val=float(m.group(6)) / 100, on=True, entry=False, text=t, src=src,
                                steps=[[float(m.group(2)), float(m.group(5)) / 100], [float(m.group(3)), float(m.group(6)) / 100]]))
    return out


ELEM_KO = {"불": "fire", "얼음": "ice", "전기": "electric", "물리": "physical", "에테르": "ether"}


def phase_effects(phases):
    out = []
    for i, s1 in enumerate(phases[0]):
        if re.search(r"스택|마다|당 |[1-9]명|·", s1):  # 스택·비례·선택형은 제외
            continue
        hits = list(HIT_RX.finditer(s1))
        if not hits:
            continue
        head = s1[:hits[0].start()]
        uncond = re.fullmatch(SUBJ, head) is not None
        # "…하거나 교전 상태에 진입하면" 처럼 교전 진입만으로 켜지는 효과도 기본 켜짐
        entry = not uncond and re.search(r"교전 상태에 진입하면|전투에 진입하면|전장에 진입하면", head) is not None
        for j, h in enumerate(hits):
            name, unit = h.group(1), h.group(3)
            pct_key, pt_key = next((p, q) for n, p, q in ENG_STAT if n == name)
            key = pct_key if unit == "%" else pt_key
            if not key:
                continue
            # 피해 보너스는 특정 스킬 한정이면 뺀다
            if key.endswith("_dmg_") and re.search(r"\]\s*(?:으로|로)\s*주는\s*$|\]\s*(?:으로|로)\s*주는 [^,]*$", s1[:h.start()]):
                continue
            vals, texts = [], []
            for p in range(5):
                s = phases[p][i] if i < len(phases[p]) else ""
                hh = list(HIT_RX.finditer(s))
                if j >= len(hh) or hh[j].group(1) != name:
                    vals = None
                    break
                v = float(hh[j].group(2))
                vals.append(v / 100 if unit == "%" else v)
                texts.append(s)
            if not vals:
                continue
            out.append(dict(stat=key, vals=vals, on=uncond or entry, entry=entry, texts=texts))
    return out


# ---------- 효과 자동 추출(에이전트 핵심 패시브·추가 능력·돌파·잠재력, W-엔진, 세트 4개 공통) ----------
# 피해에 관여하는 문장은 빼지 않고 모두 켜서 계산한다(소유자 지시 2026-12-04).
#  - 스택형: 같은 문장이나 다음 문장의 "최대 중첩: N스택"으로 값 × N (최대 스택 기준)
#  - 비례형(…당·…마다): 원문의 "최대 N%/pt"를 값으로 (최대치 기준). 최대치가 없으면 계산 불가로 목록에만 보인다
#  - 전환형("X의 N%만큼 Y 증가"): 원천 스탯 × 비율 (최대치가 있으면 상한)
#  - 특정 기술 한정·조건부·상태 조건도 켜 둔다(목록에 조건을 적고 끌 수 있음)
#  - 계산에 넣지 않는 것: 다른 캐릭터에게만 주는 버프(자신 제외), 다른 특성 대상 버프, 축적·회복 같은 피해 밖 수치
ELEM_ALL = {"물리": "physical", "불": "fire", "얼음": "ice", "전기": "electric", "에테르": "ether", "바람": "wind"}
SPEC_KO = {"강공": "attack", "격파": "stun", "이상": "anomaly", "지원": "support", "방어": "defense", "명파": "rupture", "단조": "armorer"}
SKILL_ONLY = re.compile(r"(\]|스킬|공격)\s*(?:으로|로|이|가|은|는|의)?\s*(?:타깃의|적의|적에게|타깃에게)?\s*$")
HEAD_SKILL = re.compile(r"(?:으로|로|발동해) 주는|피해의 |\] 효과(?:는|가)|후속 |해당 (?:스킬|공격|피해)|이번 공격|현재 스킬")
OTHER_RX = re.compile(r"다른 캐릭터|착용자 이외|착용자 외|자신 이외|자신을 제외|다른 파티원|다른 에이전트")
STACK_RX = re.compile(r"최대 (?:중첩|보유|누적|중첩 횟수)?[:：]? ?(\d+)\s*(?:스택|회 중첩|중첩)|최대 중첩 횟수[:：]? ?(\d+)")
PER_RX = re.compile(r"[\d.]+(?:pt|%|회)?당|스택당|마다")
COOLDOWN = re.compile(r"[\d.]+초(?:마다| 동안)[^,.]*최대 \d+회[^,.]*|[\d.]+초마다")
CONV_RX = re.compile(r"(초기 )?(" + STAT_ALT + r")(?:의|) ([\d.]+)%만큼 (?:\S+ ){0,3}?(" + STAT_ALT + r")[이가] (?:추가로 )?(?:증가|상승)")
FROM_KEY = {"공격력": "atk", "방어력": "def", "HP 최대치": "hp", "충격력": "impact", "이상 장악력": "anomMas", "이상 마스터리": "anomProf",
            "관통률": "pen_", "치명타 확률": "crit_", "치명타 피해": "crit_dmg_", "에너지 자동 회복": "enerRegen"}


SRC_NAMES = ["에너지 자동 회복", "이상 장악력", "이상 마스터리", "관입력", "치명타 확률", "치명타 피해", "HP 최대치", "공격력", "방어력", "충격력", "관통률"]
SRC_KEY = dict(FROM_KEY, **{"관입력": "sheerForce"})
SRC_ALT = "|".join(re.escape(n) for n in SRC_NAMES)
# 비례: "(초과한|보유한) (초기) 원천 스탯 N(pt|%)당/마다 … 대상[이가] M(%|pt) 증가"
PROP_RX = re.compile(r"(?:초과한 |초과분 |보유한 |자신의 )?(초기 )?(" + SRC_ALT + r")? ?([\d.]+) ?(pt|%)?(?:당|마다),? (?:[^.]{0,40}?)(" + STAT_ALT + r"|주는 피해|방어력을|피해 저항을)(?:[이가])? ?(?:추가로 )?([\d.]+)(%|pt)씩? (?:증가|상승|무시)")


def prop_hits(s, nxt=""):
    out = []
    for m in PROP_RX.finditer(s):
        src_name = m.group(2)
        before = s[:m.start()]
        thr = None
        t = None
        for t in re.finditer(r"(초기 )?(" + SRC_ALT + r")[이가] ([\d.]+) ?(pt|%)?(?:을|를)? ?(?:초과|이상)", before):
            pass
        if t and (not src_name or t.group(2) == src_name):
            src_name = src_name or t.group(2)
            thr = float(t.group(3)) / (100 if t.group(4) == "%" else 1)
        if not src_name:
            continue
        src = SRC_KEY.get(src_name)
        unit = float(m.group(3)) / (100 if m.group(4) == "%" else 1)
        dname, gain, gu = m.group(5), float(m.group(6)), m.group(7)
        if dname == "주는 피해":
            dst = "dmg_"
        elif dname in ("방어력을", "피해 저항을"):
            dst = "defIgnAll_" if dname == "방어력을" else "resIgn_"
        else:
            pk, qk = next((p, q) for n, p, q in ENG_STAT if n == dname)
            dst = pk if gu == "%" else qk
        if not src or not dst or unit <= 0:
            continue
        g = gain / 100 if gu == "%" else gain
        after = s[m.end():]
        cap = (re.search(r"최대 (?:[^.,]{0,12}?)([\d.]+) ?" + re.escape(gu), after) or re.search(r"^\(?최대 (?:[^.,]{0,12}?)([\d.]+) ?" + re.escape(gu), nxt)
               or re.search(r"최대 (?:[^.,]{0,12}?)([\d.]+) ?" + re.escape(gu), before[m.start() - 60 if m.start() > 60 else 0:]))
        capv = (float(cap.group(1)) / (100 if gu == "%" else 1)) if cap else None
        if capv is not None and dst in ("defIgnAll_", "resIgn_"):
            # "방어력을 3% 무시하며, … 추가로 0.52% 무시(최대 12.88%)" → 상한은 고정분을 뺀 추가분
            fl = re.search(r"(?:방어력|저항)을 ([\d.]+)% 무시", before)
            if fl and "추가로" in s[m.start():m.end()]:
                capv = max(0.0, capv - float(fl.group(1)) / 100)
        conv = dict(src=src, srcTown=bool(m.group(1) or (t and t.group(1))), thr=thr, cap=capv)
        pos = m.start(5)
        out.append((f"{src_name} 비례 → {dname}", dst, g / unit, pos, None, conv, (m.start(5), m.end())))
    return out


def scan_char(s, nxt=""):
    """문장 하나에서 (표시 이름, 키, 값, 시작 위치, 속성, 전환 정보) 목록"""
    out = []
    props = prop_hits(s, nxt)
    spans = [x[6] for x in props]
    out += [x[:6] for x in props]
    inside = lambda p: any(a <= p < b for a, b in spans)
    for h in HIT_RX.finditer(s):
        if inside(h.start()):
            continue
        name, unit = h.group(1), h.group(3)
        pct_key, pt_key = next((p, q) for n, p, q in ENG_STAT if n == name)
        key = pct_key if unit == "%" else pt_key
        if key:
            out.append((name, key, float(h.group(2)) / (100 if unit == "%" else 1), h.start(), None, None))
    for m in CONV_RX.finditer(s):
        src = FROM_KEY.get(m.group(2))
        dname = m.group(4)
        pct_key, pt_key = next((p, q) for n, p, q in ENG_STAT if n == dname)
        dst = {"atk_": "atk", "def_": "def", "hp_": "hp", "impact_": "impact", "anomMas_": "anomMas"}.get(pct_key, pt_key or pct_key)
        if src and dst:
            out.append((f"{m.group(2)} → {dname}", dst, float(m.group(3)) / 100, m.start(), None, dict(src=src, srcTown=bool(m.group(1)))))
    for m in re.finditer(r"주는 피해가 ([\d.]+)% (?:증가|상승)", s):
        if inside(m.start()):
            continue
        out.append(("주는 피해", "dmg_", float(m.group(1)) / 100, m.start(), None, None))
    for m in re.finditer(r"방어력을 ([\d.]+)% 무시", s):
        if not inside(m.start()):
          out.append(("방어 무시", "defIgnAll_", float(m.group(1)) / 100, m.start(), None, None))
    for m in re.finditer(r"(?:모든 속성 |(물리|불|얼음|전기|에테르|바람)(?: 속성)? )?(?:피해 )?저항을 ([\d.]+)% 무시", s):
        if not s[:m.start()].endswith("축적 ") and not inside(m.start() + len(m.group(0)) - 8):
            out.append(("속성 저항 무시", "resIgn_", float(m.group(2)) / 100, m.start(), ELEM_ALL.get(m.group(1) or ""), None))
    foe = lambda m: re.search(r"적|타깃", s[:m.start()]) is not None
    for m in re.finditer(r"방어력이 ([\d.]+)% 감소", s):
        if foe(m):
            out.append(("적 방어력 감소", "defIgnAll_", float(m.group(1)) / 100, m.start(), None, None))
    for m in re.finditer(r"(?:모든 속성 |(물리|불|얼음|전기|에테르|바람)(?: 속성)? )?(?:피해 )?저항이 ([\d.]+)% 감소", s):
        if foe(m) and not s[:m.start()].endswith("축적 "):
            out.append(("적 속성 저항 감소", "resIgn_", float(m.group(2)) / 100, m.start(), ELEM_ALL.get(m.group(1) or ""), None))
    for m in re.finditer(r"받는 (?:([^.]{0,30}?) )?피해가 ([\d.]+)% 증가", s):
        mid = m.group(1) or ""
        if foe(m) and "치명" not in mid:
            anom = "이상" in mid or "[" in mid
            out.append(("적이 받는 이상 피해" if anom else "적이 받는 피해", "anomTaken_" if anom else "dmgTaken_", float(m.group(2)) / 100, m.start(), None, None))
    # 속성 이상 치명타(제인 강격·피닉스 작열·아리아 난개 등): "기본 치명타 확률은 N%, 치명타 피해는 M%", "해당 효과의 치명타 확률이 …"
    m = re.search(r"기본 치명타 확률은 ([\d.]+)%[^.]{0,8}?치명타 피해는 ([\d.]+)%", s)
    if m:
        out.append(("속성 이상 기본 치명타 확률", "anomCrit_", float(m.group(1)) / 100, m.start(), None, None))
        out.append(("속성 이상 기본 치명타 피해", "anomCritDmg_", float(m.group(2)) / 100, m.start(2), None, None))
    ac = {"crit_": "anomCrit_", "crit_dmg_": "anomCritDmg_"}
    out = [(n, ac[k], v, p, a, c) if k in ac and re.search(r"(?:해당 효과|이상 피해)의 (?:추가 )?$", s[max(0, p - 12):p]) else (n, k, v, p, a, c)
           for n, k, v, p, a, c in out]
    return sorted(out, key=lambda x: x[3])


def _amount(s, nxt, pos, v, unit_pct, whole=""):
    """스택·비례 판정 → (값, 설명, 계산 불가 사유)"""
    clean_s = COOLDOWN.sub("", s)
    nxt_c = COOLDOWN.sub("", nxt)
    st = STACK_RX.search(clean_s) or (STACK_RX.search(nxt_c) if re.match(r"\(?최대 중첩|\(?최대 \d+스택", nxt_c) else None)
    per = PER_RX.search(clean_s) is not None
    if st and (per or "스택" in clean_s or re.match(r"\(?최대 중첩|\(?최대 \d+스택", nxt_c)):
        n = int(st.group(1) or st.group(2))
        # 스택 상한 문장에 최대 증가량이 직접 적혀 있으면 그 값을 우선
        return v * n, f"최대 {n}스택 기준", ""
    if per:
        unit = "%" if unit_pct else "pt"
        cap = re.search(r"최대 (?:[^.,]{0,20}?)([\d.]+)" + re.escape(unit), clean_s[pos:]) or re.search(r"최대 (?:[^.,]{0,20}?)([\d.]+)" + re.escape(unit), nxt_c)
        if cap:
            c = float(cap.group(1)) / (100 if unit_pct else 1)
            return c, "최대치 기준", ""
        # 같은 설명의 다른 문장에 스택 상한이 하나만 있으면 그것을 쓴다
        ns = {int(m.group(1) or m.group(2)) for m in STACK_RX.finditer(COOLDOWN.sub("", whole))}
        if len(ns) == 1:
            n = ns.pop()
            return v * n, f"최대 {n}스택 기준", ""
        # "…획득할 때마다 [상태] 진입, 피해 N% 증가" 처럼 수량 없이 사건마다 발동하는 것은 누적이 아니라 그 값
        if not re.search(r"[\d.]+\s*(?:pt|%|스택|회|명)?\s*(?:당|[^,.]{0,12}마다)|스택(?:당|마다)", clean_s):
            return v, "", ""
        return v, "", "원문에 최대치가 없어 계산 불가"
    return v, "", ""


def auto_phase(phases, names, force_cond=False):
    """phases: 단계마다 문장 목록(같은 구성). 반환: 효과마다 vals(단계별)·cond·why(계산 불가 사유) 등"""
    out = []
    nm = "|".join(re.escape(n) for n in names)
    subj = r"(?:(?:\S+ )?(?:" + nm + r")(?:의|이|가|는) (?:타깃의 |적의 )?|(?:(?:" + nm + r") )?자신의 |착용자의 |착용자가 (?:주는 )?|파티 내 모든 캐릭터의 )?(?:주는 )?"
    for i, s1 in enumerate(phases[0]):
        if re.search(r"축적|회복|에너지 획득|데시벨", s1) and not scan_char(s1):
            continue
        n1 = phases[0][i + 1] if i + 1 < len(phases[0]) else ""
        hits = scan_char(s1, n1)
        for j, (name, key, _v, pos, attr, conv) in enumerate(hits):
            head = s1[:pos]
            if re.match(r"\(?최대", re.split(r"[,.]\s*", head)[-1] if head else ""):
                continue  # "최대 적의 방어력을 12.88% 무시" 같은 상한 문장
            vals, notes, why, texts, convs = [], set(), "", [], []
            for p in phases:
                s = p[i] if i < len(p) else ""
                nxt = p[i + 1] if i + 1 < len(p) else ""
                hh = scan_char(s, nxt)
                if j >= len(hh) or hh[j][1] != key:
                    vals = None
                    break
                prev = p[i - 1] if i > 0 else ""
                pp = prop_hits(prev) if not hh[j][5] and not PER_RX.search(s) and re.search(r"최대 [\d.]+%", s[hh[j][3]:]) else []
                if pp:  # 앞 문장과 같은 원천 스탯 1단위당 값, 이 문장의 최대치를 상한으로
                    c = re.search(r"최대 ([\d.]+)%", s[hh[j][3]:])
                    src_unit = float(re.search(r"([\d.]+) ?(%|pt)?(?:당|마다)", prev).group(1)) / (100 if pp[0][5]["src"].endswith("_") else 1)
                    v, note, w = hh[j][2] / src_unit, "", ""
                    convs.append(dict(pp[0][5], cap=float(c.group(1)) / 100))
                elif hh[j][0].startswith("속성 이상 기본"):
                    v, note, w = hh[j][2], "", ""  # 기본 치명타 확률·피해는 고정값
                elif hh[j][5]:
                    v, note, w = hh[j][2], "", ""
                    convs.append(hh[j][5])
                else:
                    a0 = s.rfind(",", 0, hh[j][3]) + 1
                    b0 = s.find(",", hh[j][3])
                    seg = s[a0:b0 if b0 > 0 else len(s)]
                    v, note, w = _amount(seg, nxt, hh[j][3] - a0, hh[j][2], "%" in s[hh[j][3]:hh[j][3] + 40] and key.endswith("_"), " ".join(p))
                vals.append(v)
                texts.append(s)
                if note:
                    notes.add(note)
                why = why or w
            if not vals:
                continue
            pieces = [x for x in re.split(r"[,.]\s*", head) if x.strip()]
            clause = pieces[-1] if pieces else ""
            spec = None
            m = re.search(r"\[(" + "|".join(SPEC_KO) + r")\] (외 )?(?:에이전트|캐릭터)", clause or head[-30:])
            if m:
                spec = ("!" if m.group(2) else "") + SPEC_KO[m.group(1)]
            if OTHER_RX.search(clause or head[-25:]):
                why = why or "다른 캐릭터에게만 적용"
            skill = HEAD_SKILL.search(s1[:pos + 3]) is not None or (SKILL_ONLY.search(head) is not None and re.fullmatch(subj, head) is None)
            if key.startswith("anom"):
                skill = False  # 속성 이상 치명타·받는 이상 피해는 속성 이상 피해식에 들어감
            # 기술 한정이면 대상 기술 이름: 효과 바로 앞에 이어진 [기술] 묶음 ("[A], [B] 혹은 [C]로 주는 …")
            # 괄호가 조건일 뿐이면("[화력 진압] 발동 시 스킬로 주는 피해", "[트랩] 효과가 부여된 적에게") 모든 피해에 붙는 효과로 본다
            refs, soft, phrase = [], False, False
            # "…[지원 돌격]의 잔흔 축적 효율이 15% 증가하고, 주는 피해가 20% 증가": 앞 절의 [기술]이 이어지는 주어
            mo = re.search(r"\[([^\]]+)\]의 [^,]*,\s*$", head) if key in ("dmg_",) or key.endswith("_dmg_") else None
            if mo and head.rstrip().endswith(","):
                skill, refs = True, [mo.group(1)]
            elif skill:
                mm = re.search(r"((?:\[[^\]]+\](?:,\s*|\s+혹은\s+|\s+및\s+|과\s+|와\s+)?)+)([^\[\]]{0,30})$", head)
                src_tail = r"^\s*(?:으로|로|이|가|의|을|를)?\s*(?:발동해\s*)?(?:타깃에게\s*)?(?:주는|피해|효과는|효과로 주는|공격이|이 적에게)"
                soft_rx = r"스킬로 주는|스킬 시전으로 주는|현재 스킬|해당 스킬|스킬의|이번 공격|해당 공격"
                if mm and re.match(src_tail, s1[mm.start(2):pos + 8]):  # 효과 문구 앞부분("주는 피해")까지 붙여 판정
                    refs = re.findall(r"\[([^\]]+)\]", mm.group(1))
                elif re.search(soft_rx, s1[:pos + 3]):
                    # "[궁극기] 시전 시 스킬로 주는 피해": 문장 앞의 기술들. 스킬 표에서 못 찾으면(조건 괄호뿐) 모든 피해에 붙는 효과로
                    refs = re.findall(r"\[([^\]]+)\]", s1[:pos])
                    soft = True
                else:
                    # 괄호 없는 "후속 반격으로 주는", "강력한 종결의 일격으로 주는": 타격 이름으로 찾는다
                    m2 = re.search(r"((?:\S+ ){0,2}\S+?)(?:으로|로) 주는", s1[:pos + 3])
                    if m2 and not mm:
                        refs = [m2.group(1)]
                        phrase = True
                    else:
                        skill = False
            uncond = not force_cond and re.fullmatch(subj, s1[:hits[0][3]]) is not None
            cond = []
            if force_cond:
                cond.append("추가 능력(파티 조건)")
            elif not uncond:
                cond.append("조건부")
            if skill:
                cond.append("특정 기술 한정")
            cond += sorted(notes)
            if re.search(r"레벨에 따라 증가", s1[pos:]):
                cond.append("레벨 비례")
            # "해당 효과는 캐릭터 레벨에 따라 증가하여 레벨당 1.2%씩, 최대 80%" → 값 + 레벨당 × (레벨 − 1), 상한
            lv = re.search(r"레벨에 따라 증가[^.]*?레벨당 ([\d.]+)(%|pt)씩?(?:[^.]*?최대 ([\d.]+)(?:%|pt))?", s1[pos:])
            lvl = None
            if lv:
                k = 100 if lv.group(2) == "%" else 1
                lvl = dict(per=float(lv.group(1)) / k, cap=float(lv.group(3)) / k if lv.group(3) else None)
                vals = [hits[j][2]] * len(vals)
                cond = [c for c in cond if c != "최대치 기준"]
            out.append(dict(stat=key, label=name, vals=vals, on=not why, lvl=lvl, skill=skill, refs=refs, soft=soft, phrase=phrase, why=why, cond=" · ".join(cond), attr=attr, spec=spec,
                            conv=conv, convs=convs or None, entry=False, text=s1, texts=texts))
    return out


# 원문에서 다른 이름으로 불리는 에이전트(같은 인물): 주어 판정에 쓴다
ALIASES = {"Sunbringer": ["엘드레다", "린드베른", "드라케나"]}


def auto_effects(key, ko_detail, manual, warn):
    names = [n for n in {ko_detail.get("name", ""), (ko_detail.get("name", "") or "").replace("「", "").replace("」", "")} if n] + ALIASES.get(key, [])
    # 손으로 적은 규칙과 겹침 확인용: 출처('core'·'M4' 등) → 대상 스탯
    man = {}
    for rid, chars, _n, _st, _on, _c, _note, where, _rx, _b in CHAR_RULES:
        if key in chars:
            r = next((x for x in manual if x["id"] == rid), None)
            if r:
                man.setdefault(where, set()).update(e["dst"] for lv in r["fx"] for e in lv)
    for nid, base, mind, *_ in MIND_SCALE:
        if any(x["id"] == nid for x in manual):
            man.setdefault(f"M{mind}", set()).add("crit_")
    rules = []

    def add(rid, where, name_txt, vals_by, on, cond, x, **kw):
        if x["stat"] in man.get(where, set()):
            return
        rules.append(dict(id=rid, name=name_txt, stage="combat", on=on, cond=cond, why=x["why"], note="", auto=True, stat=x["stat"], attr=x["attr"],
                          spec=x["spec"], convs=x["convs"], lvl=x["lvl"], skill=x["skill"], refs=x["refs"], soft=x["soft"], phrase=x["phrase"], text=x["text"], **vals_by, **kw))

    lv = ko_detail["passive"]["level"]
    levels = [lv[k] for k in sorted(lv, key=lambda k: lv[k]["level"])]
    for j, pname in enumerate(levels[0]["name"]):
        phases = [split_sents(x["desc"][j] if j < len(x["desc"]) else "") for x in levels]
        add_ab = j >= 1
        for n, x in enumerate(auto_phase(phases, names, force_cond=add_ab)):
            add(f"a_core{j}_{n}", "core", x["text"], {"core": x["vals"]}, x["on"], x["cond"],
                x, src=strip_name(pname))
    for m, t in sorted((ko_detail.get("talent") or {}).items(), key=lambda kv: int(kv[0])):
        sents = split_sents(t.get("desc", ""))
        for n, x in enumerate(auto_phase([sents], names, force_cond=False)):
            add(f"a_m{m}_{n}", f"M{m}", x["text"], {"core": x["vals"] * 7}, x["on"], x["cond"], x, src=f"{m}돌파", minMind=int(m))
    pdt = ko_detail.get("potential_detail") or {}
    pl = sorted(pdt.values(), key=lambda x: x["level"])
    withd = [x for x in pl if strip_name(x.get("desc", ""))]
    if withd:
        first = withd[0]["level"]
        phases = [split_sents(x["desc"]) for x in withd]
        for n, x in enumerate(auto_phase(phases, names, force_cond=False)):
            pv = [0.0] * (first) + x["vals"]  # 잠재력 단계 0..6 → 값 (효과 없는 단계는 0)
            add(f"a_pot_{n}", "pot", x["text"], {"pot": pv}, x["on"], x["cond"], x, src="잠재력", minPot=first)
    return rules


def cond_of(x):
    return ("발동형(지속 시간 있음)" if x.get("dur") else "발동형") if x.get("always") else "" if x["on"] else "조건부"


def strip_name(t):
    return re.sub(r"<[^>]+>", "", t or "").strip()
