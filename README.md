# ZZZ 디스크 플래너 + 실시간 캡처

- **디스크 플래너**: https://zzz-disc-planner.hosik.workers.dev/ (설치 없이 브라우저에서 열림)
- **실시간 캡처**: Windows PC에서 실행하는 프로그램. 이 저장소의 [릴리즈](https://github.com/hosik-5/zzz-disc-planner/releases/latest)에서만 배포한다.

## 쓰는 법
1. 실시간 캡처를 받는다: [zzz-live-capture.zip](https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip) (설치 불필요). 같은 릴리즈의 `zzz-live-capture.zip.sha256` 과 확인값을 비교할 수 있다. 압축을 푼다.
2. 압축 푼 폴더의 `zzz-live-capture.exe` 를 실행한다(관리자 권한 요청). 창은 켜 둔다. 새 버전이 나오면 창에 안내가 나온다. 그때 위 zip을 다시 받아 같은 폴더에 덮어쓴다(자동으로 받지 않음).
   - Windows가 "PC 보호" 창을 띄우면 "추가 정보 → 실행"을 누른다.
3. 게임에 로그인한다(이미 로그인했으면 다시 로그인).
4. 플래너 페이지를 열고 위쪽 "실시간" 버튼을 켠다. 크롬이 "로컬 네트워크 접근"을 물으면 허용한다.
   - 연결이 안 되면 압축 푼 폴더의 `outputs/zod.json` 을 플래너의 "JSON 불러오기"로 직접 불러온다.

## 주의
- 계정 자료는 내 PC 안에서만 오간다. 캡처는 `127.0.0.1` 로만 자료를 내보내고, 플래너는 받은 자료를 브라우저 localStorage 에만 저장한다.
- 게임 통신을 읽는 비공식 도구다. 사용 책임은 사용자에게 있다.
- 소스는 공개하지 않는다. 이 저장소 릴리즈 밖에서 받은 캡처나 수정판은 공식 배포가 아니다.
- 예전 판(파이썬 포함)을 쓰던 사람은 새 zip을 받아 `zzz-live-capture.exe` 로 실행한다. 예전 폴더에 덮어썼다면 남은 `run.bat`, `python/`, `zlc/`, `*.py` 는 지워도 된다.
