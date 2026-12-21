# ZZZ 실시간 캡처

게임 통신을 읽어 내 계정의 에이전트·디스크·W-엔진을 [디스크 플래너](https://zzz-disc-planner.hosik.workers.dev/)로 보낸다.

1. `zzz-live-capture.exe` 를 실행한다(관리자 권한 요청). 창은 켜 둔다.
   - Windows가 "PC 보호" 창을 띄우면 "추가 정보 → 실행"을 누른다.
2. 게임에 로그인한다(이미 로그인했으면 다시 로그인).
3. 플래너 위쪽 "실시간" 버튼을 켠다. 크롬이 "로컬 네트워크 접근"을 물으면 허용한다.
   - 연결이 안 되면 이 폴더의 `outputs/zod.json` 을 플래너의 "JSON 불러오기"로 불러온다.
4. 새 버전이 나오면 창에 안내가 나온다. [zzz-live-capture.zip](https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip) 를 다시 받아 같은 폴더에 덮어쓴다.

계정 자료는 내 PC 안에서만 오간다(`127.0.0.1`). 게임 통신을 읽는 비공식 도구이며 사용 책임은 사용자에게 있다.
예전 판(파이썬 포함) 폴더에 덮어썼다면 이제 `zzz-live-capture.exe` 로 실행하고, 남은 `run.bat`, `python/`, `zlc/`, `*.py` 는 지워도 된다.
