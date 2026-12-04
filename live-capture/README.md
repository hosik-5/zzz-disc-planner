# 젠존제 실시간 캡처 (zzz-live-capture)

게임 패킷을 읽어 내 계정의 에이전트·디스크·엔진을 ZOD JSON으로 만든다. [zzz_packet_capture](https://github.com/AleXu224/zzz_packet_capture)(C++, MIT)를 참고해 파이썬 기본 라이브러리만으로 다시 만들었다.

원본과 다른 점
- 켜 둔 채 재로그인하면 새 세션을 잡아 목록을 교체한다(원본은 첫 로그인만 처리).
- 로그인 뒤 변경 알림(`cmd`는 `nap.json`에서 자동으로 찾음, 3.4 기준 3283)으로 강화·획득·장착 변경을 바로 반영한다.
- 지역을 고르지 않는다(로그인 응답으로 판별). Npcap·빌드 도구가 필요 없다.
- 결과를 `outputs/zod.json`에 자동 저장하고 `http://127.0.0.1:8772/zod.json`으로도 준다(상태: `/status`).

## 현재 상태
- 2026-12-04 실제 게임에서 로그인 읽기, 디스크 제작·분해 표시·분해 반영을 확인했다(raw socket 캡처 동작). 엔진 삭제(재련 재료 소모 등)는 같은 규칙으로 처리하지만 실측은 미확인.
- 디스크 플래너와 연결됨(플래너 README "실시간"). Windows 시작 때 자동 실행은 하지 않기로 함(2026-12-04 소유자).

## 사용법
받기: GitHub 릴리즈의 [zzz-live-capture.zip](https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip)(파이썬 공식 embeddable 포함, 설치 불필요). 압축을 푼 폴더에서 아래대로 실행한다.

1. `run.bat` 실행(관리자 권한을 요청한다). 창은 켜 둔다. 실행할 때마다 GitHub 공개본과 비교해 바뀐 프로그램·자료(`assets/`) 파일을 자동으로 받는다(결과·기록은 그대로). 그 밖에는 외부에서 아무것도 받지 않는다.
2. 게임에 로그인한다. 이미 로그인했으면 로그아웃 후 다시 로그인한다.
3. 창에 "에이전트·디스크·엔진 N개 읽음"이 나오면 `outputs/zod.json`이 만들어진다. 이후 변경은 "변경 반영"으로 나온다.

4. [디스크 플래너](../PLANNER.md)를 열어 두면 위쪽 "실시간" 버튼으로 자동 반영된다.

재해석: `py -I -X utf8 zzz_live_capture.py --replay captures/<파일>.zcap` (관리자 권한 불필요). 패치 직후 자료가 늦게 갱신됐을 때 쓴다. `--serve`를 붙이면 재생 뒤 HTTP를 계속 열어 플래너 시험에 쓴다.
- ZOD 디스크에 원본에 없는 `id`(`zzz_disc_<uid>`)를 넣는다. 플래너가 갱신 사이 같은 디스크를 찾는 데 쓴다.

## 구성
| 파일 | 내용 |
|---|---|
| `update.py` | 자동 업데이트: 공개본 `live-capture/version.json`(버전·파일별 sha256, `publish_github.py`가 만듦)과 비교해 바뀐 파일만 받아 확인 뒤 교체. `version.json`이 없는 작업 공간 원본에서는 아무것도 안 함. `run.bat`은 실행 중 교체 위험이 있어 자동으로 바꾸지 않는다(고치면 릴리즈 zip을 다시 받아야 함). `run.bat`은 `python\python.exe`(릴리즈 zip)가 있으면 그것을, 없으면 설치된 `py`를 쓴다 |
| `zzz_live_capture.py` | 실행·자료 저장·로컬 HTTP |
| `zlc/capture.py` | raw socket 캡처(UDP 20501), `.zcap` 기록·재생 |
| `zlc/kcp.py` | KCP 조각 조립(헤더 28바이트) |
| `zlc/crypto.py` | 초기·세션 XOR 패드(MT19937-64), .NET Random, RSA |
| `zlc/session.py` | 로그인 감지·세션 키 도출·복호화·변경 알림 |
| `zlc/account.py` | 계정 상태, ZOD 출력 |
| `zlc/assets.py` | `assets/`의 `datamine.json`·`nap.json`(원본 저장소)·이름 자료(nanoka) 읽기. 사용자 PC는 받지 않고 배포본 것을 쓴다. 배포하는 사람만 패치 때 `py -I -X utf8 zzz_live_capture.py --refresh-assets`로 새로 받아 배포한다 |

`assets/`(받은 자료, `publish_github.py`가 공개본에 복사), `outputs/`, `captures/`, `logs/`는 작업 공간 git에 커밋하지 않는다.

## 원리와 주의점
- 세션 키 = 서버 키 ^ 클라이언트 키. 서버 키는 로그인 응답 안에 클라이언트 RSA 공개키로 암호화되어 온다. 클라이언트 키는 로그인 시각(초)으로 시드한 .NET Random이며, 서버 키 아래 32비트가 같은 기준의 시각이라 그 근처 몇십 개만 시험하면 된다.
- 프로그램을 켜기 전에 로그인한 세션은 읽을 수 없다. 서버 키 위 32비트가 무작위이고 로그인 응답에만 있기 때문이다. 이때는 재로그인한다.
- 게임 패치 뒤에는 원본 저장소가 `datamine.json`·`nap.json`을 갱신할 때까지 못 읽을 수 있다(배포하는 사람이 `--refresh-assets` 뒤 배포). `captures/`의 기록으로 나중에 다시 해석할 수 있다.
- `captures/*.zcap`에는 계정 정보가 담긴 원시 패킷이 있다. 밖으로 보내지 않는다. 최근 10개만 남긴다.
- 변경 알림으로 들어온 에이전트·디스크·엔진은 통째로 교체한다.
- 디스크 잠금·버림은 datamine.json에 없어 3.4 캡처로 실측한 디스크 필드 번호(5 = 잠금, 12 = 버림, 13 = 새로 얻음)를 `zlc/account.py`에 고정했다. 패치로 번호가 바뀌면 다시 찾아야 한다. 엔진 잠금은 아직 읽지 않는다(항상 false).
- 분해 등 삭제는 변경 알림의 아이템 칸 정수 목록에 uid만 온다(3.4: 8번 칸). 칸 번호는 패치마다 바뀌므로 고정하지 않고, 목록 값이 전부 보유 중인 디스크(또는 엔진) uid이고 같은 알림에 새 정보로 오지 않을 때만 지운다. 디스크·엔진 uid는 번호 체계를 같이 써서 겹치지 않는다(실측). 정수 칸은 `logs/sync_debug.log`에 남는다.
- 로컬 HTTP(127.0.0.1:8772)는 브라우저 요청 중 플래너 주소(`https://hosik-5.github.io`)와 `http://127.0.0.1`·`localhost` 페이지만 허용한다(`zlc/server.py`). 다른 웹사이트·`file://`로 연 플래너(Origin null)·DNS 리바인딩은 403. 로컬 파일로 연 플래너는 실시간 대신 JSON 불러오기를 쓴다.
- raw socket은 IPv4만 받는다. 게임이 IPv6로 연결되면 못 받는다(미확인).
