"""패킷 처리 흐름: KCP 조립 → 로그인 감지·세션 키 도출 → 복호화 → 계정 상태 반영.

원본과 다른 점
- 로그인 응답(PlayerGetTokenScRsp)이 올 때마다 세션을 새로 잡는다(재로그인 지원).
- 지역 초기 시드를 고르지 않고 datamine의 지역들을 차례로 시험한다.
- 로그인 뒤 변경 알림(PlayerSyncScNotify로 추정, cmd는 nap.json에서 찾음)을 반영한다.
"""
import base64
import binascii
import struct
import time

from . import crypto
from .account import Decoder
from .kcp import Stream
from .proto import Schema, parse, as_msg


def _b64(raw):
    try:
        return base64.b64decode(bytes(raw), validate=False)
    except (binascii.Error, ValueError):
        return b""


def _packed_varints(raw):
    out, i, n = [], 0, len(raw)
    while i < n:
        v, sh = 0, 0
        while i < n:
            b = raw[i]
            i += 1
            v |= (b & 0x7F) << sh
            sh += 7
            if not b & 0x80:
                break
        out.append(v)
    return out


class Processor:
    def __init__(self, datamine, nap, account, log, utc_offset=None, debug_log=None):
        self.dm = datamine
        self.schema = Schema(nap)
        self.account = account
        self.log = log
        self.debug_log = debug_log or (lambda s: None)
        if utc_offset is None:
            from datetime import datetime
            utc_offset = int(datetime.now().astimezone().utcoffset().total_seconds())
        self.utc_offset = utc_offset
        self.decoder = Decoder(datamine)
        self.kcp = Stream()
        self.regions = {name: int(seed, 16) for name, seed in datamine["xorSeeds"].items()}
        self._initial_pads = {}
        self.region = None
        self.server_key = None
        self.pad = None
        self.stats = {"messages": 0, "undecodable": 0}
        self.state = "로그인 대기"

        dm = datamine
        sc = self.schema
        self.cmd_token = dm["cmdPlayerGetTokenScRsp"]
        self.cmd_avatar = dm["cmdGetAvatarDataScRsp"]
        self.cmd_equip = dm["cmdGetEquipDataScRsp"]
        self.cmd_weapon = dm["cmdGetWeaponDataScRsp"]

        def top_type(cmd, num):
            e = sc.by_cmd.get(cmd)
            return sc.field_type(e["name"], num) if e else None

        self.t_avatar = top_type(self.cmd_avatar, dm["agentData"]["agents"])
        self.t_equip = top_type(self.cmd_equip, dm["equipData"]["discs"])
        self.t_weapon = top_type(self.cmd_weapon, dm["weaponData"]["weapons"])
        self.sync_cmd, self.sync_name = self._find_sync()
        if self.sync_cmd:
            log(f"변경 알림 패킷: cmd {self.sync_cmd} ({self.sync_name})")
        else:
            log("변경 알림 패킷을 nap.json에서 찾지 못함: 로그인 때만 갱신됩니다")

    # ---- 변경 알림 cmd 찾기 ----
    def _find_sync(self):
        """에이전트·디스크·엔진 타입을 한 단계 아래에 모두 담은 cmd 메시지 중
        필드가 가장 많은 것(여러 동기화를 모은 알림)을 고른다."""
        sc = self.schema
        targets = {self.t_avatar, self.t_equip, self.t_weapon}
        if None in targets:
            return None, None
        skip = {self.cmd_avatar, self.cmd_equip, self.cmd_weapon}
        best = None
        for cmd, e in sc.by_cmd.items():
            if cmd in skip:
                continue
            found = set()
            for f in e.get("fields", []):
                sub = sc.by_name.get(f["type"])
                if not sub:
                    continue
                for g in sub.get("fields", []):
                    if g["type"] in targets:
                        found.add(g["type"])
            if found == targets:
                n = len(e.get("fields", []))
                if best is None or n > best[0]:
                    best = (n, cmd, e["name"])
        return (best[1], best[2]) if best else (None, None)

    # ---- 입력 ----
    def feed(self, ts, incoming, payload):
        if not incoming:
            return
        for msg in self.kcp.receive(payload):
            try:
                self._message(ts, msg)
            except Exception as e:  # 한 메시지 실패로 전체가 멈추지 않게
                self.log(f"메시지 처리 오류: {e!r}")

    def _message(self, ts, m):
        if len(m) < 12:
            return
        cmd, head_len, body_len = struct.unpack_from(">HHI", m, 4)
        body = m[12 + head_len: 12 + head_len + body_len]
        self.stats["messages"] += 1

        if cmd == self.cmd_token:
            self._on_token(ts, body)
            return
        if self.server_key is None:
            return
        if self.pad is None:
            if len(body) < 32:
                return
            self._derive(ts, cmd, body)
            if self.pad is None:
                return

        if cmd not in (self.cmd_avatar, self.cmd_equip, self.cmd_weapon, self.sync_cmd):
            return
        entry = self.schema.by_cmd.get(cmd)
        tree = self.schema.decode(crypto.xor_with_pad(body, self.pad), entry["name"] if entry else "")
        if tree is None:
            self.stats["undecodable"] += 1
            return
        if cmd == self.sync_cmd:
            self._on_sync(tree)
        else:
            self._on_full(cmd, tree)

    # ---- 로그인 ----
    def _initial_pad(self, region):
        if region not in self._initial_pads:
            self._initial_pads[region] = crypto.initial_pad(self.regions[region])
        return self._initial_pads[region]

    def _on_token(self, ts, body):
        order = sorted(self.regions, key=lambda r: r != self.region)
        for region in order:
            fields = parse(crypto.xor_with_pad(body, self._initial_pad(region)))
            if not fields:
                continue
            for _num, wt, v in fields:
                if wt != 2:
                    continue
                ct = _b64(v)
                if len(ct) != crypto.RSA_KEY_SIZE:
                    continue
                plain = crypto.rsa_decrypt_block(ct)
                if plain is None or len(plain) != 8:
                    continue
                self.region = region
                self.server_key = int.from_bytes(plain, "little")
                self.pad = None
                self.derive_attempts = 0
                self.account.login_at = ts
                self.account.uid = self._token_uid(body, region)
                self.state = "로그인 감지, 세션 키 찾는 중"
                self.log(f"로그인 감지 (지역 {region}, server_rand_key={self.server_key:016X})")
                return
        self.log("로그인 응답을 풀지 못함 (지역 시드가 바뀌었을 수 있음: 자료 갱신 필요)")

    def _token_uid(self, body, region):
        """로그인 응답의 계정 UID. 칸 번호가 패치마다 바뀌므로 고정하지 않고, 칸 보정을 적용한 uint32 값 중
        9자리 이상인 것을 고른다(3.4 실측: 5번 칸, 게임 화면 UID와 일치)."""
        entry = self.schema.by_cmd.get(self.cmd_token)
        if not entry:
            return None
        tree = self.schema.decode(crypto.xor_with_pad(body, self._initial_pad(region)), entry["name"]) or []
        known = self.schema.fields.get(entry["name"], {})
        vals = [v for n, wt, v in tree if wt == 0 and known.get(n, {}).get("type") == "uint32" and v >= 100_000_000]
        return max(vals) if vals else None

    def _plausible(self, cmd, dec):
        """복호화 결과가 protobuf이고, 그 cmd 정의가 있으면 필드 번호가 모두 정의에 있어야 한다."""
        fields = parse(dec)
        if fields is None:
            return False
        entry = self.schema.by_cmd.get(cmd)
        if entry is None:
            return len(dec) >= 64 and len(fields) > 0
        known = self.schema.fields.get(entry["name"], {})
        return all(n in known for n, _wt, _v in fields)

    def _derive(self, ts, cmd, body):
        t0 = time.time()
        for i, secs in enumerate(crypto.candidate_seconds(self.server_key, ts, self.utc_offset)):
            crk = crypto.client_rand_key_from_seconds(secs)
            key = self.server_key ^ crk
            pad = crypto.session_pad(key)
            if self._plausible(cmd, crypto.xor_with_pad(body, pad)):
                self.pad = pad
                self.state = "세션 연결됨"
                self.log(f"세션 키 찾음 (후보 {i + 1}번째, {time.time() - t0:.1f}초, session_key={key:016X})")
                return
        self.derive_attempts += 1
        self.log(f"세션 키 후보 불일치 (cmd {cmd}, {len(body)}바이트, 시도 {self.derive_attempts}/5)")
        if self.derive_attempts >= 5:
            self.state = "세션 키를 찾지 못함"
            self.log("세션 키를 찾지 못함: 이번 로그인은 읽을 수 없습니다")
            self.server_key = None

    # ---- 데이터 ----
    def _collect(self, tree, num, fn):
        return [fn(as_msg(v)) for n, wt, v in tree if n == num and wt == 2]

    def _on_full(self, cmd, tree):
        dm, acc, dec = self.dm, self.account, self.decoder
        if cmd == self.cmd_avatar:
            items = self._collect(tree, dm["agentData"]["agents"], dec.agent)
            acc.replace("agents", items, "id")
            self.log(f"에이전트 {len(items)}명 읽음")
        elif cmd == self.cmd_equip:
            items = self._collect(tree, dm["equipData"]["discs"], dec.disc)
            acc.replace("discs", items, "uid")
            self.log(f"디스크 {len(items)}개 읽음")
        elif cmd == self.cmd_weapon:
            items = self._collect(tree, dm["weaponData"]["weapons"], dec.weapon)
            acc.replace("weapons", items, "uid")
            self.log(f"엔진 {len(items)}개 읽음")

    def _on_sync(self, tree):
        sc, dec, acc = self.schema, self.decoder, self.account
        changed = []
        for num, wt, v in tree:
            if wt != 2 or not isinstance(v, list):
                continue
            ctype = sc.field_type(self.sync_name, num)
            if ctype not in self._target_containers():
                continue
            upserted = {"discs": set(), "weapons": set()}
            extra = []
            for n2, wt2, v2 in v:
                t2 = sc.field_type(ctype, n2)
                if t2 == self.t_equip and wt2 == 2:
                    d = dec.disc(as_msg(v2))
                    acc.upsert("discs", d, "uid")
                    upserted["discs"].add(d["uid"])
                    changed.append(f"디스크 {d['uid']}")
                elif t2 == self.t_weapon and wt2 == 2:
                    w = dec.weapon(as_msg(v2))
                    acc.upsert("weapons", w, "uid")
                    upserted["weapons"].add(w["uid"])
                    changed.append(f"엔진 {w['uid']}")
                elif t2 == self.t_avatar and wt2 == 2:
                    a = dec.agent(as_msg(v2))
                    acc.upsert("agents", a, "id")
                    changed.append(f"에이전트 {a['id']}")
                elif t2 in ("uint32", "int32", "uint64", "int64"):
                    vals = _packed_varints(v2) if wt2 == 2 else [v2]
                    if vals:
                        extra.append((n2, vals))
            if extra:
                self.debug_log(f"sync {num}/{ctype} 정수 칸: {extra}")
            changed += self._deletions(extra, upserted)
        if changed:
            shown = ", ".join(changed[:6]) + (f" 외 {len(changed) - 6}" if len(changed) > 6 else "")
            self.log(f"변경 반영: {shown}")

    def _deletions(self, extra, upserted):
        """디스크·엔진 삭제(분해 등)는 아이템 칸의 정수 목록에 uid만 온다(3.4 실측: 디스크 분해).
        칸 번호는 패치마다 바뀌므로 고정하지 않는다: 목록 값이 전부 보유 중인 같은 종류 uid이고
        같은 알림에서 새 정보로 오지 않은 경우만 삭제로 본다."""
        out = []
        acc = self.account
        for _n, vals in extra:
            for kind, label in (("discs", "디스크"), ("weapons", "엔진")):
                store = getattr(acc, kind)
                if kind in acc.loaded and all(u in store and u not in upserted[kind] for u in vals):
                    for u in acc.remove(kind, vals):
                        out.append(f"{label} {u} 삭제")
                    break
        return out

    def _target_containers(self):
        if not hasattr(self, "_containers"):
            sc = self.schema
            targets = {self.t_avatar, self.t_equip, self.t_weapon}
            self._containers = {
                f["type"] for f in sc.by_name[self.sync_name]["fields"]
                if any(g["type"] in targets for g in sc.by_name.get(f["type"], {}).get("fields", []))
            } if self.sync_name else set()
        return self._containers
