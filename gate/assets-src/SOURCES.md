# 불사의 문 0단계 — 자원 출처 (모두 AI 생성, 2026-12-13)

원본 파일은 저장소 밖 `/home/user/gate-src/raw` 에 둔다(용량 문제로 git 제외). 아래 주소에서 다시 받을 수 있다.

| 파일 | 만든 AI | 원본 주소 |
|---|---|---|
| char_back.png (캐릭터 기준 뒷모습) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/k3eoJ7nr |
| sky.png (하늘·원경) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/X5APyaNv |
| ground.png (숲길 바닥) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/88fhJoOy |
| tree_pine.png | gpt-image-2.5 | https://www.genspark.ai/api/files/s/7fCwpAjj |
| tree_cherry.png | gpt-image-2.5 | https://www.genspark.ai/api/files/s/ysmqUTw1 |
| props.png (석등·흰사슴·연꽃·바위·덤불·고사리) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/Gq4ldjUE |
| title.png (타이틀) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/wcRuW8jZ |
| walk_back.mp4 (걷기, 녹색 배경) | Kling v3 pro | https://www.genspark.ai/api/files/s/KIsAS6y4 |
| hapjang_back.mp4 (합장, 녹색 배경) | Kling v3 pro | https://www.genspark.ai/api/files/s/xiKoWfWw |
| amb_forest.mp3 (숲 자연음) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/VnQFha4f |
| sfx_chime.mp3 (풍경) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/UlEbRX3c |
| sfx_lotus.mp3 (연꽃 줍기) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/1Q2ERT8f |
| sfx_steps.mp3 (발소리) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/KtDijQs1 |
| bgm_forest.mp3 (가야금·대금 배경음악) | ElevenLabs Music | https://www.genspark.ai/api/files/s/WmQVRPxV |

가공 순서: `python3 build_sprites.py` → `python3 build_images.py` → `python3 build_audio.py` (결과는 `public/assets/`).

## v2 추가 (2026-12-13, 대표님 피드백 반영)
| 파일 | 만든 AI | 원본 주소 |
|---|---|---|
| pavilion.png (정자) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/IrIVaqAZ |
| pagoda.png (석탑) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/6Qusdd7k |
| gate.png (일주문 정면) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/QpTNcwvs |
| bamboo_band.png (대나무 숲) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/7anqPWBe |
| forest_band.png (먼 숲) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/tXTK7qJu |
| water.png (계곡 물) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/nxgF8A8N |
| plants.png (풀·꽃 8종) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/dE3EaRp2 |
| stream_rocks.png (물가 바위) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/DvTPfaVP |
| tree_zelkova.png (느티나무) | gpt-image-2.5 | https://www.genspark.ai/api/files/s/vKKIMzNI |
| amb_stream.mp3 (계곡 물소리) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/3RtWtmj0 |
| amb_bamboo.mp3 (댓잎 바람) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/cLCeu5qu |
| sfx_bell.mp3 (범종) | ElevenLabs SFX | https://www.genspark.ai/api/files/s/HqvG2p3w |

## v4 — 일주문 문지기 물음 (2026-12-13)
| 자원 | 원본 | 가공 |
|---|---|---|
| keeper.webp (문지기) | https://www.genspark.ai/api/files/s/ipe5XDL5 | build_images.py (maxh 900) |
| gate_open.webp (열린 일주문) | https://www.genspark.ai/api/files/s/gZ1uRHKQ | build_images.py (maxw 1280) |
| sit.webp (앉아 명상, Kling v3 그린스크린) | https://www.genspark.ai/api/files/s/eJGiE5Fq | build_sprites.py (26프레임 8fps) |
| sfx_gate_open.mp3 | https://www.genspark.ai/api/files/s/r2VKG1aT | build_audio.py |
| sfx_moktak.mp3 | https://www.genspark.ai/api/files/s/MHZggU1r | build_audio.py (peak 0.8) |

## v7 — 강 건너기 · 도인 합장 (2026-12-13)
| 자원 | 원본 | 가공 |
|---|---|---|
| keeper_bow.webp (도인 합장·답례, Kling v3 pro 그린스크린, 시작 그림 keeper_green.png) | https://www.genspark.ai/api/files/s/osXITTWD (시작 그림 https://www.genspark.ai/api/files/s/lDRRDLAz) | build_sprites.py (41프레임 8fps) |
| bridge_deck.webp (다리 널판) | https://www.genspark.ai/api/files/s/g6nWvpxd | build_images.py |
| bridge_rail.webp (다리 난간, 그린스크린) | https://www.genspark.ai/api/files/s/4v1MTgkx | build_images.py (기둥 가운데에서 잘라 반복) |
| sfx_steps_wood.mp3 (나무다리 발소리) | https://www.genspark.ai/api/files/s/2OT0RshN | build_audio.py (8개 샘플) |

## v16 (2026-12-17) — ChatGPT 이미지 생성(대표님 계정, Claude 앱 안 브라우저)
원본: `/home/user/gate-src/ai` (프로젝트 파일 `gate-v8/ai-art` 사본). 프롬프트는 프로젝트 파일 `gate-v8/그림-주문서.md` 기반.
| 파일 | 내용 |
|---|---|
| monk.webp / girl.webp / boy.webp / runner.webp / nun.webp / woodboy.webp / bigmonk.webp | 캐릭터 앞·뒤 시트(후보 7명) |
| monk_walk.webp · monk_hap.webp · monk_sit.webp | 동자승 뒷모습 걷기·합장·앉기 8장(4x2) |
| squirrel.webp | 다람쥐 앉음·달림 |
| cheonwang.webp · cheonwang_open.webp | 천왕문 닫힘·열림(같은 구도) |
| trees_a.webp · trees_b.webp · props.webp | 새 나무 8종 · 바위/소품 6종 |

## v17 (ChatGPT, 2026-12-16)
| 파일 | 내용 |
|---|---|
| tigergirl/hikergirl/scholar/islandgirl(+_walk/_hap/_sit).webp | 아이 4명 앞뒤 시트와 뒤에서 본 걷기·합장·앉기 8장 |
| floor.webp | 숲 바닥 소품 8종 |
| hare.webp | 산토끼(앉음·뜀) |
모두 녹색(#00B140) 배경, 저장소 밖 원본은 프로젝트 파일 gate-v8/ai-art.

## v18 (ChatGPT, 2026-12-16)
| 파일 | 내용 |
|---|---|
| girl/boy/runner/nun/woodboy/kiteboy/bigmonk(_walk/_hap/_sit).webp | 7명 뒤에서 본 걷기·합장·앉기 8장 |
| bigmonk_bow.webp | 큰스님 앞모습 답례 8장(천왕문 문지기) |
모두 녹색(#00B140) 배경, 원본은 프로젝트 파일 gate-v8/ai-art.

## v19 (ChatGPT, 2026-12-16)
| 파일 | 내용 |
|---|---|
| obstacles.webp | 장애물 3종(이끼 통나무 · 바위 두 개 · 큰 쓰러진 나무) |
| pheasant.webp | 꿩(서 있음 · 날아오름) |
| raccoon.webp | 너구리(앉음 · 종종걸음) |
모두 녹색(#00B140) 배경, 원본은 프로젝트 파일 gate-v8/ai-art.

## v33 아바타 기념사진 (`build_selfie.py`)
| 결과 | 원본 |
|---|---|
| pose_{아이}.webp · pose_danho.webp | 아이 12명 정면 그림(왼쪽 절반) · keepers/keeper_danho.webp — 프로젝트 파일 gate-v8/ai-art |
| selfie_bg.webp | world3/bg_far.webp + terrain/moss_stone.webp + cheonwang.webp + 현판 「천불암」(나눔명조 ExtraBold, OFL) |
얼굴 보정(client/beautify.ts)은 GPUPixel(github.com/pixpark/gpupixel, Apache-2.0)의 미용 필터 방식을 참고해 새로 쓴 코드.
