"""젠레스 존 제로 계정 데이터(에이전트·디스크·엔진) 실시간 캡처.

실행: py -I -X utf8 zzz_live_capture.py            (관리자 권한을 자동으로 요청)
      py -I -X utf8 zzz_live_capture.py --replay captures/<파일>.zcap   (기록 다시 해석, 권한 불필요)
결과: outputs/zod.json, http://127.0.0.1:8772/zod.json
"""
import argparse
import ctypes
import json
import os
import queue
import sys
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))

import update  # noqa: E402
from zlc import assets, capture, server  # noqa: E402
from zlc.account import Account  # noqa: E402
from zlc.session import Processor  # noqa: E402

DEFAULT_PORT = 8772


class Logger:
    def __init__(self, path: Path, echo=True):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.f = open(path, "a", encoding="utf-8")
        self.echo = echo

    def __call__(self, msg):
        line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
        if self.echo:
            print(line, flush=True)
        self.f.write(line + "\n")
        self.f.flush()


def is_admin():
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def relaunch_as_admin():
    args = ["-I", "-X", "utf8", str(Path(__file__).resolve())] + sys.argv[1:]
    params = " ".join(f'"{a}"' for a in args)
    rc = ctypes.windll.shell32.ShellExecuteW(None, "runas", sys.executable, params, str(BASE), 1)
    return rc > 32


def write_atomic(path: Path, data: bytes):
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser(description="젠존제 계정 데이터 실시간 캡처")
    ap.add_argument("--replay", type=Path, help="기록 파일(.zcap)을 다시 해석")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help="로컬 HTTP 포트 (0이면 끔)")
    ap.add_argument("--refresh-assets", action="store_true", help="(배포하는 사람용) 패킷·이름 자료를 원본에서 새로 받아 assets/ 에 저장하고 끝낸다")
    ap.add_argument("--no-record", action="store_true", help="원시 패킷 기록 끄기")
    ap.add_argument("--serve", action="store_true", help="--replay 뒤 로컬 HTTP를 계속 연다(시험용)")
    ap.add_argument("--out", type=Path, default=BASE / "outputs" / "zod.json")
    ap.add_argument("--check-update", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    if args.refresh_assets:
        assets.load(BASE / "assets", print, refresh=True)
        print("assets 갱신 끝. 배포하면 사용자에게 반영됩니다.")
        return 0

    if not args.replay and not is_admin():
        if relaunch_as_admin():
            return 0
        print("관리자 권한이 필요합니다(패킷 받기).")
        return 1

    if not args.replay:
        try:
            ctypes.windll.kernel32.SetConsoleTitleW("ZZZ Live Capture")
        except Exception:
            pass

    if args.check_update:
        update.main()

    try:
        version = update.read_local_version()
    except (OSError, ValueError):
        version = None

    log = Logger(BASE / "logs" / "zlc.log")
    debug = Logger(BASE / "logs" / "sync_debug.log", echo=False)
    datamine, nap, nanoka = assets.load(BASE / "assets", log)

    account = Account()
    proc = Processor(datamine, nap, account, log, debug_log=debug)
    args.out.parent.mkdir(parents=True, exist_ok=True)

    cache = {"rev": -1, "bytes": b"{}"}

    def zod_bytes():
        if cache["rev"] != account.revision:
            cache["bytes"] = json.dumps(account.to_zod(nanoka), ensure_ascii=False).encode("utf-8")
            cache["rev"] = account.revision
        return cache["bytes"]

    def status():
        return {
            "state": proc.state, "region": proc.region, "revision": account.revision,
            "login_at": account.login_at, "uid": str(account.uid) if account.uid else None, "updated_at": account.updated_at,
            "counts": account.counts(), "loaded": sorted(account.loaded),
            "version": version,
        }

    written = {"rev": 0}

    def flush_output():
        if account.revision != written["rev"] and account.revision > 0:
            write_atomic(args.out, zod_bytes())
            written["rev"] = account.revision

    if args.replay:
        n = 0
        for ts, inc, payload in capture.replay(args.replay):
            proc.feed(ts, inc, payload)
            n += 1
        flush_output()
        log(f"재생 끝: 패킷 {n}개, {account.counts()} → {args.out}")
        if args.serve and args.port:
            server.start(args.port, zod_bytes, status, log)
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass
        return 0

    if args.port:
        server.start(args.port, zod_bytes, status, log)

    q = queue.Queue()
    sniffer = capture.Sniffer(q, log)
    if not sniffer.refresh():
        log("캡처할 네트워크 주소가 없습니다.")
    rec = None if args.no_record else capture.Recorder(BASE / "captures")
    log("대기 중: 게임을 켜고 로그인하세요(이미 로그인했다면 로그아웃 후 다시 로그인).")

    last_tick = last_refresh = time.time()
    try:
        while True:
            try:
                ts, inc, payload = q.get(timeout=0.5)
                if rec:
                    rec.write(ts, inc, payload)
                proc.feed(ts, inc, payload)
            except queue.Empty:
                pass
            now = time.time()
            if now - last_tick >= 1.0:
                last_tick = now
                flush_output()
                if rec:
                    rec.flush()
            if now - last_refresh >= 30:
                last_refresh = now
                sniffer.refresh()
    except KeyboardInterrupt:
        log("종료")
    finally:
        sniffer.close()
        if rec:
            rec.close()
        flush_output()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except BaseException as e:  # 관리자 창이 바로 닫히지 않게
        import traceback
        traceback.print_exc()
        if not sys.stdin or sys.stdin.isatty():
            input(f"\n오류: {e}\nEnter를 누르면 닫힙니다.")
        sys.exit(1)
