"""3D 모델 시험(v11): Kenney Nature Kit(CC0) GLB 몇 개를 한 파일(nature3d.bin)로 굽는다.
- 재질 색을 산사 숲 색(적송 껍질·짙은 솔잎·벚꽃 분홍 등)으로 바꿔 꼭짓점 색으로 넣는다
- 위쪽 잎은 조금 밝게(햇빛 받는 느낌)
원본: https://kenney.nl/assets/nature-kit (CC0) → /home/user/gate-src/kenney/nature/Models/GLTF format/
형식: [u32 JSON 길이][JSON][모델마다: pos f32*3n, nrm f32*3n, col u8*4n, idx u16*m (4바이트 정렬)]
"""
import json, struct, os
SRC = '/home/user/gate-src/kenney/nature/Models/GLTF format'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'nature3d.bin')

def hexc(h): h = h.lstrip('#'); return [int(h[i:i+2], 16) for i in (0, 2, 4)]
BARK_PINE, BARK_CHERRY, BARK_ZEL = hexc('8c4a30'), hexc('5b4136'), hexc('6b5644')
NEEDLE, CHERRY, ZELK = hexc('3b6436'), hexc('f3b8c9'), hexc('6d9446')
MOSS, STONE, GRASS = hexc('6f8c45'), hexc('9b968b'), hexc('6a9444')
# 모델 이름: (원본, {재질: 색}, 잎 재질(위쪽 밝게))
MODELS = {
  'pine1':   ('tree_pineRoundA',         {'woodBarkDark': BARK_PINE, 'leafsDark': NEEDLE}, 'leafsDark'),
  'pine2':   ('tree_pineTallA_detailed', {'woodBarkDark': BARK_PINE, 'leafsDark': NEEDLE}, 'leafsDark'),
  'cherry1': ('tree_default',            {'woodBark': BARK_CHERRY, 'leafsGreen': CHERRY}, 'leafsGreen'),
  'cherry2': ('tree_oak',                {'woodBark': BARK_CHERRY, 'leafsGreen': CHERRY}, 'leafsGreen'),
  'zelk':    ('tree_fat',                {'woodBark': BARK_ZEL, 'leafsGreen': ZELK}, 'leafsGreen'),
  'bush':    ('plant_bushDetailed',      {'grass': hexc('4f7a3a')}, 'grass'),
  'grass':   ('grass_large',             {'grass': GRASS}, 'grass'),
  'azalea':  ('flower_redA',             {'grass': GRASS, 'colorRed': hexc('ea6f9b')}, None),
  'wflower': ('flower_yellowA',          {'grass': GRASS, 'colorYellow': hexc('f4f1e6')}, None),
  'violet':  ('flower_purpleA',          {'grass': GRASS, 'colorPurple': hexc('8f6fd6')}, None),
  'rock1':   ('rock_largeA',             {'dirt': STONE, 'grass': MOSS}, None),
  'rock2':   ('rock_smallC',             {'dirt': STONE, 'grass': MOSS}, None),
}

def read(name):
    b = open(os.path.join(SRC, name + '.glb'), 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
    bin0 = 20 + jl + 8
    def acc(i, fmt, n):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        cnt = a['count'] * n
        return list(struct.unpack_from('<%d%s' % (cnt, fmt), b, off))
    node = next(n for n in j['nodes'] if 'mesh' in n); ty = node.get('translation', [0, 0, 0])[1]
    prims = []
    for p in j['meshes'][node['mesh']]['primitives']:
        pos = acc(p['attributes']['POSITION'], 'f', 3); nrm = acc(p['attributes']['NORMAL'], 'f', 3)
        idx = acc(p['indices'], 'I', 1)
        mat = j['materials'][p['material']].get('name', '')
        for k in range(1, len(pos), 3): pos[k] += ty
        prims.append((pos, nrm, idx, mat))
    return prims

header = {}; blobs = []; off = 0
for key, (src, pal, leaf) in MODELS.items():
    prims = read(src)
    P, N, C, I = [], [], [], []
    ys = [p[0][k] for p in prims for k in range(1, len(p[0]), 3)]; y0, y1 = min(ys), max(ys)
    for pos, nrm, idx, mat in prims:
        base = len(P) // 3; col = pal.get(mat, [200, 200, 200])
        for v in range(len(pos) // 3):
            y = pos[v * 3 + 1]; f = 1.0
            if mat == leaf: f = 0.78 + 0.36 * (y - y0) / max(1e-6, y1 - y0)
            C += [min(255, int(c * f)) for c in col] + [255]
        P += pos; N += nrm; I += [base + i for i in idx]
    data = struct.pack('<%df' % len(P), *P) + struct.pack('<%df' % len(N), *N) + bytes(C) + struct.pack('<%dH' % len(I), *I)
    data += b'\0' * ((4 - len(data) % 4) % 4)
    xs = [abs(P[k]) for k in range(0, len(P), 3)] + [abs(P[k]) for k in range(2, len(P), 3)]
    header[key] = {'off': off, 'v': len(P) // 3, 'i': len(I), 'h': round(y1, 4), 'r': round(max(xs), 4), 'src': src}
    blobs.append(data); off += len(data)
hj = json.dumps(header).encode(); hj += b' ' * ((4 - len(hj) % 4) % 4)
with open(OUT, 'wb') as f: f.write(struct.pack('<I', len(hj)) + hj + b''.join(blobs))
print('nature3d.bin', os.path.getsize(OUT), 'bytes', {k: (v['v'], v['i'] // 3) for k, v in header.items()})
