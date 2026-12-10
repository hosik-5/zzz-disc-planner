"""스키마 없는 protobuf 읽기와 nap.json(난독화 proto 정의)으로 값 XOR 풀기."""

MAX_FIELD = (1 << 29) - 1


def _varint(buf, i, n):
    shift = 0
    result = 0
    while True:
        if i >= n or shift > 63:
            return None, i
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, i
        shift += 7


def parse(buf):
    """[(번호, 와이어형, 값)] 목록. 형식이 맞지 않으면 None.
    값: 0=정수, 1/5=정수, 2=bytes."""
    if isinstance(buf, memoryview):
        buf = bytes(buf)
    out = []
    i, n = 0, len(buf)
    while i < n:
        key, i = _varint(buf, i, n)
        if key is None:
            return None
        wt, num = key & 7, key >> 3
        if num == 0 or num > MAX_FIELD:
            return None
        if wt == 0:
            v, i = _varint(buf, i, n)
            if v is None:
                return None
        elif wt == 2:
            ln, i = _varint(buf, i, n)
            if ln is None or i + ln > n:
                return None
            v = buf[i:i + ln]
            i += ln
        elif wt == 1:
            if i + 8 > n:
                return None
            v = int.from_bytes(buf[i:i + 8], "little")
            i += 8
        elif wt == 5:
            if i + 4 > n:
                return None
            v = int.from_bytes(buf[i:i + 4], "little")
            i += 4
        else:
            return None
        out.append([num, wt, v])
    return out


class Schema:
    """nap.json 목록을 이름·cmd로 찾는다."""

    def __init__(self, entries):
        self.by_name = {}
        self.by_cmd = {}
        self.fields = {}  # 이름 -> {번호: 필드 정의(첫 번째)}
        for e in entries:
            self.by_name[e["name"]] = e
            if e.get("cmd_id") is not None:
                self.by_cmd[e["cmd_id"]] = e
            fm = {}
            for f in e.get("fields", []):
                fm.setdefault(f["number"], f)
            self.fields[e["name"]] = fm

    def decode(self, buf, type_name):
        """원본 xorProtoFields와 같은 규칙으로 풀어 트리로 돌려준다.
        하위 메시지는 [(번호, 와이어형, 값)] 목록으로 바뀐다. 실패하면 None."""
        fields = parse(buf)
        if fields is None:
            return None
        self._apply(fields, type_name)
        return fields

    def _apply(self, fields, type_name):
        fm = self.fields.get(type_name)
        if not fm:
            return
        for f in fields:
            d = fm.get(f[0])
            if d is None:
                continue
            if not d.get("is_native_type") and not d.get("is_enum"):
                if f[1] == 2:
                    nested = parse(f[2])
                    if nested is not None:
                        self._apply(nested, d["type"])
                        f[2] = nested
                continue
            xv = d.get("xor_value")
            if xv is not None and f[1] in (0, 1, 5):
                f[2] ^= xv

    def field_type(self, type_name, number):
        d = self.fields.get(type_name, {}).get(number)
        return d["type"] if d else None


def as_msg(v):
    """하위 메시지 값(이미 풀린 목록 또는 bytes)을 목록으로."""
    if isinstance(v, list):
        return v
    if isinstance(v, (bytes, bytearray)):
        return parse(v) or []
    return []
