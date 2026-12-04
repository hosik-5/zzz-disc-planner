"""실시간 캡처 자동 업데이트. run.bat 이 프로그램보다 먼저 실행한다.

GitHub 공개본의 live-capture/version.json(버전, 파일별 sha256)과 비교해 바뀐 프로그램 파일만 받아 바꾼다.
- 같은 폴더에 version.json 이 없으면(작업 공간 원본) 아무것도 하지 않는다.
- 프로그램과 assets/(패킷·이름 자료)를 받는다. run.bat(실행 중인 배치 파일), outputs/·captures/·logs/ 는 건드리지 않는다.
- 받기·확인에 실패하면 지금 버전 그대로 실행한다(파일을 모두 받아 sha256 을 확인한 뒤에만 바꾼다).
"""
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/hosik-5/zzz-disc-planner/main/live-capture/"
HERE = Path(__file__).resolve().parent
KEEP = {"run.bat", "version.json"}
KEEP_DIRS = ("outputs/", "captures/", "logs/")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "zzz-live-capture-updater", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read()


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def safe(rel: str) -> bool:
    p = Path(rel)
    return (not p.is_absolute() and ".." not in p.parts and rel not in KEEP
            and not rel.startswith(KEEP_DIRS) and "\\" not in rel)


def main(base_url: str = URL) -> int:
    vf = HERE / "version.json"
    if not vf.exists():
        return 0
    try:
        local = json.loads(vf.read_text(encoding="utf-8"))
    except Exception:
        local = {}
    try:
        remote = json.loads(fetch(base_url + "version.json"))
    except Exception as e:
        print(f"업데이트 확인 실패({type(e).__name__}). 지금 버전으로 실행합니다.")
        return 0
    if remote.get("version") == local.get("version"):
        return 0
    got = {}
    try:
        for rel, h in remote.get("files", {}).items():
            if not safe(rel):
                continue
            f = HERE / rel
            if f.exists() and sha(f.read_bytes()) == h:
                continue
            data = fetch(base_url + urllib.request.quote(rel))
            if sha(data) != h:
                raise ValueError(f"{rel} 확인값이 다름")
            got[rel] = data
    except Exception as e:
        print(f"업데이트 받기 실패({e}). 지금 버전으로 실행합니다.")
        return 0
    for rel, data in got.items():
        f = HERE / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_name(f.name + ".new")
        tmp.write_bytes(data)
        os.replace(tmp, f)
    vf.write_text(json.dumps(remote, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"업데이트: {local.get('version', '?')} → {remote.get('version')} (파일 {len(got)}개)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else URL))
