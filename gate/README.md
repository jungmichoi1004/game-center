# 불사의 문 (GATE OF WISDOM) — 0단계 시제품

- **목표**: 원브레인월드 연계 힐링 어드벤처. 0단계는 "모바일에서 고화질 그림+소리가 가능한가" 확인용.
- **배포**: https://gate-of-wisdom.pages.dev (Cloudflare Pages 별도 프로젝트 `gate-of-wisdom`, BYOK)
- **brain-touch-games 와 완전히 분리**: 별도 CF 프로젝트, 별도 빌드, 상위 DB/비밀값 사용 안 함. 로그인·크레딧 연동은 2단계.

## 방식 (2.5D)
- 그림은 AI(gpt-image-2.5)로 그리고 Three.js 공간에 판(sprite)으로 세움. 조명 계산 없음(그림에 그려져 있음).
- 캐릭터 동작은 AI 영상(Kling v3)을 녹색 배경으로 만든 뒤 프레임을 잘라 스프라이트로 사용(걷기 18프레임, 합장 29프레임).
- 소리: ElevenLabs 자연음·효과음·배경음악, Web Audio 3채널(음악/자연/효과) 개별 음량.
- 화질 3단계(낮음/보통/높음) + 자동: 기기 메모리·코어로 시작 단계를 고르고, 2초 평균 26fps 미만이면 한 단계 낮춤.

## 현재 기능 (0단계)
- 타이틀(로딩 진행률) → 「여행 시작」(아이폰 소리 허용) → 알아차림의 숲 끝없는 숲길 자동 걷기
- 걷기/멈추기, 좌우 이동(◀ ▶ 버튼, 스와이프), 합장 인사(동작+풍경 소리), 발소리 동기화
- 빛나는 연꽃 줍기(개수만, 크레딧 없음), 흰 사슴 등장 알림, 꽃잎 날림
- 설정: 음악/자연/효과음 음량, 음소거, 화질 선택
- 주소 뒤에 `?fps` 를 붙이면 fps·화질·해상도·draw call 표시

## 아직 없음
- 로그인/크레딧(원브레인월드 연동), 다른 접속자(Durable Objects), 스님·가르침, 관문 문제, 장애물, 나머지 9개 세계

## 개발
```bash
cd gate
npm run assets      # (원본이 /home/user/gate-src/raw 에 있을 때) 자원 재가공
npm run build       # dist/ 생성
pm2 start ecosystem.config.cjs   # :3100 미리보기(정적 서버)
node tests/e2e.mjs  # 모바일 에뮬 3종 42항목
# 배포
cd dist && npx wrangler pages deploy . --project-name gate-of-wisdom --branch main --commit-dirty=true
```
※ 배포는 상위 wrangler.jsonc(brain-touch-games) 를 읽지 않도록 dist 사본 폴더에서 실행한다.

## 용량
- 전체 약 4.7 MB (이미지 2.9 MB, 소리 1.7 MB, 코드 0.55 MB). 자원은 1년 캐시(`?v=` 버전).
