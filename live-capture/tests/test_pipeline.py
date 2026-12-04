"""가짜 로그인 세션으로 처리 흐름 전체 검증(실제 형식으로 암호화·조각냄).
로그인 응답 → 세션 키 도출 → 전체 목록 → 변경 알림 → 재로그인 교체 → ZOD.
자료(assets/)가 받아져 있어야 한다. 실행: py -I -X utf8 tests/test_pipeline.py"""
import base64
import json
import os
import struct
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE))
from zlc import crypto  # noqa: E402
from zlc.account import Account  # noqa: E402
from zlc.kcp import HEADER  # noqa: E402
from zlc.session import Processor  # noqa: E402

dm = json.loads((BASE / "assets/datamine.json").read_text(encoding="utf-8"))
nap = json.loads((BASE / "assets/nap.json").read_text(encoding="utf-8"))
nanoka = json.loads((BASE / "assets/nanokaData.json").read_text(encoding="utf-8"))
logs = []
acc = Account()
proc = Processor(dm, nap, acc, logs.append, utc_offset=32400)
sc = proc.schema


def varint(v):
    out = bytearray()
    while True:
        b = v & 0x7F
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def enc(type_name, items):
    """items: [(번호, int|bytes)]. 정의의 xor_value를 거꾸로 적용해 게임처럼 만든다."""
    fm = sc.fields.get(type_name, {})
    out = bytearray()
    for num, v in items:
        if isinstance(v, int):
            d = fm.get(num)
            if d and d.get("xor_value") is not None:
                v ^= d["xor_value"]
            out += varint(num << 3) + varint(v)
        else:
            out += varint(num << 3 | 2) + varint(len(v)) + v
    return bytes(out)


def ftype(t, num):
    return sc.field_type(t, num)


# ---- 메시지 내용 ----
A, E, W = proc.t_avatar, proc.t_equip, proc.t_weapon
ai, sk, eq = dm["agentInfo"], dm["agentSkill"], dm["agentEquip"]
skill_t, equip_slot_t = ftype(A, ai["skills"]), ftype(A, ai["dressed_equips"])


def agent(aid, level, weapon_uid, discs):
    skills = [enc(skill_t, [(sk["skill_type"], i), (sk["level"], 10 + i)]) for i in range(6)]
    dressed = [enc(equip_slot_t, [(eq["uid"], u), (eq["slot"], s)]) for s, u in discs]
    return enc(A, [(ai["id"], aid), (ai["level"], level), (ai["promotion"], 6), (ai["weaponUid"], weapon_uid),
                   (ai["mindscape"], 2)] + [(ai["skills"], s) for s in skills] + [(ai["dressed_equips"], d) for d in dressed])


di, ds = dm["discInfo"], dm["discStat"]
stat_t = ftype(E, di["mainStat"])


def disc(uid, did, level, main_key, subs):
    st = lambda k, add: enc(stat_t, [(ds["key"], k), (ds["base_value"], 1), (ds["add_value"], add)])  # noqa: E731
    return enc(E, [(di["uid"], uid), (di["id"], did), (di["level"], level), (di["mainStat"], st(main_key, 0))]
               + [(di["subStats"], st(k, a)) for k, a in subs])


wi = dm["weaponInfo"]


def weapon(uid, wid, level):
    return enc(W, [(wi["id"], wid), (wi["uid"], uid), (wi["level"], level), (wi["phase"], 1), (wi["modification"], 5)])


def name_of(cmd):
    return sc.by_cmd[cmd]["name"]


# ---- 프레이밍 ----
sn = {"v": 1000}


def kcp_frames(conv, msg, mss=1300):
    chunks = [msg[i:i + mss] for i in range(0, len(msg), mss)] or [b""]
    frames = []
    for i, c in enumerate(chunks):
        frames.append(HEADER.pack(conv, 0, 81, len(chunks) - 1 - i, 0, 0, sn["v"], 0, len(c)) + c)
        sn["v"] += 1
    return frames


def message(cmd, body, pad):
    head = b"\x01\x02"
    return b"\x01\x23\x45\x67" + struct.pack(">HHI", cmd, len(head), len(body)) + head + crypto.xor_with_pad(body, pad) + b"\x89\xab\xcd\xef"


def login(conv, login_secs, agents, discs, weapons, region="Asia"):
    server_key = int.from_bytes(os.urandom(4), "little") << 32 | (login_secs + 1)
    client_key = crypto.client_rand_key_from_seconds(login_secs)
    spad = crypto.session_pad(server_key ^ client_key)
    ipad = crypto.initial_pad(int(dm["xorSeeds"][region], 16))
    # 로그인 응답: RSA(공개키)로 암호화한 server_rand_key를 base64로
    plain = server_key.to_bytes(8, "little")
    ps = bytes(b % 255 + 1 for b in os.urandom(128 - 3 - 8))
    ct = pow(int.from_bytes(b"\x00\x02" + ps + b"\x00" + plain, "big"), 65537, crypto._RSA_N).to_bytes(128, "big")
    token_body = varint(1 << 3) + varint(12345) + varint(5 << 3 | 2) + varint(len(base64.b64encode(ct))) + base64.b64encode(ct)
    msgs = [message(dm["cmdPlayerGetTokenScRsp"], token_body, ipad)]
    msgs.append(message(dm["cmdGetAvatarDataScRsp"], enc(name_of(dm["cmdGetAvatarDataScRsp"]),
                [(dm["agentData"]["agents"], a) for a in agents]), spad))
    msgs.append(message(dm["cmdGetEquipDataScRsp"], enc(name_of(dm["cmdGetEquipDataScRsp"]),
                [(dm["equipData"]["discs"], d) for d in discs]), spad))
    msgs.append(message(dm["cmdGetWeaponDataScRsp"], enc(name_of(dm["cmdGetWeaponDataScRsp"]),
                [(dm["weaponData"]["weapons"], w) for w in weapons]), spad))
    return [f for m in msgs for f in kcp_frames(conv, m)], spad


def feed(frames, ts):
    # 순서 일부 뒤섞기(KCP 조립 검사)
    if len(frames) > 3:
        frames = frames[:1] + [frames[2], frames[1]] + frames[3:]
    for f in frames:
        proc.feed(ts, True, f)


T0 = 1796274241 + 32400  # 현지 기준 초
disc_ids = [31041, 31042, 31043]  # 세트 3100 계열, S급(4→5)
frames, spad = login(7, T0,
                     agents=[agent(1011, 60, 501, [(1, 9001), (2, 9002)])],
                     discs=[disc(9001, 31041, 15, 11103, [(12102, 2), (20103, 1)]),
                            disc(9002, 31042, 12, 12103, [(21103, 3)])] + [disc(9000 + i, 31043, 0, 13103, []) for i in range(3, 40)],
                     weapons=[weapon(501, 12001, 60)])
feed(frames, T0 - 32400 + 3)
assert acc.counts() == {"agents": 1, "discs": 39, "engines": 1}, acc.counts()

# 변경 알림: 디스크 9001 레벨 15, 새 디스크 9100, 엔진 501 레벨 50
sync_name = proc.sync_name
item_field = next(f["number"] for f in sc.by_name[sync_name]["fields"]
                  if any(g["type"] == E for g in sc.by_name.get(f["type"], {}).get("fields", [])))
item_t = sc.field_type(sync_name, item_field)
e_num = next(f["number"] for f in sc.by_name[item_t]["fields"] if f["type"] == E)
w_num = next(f["number"] for f in sc.by_name[item_t]["fields"] if f["type"] == W)
item = enc(item_t, [(e_num, disc(9001, 31041, 15, 11103, [(12102, 4), (20103, 1)])),
                    (e_num, disc(9100, 31045, 0, 31803, [])), (w_num, weapon(501, 12001, 50))])
sync_body = enc(sync_name, [(item_field, item)])
feed(kcp_frames(7, message(proc.sync_cmd, sync_body, spad)), T0)
assert acc.counts() == {"agents": 1, "discs": 40, "engines": 1}, acc.counts()
assert acc.discs[9001]["subStats"][0]["add_value"] == 4
assert acc.weapons[501]["level"] == 50

# 분해: 아이템 칸의 정수 목록(packed)에 uid만 온다(3.4 실측). 없는 uid가 섞이면 지우지 않는다.
del_num = next(f["number"] for f in sc.by_name[item_t]["fields"] if f["type"] == "uint32" and f["repeated"])
for uids, expect in (([9100, 77777], 40), ([9100, 9003], 38)):
    packed = b"".join(varint(u) for u in uids)
    feed(kcp_frames(7, message(proc.sync_cmd, enc(sync_name, [(item_field, enc(item_t, [(del_num, packed)]))]), spad)), T0)
    assert acc.counts()["discs"] == expect, acc.counts()

zod = acc.to_zod(nanoka)
c = zod["characters"][0]
assert c["key"] == "Anby" and c["basic"] == 10 and c["core"] == 13 and c["promotion"] == 5, c
d0 = next(d for d in zod["discs"] if d["level"] == 15)
assert d0["location"] == "Anby" and d0["slotKey"] == "1" and d0["rarity"] == "S" and d0["mainStatKey"] == "hp", d0
assert d0["substats"][0] == {"key": "atk_", "upgrades": 4} and d0["substats"][3] == {"key": "", "upgrades": 0}
print("설정 키:", d0["setKey"], "/ 엔진:", zod["wengines"][0]["key"], zod["wengines"][0]["location"])

# 재로그인(새 KCP 연결, 다른 시각·지역): 목록이 교체되어야 한다
sn["v"] = 5
frames, _ = login(8, T0 + 5000, agents=[agent(1021, 40, 0, [])],
                  discs=[disc(1, 31041, 0, 11103, [(12102, 1), (20103, 1), (21103, 1)])], weapons=[], region="Europe")
feed(frames, T0 - 32400 + 5000)
assert acc.counts() == {"agents": 1, "discs": 1, "engines": 0}, acc.counts()
print("\n".join(logs))
print("OK")
