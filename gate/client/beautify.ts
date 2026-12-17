// v33 얼굴 보정(폰 안에서만, WebGL): 피부 매끈하게 · 화사하게 · 얼굴 갸름하게 · 눈 크게.
// 방식은 GPUPixel(github.com/pixpark/gpupixel, Apache-2.0)의 미용 필터를 참고해 웹용으로 새로 썼다:
//   매끈 = 가장자리를 지키는 흐림(양방향 필터)을 피부에만 섞기, 화사 = 로그 곡선 밝히기,
//   갸름·눈 = 얼굴 점(MediaPipe 얼굴 점 468개)을 기준으로 둘레를 조금 당기거나 키우는 왜곡.
// 사진은 어디로도 보내지 않는다.

export interface Beauty { smooth: number; white: number; slim: number; eye: number }
export const BEAUTY0: Beauty = { smooth: 0.5, white: 0.3, slim: 0.3, eye: 0.25 }

/** MediaPipe 얼굴 점(0~1 좌표) 중 쓰는 것만 추린 것 */
export interface FacePts {
  eyeL: [number, number]; eyeR: [number, number]; eyeRad: number
  mouth: [number, number]; mouthRad: number
  nose: [number, number]; jawL: [number, number]; jawR: [number, number]; cheekL: [number, number]; cheekR: [number, number]
  center: [number, number]; rad: [number, number] // 얼굴 타원
}

type P = { x: number; y: number }
const avg = (l: P[], ...i: number[]): [number, number] => [i.reduce((s, k) => s + l[k].x, 0) / i.length, i.reduce((s, k) => s + l[k].y, 0) / i.length]
const dist = (l: P[], a: number, b: number, w: number, h: number) => Math.hypot((l[a].x - l[b].x) * w, (l[a].y - l[b].y) * h)

/** 얼굴 점 468개 → 보정에 쓰는 점(w,h = 사진 크기, 거리는 가로 기준 0~1) */
export function facePts(l: P[], w: number, h: number): FacePts {
  const fw = dist(l, 234, 454, w, h) / w
  return {
    eyeL: avg(l, 33, 133, 159, 145), eyeR: avg(l, 362, 263, 386, 374), eyeRad: dist(l, 33, 133, w, h) / w * 0.95,
    mouth: avg(l, 13, 14, 61, 291), mouthRad: dist(l, 61, 291, w, h) / w * 0.62,
    nose: avg(l, 1, 4), jawL: avg(l, 172, 136), jawR: avg(l, 397, 365), cheekL: avg(l, 234, 93), cheekR: avg(l, 454, 323),
    center: [(l[234].x + l[454].x) / 2, (l[10].y + l[152].y) / 2], rad: [fw / 2 * 1.08, (l[152].y - l[10].y) / 2 * 1.06],
  }
}

const VS = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`
const FS = `precision highp float;
varying vec2 v;
uniform sampler2D img; uniform vec2 size; uniform float smooth, white, slim, eye, hasFace;
uniform vec2 eyeL, eyeR, mouth, nose, jawL, jawR, cheekL, cheekR, center, rad; uniform float eyeRad, mouthRad;
float asp(){ return size.y / size.x; }
float d2(vec2 a, vec2 b){ vec2 d = a - b; d.y *= asp(); return length(d); }
vec2 bigEye(vec2 uv, vec2 c, float r){
  float d = d2(uv, c); if (d >= r) return uv;
  float t = d / r; return c + (uv - c) * (1.0 - eye * 0.28 * (1.0 - t * t));
}
vec2 pull(vec2 uv, vec2 p, float r, float k){
  float d = d2(uv, p); if (d >= r) return uv;
  float t = 1.0 - d / r; return uv - (nose - p) * t * t * k;
}
vec3 bright(vec3 c){ float b = 1.0 + white * 3.0; return log(c * (b - 1.0) + 1.0) / log(b); }
void main(){
  vec2 uv = v;
  if (hasFace > .5) {
    float r = rad.x * 1.1;
    uv = pull(uv, jawL, r, slim * .16); uv = pull(uv, jawR, r, slim * .16);
    uv = pull(uv, cheekL, r * .8, slim * .08); uv = pull(uv, cheekR, r * .8, slim * .08);
    uv = bigEye(uv, eyeL, eyeRad * 1.6); uv = bigEye(uv, eyeR, eyeRad * 1.6);
  }
  vec4 c0 = texture2D(img, uv); vec3 c = c0.rgb;
  // 피부 찾기: YCbCr 범위 + (얼굴이 있으면) 얼굴 타원 안, 눈·입은 빼기
  float Y = dot(c, vec3(.299,.587,.114)); float cb = (c.b - Y) * .564 + .5; float cr = (c.r - Y) * .713 + .5;
  float skin = smoothstep(.04, .0, abs(cb - .44) - .07) * smoothstep(.04, .0, abs(cr - .585) - .07);
  if (hasFace > .5) {
    vec2 q = (v - center) / rad; float inF = smoothstep(1.15, .85, length(q));
    float ex = smoothstep(eyeRad * 1.1, eyeRad * 1.5, min(d2(v, eyeL), d2(v, eyeR)));
    float mx = smoothstep(mouthRad * .9, mouthRad * 1.3, d2(v, mouth));
    skin = max(skin * .5, inF) * ex * mx * max(skin, .35);
  }
  // 가장자리를 지키는 흐림(16곳 + 가운데)
  float px = max(size.x, size.y) / 260.0;
  vec3 sum = c; float ws = 1.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.785398 + (i >= 8 ? 0.3927 : 0.0);
    float rr = (i >= 8 ? 2.0 : 1.0) * px;
    vec3 s = texture2D(img, uv + vec2(cos(a), sin(a)) * rr / size).rgb;
    float w = exp(-dot(s - c, s - c) * 60.0);
    sum += s * w; ws += w;
  }
  vec3 blur = sum / ws;
  c = mix(c, blur, clamp(smooth * skin * 1.1, 0.0, 1.0));
  c = mix(c, bright(c), white);
  gl_FragColor = vec4(c, c0.a);
}`

/** 보정기 하나(캔버스 하나에 WebGL). WebGL 이 안 되면 null */
export function makeBeautifier(): { run: (src: HTMLCanvasElement, b: Beauty, f: FacePts | null) => HTMLCanvasElement } | null {
  const cv = document.createElement('canvas')
  const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null
  if (!gl) return null
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) || 'shader'); return o }
  let prog: WebGLProgram
  try {
    prog = gl.createProgram()!; gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  } catch (e) { console.warn(e); return null }
  gl.useProgram(prog)
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const U = (n: string) => gl.getUniformLocation(prog, n)
  let lastSrc: HTMLCanvasElement | null = null
  return {
    run(src, b, f) {
      if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height }
      gl.viewport(0, 0, cv.width, cv.height)
      if (src !== lastSrc) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); lastSrc = src }
      gl.uniform2f(U('size'), src.width, src.height)
      gl.uniform1f(U('smooth'), b.smooth); gl.uniform1f(U('white'), b.white); gl.uniform1f(U('slim'), b.slim); gl.uniform1f(U('eye'), b.eye)
      gl.uniform1f(U('hasFace'), f ? 1 : 0)
      if (f) {
        for (const k of ['eyeL', 'eyeR', 'mouth', 'nose', 'jawL', 'jawR', 'cheekL', 'cheekR', 'center', 'rad'] as const) gl.uniform2f(U(k), f[k][0], f[k][1])
        gl.uniform1f(U('eyeRad'), f.eyeRad); gl.uniform1f(U('mouthRad'), f.mouthRad)
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      return cv
    },
  }
}
