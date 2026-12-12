-- 기억의 마을 2차: 장보기 / 얼굴과 이름 / 약속 / 무엇이 바뀌었나 per-kind counters
ALTER TABLE memory_sessions ADD COLUMN shop_units INTEGER;
ALTER TABLE memory_sessions ADD COLUMN shop_correct INTEGER;
ALTER TABLE memory_sessions ADD COLUMN names_units INTEGER;
ALTER TABLE memory_sessions ADD COLUMN names_correct INTEGER;
ALTER TABLE memory_sessions ADD COLUMN appt_units INTEGER;
ALTER TABLE memory_sessions ADD COLUMN appt_correct INTEGER;
ALTER TABLE memory_sessions ADD COLUMN change_units INTEGER;
ALTER TABLE memory_sessions ADD COLUMN change_correct INTEGER;
