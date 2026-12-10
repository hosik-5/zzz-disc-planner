"""패킷 받기(Windows raw socket, 관리자 권한 필요)와 원시 패킷 기록·재생.

Npcap 없이 SIO_RCVALL로 IPv4 패킷을 받는다. 게임 서버 UDP 포트 20501만 쓴다."""
import queue
import socket
import struct
import threading
import time
from pathlib import Path

GAME_PORT = 20501
REC_MAGIC = b"ZLC1"
REC = struct.Struct("<dBI")  # 시각, 방향(1=받음), 길이


def local_ipv4s():
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    try:  # 기본 경로의 주소(실제로 보내지 않음)
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 53))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127.") and not ip.startswith("169.254."))


class Sniffer:
    """주소마다 raw socket 하나. 게임 UDP 패킷을 (시각, 받음여부, payload)로 큐에 넣는다."""

    def __init__(self, out: queue.Queue, log):
        self.out = out
        self.log = log
        self.socks = {}
        self.stop_flag = threading.Event()

    def refresh(self):
        """주소 목록이 바뀌면 소켓을 맞춘다(네트워크 변경 대응)."""
        want = set(local_ipv4s())
        for ip in list(self.socks):
            if ip not in want:
                try:
                    self.socks.pop(ip).close()
                except OSError:
                    pass
        for ip in want - set(self.socks):
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_IP)
                s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 32 * 1024 * 1024)
                s.bind((ip, 0))
                s.setsockopt(socket.IPPROTO_IP, socket.IP_HDRINCL, 1)
                s.ioctl(socket.SIO_RCVALL, socket.RCVALL_ON)
                s.settimeout(1.0)
            except OSError as e:
                self.log(f"{ip} 캡처 시작 실패: {e}")
                continue
            self.socks[ip] = s
            threading.Thread(target=self._run, args=(ip, s), daemon=True).start()
            self.log(f"{ip} 캡처 시작")
        return list(self.socks)

    def _run(self, ip, s):
        while not self.stop_flag.is_set():
            try:
                pkt = s.recv(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            ts = time.time()
            if len(pkt) < 28 or pkt[9] != 17:  # UDP만
                continue
            ihl = (pkt[0] & 0x0F) * 4
            if len(pkt) < ihl + 8:
                continue
            sport, dport, ulen = struct.unpack_from(">HHH", pkt, ihl)
            if sport != GAME_PORT and dport != GAME_PORT:
                continue
            payload = pkt[ihl + 8: ihl + ulen] if ulen >= 8 else pkt[ihl + 8:]
            self.out.put((ts, sport == GAME_PORT, payload))
        if self.socks.get(ip) is s:
            self.socks.pop(ip, None)

    def close(self):
        self.stop_flag.set()
        for s in list(self.socks.values()):
            try:
                s.ioctl(socket.SIO_RCVALL, socket.RCVALL_OFF)
                s.close()
            except OSError:
                pass
        self.socks.clear()


class Recorder:
    """받은 게임 패킷을 파일로 남긴다(패치 직후 자료가 늦게 나와도 나중에 다시 해석).
    실행마다 파일 하나, 최근 keep개만 남긴다. 계정 정보가 들어 있으니 밖으로 보내지 않는다."""

    def __init__(self, folder: Path, keep=10, max_bytes=300 * 1024 * 1024):
        folder.mkdir(parents=True, exist_ok=True)
        files = sorted(folder.glob("*.zcap"))
        for old in files[: max(0, len(files) - (keep - 1))]:
            try:
                old.unlink()
            except OSError:
                pass
        self.path = folder / time.strftime("%Y%m%d_%H%M%S.zcap")
        self.f = None
        self.max_bytes = max_bytes
        self.size = 0

    def write(self, ts, incoming, payload):
        if self.size > self.max_bytes:
            return
        if self.f is None:
            self.f = open(self.path, "wb")
            self.f.write(REC_MAGIC)
        self.f.write(REC.pack(ts, 1 if incoming else 0, len(payload)))
        self.f.write(payload)
        self.size += REC.size + len(payload)

    def flush(self):
        if self.f:
            self.f.flush()

    def close(self):
        if self.f:
            self.f.close()
            self.f = None


def replay(path: Path):
    data = path.read_bytes()
    if data[:4] != REC_MAGIC:
        raise ValueError("zcap 파일이 아닙니다")
    off = 4
    while off + REC.size <= len(data):
        ts, inc, ln = REC.unpack_from(data, off)
        off += REC.size
        yield ts, bool(inc), data[off: off + ln]
        off += ln
