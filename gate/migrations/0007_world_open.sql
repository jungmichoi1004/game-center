-- v34 열린 세계 수를 서버에도 저장(기기·브라우저가 바뀌어도 이어서 다음 세계로)
ALTER TABLE players ADD COLUMN world_open INTEGER NOT NULL DEFAULT 1;
