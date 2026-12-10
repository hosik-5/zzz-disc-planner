"""계정 상태(에이전트·디스크·엔진)와 ZOD 출력. 필드 번호는 datamine.json을 따른다.
원본: src/data/*.hpp, src/serialization/zod/*"""
import threading
import time

from .proto import as_msg

STAT_MAP = {
    11102: "hp_", 11103: "hp", 12102: "atk_", 12103: "atk", 12202: "impact_",
    13102: "def_", 13103: "def", 20103: "crit_", 21103: "crit_dmg_", 23103: "pen_",
    23203: "pen", 30502: "enerRegen_", 31203: "anomProf", 31402: "anomMas_",
    31503: "physical_dmg_", 31603: "fire_dmg_", 31703: "ice_dmg_",
    31803: "electric_dmg_", 31903: "ether_dmg_", 32303: "wind_dmg_",
}
RARITY_KEY = {3: "B", 4: "A", 5: "S"}
# 디스크 잠금·버림 필드. datamine.json 에 없어 3.4 캡처로 실측했다(5 = 잠금, 12 = 버림, 13 = 새로 얻음).
# 필드 번호는 패치 때 바뀔 수 있다. 바뀌면 로그 sync 의 디스크 필드를 다시 확인한다.
DISC_LOCK_FIELD = 5
DISC_TRASH_FIELD = 12


def zod_key(name: str) -> str:
    """원본 util::strings::toZodKey: ' - 제거, 영숫자 외는 공백, 단어 첫 글자 대문자로 붙임."""
    s = name.replace("'", "").replace("-", "")
    s = "".join(c if (c.isascii() and c.isalnum()) or c.isspace() else " " for c in s)
    return "".join(w[0].upper() + w[1:] for w in s.split())


def _u32(v):
    return v & 0xFFFFFFFF if isinstance(v, int) else 0


class Decoder:
    def __init__(self, dm):
        self.dm = dm

    def _pick(self, fields, spec):
        """spec: {이름: 번호}. 정수 필드만 모은다(마지막 값)."""
        rev = {num: key for key, num in spec.items()}
        out = {}
        for num, _wt, v in fields:
            key = rev.get(num)
            if key is not None and isinstance(v, int):
                out[key] = _u32(v)
        return out

    def agent(self, fields):
        dm = self.dm
        spec = {k: dm["agentInfo"][k] for k in ("id", "level", "promotion", "weaponUid", "mindscape") if k in dm["agentInfo"]}
        a = {"id": 0, "level": 0, "promotion": 0, "weaponUid": 0, "mindscape": 0, "potential": 0, "skills": [], "dressed_equips": []}
        a.update(self._pick(fields, spec))
        # 잠재력: datamine.json 에 없다. 3.4 캡처에서 잠재력이 있는 에이전트에게만 "에이전트 id × 100 + 단계 − 1" 값의 정수 필드가 있었다
        # (370번, 귤복복 139105 = 6단계, 엘렌 119100 = 1단계). 필드 번호는 패치마다 바뀔 수 있어 번호 대신 값 모양으로 찾는다
        if a["id"]:
            for num, wt, v in fields:
                if wt == 0 and isinstance(v, int) and _u32(v) // 100 == a["id"] and _u32(v) % 100 < 6:
                    a["potential"] = _u32(v) % 100 + 1
        for num, wt, v in fields:
            if wt != 2:
                continue
            if num == dm["agentInfo"]["skills"]:
                s = self._pick(as_msg(v), dm["agentSkill"])
                a["skills"].append({"skill_type": s.get("skill_type", 0), "level": s.get("level", 0)})
            elif num == dm["agentInfo"]["dressed_equips"]:
                e = self._pick(as_msg(v), dm["agentEquip"])
                a["dressed_equips"].append({"uid": e.get("uid", 0), "slot": e.get("slot", 0)})
        return a

    def _stat(self, v):
        s = self._pick(as_msg(v), self.dm["discStat"])
        return {"key": s.get("key", 0), "base_value": s.get("base_value", 0), "add_value": s.get("add_value", 0)}

    def disc(self, fields):
        di = self.dm["discInfo"]
        d = {"uid": 0, "id": 0, "level": 0, "mainStat": None, "subStats": [], "lock": False, "trash": False}
        d.update(self._pick(fields, {k: di[k] for k in ("uid", "id", "level")}))
        for num, wt, v in fields:
            if wt == 0 and num == DISC_LOCK_FIELD:
                d["lock"] = v == 1
            elif wt == 0 and num == DISC_TRASH_FIELD:
                d["trash"] = v == 1
        for num, wt, v in fields:
            if wt != 2:
                continue
            if num == di["mainStat"]:
                d["mainStat"] = self._stat(v)
            elif num == di["subStats"]:
                d["subStats"].append(self._stat(v))
        return d

    def weapon(self, fields):
        w = {"id": 0, "uid": 0, "level": 0, "phase": 0, "modification": 0}
        w.update(self._pick(fields, self.dm["weaponInfo"]))
        return w


class Account:
    """로그인 때 전체 목록으로 교체, 로그인 뒤 변경 알림으로 덮어쓴다."""

    def __init__(self):
        self.lock = threading.Lock()
        self.agents = {}   # id -> agent
        self.discs = {}    # uid -> disc
        self.weapons = {}  # uid -> weapon
        self.loaded = set()  # 로그인 전체 목록을 받은 항목
        self.revision = 0
        self.updated_at = None
        self.login_at = None
        self.uid = None  # 게임 계정 UID(로그인 응답). 플래너가 프로필 계정을 가리는 데 쓴다

    def _touch(self):
        self.revision += 1
        self.updated_at = time.time()

    def replace(self, kind, items, key):
        with self.lock:
            setattr(self, kind, {it[key]: it for it in items})
            self.loaded.add(kind)
            self._touch()

    def upsert(self, kind, item, key):
        with self.lock:
            getattr(self, kind)[item[key]] = item
            self._touch()

    def remove(self, kind, keys):
        with self.lock:
            store = getattr(self, kind)
            hit = [k for k in keys if store.pop(k, None) is not None]
            if hit:
                self._touch()
            return hit

    def counts(self):
        return {"agents": len(self.agents), "discs": len(self.discs), "engines": len(self.weapons)}

    # ---- ZOD ----
    def to_zod(self, nanoka, settings=None):
        st = {"minDiscRarity": 3, "minDiscLevel": 0, "minEngineRarity": 3, "minEngineLevel": 0,
              "minAgentRarity": 4, "minAgentLevel": 0}
        if settings:
            st.update(settings)
        chars = nanoka["characters"]
        weps = nanoka["weapons"]
        equip = nanoka["equipment"]
        with self.lock:
            agents = list(self.agents.values())
            discs = list(self.discs.values())
            weapons = list(self.weapons.values())

        def agent_key(a):
            c = chars.get(str(a["id"]))
            return zod_key(c["en"]) if c else f"Unknown{a['id']}"

        engine_loc, disc_loc = {}, {}
        for a in agents:
            k = agent_key(a)
            engine_loc[a["weaponUid"]] = k
            for e in a["dressed_equips"]:
                disc_loc[e["uid"]] = k

        out_chars = []
        for a in agents:
            c = chars.get(str(a["id"]))
            if not c or a["level"] < st["minAgentLevel"] or c["rank"] + 1 < st["minAgentRarity"]:
                continue
            sk = [s["level"] for s in a["skills"]] + [0] * 6
            key = agent_key(a)
            out_chars.append({
                "equippedEngine": "", "key": key, "level": a["level"], "mindscape": a["mindscape"],
                "promotion": max(a["promotion"] - 1, 0), "core": max(sk[4] - 1, 0),
                "dodge": sk[2], "basic": sk[0], "chain": sk[3], "special": sk[1], "assist": sk[5],
                "potential": a.get("potential", 0), "id": key,
            })

        out_discs = []
        for d in discs:
            rarity = d["id"] // 10 % 10 + 1
            if d["level"] < st["minDiscLevel"] or rarity < st["minDiscRarity"] or rarity not in RARITY_KEY:
                continue
            set_name = (equip.get(str(d["id"] // 100 * 100)) or {}).get("en", {}).get("name", "")
            subs = [{"key": STAT_MAP.get(s["key"], ""), "upgrades": s["add_value"]} for s in d["subStats"][:4]]
            subs += [{"key": "", "upgrades": 0}] * (4 - len(subs))
            main = d["mainStat"] or {"key": 0}
            out_discs.append({
                "setKey": zod_key(set_name), "slotKey": str(d["id"] % 10), "level": d["level"],
                "rarity": RARITY_KEY[rarity], "mainStatKey": STAT_MAP.get(main["key"], ""),
                "location": disc_loc.get(d["uid"], ""), "lock": d.get("lock", False), "trash": d.get("trash", False), "substats": subs,
                "id": f"zzz_disc_{d['uid']}",  # ZOD 밖 추가 키: 플래너가 갱신 사이 같은 디스크를 찾는 데 쓴다
            })

        out_engines = []
        for w in weapons:
            info = weps.get(str(w["id"]))
            if not info or w["level"] < st["minEngineLevel"] or info["rank"] + 1 < st["minEngineRarity"]:
                continue
            out_engines.append({
                "key": zod_key(info["en"]), "level": w["level"], "modification": w["modification"],
                "phase": w["phase"], "location": engine_loc.get(w["uid"], ""), "lock": False,
                "id": f"zzz_wengine_{w['uid']}",
            })

        out = {"format": "ZOD", "version": 1, "source": "ZZZ Packet Capture"}
        if self.uid:
            out["uid"] = str(self.uid)  # ZOD 밖 추가 키: 게임 계정 UID
        out.update({"characters": out_chars, "discs": out_discs, "wengines": out_engines})
        return out

