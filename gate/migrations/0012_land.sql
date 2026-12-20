-- v41 넓은 땅: 길벗이 어느 건물·동굴 안에 있는지(inr = b12), 방금 찾은 보물 소식(tr = 'big:연꽃 연못', tr_at)
ALTER TABLE presence ADD COLUMN inr TEXT;
ALTER TABLE presence ADD COLUMN tr TEXT;
ALTER TABLE presence ADD COLUMN tr_at INTEGER;
