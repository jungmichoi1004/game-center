-- v45 넓은 땅의 실제 좌표(m). 큰길에서 먼 곳은 (d, x) 거리가 실제 거리와 크게 달라서, 말 걸기·목소리 거리 확인을 이 값으로 한다
ALTER TABLE presence ADD COLUMN wx REAL;
ALTER TABLE presence ADD COLUMN wz REAL;
