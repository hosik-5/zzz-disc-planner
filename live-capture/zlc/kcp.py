"""KCP 조각 조립(원본 src/kcp/kcp.hpp). 미호요 변형: 헤더 28바이트(token 포함)."""
import struct

HEADER = struct.Struct("<IIBBHIIII")  # conv token cmd frg wnd ts sn una len
CMD_PUSH = 81
MAX_RCV_BUF = 1024


class Stream:
    def __init__(self):
        self.reset(None)

    def reset(self, conv):
        self.conv = conv
        self.buf = {}
        self.queue = []
        self.nxt = None

    def receive(self, data: bytes):
        msgs = []
        off, n = 0, len(data)
        while n - off >= HEADER.size:
            conv, _tok, cmd, frg, _wnd, _ts, sn, _una, ln = HEADER.unpack_from(data, off)
            if ln > n - off - HEADER.size:
                break
            if cmd == CMD_PUSH and ln > 0:
                if conv != self.conv:
                    # 새 연결(재로그인 등): 조립 상태를 비운다.
                    self.reset(conv)
                if self.nxt is None:
                    self.nxt = sn
                diff = (sn - self.nxt) & 0xFFFFFFFF
                if diff < 0x80000000 and sn not in self.buf:
                    self.buf[sn] = (frg, data[off + HEADER.size: off + HEADER.size + ln])
                self._promote()
                if len(self.buf) > MAX_RCV_BUF:
                    self.nxt = min(self.buf)
                    self._promote()
            off += HEADER.size + ln

        q = self.queue
        while q:
            count = q[0][0] + 1
            if len(q) < count:
                break
            if any(q[i][0] != count - 1 - i for i in range(count)):
                q.pop(0)
                continue
            msgs.append(b"".join(seg for _f, seg in q[:count]))
            del q[:count]
        return msgs

    def _promote(self):
        while self.nxt in self.buf:
            self.queue.append(self.buf.pop(self.nxt))
            self.nxt = (self.nxt + 1) & 0xFFFFFFFF
