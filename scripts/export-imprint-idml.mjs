// Imprint 산출물(main.tex + imprint-style.sty)을 InDesign 패키지(.idml)로 바꿉니다.
//
//   node scripts/export-imprint-idml.mjs <main.tex> <imprint-style.sty> <출력.idml>
//
// 변환하지 못한 부분은 경고로 출력됩니다. 결과는 InDesign에서 열어 확인하세요.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { latexToModel, modelToIdml } from '../src/export/idml/index.js'

const [texPath, styPath, outPath] = process.argv.slice(2)
if (!texPath || !styPath || !outPath) {
  console.error('사용법: node scripts/export-imprint-idml.mjs <main.tex> <imprint-style.sty> <출력.idml>')
  process.exit(1)
}

const { model, warnings, stats } = latexToModel(readFileSync(texPath, 'utf8'), readFileSync(styPath, 'utf8'))
const out = resolve(outPath)
mkdirSync(dirname(out), { recursive: true })
const bytes = modelToIdml(model)
writeFileSync(out, bytes)

console.log(`IDML 작성: ${out} (${bytes.length} bytes)`)
console.log(`문단 ${stats.paragraphs}, 각주 ${stats.footnotes}, 쪽 ${stats.pages}(추정), 단 ${stats.columns}`)
if (warnings.length) {
  console.log('변환하지 못한 부분:')
  for (const w of warnings) console.log(`  - ${w}`)
}
