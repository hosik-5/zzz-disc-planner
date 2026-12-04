"""패킷 번호·필드 자료(datamine.json, nap.json)와 이름 자료(nanoka) 받기·캐시.
패킷 번호 자료는 원본 저장소(AleXu224/zzz_packet_capture)가 패치마다 갱신한다."""
import json
import urllib.request
from pathlib import Path

REPO_RAW = "https://github.com/AleXu224/zzz_packet_capture/raw/refs/heads/master/assets/"
NANOKA = "https://static.nanoka.cc"
UA = {"User-Agent": "zzz-live-capture"}


def _get_json(url, timeout=30):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def _write(path: Path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)


def _read(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def load(asset_dir: Path, log, offline=False):
    """(datamine, nap 목록, nanoka) 를 돌려준다. 받기에 실패하면 캐시를 쓴다."""
    asset_dir.mkdir(parents=True, exist_ok=True)
    p_manifest = asset_dir / "manifest.json"
    p_datamine = asset_dir / "datamine.json"
    p_nap = asset_dir / "nap.json"
    p_nanoka = asset_dir / "nanokaData.json"

    local_ver = (_read(p_manifest) or {}).get("version")
    if not offline:
        try:
            remote = _get_json(REPO_RAW + "manifest.json")
            need = remote.get("version") != local_ver or not p_datamine.exists() or not p_nap.exists()
            if need:
                log(f"패킷 자료 받는 중 (원본 저장소 버전 {remote.get('version')})")
                _write(p_datamine, _get_json(REPO_RAW + "datamine.json"))
                _write(p_nap, _get_json(REPO_RAW + "nap.json", timeout=120))
                _write(p_manifest, remote)
        except Exception as e:  # 네트워크 실패: 캐시 사용
            log(f"패킷 자료 갱신 실패, 캐시 사용: {e}")

        try:
            live = _get_json(NANOKA + "/manifest.json")["zzz"]["live"]
            cached = _read(p_nanoka)
            if not cached or cached.get("version") != live:
                log(f"이름 자료 받는 중 (nanoka {live})")
                ch = _get_json(f"{NANOKA}/zzz/{live}/character.json")
                eq = _get_json(f"{NANOKA}/zzz/{live}/equipment.json")
                wp = _get_json(f"{NANOKA}/zzz/{live}/weapon.json")
                _write(p_nanoka, {
                    "version": live,
                    "characters": {k: {"rank": v.get("rank", 0), "en": v.get("en", "")} for k, v in ch.items()},
                    "equipment": {k: {"en": {"name": (v.get("en") or {}).get("name", "")}} for k, v in eq.items()},
                    "weapons": {k: {"rank": v.get("rank", 0), "en": v.get("en", "")} for k, v in wp.items()},
                })
        except Exception as e:
            log(f"이름 자료 갱신 실패, 캐시 사용: {e}")

    datamine, nap, nanoka = _read(p_datamine), _read(p_nap), _read(p_nanoka)
    if datamine is None or nap is None or nanoka is None:
        raise RuntimeError(f"자료 파일이 없습니다: {asset_dir} (인터넷 연결 후 다시 실행)")
    return datamine, nap, nanoka
