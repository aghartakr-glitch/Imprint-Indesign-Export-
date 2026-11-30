// 샘플 모델을 .idml 파일로 씁니다.
//
//   node scripts/export-idml-sample.mjs <출력경로.idml>
//
// 출력 파일은 InDesign에서 열어 확인하세요 (docs/idml-export/README.md 참고).

import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { modelToIdml, sampleModel } from '../src/export/idml/index.js'

const out = resolve(process.argv[2] ?? 'sample.idml')
mkdirSync(dirname(out), { recursive: true })
const bytes = modelToIdml(sampleModel())
writeFileSync(out, bytes)
console.log(`IDML 샘플 작성: ${out} (${bytes.length} bytes)`)
