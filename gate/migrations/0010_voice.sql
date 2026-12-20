-- v40 목소리로 이야기하기 (함께성장 일상토크의 Cloudflare Realtime SFU 음성 연결을 옮겨 옴)
-- talks.voice: 0 = 글·인사말만 · 1 = voice_asker 가 목소리로 청함 · 2 = 목소리 대화 열림
ALTER TABLE talks ADD COLUMN voice INTEGER NOT NULL DEFAULT 0;
ALTER TABLE talks ADD COLUMN voice_asker INTEGER;
-- 지금 음성 방에 있는 사람(일상토크 sfu_members 와 같은 모양). 15초 넘게 소식이 없으면 빠진 것으로 본다.
-- room = 'p<a>_<b>'(둘이 이야기) · 나중에 정자 모임·팀 놀이 방도 같은 표를 쓴다. 소리는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS voice_members (
  pid            INTEGER PRIMARY KEY,
  room           TEXT NOT NULL,
  publisher      TEXT,
  subscriber     TEXT,
  tracks         TEXT NOT NULL DEFAULT '[]',
  pending_tracks TEXT NOT NULL DEFAULT '[]',
  seen_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_members_room ON voice_members(room, seen_at);
