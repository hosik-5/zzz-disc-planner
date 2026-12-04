"""사이트가 쓰는 게임 이미지를 img/ 에 받아 둔다(이미 있는 파일은 건너뜀).

이름은 gamedata.js(build_data.py 결과)에서 뽑는다: 에이전트 icon 의 Circle·Select 판, 엔진 icon, 디스크 세트 icon.
원본은 Enka(enka.network/ui/zzz, png, nanoka 와 같은 파일명). nanoka 는 2026-12-04 장애로 쓰지 않음. img/ 는 데이터라 작업 공간 git 에 넣지 않고, publish_github.py 가 공개본에 복사한다.
새 에이전트·엔진이 나오면 build_data.py 뒤에 다시 실행한다.
  py -I -X utf8 fetch_images.py
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "img"
SRC = "https://enka.network/ui/zzz/"


def names():
    s = (HERE / "gamedata.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"):s.rindex("}") + 1])
    out = set()
    for c in d["chars"].values():
        if c.get("icon"):
            out |= {c["icon"].replace("IconRole", "IconRoleCircle"), c["icon"].replace("IconRole", "IconRoleSelect")}
    for k in ("wengines", "discs"):
        out |= {x["icon"] for x in d[k].values() if x.get("icon")}
    return sorted(out)


def main():
    OUT.mkdir(exist_ok=True)
    want = names()
    todo = [n for n in want if not (OUT / f"{n}.png").exists()]
    print(f"이미지 {len(want)}개, 받을 것 {len(todo)}개")
    bad = []
    for i, n in enumerate(todo, 1):
        for attempt in range(3):
            try:
                req = urllib.request.Request(SRC + n + ".png", headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    data = r.read()
                if not data:
                    raise ValueError("빈 응답")
                tmp = OUT / f"{n}.png.tmp"
                tmp.write_bytes(data)
                tmp.replace(OUT / f"{n}.png")
                break
            except Exception as e:
                if attempt == 2:
                    bad.append(f"{n} ({type(e).__name__})")
                else:
                    time.sleep(1 + attempt)
        if i % 50 == 0:
            print(f"  {i}/{len(todo)}")
    print(f"끝: 실패 {len(bad)}개" + (": " + ", ".join(bad[:20]) if bad else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
