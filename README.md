# 젠존제 디스크 플래너 + 실시간 캡처

- **디스크 플래너**: https://hosik-5.github.io/zzz-disc-planner/ (설치 없이 브라우저에서 열림)
- **실시간 캡처**: [`live-capture/`](live-capture/README.md) (Windows PC에서 실행하는 파이썬 프로그램)

## 쓰는 법
1. 실시간 캡처를 받는다: [zzz-live-capture.zip](https://github.com/hosik-5/zzz-disc-planner/releases/latest/download/zzz-live-capture.zip) (파이썬 포함, 설치 불필요). 압축을 푼다.
2. 압축 푼 폴더의 `run.bat` 을 실행한다(관리자 권한 요청). 창은 켜 둔다. 실행할 때마다 새 버전을 자동으로 받는다.
   - Windows가 "PC 보호" 창을 띄우면 "추가 정보 → 실행"을 누른다.
3. 게임에 로그인한다(이미 로그인했으면 다시 로그인).
4. 플래너 페이지를 열고 위쪽 "실시간" 버튼을 켠다. 크롬이 "로컬 네트워크 접근"을 물으면 허용한다.
   - 연결이 안 되면 압축 푼 폴더의 `outputs/zod.json` 을 플래너의 "JSON 불러오기"로 직접 불러온다.

## 주의
- 계정 자료는 내 PC 안에서만 오간다. 캡처는 `127.0.0.1` 로만 자료를 내보내고, 플래너는 받은 자료를 브라우저 localStorage 에만 저장한다.
- 게임 통신을 읽는 비공식 도구다. 사용 책임은 사용자에게 있다.
- 패킷 해석 방식은 [zzz_packet_capture](https://github.com/AleXu224/zzz_packet_capture)(MIT)를 참고했다. 게임 자료·이미지는 nanoka(static.nanoka.cc), 이잘키 세팅은 원작자 공개 시트에서 가져왔다.
