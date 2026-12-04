"""이잘키 세팅 시트(구글 시트, 공개)를 내려받아 izalki.js 로 만든다.

시트: 세팅 / 응애 / 악귀 세 탭. 에이전트 한 명이 4행 블록이고 이름은 블록 마지막 행 A열에 있다.
CSV 내보내기를 쓰는 이유: xlsx 는 "1, 2" 같은 글을 날짜로 바꿔 버린다(CSV 는 화면 표시 그대로).

사용: py -I -X utf8 build_izalki.py [--refresh]
  --refresh 를 주면 work/cache 의 CSV 를 무시하고 다시 받는다(시트가 갱신됐을 때).
출력 끝에 게임 데이터와 이어지지 않은 이름(에이전트·엔진·세트)을 보여 준다. 새 줄임말이면 ALIAS_* 에 추가한다.
"""
import csv
import datetime
import difflib
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "work" / "cache"
OUT = ROOT / "izalki.js"
SHEET_ID = "1C3ZpKCTQJXFwUBgZKZRdLOvGqDGlVijb"
SHEET_URL = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/htmlview"
REFRESH = "--refresh" in sys.argv

# 탭: (이름, gid, 블록 시작 판정 열, 열 배치)
# 열 배치 값은 0부터 센 열 번호. 없는 항목은 넣지 않는다.
TABS = [
    ("세팅", "2007866856", 2, dict(spec=2, skills=3, pos=4, eng=5, set4=6, set2=7, m4=8, m5=9, m6=10, subs=11, mind=12, stat=13, crit=14, note=15)),
    ("응애", "1582322697", 2, dict(spec=2, skills=3, eng=4, set4=5, set2=6, m4=7, m5=8, m6=9, subs=10, stat=11, stat2=12, crit=13, note=14)),
    ("악귀", "1506691160", 1, dict(set4=1, set2=2, stat=3, crit=4, note=5)),
]

# 시트 이름 → 게임 데이터 키 (한국어 이름이 다른 것)
ALIAS_CHAR = {"S.빌리": "StarlightBilly", "오피": "OrphieMagus", "선브링어": "Sunbringer"}
# 세트 줄임말 → 정식 이름 일부
ALIAS_SET = {
    "고요별": "고요 속의 별", "카재": "카오스 재즈", "블루스": "자유의 블루스", "호르몬": "호르몬 펑크",
    "딱따": "딱따구리 일렉트로", "복어": "복어 일렉트로", "스윙": "스윙 재즈", "달빛": "달빛 기사의 칭송",
    "달빛 기사": "달빛 기사의 칭송", "나뭇가지": "나뭇가지 검의 노래", "산림": "산림의 왕", "고요": "고요 속의 별",
    "운규": "운규 이야기", "산왕": "산림의 왕", "야상곡": "붉은 날개의 야상곡", "파에톤": "파에톤의 노래", "여명": "여명의 꽃", "송곳니": "송곳니 메탈",
    "고요의 별": "고요 속의 별", "쇼크스타 디스크": "쇼크스타 디스코", "카메": "카오스 메탈",
}
ROMAN = {"VI": "Ⅵ", "IV": "Ⅳ", "V": "Ⅴ", "III": "Ⅲ", "II": "Ⅱ", "I": "Ⅰ"}
MAIN = {
    "치명타 확률": "crit_", "치명타 피해": "crit_dmg_", "공격력": "atk_", "체력": "hp_", "HP": "hp_", "방어력": "def_",
    "이상 마스터리": "anomProf", "관통률": "pen_", "에너지 회복": "enerRegen_", "이상 장악력": "anomMas_", "충격력": "impact_",
    "에너지 충전": "enerRegen_",
}
ELEM_MAIN = {"물리": "physical_dmg_", "불": "fire_dmg_", "얼음": "ice_dmg_", "전기": "electric_dmg_", "에테르": "ether_dmg_", "바람": "wind_dmg_"}
SUB = {
    "치확": "crit_", "치명타 확률": "crit_", "치피": "crit_dmg_", "치명타 피해": "crit_dmg_", "공격력%": "atk_", "공격력 %": "atk_",
    "공격력": "atk", "체력%": "hp_", "체력": "hp", "방어력%": "def_", "방어력": "def", "이상 마스터리": "anomProf", "이상마": "anomProf",
    "관통수치": "pen", "관통 수치": "pen",
}
# 목표 스탯 줄의 앞말 → 스탯 키
STAT = {"공": "atk", "공격력": "atk", "체력": "hp", "HP": "hp", "방어력": "def", "방": "def", "이상마": "anomProf", "이상 마스터리": "anomProf",
        "관입력": "sheerForce", "충격력": "impact", "치확": "crit_", "이상 장악력": "anomMas", "장악력": "anomMas", "에회": "enerRegen"}


def fetch_csv(gid):
    path = CACHE / f"izalki_{gid}.csv"
    if path.exists() and not REFRESH:
        return path.read_bytes().decode("utf-8"), datetime.date.fromtimestamp(path.stat().st_mtime).isoformat()
    url = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={gid}"
    req = urllib.request.Request(url, headers={"User-Agent": "zzz-disc-planner-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)  # 바이트 그대로(텍스트 모드로 쓰면 셀 안 줄바꿈이 \r\r\n 으로 바뀌어 행이 갈라진다)
    return raw.decode("utf-8"), datetime.date.today().isoformat()


def norm(s):
    return re.sub(r"[\s「」\.·&]", "", s or "")


def lines(s):
    return [x.strip() for x in (s or "").split("\n") if x.strip()]


class Matcher:
    """이름 대조: 정확히 → 줄임말 표 → 유일한 앞부분·포함 → (fuzzy=True 일 때) 한두 글자 오타"""
    def __init__(self, items, alias=None, fuzzy=False):
        self.items = items  # key -> 한국어 이름
        self.by = {norm(v): k for k, v in items.items()}
        self.alias = {norm(a): norm(b) for a, b in (alias or {}).items()}
        self.fuzzy = fuzzy
        self.guessed = []

    def __call__(self, name):
        name = re.sub(r"\b(VI|IV|V|III|II|I)형", lambda m: ROMAN[m.group(1)] + "형", name or "")
        n = norm(name)
        if not n:
            return None
        n = self.alias.get(n, n)
        if n in self.by:
            return self.by[n]
        hit = [k for nn, k in self.by.items() if nn.startswith(n) or n in nn]
        if len(hit) == 1:
            return hit[0]
        if self.fuzzy and len(n) >= 5:
            close = difflib.get_close_matches(n, list(self.by), n=2, cutoff=0.8)
            if len(close) == 1:
                self.guessed.append(f"{name} -> {self.items[self.by[close[0]]]}")
                return self.by[close[0]]
        return None


def paren(s):
    """'붉은 날개의 야상곡 (w/ 단조)' -> ('붉은 날개의 야상곡', 'w/ 단조')"""
    m = re.match(r"^(.*?)\s*\(([^)]*)\)\s*$", s)
    return (m.group(1).strip(), m.group(2).strip()) if m else (s.strip(), "")


# 조건 해석에 쓰는 지금 항목의 문맥(엔진 목록·4세트 목록·대조기). main() 이 항목마다 채운다.
CTX = {}
MAIN_ABBR = {"공퍼": "atk_", "치피": "crit_dmg_", "치확": "crit_", "관통": "pen_", "체퍼": "hp_", "방퍼": "def_"}
MAIN_ONE = {"치": ["crit_", "crit_dmg_"], "관": ["pen_"], "공": ["atk_"], "체": ["hp_"], "방": ["def_"], "이": ["anomProf", "anomMas_"]}
ENG_STAT_ABBR = {"치확": "crit_", "공퍼": "atk_", "이상마 주옵": "anomProf", "이상마": "anomProf", "치피": "crit_dmg_"}


def cond_part(t):
    """조건 한 조각. 판정할 수 없으면 kind='text'(화면에 보여 주기만 하고 자동으로 고르지 않음)."""
    m = re.fullmatch(r"(\d)번 주옵\s*(\S+)|(\d)번\s*(\S+)", t)
    if m:
        slot, ab = int(m.group(1) or m.group(3)), m.group(2) or m.group(4)
        k = MAIN_ABBR.get(ab) or (ELEM_MAIN.get(ab[:-1]) if ab.endswith("피") else None)
        if k:
            return dict(kind="main", slot=slot, key=k)
    m = re.fullmatch(r"(?:456\s*)?([치관공체방이])([치관공체방이])([치관공체방이])", t)
    if m:  # '456 치관공'·'치관공' = 4·5·6번 주 스탯 (치 = 치명타 확률·피해 중 하나)
        return dict(kind="all", parts=[dict(kind="main", slot=4 + i, keys=MAIN_ONE[ch]) for i, ch in enumerate(m.groups())])
    if re.fullmatch(r"비전엔( 기준)?", t):
        return dict(kind="sig", on=False)
    if re.fullmatch(r"(전엔|전용 엔진)( 기준)?", t):
        return dict(kind="sig", on=True)
    m = re.fullmatch(r"(\d)돌(?:파)?( 이상| 이하)?", t)
    if m:
        return dict(kind="mind", min=int(m.group(1))) if m.group(2) != " 이하" else dict(kind="mind", max=int(m.group(1)))
    if t == "명전":
        return dict(kind="mind", min=6)
    m = re.fullmatch(r"(.+?) (?:주옵 )?엔진", t)
    if m and m.group(1) in ENG_STAT_ABBR:  # 치확 엔진: 보조 스탯이 치명타 확률인 엔진
        return dict(kind="engStat", key=ENG_STAT_ABBR[m.group(1)])
    name = re.sub(r"\s*엔진$", "", t)
    for e in CTX.get("eng", []):  # 이 항목 엔진 목록의 [태그] 나 이름 앞부분 (휴고 엔진, 유황석, 쌍둥이 엔진)
        if e["key"] and name and (e["tag"] == name or e["tag"].startswith(name + " ") or norm(e["name"]).startswith(norm(name))):
            return dict(kind="eng", key=e["key"])
    m = re.fullmatch(r"(\d)?\s*(.+?)\s*(\d)?(?:셋)?\s*(?:착용(?: 시만?)?)?", t)
    if m:
        k = CTX["m_set"](m.group(2)) if CTX.get("m_set") else None
        if k:
            n = int(m.group(1) or m.group(3) or 0)
            if not n:  # 개수가 없으면 이 항목의 4세트 후보면 4, 아니면 2
                n = 4 if any(a["key"] == k for x in CTX.get("set4", []) for a in x["alts"]) else 2
            return dict(kind="set", key=k, n=n)
    k = CTX["m_eng"](name) if CTX.get("m_eng") and len(norm(name)) >= 3 else None
    if k:
        return dict(kind="eng", key=k)
    return dict(kind="text")


def cond_of(text):
    """괄호 안 조건 글 -> 계산용 조건. '+'·',' 로 이어진 것은 모두 만족해야 한다."""
    t = text.strip()
    if not t:
        return None
    if "/" in t and not re.search(r"\d번", t):  # '2블루스/카재' 같은 둘 중 하나는 세트 하나씩 시도
        head = re.match(r"^(\d)?", t).group(1) or ""
        alts = [cond_part((head if i else "") + x.strip()) for i, x in enumerate(t.split("/"))]
        if all(a["kind"] == "set" for a in alts):
            return dict(kind="any", parts=alts, text=t)
    parts = [cond_part(x.strip()) for x in re.split(r"\s*[+,]\s*", t) if x.strip()]
    if len(parts) == 1:
        return dict(parts[0], text=t)
    if all(x["kind"] in ("sig", "eng", "engStat") for x in parts):  # '전엔, 마나토 엔진' = 엔진 둘 중 하나
        return dict(kind="any", parts=parts, text=t)
    flat = [q for x in parts for q in (x["parts"] if x["kind"] == "all" else [x])]
    return dict(kind="all", parts=flat, text=t)


def parse_stat(cell):
    """'공 2600\n공 3100\n(5번 주옵 공퍼)\n이상마 360' -> [{k, min, max, cond, text}]
    괄호 줄은 바로 위 줄의 조건이다. 스탯이 아닌 줄이 조건으로 읽히면('장미 2셋', '복어 or 불지옥') 바로 아래 스탯 줄의 조건이다."""
    out = []
    pending = None
    for ln in lines(cell):
        if ln.startswith("(") and ln.endswith(")") and out:
            out[-1]["cond"] = cond_of(ln[1:-1])
            out[-1]["text"] += " " + ln
            continue
        body, c = paren(ln)
        m = re.match(r"^([가-힣A-Z ]+?)\s*([\d,.]+)\s*(?:[~\-]\s*([\d,.]+))?\s*(\+|이상)?\s*$", body)
        if not m or m.group(1).strip() not in STAT:
            out.append(dict(k=None, text=ln))
            pc = cond_of(ln.replace(" or ", "/"))
            pending = pc if pc and pc["kind"] != "text" else None
            if pending:
                out[-1]["asCond"] = True  # 아래 줄의 조건으로 쓰임(메모 아님)
            continue
        k = STAT[m.group(1).strip()]
        v = float(m.group(2).replace(",", ""))
        hi = float(m.group(3).replace(",", "")) if m.group(3) else None
        if k == "crit_":
            v, hi = v / 100, (hi / 100 if hi else None)
        cond = cond_of(c) or pending
        out.append(dict(k=k, min=v, max=hi, cond=cond, text=(pending["text"] + " → " + ln) if pending and not c else ln))
        pending = None
    return out


def parse_crit(cell):
    """'80 / 160' 또는 '45 / 180\n(전엔)\n45 / 160\n(비전엔)' 또는 '치확 76\n(전엔 기준)' -> [{cr, cd, cond, text}]"""
    out = []
    for ln in lines(cell):
        if ln.startswith("(") and ln.endswith(")") and out:
            out[-1]["cond"] = cond_of(ln[1:-1])
            out[-1]["text"] += " " + ln
            continue
        body, c = paren(ln)
        m = re.match(r"^([\d.]+)\s*/\s*([\d.]+)\s*$", body)
        if m:
            out.append(dict(cr=float(m.group(1)) / 100, cd=float(m.group(2)) / 100, cond=cond_of(c), text=ln))
            continue
        m = re.match(r"^(?:치확)?\s*([\d.]+)\s*$", body)
        if m:
            out.append(dict(cr=float(m.group(1)) / 100, cd=None, cond=cond_of(c), text=ln))
            continue
        out.append(dict(cr=None, cd=None, text=ln))
    return out


def note_lines(cell):
    """괄호만 있는 줄은 바로 위 줄의 메모로 붙인다 -> [(본문, 메모)]"""
    out = []
    for ln in lines(cell):
        if ln.startswith("(") and ln.endswith(")") and out:
            out[-1] = (out[-1][0], (out[-1][1] + " " if out[-1][1] else "") + ln[1:-1])
            continue
        body, note = paren(ln)
        out.append((body, note))
    return out


def parse_mains(cell, slot):
    out = []
    for body, note in note_lines(cell):
        k = MAIN.get(body)
        if not k and body.endswith(" 피해"):
            k = ELEM_MAIN.get(body[:-3])
        out.append(dict(text=body, note=note, key=k))
    return out


def parse_subs(cell):
    """'치확, 치피
공격력%(후순위)' -> [{text, key, low}]. 후순위는 low"""
    out = []
    for body, note in note_lines(cell):
        for tok in re.split(r"\s*,\s*", body):
            tok, n2 = paren(tok)
            if tok:
                out.append(dict(text=tok, key=SUB.get(tok), low="후순위" in (note + n2), note=(note + " " + n2).strip()))
    return out


def parse_sets(cell, match):
    """줄마다 하나. '/' 는 둘 중 하나, 괄호는 메모"""
    out = []
    for ln in lines(cell):
        if ln.startswith("(") and ln.endswith(")") and out:
            out[-1]["note"] = ln[1:-1]
            continue
        body, note = paren(ln)
        alts = [a.strip() for a in body.split("/") if a.strip()]
        out.append(dict(text=ln, note=note, alts=[dict(text=a, key=match(a)) for a in alts]))
    return out


def parse_engines(cell, match):
    out = []
    for body, note in note_lines(cell):
        m = re.match(r"^(.*?)\s*(?:\[([^\]]*)\])?\s*$", body)
        name, tag = m.group(1).strip(), (m.group(2) or "").strip()
        out.append(dict(text=body, name=name, tag=tag, note=note, key=match(name), sig=tag == "전엔"))
    return out


def main():
    g = json.loads((ROOT / "gamedata.js").read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
    m_char = Matcher({k: v["ko"] for k, v in g["chars"].items()})
    m_char.by.update({norm(a): k for a, k in ALIAS_CHAR.items()})
    m_set = Matcher({k: v["ko"] for k, v in g["discs"].items()}, ALIAS_SET)
    m_eng = Matcher({k: v["ko"] for k, v in g["wengines"].items()}, fuzzy=True)
    data = {"url": SHEET_URL, "tabs": {}}
    miss = {"char": set(), "set": set(), "eng": set(), "main": set(), "sub": set(), "stat": set()}
    for tab, gid, startcol, cols in TABS:
        text, fetched = fetch_csv(gid)
        rows = list(csv.reader(io.StringIO(text)))
        title = next((c for r in rows[:3] for c in r if c.strip()), "")
        notes = next((c for r in rows[2:4] for c in r if c.strip() and c.strip() != title and "\n" in c), "")
        width = max(len(r) for r in rows)
        rows = [r + [""] * (width - len(r)) for r in rows]
        head = next(i for i, r in enumerate(rows) if r[0].strip() == "캐릭명")
        chars = {}
        for i in range(head + 2, len(rows)):
            r = rows[i]
            if not r[startcol].strip() or (i > 0 and rows[i - 1][startcol].strip()):
                continue
            nm = next((rows[j][0].strip() for j in range(i, min(i + 5, len(rows))) if rows[j][0].strip()), "")
            key = m_char(nm)
            if not key:
                miss["char"].add(f"{tab}:{nm}")
                continue
            col = lambda k: r[cols[k]].strip() if k in cols else ""
            e = dict(name=nm, row=i + 1)
            CTX.clear()
            CTX.update(m_set=m_set, m_eng=m_eng)
            if "skills" in cols:
                sk = [int(x) for x in re.findall(r"\d+", col("skills"))]
                e["skills"] = sk if len(sk) == 5 else None
                e["skillsText"] = col("skills")
            for k in ("spec", "pos", "note", "mind"):
                if col(k):
                    e[k] = col(k)
            if "eng" in cols:
                e["eng"] = parse_engines(col("eng"), m_eng)
            e["set4"] = parse_sets(col("set4"), m_set)
            CTX.update(eng=e.get("eng", []), set4=e["set4"])
            e["set2"] = parse_sets(col("set2"), m_set)
            if "m4" in cols:
                e["mains"] = {s: parse_mains(col(f"m{s}"), s) for s in (4, 5, 6)}
            if "subs" in cols:
                e["subs"] = parse_subs(col("subs"))
            st = parse_stat(col("stat")) + (parse_stat(col("stat2")) if "stat2" in cols else [])
            e["stats"] = st
            e["crit"] = parse_crit(col("crit"))
            chars[key] = e
            # 대조 실패 기록
            for x in e.get("eng", []):
                if not x["key"]:
                    miss["eng"].add(x["name"])
            for x in e["set4"] + e["set2"]:
                for a in x["alts"]:
                    if not a["key"]:
                        miss["set"].add(a["text"])
            for s in e.get("mains", {}).values():
                for x in s:
                    if not x["key"]:
                        miss["main"].add(x["text"])
            for x in e.get("subs", []):
                if not x["key"]:
                    miss["sub"].add(x["text"])
            for x in st:
                if not x.get("k") and not x.get("asCond"):
                    miss["stat"].add(x["text"])
        data["tabs"][tab] = dict(title=title, notes=notes, fetched=fetched, chars=chars)
        print(f"{tab}: {title} · 에이전트 {len(chars)}명 · 받은 날 {fetched}")
    js = "// build_izalki.py 로 생성. 직접 고치지 않는다.\nwindow.IZALKI = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    OUT.write_text(js, encoding="utf-8")
    print(f"-> {OUT.name} ({len(js) // 1024} KB)")
    for x in m_eng.guessed:
        print("오타로 보고 이음(확인):", x)
    for k, v in miss.items():
        if v:
            print(f"이어지지 않음({k}): {', '.join(sorted(v))}")


if __name__ == "__main__":
    main()
