"""원문 효과 문장 중 계산 효과로 읽히지 않은 수치를 분류해 보여 준다.
사용: py -I -X utf8 tests/effects_coverage.py [--all]
  기본은 "놓친 후보"만, --all 이면 계산 칸 없음·다른 효과 강화·다른 대상까지.
"놓친 후보"가 새로 생기면 effects.py 의 문장 틀(scan_char 등)을 넓히거나, 계산 대상이 아니면 COV_SKIP·COV_KINDS 에 넣는다."""
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import effects  # noqa: E402

rows = effects.coverage_from_cache(str(ROOT / "work" / "cache"))
show_all = "--all" in sys.argv
for kind, tag, seg in sorted(set(rows)):
    if show_all or kind == "놓친 후보":
        print(f"[{kind}] {tag} | {seg}")
print("요약:", dict(Counter(k for k, _, _ in set(rows))))
