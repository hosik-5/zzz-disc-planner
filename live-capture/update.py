"""실시간 캡처 시작 시 업데이트를 확인한다.

GitHub 공개본의 live-capture/version.json 버전과 내 version.json 버전을 비교해 결과를 안내한다.
파일을 받거나 바꾸지 않는다: 저장소가 탈취돼도 사용자 PC에서 코드가 자동으로 바뀌어 관리자 권한으로 돌지 않게 하려는 것.
새 버전은 사용자가 릴리즈 페이지에서 zip 을 직접 받아 덮어쓴다.
- 같은 폴더에 version.json 이 없으면(작업 공간 원본) 아무것도 하지 않는다.
- 받은 내용은 버전 비교에만 쓰고 화면에 내보내지 않는다(안내 문구·주소는 아래 고정값).
- 확인에 실패해도 지금 버전 그대로 실행한다.
"""
import json
import sys
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/hosik-5/zzz-disc-planner/main/live-capture/version.json"
RELEASES = "https://github.com/hosik-5/zzz-disc-planner/releases/latest"
HERE = Path(__file__).resolve().parent


def read_local_version() -> str | None:
    try:
        data = json.loads((HERE / "version.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    version = data.get("version") if isinstance(data, dict) else None
    if not isinstance(version, str) or not version.strip():
        raise ValueError("version.json에 버전이 없습니다.")
    return version


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "zzz-live-capture-updater", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read(1 << 20)


def main(url: str = URL) -> int:
    try:
        local = read_local_version()
        if local is None:
            return 0
        remote = json.loads(fetch(url)).get("version")
    except Exception as e:
        print(f"업데이트 확인 실패({type(e).__name__}). 지금 버전으로 실행합니다.")
        return 0
    if remote and remote != local:
        print("=" * 60)
        print("새 버전이 있습니다. 아래 주소에서 zzz-live-capture.zip 을 받아")
        print("이 폴더에 덮어쓰세요(outputs·captures 는 그대로 둡니다).")
        print("  " + RELEASES)
        print("지금은 현재 버전으로 실행합니다.")
        print("=" * 60)
    elif remote:
        print("최신 버전입니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else URL))
