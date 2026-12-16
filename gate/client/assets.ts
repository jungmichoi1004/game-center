// 자원 목록과 미리 받기(진행률 표시용). 파일 크기는 빌드 때 __MANIFEST__ 로 들어온다.
export const IMAGES = ['path', 'grass_l', 'grass_r', 'water', 'trees', 'smalls', 'bamboo', 'forest_far', 'lantern', 'deer', 'lotus',
  'pavilion', 'pagoda', 'gate', 'gate_open', 'keeper_bow', 'bridge_deck', 'bridge_rail', 'stream_rocks', 'walk', 'hapjang', 'sit', 'sky'] as const
export const SOUNDS = ['bgm_forest', 'amb_forest', 'amb_stream', 'amb_bamboo', 'sfx_chime', 'sfx_lotus', 'sfx_steps', 'sfx_bell',
  'sfx_gate_open', 'sfx_moktak', 'sfx_steps_wood'] as const
export type ImageName = typeof IMAGES[number]
export type SoundName = typeof SOUNDS[number]
export const assetUrl = (file: string) => `assets/${file}?v=${__VER__}`

export interface Loaded { images: Record<ImageName, HTMLImageElement>; sounds: Record<SoundName, ArrayBuffer>; models: ArrayBuffer }

async function loadImage(file: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.decoding = 'async'
  img.src = assetUrl(file)
  await img.decode()
  return img
}
async function loadBuf(file: string): Promise<ArrayBuffer> {
  const r = await fetch(assetUrl(file))
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`)
  return r.arrayBuffer()
}

export async function loadAll(onProgress: (p: number) => void): Promise<Loaded> {
  const jobs: { file: string; run: () => Promise<unknown>; key: string; kind: 'img' | 'snd' | 'bin' }[] = [
    { file: 'nature3d.bin', key: 'models', kind: 'bin', run: () => loadBuf('nature3d.bin') },   // v11 3D 모델(Kenney CC0)
    ...IMAGES.map(n => ({ file: `${n}.webp`, key: n, kind: 'img' as const, run: () => loadImage(`${n}.webp`) })),
    ...SOUNDS.map(n => ({ file: `${n}.mp3`, key: n, kind: 'snd' as const, run: () => loadBuf(`${n}.mp3`) })),
  ]
  const size = (f: string) => __MANIFEST__[f] ?? 50000
  const total = jobs.reduce((s, j) => s + size(j.file), 0)
  let done = 0
  const images = {} as Record<ImageName, HTMLImageElement>
  const sounds = {} as Record<SoundName, ArrayBuffer>
  let models = new ArrayBuffer(0)
  const queue = [...jobs]
  const worker = async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      let lastErr: unknown
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const v = await j.run()
          if (j.kind === 'img') images[j.key as ImageName] = v as HTMLImageElement
          else if (j.kind === 'bin') models = v as ArrayBuffer
          else sounds[j.key as SoundName] = v as ArrayBuffer
          lastErr = null; break
        } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 600 * (attempt + 1))) }
      }
      if (lastErr) throw lastErr
      done += size(j.file); onProgress(done / total)
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { images, sounds, models }
}
