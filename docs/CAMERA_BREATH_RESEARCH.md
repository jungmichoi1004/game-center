# 카메라 따라 하기 명상 — 조사 메모 (2026-12-14)

## 한 줄 결론
- **「내 얼굴을 보며 입 모양(입 벌림)으로 따라 하기」는 브라우저만으로 만들 수 있다.** (MediaPipe Face Landmarker, 폰 안에서만 계산)
- **「코로 들이쉬는지」는 카메라로 믿을 만하게 알 수 없다.** 소리 없이 코로 마시는 것은 얼굴에 거의 드러나지 않는다.
- 숨의 크기(가슴·어깨 움직임)나 얼굴 색 변화로 호흡수를 재는 연구·코드는 있으나, 조명·움직임에 약하고 앉아서 눈 감는 명상과 맞지 않는다.

## 찾은 것
| 이름 | 방식 | 쓸 만한가 |
|---|---|---|
| MediaPipe Face Landmarker (google-ai-edge/mediapipe) | 얼굴 478점 + 표정 값(jawOpen, mouthClose, mouthPucker 등), 브라우저 실행 | **입 벌림/다묾 인식에 적합.** 코 호흡 직접 인식은 불가 |
| MediaPipe Pose | 어깨·가슴 위치 | 어깨 오르내림으로 호흡 추정 가능하나 폰을 멀리 세워야 함 |
| kevroy314/respmon (Python) | 영상 확대 + 광학 흐름으로 호흡수 | 서버/PC용. 브라우저에 그대로 못 씀 |
| QiuZhaopeng/CV2_heartbeat_breathing_detection | 이마 색 변화 | 만든 사람도 조명·정지 조건 때문에 제품에 못 썼다고 적음 |
| 브라우저 호흡수 측정 데모(MediaPipe+JS, 영상/Reddit) | 어깨/가슴 움직임 | 데모 수준 |
| Camera Vitals (cameravitals.github.io) | 카메라로 맥박·호흡 연구 모음 | 논문 참고용 |

## Emo-Zoom(함께성장)에 이미 있는 것
- 공개 주소 `https://emo-zoom.pages.dev/mediapipe/face_landmarker.task` (약 3.7MB), `…/mediapipe/wasm/vision_wasm_internal.wasm` (약 14.9MB) 가 열려 있다. → MediaPipe Face Landmarker 를 **자체 파일로 서비스**하는 구조.
- 세션 기록상 브레인토크는 얼굴 분석을 기본 켬으로 쓰고, 영상·소리는 저장하지 않는다고 안내.
- 소스 폴더(`emo-zoom-src`)는 이 샌드박스에 없어 **분석 코드 자체는 읽지 못했다.** 필요하면 해당 허브 세션에서 파일을 받아야 한다.

## 만든다면 (제안, 아직 구현 안 함)
1. 기본은 **카메라 꺼짐**. 「내 얼굴 보며 따라 하기(선택)」를 눌러야 켜짐. 영상은 서버로 보내지 않고 폰 안에서만 쓴다고 화면에 표시.
2. 인식은 **입 모양만**: 내쉬기·허밍 구간에 입이 열렸는지/다물었는지(jawOpen, mouthClose). 들이쉬기 구간은 「입 다묾」이면 잘 따라 하는 것으로 본다.
3. 점수·순위·판정 없음. 화면에는 부드러운 안내만(예: 「입을 조금 열고 후~」). 보상·완료 판정에는 쓰지 않는다.
4. 파일 크기: wasm 15MB + 모델 3.7MB. 처음 켤 때만 내려받기(Wi-Fi 안내), 서비스워커에 미리 담지 않는다.
5. 건강 효과·진단 표현 금지(「의학적 진단·치료를 대신하지 않습니다」 유지).

## 위험·한계
- 조명이 어둡거나 마스크·수염·옆얼굴이면 인식이 흔들림. 눈 감고 하는 명상 특성상 화면을 안 볼 수도 있음.
- 얼굴 영상은 민감 정보 → 저장·전송 없음이 전제. 업로드 금지.
- 오래 켜 두면 폰이 뜨거워지고 배터리 소모가 큼 → 호흡 구간에서만 낮은 프레임으로 돌린다.

---

## 추가 확인 (2026-12-14) — Emo-Zoom GitHub 와 실험 페이지

### Emo-Zoom GitHub (`jungmichoi1004/Emo-Zoom`) 확인 결과
- 브랜치 3개(`main`, `feature/host-mute-recording`, `feature/mobile-meeting-layout`) 모두 검색: **얼굴 인식 코드(FaceLandmarker·mediapipe·blendshape)가 없다.**
- 그 저장소는 뇌파(EEG) + 화상 수업(LiveKit) 앱이다. 카메라는 LiveKit 이 켠다(`setCameraEnabled`) — 얼굴 읽기와 무관.
- 얼굴 분석 코드는 허브 대화 기록에 있는 다른 작업 폴더(`public/mediapipe`, `src/analysis`)에 있었던 것으로 보이며 GitHub 에는 올라와 있지 않다.
- 그래서 포켓명상은 **MediaPipe Tasks Vision 을 직접** 쓴다 (모델·WASM 주소만 참고).

### 실험 페이지 `/games/meditation/lab`
- 코드: `src/meditation/signals.ts`(순수 계산, 시험 18개), `client/meditation/lab/{engine,main}.ts`, `public/static/meditation-lab.css`
- 읽는 신호: 입 모양(jawOpen·pucker), 머리 끄덕임(pitch)·위아래·얼굴 크기 변화(숨과 같이 가는지, 지연 시간 포함), 눈 깜빡임, 고요함, 측정 품질(얼굴·밝기·거리·움직임)
- 화면 3가지: 거울 / 계기판 / 고요 (`?design=`). 호흡 3가지(`?program=`).
- 모의 신호 `?mock=1[&auto=1]` 는 **화면 확인용**일 뿐, 실제 사람에게 맞는지의 증거가 아니다.
- 기준값(깜빡임 0.5/0.3, 입 0.25/0.4, 고요 0.06/0.2, 품질 문턱)은 **임시**. 실제 사람 영상으로 정해야 한다.
- 개인정보: 영상은 기기 안에서만, 저장·전송 없음. 바깥으로 나가는 요청은 도구 받기(jsdelivr, storage.googleapis.com) GET 두 곳뿐. 카메라 권한은 이 경로에서만 허용(`Permissions-Policy`).
- 실제 출시 전에는 도구(약 4MB wasm+model)를 **우리 서버로 옮겨야** 한다(외부 CDN 의존 제거).

