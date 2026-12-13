# 문제·가르침 콘텐츠 (나중에 고칠 수 있는 구조)

- 파일 하나 = 세계 하나 (`w1.json` = 알아차림의 숲). 게임은 빌드 때 이 JSON 을 그대로 읽는다.
- 고칠 때는 해당 문제의 내용을 바꾸고 `version` 을 1 올리고 `review` 에 기록을 남긴다. `id` 는 절대 바꾸지 않는다(이력·통계 연결용).
- 운영에서 빼려면 `status` 를 `retired` 로 바꾼다(지우지 않음).
- `node ../tests/content-check.mjs` 로 형식·중복·길이·정답 위치를 자동 점검한다(빌드 전 필수).

## 필드
| 필드 | 뜻 |
|---|---|
| id | `W1-001` 형식, 영구 고유 |
| concept | 개념 ID(가르침과 연결). 예 `MED-RETURN` |
| field | 불교 / 명상 / 뇌과학 / 융합 |
| level | 1 입문 · 2 기초 · 3 중급 |
| q, choices(4), answer(0~3) | 문제, 보기, 정답 위치(게임에서는 보기 순서를 섞어서 보여줌) |
| hints[2] | 1단계(관련 개념), 2단계(구체적 도움) |
| explain | 정답 해설(정답을 맞히거나 통과한 뒤에만 보여줌) |
| refs | 참고자료. `check:true` 는 서지 세부 확인이 더 필요한 것 |
| status | `ai_draft` → `ai_verified`(운영) → `expert_reviewed` / `retired` |
| review | 검토자·날짜·메모 기록 |
| version | 수정할 때마다 +1 |

## 검증 방식 (2026-12-13 현재)
1. Claude(작성 AI)가 작성 → 2. 자동 점검(content-check) → 3. 체크리스트 재검토
   (정답이 하나뿐인가 / 오답이 확실히 틀렸나 / 과장·단정 표현은 없나 / 사실·해석 구분 / 화면 길이)
4. **독립 AI 교차검증(GPT 등)은 아직 못 함** — 샌드박스의 LLM API 키가 401. 키를 넣으면 `tests/content-crosscheck.mjs` 로 돌릴 예정.
