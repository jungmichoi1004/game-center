# 리소스 라이선스 목록

| 리소스 | 출처 | 라이선스 |
|---|---|---|
| 모든 효과음 (배치·선택·복귀·줄 제거 화음·콤보 음계·퍼펙트·최고기록·레벨업·게임종료) | `client/audio.ts`에서 Web Audio API로 실시간/사전 합성 — 자체 제작, 외부 음원 파일 없음 | 프로젝트 소유 |
| 배경음악 (D장조 앰비언트, 생성형) | `client/audio.ts` `AmbientMusic` — 자체 제작 알고리즘 | 프로젝트 소유 |
| 블록 그래픽 (Crystal/Jelly/Flat/Gem 스타일) | `client/theme.ts` Canvas 2D 코드로 생성 — 자체 제작 | 프로젝트 소유 |
| BRAIN TOUCH 로고 / 앱 아이콘 | `public/static/icons/logo.svg` (SVG 자체 제작), PNG는 rsvg-convert로 변환 | 프로젝트 소유 |
| UI 아이콘 (홈/설정/트로피 등) | `src/page.ts` 인라인 SVG — 자체 제작 | 프로젝트 소유 |
| 폰트 | 기기 시스템 폰트 사용 (외부 웹폰트 미사용) | 해당 OS |

## 오픈소스 의존성 (빌드/서버)
| 패키지 | 용도 | 라이선스 |
|---|---|---|
| hono | 서버 API 프레임워크 | MIT |
| vite, @hono/vite-build, @hono/vite-dev-server | 빌드 | MIT |
| esbuild | 클라이언트 번들 | MIT |
| wrangler, @cloudflare/workers-types | Cloudflare 개발/배포 | MIT OR Apache-2.0 |
| vitest, playwright, typescript | 테스트/타입검사 (개발 전용) | MIT / Apache-2.0 |

클라이언트 런타임 외부 라이브러리 0개 (CDN 미사용). Block Blast!의 코드·그래픽·사운드·로고는 일절 사용하지 않았습니다.
