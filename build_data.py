"""젠존제 디스크 플래너용 게임 데이터(gamedata.js)를 만든다.

출처
- 계산용 수치: frzyc/genshin-optimizer 저장소 libs/zzz (ZZZ 옵티마이저, ZOD 키와 같음)
- 누락 항목·한국어 이름: static.nanoka.cc/zzz/<VERSION> (옵티마이저가 쓰는 원본)

사용: py -I -X utf8 build_data.py [--refresh]
  --refresh 를 주면 work/cache 의 내려받은 파일을 무시하고 다시 받는다.
게임 업데이트 뒤 새 캐릭터가 안 보이면 NANOKA_VERSION 을 올리고 --refresh 로 다시 만든다.
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import effects  # noqa: E402

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "work" / "cache"
OUT = ROOT / "gamedata.js"
GO = "https://raw.githubusercontent.com/frzyc/genshin-optimizer/master/libs/zzz"
NANOKA_VERSION = "3.4"
NK = f"https://static.nanoka.cc/zzz/{NANOKA_VERSION}"
REFRESH = "--refresh" in sys.argv

SPECIALTY = {1: "attack", 2: "stun", 3: "anomaly", 4: "support", 5: "defense", 6: "rupture", 7: "armorer"}
ELEMENT = {200: "physical", 201: "fire", 202: "ice", 203: "electric", 204: "wind", 205: "ether"}
RARITY = {4: "S", 3: "A", 2: "B"}
# 원본 스탯 이름 -> 계산 키 (코어 스탯·엔진 보조 스탯)
PROP = {
    "Base ATK": "atk", "Base DEF": "def", "Base HP": "hp",
    "ATK": "atk", "DEF": "def", "HP": "hp",
    "CRIT Rate": "crit_", "CRIT DMG": "crit_dmg_", "Impact": "impact",
    "Anomaly Mastery": "anomMas", "Anomaly Proficiency": "anomProf",
    "PEN Ratio": "pen_", "Energy Regen": "enerRegen", "Base Energy Regen": "enerRegen",
    "Base Impact": "impact", "Base Anomaly Mastery": "anomMas", "Base Anomaly Proficiency": "anomProf",
}
# 옵티마이저 disc2pEffect 에 없는 신규 세트 (nanoka 한국어 2세트 효과로 확인)
EXTRA_2P = {"MonumentOfTheStar": {"def_": 0.16}, "BloodwingNocturne": {"enerRegen_": 0.2}}


def fetch(url, name):
    path = CACHE / name
    if path.exists() and not REFRESH:
        return path.read_text(encoding="utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "zzz-disc-planner-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        text = r.read().decode("utf-8")
    path.write_text(text, encoding="utf-8")
    return text


def fetch_json(url, name):
    return json.loads(fetch(url, name))


def name_to_key(name):
    return re.sub(r"[^A-Za-z0-9]", "", name.title().replace("'S", "s"))


def strip_tags(s):
    return effects.clean(s).strip()  # 용어 태그(절상 피해 등)를 이름으로 바꾼 뒤 태그 제거


def parse_disc_2p():
    """consts/src/disc.ts 의 disc2pEffect 객체를 읽는다."""
    ts = fetch(f"{GO}/consts/src/disc.ts", "go_disc.ts")
    block = ts[ts.index("export const disc2pEffect"):]
    block = block[block.index("= {") + 3: block.index("\n}\n")]
    out = {}
    for m in re.finditer(r"(\w+):\s*\{([^}]*)\}", block):
        stats = {}
        for k, v in re.findall(r"(\w+):\s*([\d.]+)", m.group(2)):
            stats[k] = float(v)
        out[m.group(1)] = stats
    return out


def core_arrays(core_list):
    """[{stat: v}, ... 6개] -> {stat: [0, v1..v6]}"""
    arr = {}
    for i, m in enumerate(core_list):
        for k, v in m.items():
            arr.setdefault(k, [0] * (len(core_list) + 1))
            arr[k][i + 1] = v
    return arr


SKILL_CATS = ["basic", "dodge", "assist", "special", "chain"]
RX_TERM = re.compile(r"\{Skill:(\d+), Prop:(\d+)\}")


def eval_expr(expr, val):
    """'{Skill:1, Prop:1001} + {{Skill:2, Prop:1001}/3}*3' 를 val(id) 로 계산. 숫자·사칙연산·괄호만 허용."""
    body = RX_TERM.sub(lambda m: repr(val(m.group(1))), expr).replace("{", "(").replace("}", ")")
    if not re.fullmatch(r"[\d.\s+\-*/()]+", body):
        raise ValueError(f"계산할 수 없는 식: {expr}")
    return eval(body, {"__builtins__": {}})  # noqa: S307 - 위에서 숫자·연산자만 남긴 것을 확인함


def skill_mults(cid, ko_detail, warn):
    """스킬 종류마다 피해 배율(Prop 1001). 배율(L) = a + g × (L − 1) (단위 %). 옵티마이저 dmgDazeAndAnom 와 같은 식.
    잠재력: 블록의 potential 에 잠재력 id(cid×100 + 단계−1)가 있으면 그 단계부터 새로 생기는 기술(p = 필요 단계),
    [0] 만 있으면 잠재력이 없을 때만 있는 기술(p0). 빈 목록은 항상."""
    out = {}
    for cat in SKILL_CATS:
        blocks = []
        for b in (ko_detail.get("skill") or {}).get(cat, {}).get("description", []):
            pot = [x for x in (b.get("potential") or [])]
            req = min((x % 100) + 1 for x in pot if x) if any(pot) else 0
            only0 = pot == [0]
            hits = []
            for p in b.get("param") or []:
                terms = RX_TERM.findall(p["desc"])
                if not terms or any(pr != "1001" for _, pr in terms):
                    continue
                tbl = p.get("param") or {}
                if any(sid not in tbl for sid, _ in terms):
                    warn.append(f"{cid} {p['name']}: 배율 값 없음")
                    continue
                f = lambda L: eval_expr(p["desc"], lambda sid: tbl[sid]["damage_percentage"] + tbl[sid]["damage_percentage_growth"] * (L - 1))
                a, g = f(1), f(2) - f(1)
                if any(abs(f(L) - (a + g * (L - 1))) > 1e-6 for L in range(1, 17)):
                    warn.append(f"{cid} {p['name']}: 레벨에 선형이 아님")
                    continue
                hits.append([strip_tags(p["name"]), round(a / 100, 4), round(g / 100, 4)])
            if hits:
                blk = {"n": strip_tags(b["name"]), "h": hits}
                if req:
                    blk["p"] = req
                if only0:
                    blk["p0"] = 1
                blocks.append(blk)
        out[cat] = blocks
    return out


RX_NUM = re.compile(r"\d[\d,]*(?:\.\d+)?(?:%|pt|초|회|스택)?")


def passive_nums(ko_detail):
    """코어 패시브(핵심 패시브·추가 능력) 원문에서 코어 단계마다 달라지는 수치. [{name, ctx, v: [7단계 글]}]"""
    levels = effects.passive_levels(ko_detail)
    out = []
    for j, name in enumerate(levels[0]["name"]):
        texts = [strip_tags(x["desc"][j]) if j < len(x["desc"]) else "" for x in levels]
        toks = [list(RX_NUM.finditer(t)) for t in texts]
        if len({len(t) for t in toks}) != 1:
            continue  # 단계마다 문장 구성이 다르면 위치로 맞출 수 없음
        for i in range(len(toks[0])):
            vals = [t[i].group(0) for t in toks]
            if len(set(vals)) == 1:
                continue
            t0, m0 = texts[0], toks[0][i]
            start = max(t0.rfind(".", 0, m0.start()), t0.rfind("\n", 0, m0.start()), t0.rfind(",", 0, m0.start())) + 1
            ctx = t0[start:m0.start()].strip()
            out.append({"name": name, "ctx": ctx[-40:], "v": vals})
    return out


def char_from_nanoka(cid, idx):
    raw = fetch_json(f"{NK}/en/character/{cid}.json", f"nk_char_{cid}.json")
    st = raw["stats"]
    spec = int(next(iter(raw["weapon_type"])))
    elem = int(next(iter(raw["element_type"])))
    promo = [{"hp": v["hp_max"], "atk": v["attack"], "def": v["defence"]}
             for _, v in sorted(raw["level"].items(), key=lambda x: int(x[0]))]
    cores = []
    for _, lv in sorted(raw["extra_level"].items(), key=lambda x: int(x[0])):
        m = {}
        for e in lv["extra"].values():
            key = PROP.get(e["name"])
            if not key:
                raise SystemExit(f"모르는 코어 스탯: {e['name']} ({cid})")
            pct = "%" in e["format"]
            if key in ("hp", "atk", "def") and pct:
                key += "_"
            if key == "enerRegen":
                val = e["value"] / 100
            elif pct:
                val = e["value"] / 10000
            else:
                val = e["value"]
            m[key] = val
        cores.append(m)
    return {
        "rarity": RARITY.get(raw["rarity"], "A"),
        "attribute": ELEMENT.get(elem, "physical"),
        "specialty": SPECIALTY.get(spec, "attack"),
        "stats": {
            "atk_base": st["attack"], "atk_growth": st["attack_growth"] / 10000,
            "def_base": st["defence"], "def_growth": st["defence_growth"] / 10000,
            "hp_base": st["hp_max"], "hp_growth": st["hp_growth"] / 10000,
            "anomMas": st["element_abnormal_power"], "anomProf": st["element_mystery"],
            "impact": st["break_stun"], "enerRegen": st["sp_recover"] / 100,
        },
        "promotionStats": promo,
        "coreStats": cores,
    }


def wengine_from_nanoka(wid):
    raw = fetch_json(f"{NK}/en/weapon/{wid}.json", f"nk_weap_{wid}.json")
    bp, rp = raw["base_property"], raw["rand_property"]
    base_key = PROP[bp["name"]]
    sub_key = PROP[rp["name"]]
    pct = "%" in rp["format"]
    if sub_key in ("hp", "atk", "def") and pct:
        sub_key += "_"
    if sub_key in ("impact", "anomMas", "enerRegen") and pct:
        sub_key += "_"
    sub_val = rp["value"] / 10000 if pct else rp["value"]
    return {
        "rarity": RARITY.get(raw["rarity"], "B"),
        "type": SPECIALTY.get(int(next(iter(raw["weapon_type"]))), "attack"),
        "base_statkey": base_key, "base_statvalue": bp["value"],
        "second_statkey": sub_key, "second_statvalue": sub_val,
    }


# 착용자 전용 상태가 조건인 엔진 효과("착용자가 [에테르 장막]을 발동" 등):
# 일부 에이전트만 가진 용어면 fx["need"] 로 적고, 그 용어가 원문에 있는 에이전트의 d["terms"] 에 넣는다.
# 기술 종류(SKILL_KINDS)·절반 이상 에이전트가 가진 용어와 엔진 자체 버프 이름(어느 에이전트에도 없음)은 조건으로 보지 않는다.
# 모든 에이전트가 가진 기술 종류: 원문에 이름이 적히지 않은 에이전트가 있어도 조건으로 보지 않는다
SKILL_KINDS = {"일반 공격", "대시 공격", "회피 반격", "특수 스킬", "강화 특수 스킬", "콤보 스킬", "궁극기",
               "빠른 지원", "극한 지원", "지원 돌격", "지원 공격", "스킬 파훼", "극한 회피"}


def gate_wearer_terms(chars, weps, kit_text):
    has = lambda txt, t: "[" + t + "]" in txt or "[" + t + "·" in txt
    for w in weps.values():
        for x in w.get("fx", []):
            for t in dict.fromkeys(re.findall(r"\[([^\]]+)\]", x["text"])):
                n = sum(has(txt, t) for txt in kit_text.values())
                if t in SKILL_KINDS or not (0 < n < len(kit_text) / 2):
                    continue
                if re.search(r"착용자(?:가|의) \[" + re.escape(t) + r"\]", x["text"]) or re.match(r"\[" + re.escape(t) + r"\] (?:발동|시전) 시", x["text"]):
                    x["need"] = t
                    for k, d in chars.items():
                        if has(kit_text[k], t):
                            d.setdefault("terms", [])
                            if t not in d["terms"]:
                                d["terms"].append(t)
                    break


def main():
    allstat = fetch_json(f"{GO}/stats/src/allStat_gen.json", "go_allStat_gen.json")
    char_ids = fetch_json(f"{GO}/dm/src/dm/character/characterIdMap.json", "go_charIdMap.json")
    weap_ids = fetch_json(f"{GO}/dm/src/dm/wengine/wengineIdMap.json", "go_wengineIdMap.json")
    disc_ids = fetch_json(f"{GO}/dm/src/dm/disc/discIdMap.json", "go_discIdMap.json")
    two_p = parse_disc_2p()
    two_p.update(EXTRA_2P)

    nk_char = fetch_json(f"{NK}/character.json", "nk_character.json")
    nk_weap = fetch_json(f"{NK}/weapon.json", "nk_weapon.json")
    nk_disc = fetch_json(f"{NK}/equipment.json", "nk_equipment.json")

    chars, added, warn, kit_text = {}, [], [], {}
    for cid, info in nk_char.items():
        key = char_ids.get(cid) or name_to_key(info.get("en") or info.get("code"))
        if key in allstat["char"]:
            c = allstat["char"][key]
            d = {k: c[k] for k in ("rarity", "attribute", "specialty", "stats", "promotionStats", "coreStats")}
        else:
            try:
                d = char_from_nanoka(cid, info)
            except Exception as e:  # 미공개·테스트 캐릭터 등
                print(f"건너뜀 캐릭터 {cid} {info.get('en')}: {e}")
                continue
            added.append(key)
        d["core"] = core_arrays(d.pop("coreStats"))
        d["ko"] = info.get("ko") or info.get("en")
        d["en"] = info.get("en")
        d["id"] = cid
        d["icon"] = info.get("icon", "")  # IconRoleNN (페이지에서 Circle/Select 변형으로 씀)
        ko_detail = fetch_json(f"{NK}/ko/character/{cid}.json", f"nk_char_ko_{cid}.json")
        kit_text[key] = strip_tags(json.dumps(ko_detail, ensure_ascii=False))
        d["camp"] = next(iter((ko_detail.get("camp") or {}).values()), "")  # 추가 능력 파티 조건(같은 진영) 판정용
        d["rules"] = effects.char_rules(key, ko_detail, warn)
        d["auto"] = effects.auto_effects(key, ko_detail, d["rules"], warn)
        d["skills"] = skill_mults(cid, ko_detail, warn)
        d["pnum"] = passive_nums(ko_detail)
        # 잠재력 단계(있는 에이전트만): [{lv, n(단계 이름), t(효과 이름), d(효과 원문)}]
        pdt = ko_detail.get("potential_detail") or {}
        if pdt:
            d["pot"] = [{"lv": x["level"], "n": x.get("level_show_name", ""), "t": strip_tags(x.get("name", "")), "d": strip_tags(x.get("desc", ""))}
                        for x in sorted(pdt.values(), key=lambda x: x["level"])]
        d["pname"] = [strip_tags(x) for x in effects.passive_levels(ko_detail)[0]["name"]]
        # 의식 3·5 의 스킬 레벨 +2 (옵티마이저 entriesForChar 와 같음). 원문에서 확인해 다르면 경고
        for m in ("3", "5"):
            t = strip_tags((ko_detail.get("talent") or {}).get(m, {}).get("desc", ""))
            if t and "+2" not in t.replace(" ", ""):
                warn.append(f"{key}: 의식 {m} 원문에 스킬 레벨 +2 가 보이지 않음")
        chars[key] = d

    weps = {}
    for wid, info in nk_weap.items():
        key = weap_ids.get(wid) or name_to_key(info["en"])
        if key in allstat["wengine"]:
            w = allstat["wengine"][key]
            d = {k: w[k] for k in ("rarity", "type", "base_statkey", "base_statvalue", "second_statkey", "second_statvalue")}
        else:
            try:
                d = wengine_from_nanoka(wid)
            except Exception as e:
                print(f"건너뜀 엔진 {wid} {info.get('en')}: {e}")
                continue
            added.append(key)
        d["ko"] = info.get("ko") or info["en"]
        d["en"] = info["en"]
        d["icon"] = info.get("icon", "")
        d["fx"] = effects.engine_effects(fetch_json(f"{NK}/ko/weapon/{wid}.json", f"nk_weap_ko_{wid}.json"))
        weps[key] = d

    gate_wearer_terms(chars, weps, kit_text)

    discs = {}
    for did, info in nk_disc.items():
        key = disc_ids.get(did) or name_to_key(info["en"]["name"])
        ko = info.get("ko") or info["en"]
        if key not in two_p:
            added.append(key + "(2세트 수치 없음)")
        discs[key] = {
            "ko": ko["name"], "en": info["en"]["name"],
            "icon": Path(info.get("icon", "")).stem,
            "two": two_p.get(key, {}),
            "desc2": strip_tags(ko.get("desc2")), "desc4": strip_tags(ko.get("desc4")),
            "fx4": effects.set4_effects(strip_tags(ko.get("desc4"))),
        }

    data = {"version": NANOKA_VERSION, "chars": chars, "wengines": weps, "discs": discs}
    js = "// build_data.py 로 생성. 직접 고치지 않는다.\nwindow.ZZZ_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    OUT.write_text(js, encoding="utf-8")
    print(f"캐릭터 {len(chars)}, 엔진 {len(weps)}, 디스크 세트 {len(discs)} -> {OUT.name} ({len(js)//1024} KB)")
    print("원본에서 직접 변환한 항목:", ", ".join(added) or "없음")
    nrule = sum(len(c["rules"]) for c in chars.values()); nfx = sum(len(w["fx"]) for w in weps.values())
    print(f"에이전트 원문 자동 효과 {sum(len(c['auto']) for c in chars.values())}개(기본 켜짐 {sum(1 for c in chars.values() for r in c['auto'] if r['on'])}개)")
    print(f"에이전트 고유 효과 {nrule}개, 엔진 고유 효과 {nfx}개")
    for w in warn:
        print("경고:", w)
    # 원문 수치 중 어떤 효과로도 읽히지 않은 것(새 문장 틀). 목록: py -I -X utf8 tests/effects_coverage.py
    miss = [r for r in set(effects.coverage_from_cache(str(CACHE))) if r[0] == "놓친 후보"]
    if miss:
        print(f"경고: 효과로 읽히지 않은 원문 수치 {len(miss)}개 (tests/effects_coverage.py 로 목록 확인)")


if __name__ == "__main__":
    main()
