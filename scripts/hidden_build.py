#!/usr/bin/env python3
"""숨은그림/틀린그림 장면 빌드 스크립트.
원본(sNN_a.png)과 AI가 고친 그림(sNN_raw.png)에서 '고른 차이'만 원본 위에 붙여
최종 아래 그림(sNN_b)을 만들고, 차이 좌표/숨은 물건 좌표를 JSON으로 저장한다.
"""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

W, H = 1168, 880
SRC = 'assets-src/hidden/batch1'
OUT = 'assets-src/hidden/batch1/out'
FONT = '/usr/share/fonts/truetype/nanum/NanumSquareRoundB.ttf'

# kind: remove(없어짐) / color(색 바뀜) / change(모양 바뀜)
SCENES = [
 dict(id='s01', chapter=1, title='저녁 준비하는 부엌',
  diffs=[('cat','의자 위 고양이','remove',(980,455,1160,735)),
         ('clock','벽시계','remove',(805,5,935,135)),
         ('apples','사과 바구니','remove',(0,630,190,800)),
         ('kettle','주전자 색','color',(188,676,324,828)),
         ('pot','냄비 색','color',(75,285,210,395))],
  spare=[('sweater','아저씨 스웨터 색','color',(705,170,990,530)),
         ('apron','앞치마 색','color',(228,215,388,558))],
  items=[('ladle','국자',(12,55,72,228)),('mitt','오븐 장갑',(92,128,150,226)),('onion','양파',(20,400,80,462)),
         ('ricecooker','밥솥',(0,498,124,640)),('kimchi','김치통',(120,535,240,632)),('plant','창가 화분',(665,158,740,248)),
         ('bowl','밥그릇',(706,524,780,580)),('rack','식기 건조대',(366,243,518,333))],
  kk=(600,300)),
 dict(id='s02', chapter=1, title='거실 TV 앞 저녁',
  diffs=[('dog','잠자는 강아지','remove',(765,680,1012,815)),
         ('tangerine','귤 바구니','remove',(330,545,470,645)),
         ('tv','TV 화면','change',(855,205,1125,400)),
         ('fan','선풍기','remove',(1070,395,1168,700)),
         ('cushion','쿠션 색','color',(0,370,140,560))],
  spare=[('lamp','스탠드','remove',(285,55,420,250)),('sweater','아주머니 옷 색','color',(225,250,415,445))],
  items=[('remote','리모컨',(116,514,204,545)),('glasses','안경',(458,588,534,634)),('cup','찻잔',(426,488,480,550)),
         ('newspaper','신문',(520,588,680,680)),('yarn','뜨개 바구니',(918,542,1064,665)),('calendar','달력',(895,20,1003,165)),
         ('photo','가족사진',(50,42,211,188)),('slippers','슬리퍼',(96,741,265,826))],
  kk=(700,250)),
 dict(id='s03', chapter=1, title='베란다 화분 가꾸기',
  diffs=[('cat','창가 고양이','remove',(78,182,180,365)),
         ('bird','참새','remove',(1052,212,1142,300)),
         ('bucket','양동이','remove',(30,668,232,876)),
         ('stool','의자 색','color',(972,650,1168,880)),
         ('can','물뿌리개 색','color',(296,340,468,480))],
  spare=[('hat','모자 색','color',(296,62,536,212)),('sunflower','해바라기','remove',(575,150,738,340))],
  items=[('trowel','모종삽',(450,772,557,849)),('gloves','장갑',(818,772,941,857)),('soil','흙 포대',(750,526,926,772)),
         ('can','물뿌리개',(312,350,456,464)),('sunflower','해바라기',(542,174,725,310)),('bird','참새',(1056,219,1141,296)),
         ('stool','파란 의자',(988,657,1168,865)),('bucket','양동이',(42,680,211,865))],
  kk=(930,420)),
 dict(id='s04', chapter=1, title='손주가 놀러 온 날',
  diffs=[('teddy','곰 인형','remove',(18,455,172,648)),
         ('ball','줄무늬 공','remove',(172,540,280,646)),
         ('train','장난감 기차','remove',(380,695,662,808)),
         ('horse','흔들말','remove',(1040,240,1168,450)),
         ('backpack','가방 색','color',(980,360,1168,602))],
  spare=[('balloon','풍선 색','color',(925,18,1130,172)),('grandma','할머니 옷 색','color',(510,285,746,488))],
  items=[('book','그림책',(196,618,457,742)),('bottle','젖병',(454,572,511,680)),('car','장난감 자동차',(280,503,373,550)),
         ('slide','미끄럼틀',(810,188,995,350)),('fruit','과일 접시',(849,634,1041,703)),('frame','액자',(65,0,158,96)),
         ('horse','흔들말',(1041,250,1168,450)),('ball','공',(177,542,273,637))],
  kk=(650,140)),
 dict(id='s05', chapter=1, title='주말 대청소',
  diffs=[('clock','벽시계','remove',(180,20,295,135)),
         ('ladder','사다리','remove',(768,320,928,560)),
         ('plant','화분','remove',(888,355,1008,528)),
         ('shirt','아들 옷 색','color',(962,220,1142,478)),
         ('sock','양말','remove',(285,765,392,846))],
  spare=[('trash','쓰레기봉투 색','color',(760,605,925,795)),('bucket','양동이 색','color',(440,482,560,607))],
  items=[('vacuum','청소기',(0,557,150,665)),('spray','분무기',(565,503,611,603)),('duster','먼지떨이',(480,580,672,649)),
         ('gloves','고무장갑',(403,718,534,803)),('basket','빨래 바구니',(541,672,703,811)),('broom','빗자루',(987,442,1149,811)),
         ('books','책 상자',(0,672,234,880)),('mop','대걸레',(664,503,757,572))],
  kk=(40,95)),
 dict(id='s06', chapter=1, title='안방에서 빨래 개기',
  diffs=[('cat','바구니 속 고양이','remove',(895,453,1056,548)),
         ('alarm','자명종','remove',(184,255,259,335)),
         ('glass','물컵','remove',(893,660,967,760)),
         ('fan','부채','remove',(943,742,1134,862)),
         ('mirror','거울 → 액자','change',(630,38,772,226))],
  spare=[('sweater','스웨터 색','color',(580,597,818,746)),('pillow','베개 색','color',(968,582,1168,750))],
  items=[('calendar','달력',(434,27,573,150)),('radio','라디오',(480,234,573,296)),('magnifier','돋보기',(741,326,803,380)),
         ('sock','양말',(157,657,296,742)),('hanger','옷걸이',(265,688,611,803)),('phone','휴대폰',(757,726,865,795)),
         ('towel','수건 더미',(0,496,204,680)),('plant','화분',(572,203,649,296))],
  kk=(1080,330)),
 dict(id='s07', chapter=1, title='아침 출근길 현관',
  diffs=[('dog','강아지','remove',(811,450,930,611)),
         ('hat','벽에 걸린 모자','remove',(1064,74,1155,207)),
         ('plant','신발장 위 화분','remove',(268,90,403,210)),
         ('envelope','바닥 편지','remove',(565,756,731,838)),
         ('lunch','도시락 가방 색','color',(536,253,635,378))],
  spare=[('top','딸 옷 색','color',(915,183,1070,390))],
  items=[('keys','열쇠',(104,81,142,142)),('shoehorn','구두주걱',(111,180,142,304)),('umbrella','우산꽂이',(11,296,104,649)),
         ('intercom','인터폰',(480,96,573,173)),('sneakers','운동화',(234,565,365,657)),('heels','구두',(372,603,488,688)),
         ('carkey','자동차 키',(795,772,865,819)),('slippers','슬리퍼',(111,695,265,788))],
  kk=(700,120)),
 dict(id='s08', chapter=1, title='생일상 차리기',
  diffs=[('cat','식탁 밑 고양이','remove',(534,730,720,853)),
         ('flowers','꽃병','remove',(0,312,194,596)),
         ('frame','벽 액자','remove',(19,34,222,214)),
         ('juice','주스병','remove',(787,443,874,611)),
         ('balloon','풍선 색','color',(862,0,1117,308))],
  spare=[('shirt','아버지 옷 색','color',(412,278,694,480)),('gift','선물상자','remove',(238,497,381,604))],
  items=[('cake','케이크',(457,388,642,534)),('japchae','잡채',(365,526,596,619)),('soup','미역국',(296,603,450,688)),
         ('fruit','과일 접시',(611,565,849,680)),('hat','고깔모자',(203,572,288,680)),('phone','휴대폰',(941,465,1072,550)),
         ('juiceglass','주스잔',(150,549,211,619)),('gift','선물상자',(242,503,373,596))],
  kk=(330,760)),
 dict(id='s09', chapter=2, title='아파트 놀이터',
  diffs=[('kite','하늘의 연','remove',(905,10,1045,130)),
         ('slide','미끄럼틀 색','color',(644,283,843,432)),
         ('bike','자전거','remove',(954,368,1122,494)),
         ('hat','벤치 위 모자','remove',(341,651,440,711)),
         ('dog','강아지','remove',(470,650,625,800)),
         ('pigeon','비둘기들','remove',(715,570,955,735))],
  spare=[('grandma','할머니 옷 색','color',(193,518,341,617))],
  items=[('kite','연',(918,19,1034,127)),('ball','공',(568,399,611,442)),('scooter','킥보드',(880,426,1003,573)),
         ('stroller','유모차',(1033,442,1168,619)),('bottle','물병',(411,618,450,688)),('trash','쓰레기통',(1041,641,1168,857)),
         ('bike','자전거',(956,372,1118,488)),('pail','모래 양동이',(549,496,626,542))],
  kk=(90,200)),
 dict(id='s10', chapter=2, title='동네 병원 대기실',
  diffs=[('clock','벽시계','remove',(835,10,962,140)),
         ('tv','TV 그림','change',(416,40,569,154)),
         ('coat','외투','remove',(141,128,286,362)),
         ('plant','작은 화분','remove',(21,685,133,847)),
         ('chairs','의자 색','color',(651,557,1066,750)),
         ('dino','공룡 인형 색','color',(993,536,1063,618))],
  spare=[('tissue','휴지 상자','remove',(146,718,271,820))],
  items=[('water','정수기',(626,157,719,434)),('ticket','번호표 기계',(764,150,872,288)),('magazine','잡지꽂이',(319,196,457,411)),
         ('cane','지팡이',(288,503,319,696)),('sanitizer','손소독제',(1026,280,1064,334)),('umbrella','우산',(1049,634,1118,849)),
         ('handbag','핸드백',(42,518,119,580)),('monitor','모니터',(880,226,988,311))],
  kk=(1110,420)),
]

def norm(b):
    x0,y0,x1,y1=b; return dict(box=list(b), cx=round((x0+x1)/2/W,4), cy=round((y0+y1)/2/H,4),
                                 rx=round((x1-x0)/2/W,4), ry=round((y1-y0)/2/H,4))

def diff_mask(d, box):
    x0,y0,x1,y1=box; sub=np.zeros(d.shape,bool); sub[y0:y1,x0:x1]=d[y0:y1,x0:x1]>40
    sub=ndimage.binary_closing(sub,iterations=4); sub=ndimage.binary_fill_holes(sub)
    sub=ndimage.binary_dilation(sub,iterations=5)
    lim=np.zeros(d.shape,bool); lim[max(0,y0-6):y1+6,max(0,x0-6):x1+6]=True
    return sub&lim

def build():
    os.makedirs(OUT,exist_ok=True)
    data=dict(version=1, imageW=W, imageH=H, scenes=[])
    report=[]
    for s in SCENES:
        A=Image.open(f"{SRC}/{s['id']}_a.png").convert('RGB'); R=Image.open(f"{SRC}/{s['id']}_raw.png").convert('RGB')
        An=np.asarray(A).astype(int); Rn=np.asarray(R).astype(int); d=np.abs(An-Rn).sum(2)
        total=np.zeros(d.shape,bool); diffs=[]
        for (did,name,kind,box) in s['diffs']:
            m=diff_mask(d,box)
            ys,xs=np.where(m)
            if len(xs)<200: report.append(f"{s['id']}/{did}: 변화 거의 없음({len(xs)}px)")
            tb=(int(xs.min()),int(ys.min()),int(xs.max())+1,int(ys.max())+1) if len(xs) else box
            total|=m; diffs.append(dict(id=did,name=name,kind=kind,**norm(tb)))
        mk=Image.fromarray((total*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.5))
        B=Image.composite(R,A,mk); Bn=np.asarray(B).astype(int)
        # 검증: 원본과 다른 픽셀은 모두 고른 차이 영역 안에 있어야 함
        changed=np.abs(An-Bn).sum(2)>24
        allowed=np.zeros(d.shape,bool)
        for df in diffs:
            x0,y0,x1,y1=df['box']; allowed[max(0,y0-10):y1+10,max(0,x0-10):x1+10]=True
        stray=int((changed&~allowed).sum())
        # 차이마다 실제로 눈에 보이는지(변화 픽셀 수)
        for df in diffs:
            x0,y0,x1,y1=df['box']; df['px']=int((np.abs(An-Bn).sum(2)[y0:y1,x0:x1]>60).sum())
        A.save(f"{OUT}/{s['id']}_a.webp",quality=84,method=6); B.save(f"{OUT}/{s['id']}_b.webp",quality=84,method=6)
        A.save(f"{SRC}/{s['id']}_a.master.webp",quality=96,method=6); R.save(f"{SRC}/{s['id']}_raw.master.webp",quality=96,method=6)
        B.save(f"/tmp/{s['id']}_b.png")
        data['scenes'].append(dict(id=s['id'],no=int(s['id'][1:]),chapter=s['chapter'],title=s['title'],
            a=f"{s['id']}_a.webp", b=f"{s['id']}_b.webp", diffs=diffs,
            spareDiffs=[dict(id=i,name=n,kind=k,**norm(b)) for (i,n,k,b) in s['spare']],
            items=[dict(id=i,name=n,**norm(b)) for (i,n,b) in s['items']],
            kk=dict(x=round(s['kk'][0]/W,4), y=round(s['kk'][1]/H,4))))
        report.append(f"{s['id']} {s['title']}: 차이 {len(diffs)}곳, 영역 밖 변화 {stray}px, 최소 변화 {min(df['px'] for df in diffs)}px")
    json.dump(data,open('assets-src/hidden/scenes.batch1.json','w'),ensure_ascii=False,indent=1)
    print('\n'.join(report))

if __name__=='__main__':
    build()
