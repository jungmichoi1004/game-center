-- 원브레인월드 캐릭터 얼굴 (2026-12-13 A안): 입장권 char_id (^[a-z0-9_]{1,24}$) 를 저장해 아바타 자리에 얼굴을 보인다.
-- 값이 없거나 형식이 다르면 NULL → 기존 기본 표시. 들어올 때마다 월드 값으로 갱신.
ALTER TABLE users ADD COLUMN char_id TEXT;
