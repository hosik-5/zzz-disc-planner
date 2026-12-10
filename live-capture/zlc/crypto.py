"""암호 관련: XOR 패드(MT19937-64), .NET Random, RSA 복호화, 세션 키 도출.

원본: AleXu224/zzz_packet_capture src/crypto/*.hpp
"""
import base64
import re

M64 = (1 << 64) - 1
PAD_SIZE = 4096

# 게임 클라이언트 RSA 개인키(원본 src/crypto/key.hpp)
_CLIENT_KEY_XML = (
    "<Modulus>rkQoCtGS5YSrzxm89Wq3GSR/uw5AJDwGqu+tkXViZwOF8H6xgL7KPi2OVATHCoaNFLTAD5nlLSjg0pHEAqHafvXtzj4Gh8tvF2A6/8yB5ceT3Oszo9UR5d7hsI55sxb37QUpQLHYoxKs79FohJ74Z5V2LgSY+0XvbGxMHxhxHTc=</Modulus>"
    "<D>dBCe3r3Aaa9YQsIwsP/XXR6LGAmgvMFh631gi62z0UpubcPj8wyfZJQw5FKeQqtk0XKlLH7iPZapTnWZJ+umuqf84RcuilwItH3yTrJw8PeIIxuKE8E+TknKni2I7SYyKpuuRbW96DC5WhHS4QNRbNwoyCQPfK0WobQItAWuWFk=</D>"
)


def _xml_int(tag):
    m = re.search(f"<{tag}>(.*?)</{tag}>", _CLIENT_KEY_XML)
    return int.from_bytes(base64.b64decode(m.group(1)), "big")


_RSA_N = _xml_int("Modulus")
_RSA_D = _xml_int("D")
RSA_KEY_SIZE = 128


def rsa_decrypt_block(ct: bytes):
    """PKCS#1 v1.5 복호화. 실패하면 None."""
    if len(ct) != RSA_KEY_SIZE:
        return None
    m = pow(int.from_bytes(ct, "big"), _RSA_D, _RSA_N).to_bytes(RSA_KEY_SIZE, "big")
    if m[0] != 0 or m[1] != 2:
        return None
    sep = m.find(b"\x00", 2)
    if sep < 10:
        return None
    return m[sep + 1:]


def mt64_outputs(seed: int, count: int):
    """std::mt19937_64(seed)의 앞 count개 출력."""
    mt = [0] * 312
    mt[0] = seed & M64
    for i in range(1, 312):
        p = mt[i - 1]
        mt[i] = (6364136223846793005 * (p ^ (p >> 62)) + i) & M64
    out = []
    idx = 312
    while len(out) < count:
        if idx >= 312:
            for i in range(312):
                x = (mt[i] & 0xFFFFFFFF80000000) | (mt[(i + 1) % 312] & 0x7FFFFFFF)
                xa = x >> 1
                if x & 1:
                    xa ^= 0xB5026F5AA96619E9
                mt[i] = mt[(i + 156) % 312] ^ xa
            idx = 0
        y = mt[idx]
        idx += 1
        y ^= (y >> 29) & 0x5555555555555555
        y ^= (y << 17) & 0x71D67FFFEDA60000
        y ^= (y << 37) & 0xFFF7EEE000000000
        y ^= y >> 43
        out.append(y & M64)
    return out


def make_pad(seed: int, big_endian: bool) -> bytes:
    order = "big" if big_endian else "little"
    return b"".join(v.to_bytes(8, order) for v in mt64_outputs(seed, PAD_SIZE // 8))


def initial_pad(region_seed: int) -> bytes:
    return make_pad(region_seed, False)


def session_pad(session_key: int) -> bytes:
    return make_pad(session_key, True)


def xor_with_pad(data: bytes, pad: bytes) -> bytes:
    n = len(data)
    if n == 0:
        return b""
    rep = (pad * (n // len(pad) + 1))[:n]
    return (int.from_bytes(data, "little") ^ int.from_bytes(rep, "little")).to_bytes(n, "little")


# ---- .NET System.Random (원본 crandom.hpp) ----
_MBIG = 2**31 - 1


def _i32(x):
    x &= 0xFFFFFFFF
    return x - 2**32 if x >= 2**31 else x


class DotNetRandom:
    def __init__(self, seed: int):
        sub = _MBIG if seed == -(2**31) else abs(seed)
        sa = [0] * 56
        mj = _i32(161803398 - sub)
        sa[55] = mj
        mk = 1
        for i in range(1, 55):
            ii = (21 * i) % 55
            sa[ii] = mk
            mk = _i32(mj - mk)
            if mk < 0:
                mk += _MBIG
            mj = sa[ii]
        for _ in range(4):
            for i in range(1, 56):
                n = 1 + (i + 30) % 55
                sa[i] = _i32(sa[i] - sa[n])
                if sa[i] < 0:
                    sa[i] += _MBIG
        self.sa, self.inext, self.inextp = sa, 0, 21

    def _sample(self):
        a, b = self.inext + 1, self.inextp + 1
        if a >= 56:
            a = 1
        if b >= 56:
            b = 1
        r = _i32(self.sa[a] - self.sa[b])
        if r == _MBIG:
            r -= 1
        if r < 0:
            r += _MBIG
        self.sa[a] = r
        self.inext, self.inextp = a, b
        return r

    def next(self, max_value: int) -> int:
        return int(self._sample() * (1.0 / _MBIG) * max_value)


DOTNET_EPOCH_OFFSET = 62_135_596_800


def client_rand_key_from_seconds(unix_like_seconds: int) -> int:
    """클라이언트 키: 시각(초)으로 시드한 .NET Random. 아래 32비트는 시드 자체."""
    seed32 = (unix_like_seconds + DOTNET_EPOCH_OFFSET) & 0xFFFFFFFF
    hi = DotNetRandom(_i32(seed32)).next(_MBIG) & 0xFFFFFFFF
    return (hi << 32) | seed32


def candidate_seconds(server_rand_key: int, packet_unix: float, utc_offset: int):
    """클라이언트 키 시각 후보. 서버 키 아래 32비트가 같은 기준의 로그인 시각이라
    그 근처를 먼저 보고, 그다음 패킷 시각(현지·UTC) 근처를 본다."""
    seen = []
    srv_lo = server_rand_key & 0xFFFFFFFF
    # 서버 하위 32비트는 32비트 초. 패킷 시각과 같은 상위 비트로 펼친다.
    base = int(packet_unix + utc_offset)
    srv_secs = (base & ~0xFFFFFFFF) | srv_lo
    if abs(srv_secs - base) > 2**31:
        srv_secs += 2**32 if srv_secs < base else -(2**32)
    for d in [0, -1, 1, -2, 2, -3, -4, -5, 3, 4, 5] + list(range(-30, 11)):
        seen.append(srv_secs + d)
    for center in (int(packet_unix + utc_offset), int(packet_unix)):
        for d in range(-15, 16):
            seen.append(center + d)
    out, s = [], set()
    for v in seen:
        if v not in s:
            s.add(v)
            out.append(v)
    return out
