"""암호 부분 검증: 표준 MT19937-64 값, 원본 로그에 찍힌 실제 세션 키 재현.
실행: py -I -X utf8 tests/test_crypto.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from zlc import crypto  # noqa: E402

# std::mt19937_64 기본 시드 5489의 10000번째 출력(C++ 표준 규정값)
assert crypto.mt64_outputs(5489, 10000)[-1] == 9981545732273789042

# 원본 프로그램 로그(2026-11, 12)의 server_rand_key / client_rand_key / session_key
LOGS = [
    (0x3E8F8CAB6AF4B057, 0x0DEEC1ECE286A756, 0x33614D4788721701),
    (0x5F007ADE6AF6295F, 0x11E9D5C7E288205D, 0x4EE9AF19887E0902),
    (0xFD1B640A6AFFC423, 0x5A4868ACE291BB1F, 0xA7530CA6886E7F3C),
    (0x699D54576B1176D2, 0x433C0BD3E2A36DD1, 0x2AA15F8489B21B03),
]
for srk, crk, sk in LOGS:
    assert srk ^ crk == sk
    # 패킷 시각을 모른다고 보고(0) 서버 키만으로 후보를 만든다.
    cands = crypto.candidate_seconds(srk, packet_unix=(srk & 0xFFFFFFFF) - 32400, utc_offset=32400)
    hits = [i for i, s in enumerate(cands) if crypto.client_rand_key_from_seconds(s) == crk]
    assert hits, hex(srk)
    print(f"srk={srk:016X} -> 후보 {hits[0] + 1}번째에서 client_rand_key 일치")

# RSA: 임의 평문을 공개키(e=65537)로 PKCS#1 v1.5 암호화해 되돌리기
import os  # noqa: E402
msg = os.urandom(8)
ps = bytes(b % 255 + 1 for b in os.urandom(128 - 3 - len(msg)))
m = int.from_bytes(b"\x00\x02" + ps + b"\x00" + msg, "big")
ct = pow(m, 65537, crypto._RSA_N).to_bytes(128, "big")
assert crypto.rsa_decrypt_block(ct) == msg

# XOR 패드 대칭성
pad = crypto.session_pad(0x2AA15F8489B21B03)
data = os.urandom(10000)
assert crypto.xor_with_pad(crypto.xor_with_pad(data, pad), pad) == data
print("OK")
