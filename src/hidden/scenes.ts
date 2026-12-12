/** 장면 데이터 (scripts/hidden_build.py가 만든 scenes.json) — 서버 검증용으로 번들에 포함 */
import data from '../../public/static/hidden/scenes.json'
import type { ScenesFile, SceneData } from './engine'

export const SCENES = data as unknown as ScenesFile
export function sceneByNo(no: number): SceneData | undefined {
  return SCENES.scenes.find((s) => s.no === no)
}
