// 문서 모델 → IDML 패키지 작성기 (foundation 단계)
//
// 지원 범위(이번 단계):
//   - 쪽 1장, 마스터 1장, 본문 텍스트 프레임 1개(단 수 지정 가능)
//   - 단락 스타일, 글자 스타일, 색(CMYK 견본), 글꼴 이름 선언
//   - 단락 블록 → 한 개의 스토리
// 아직 없는 것: 각주, 러닝헤드/쪽번호, 이미지, 쪽 자동 추가, 오버셋 처리, 합성 글꼴.
//
// 산출 구조(IDML = zip):
//   mimetype, META-INF/container.xml, designmap.xml,
//   Resources/{Graphic,Fonts,Styles,Preferences}.xml,
//   MasterSpreads/MasterSpread_ub1.xml, Spreads/Spread_ud1.xml,
//   Stories/Story_u1.xml, XML/{BackingStory,Tags}.xml
//
// 주의: 아래 XML 요소/속성 이름은 IDML 공개 스펙과 InDesign 내보내기 예시를 바탕으로 한
//       것이며, 실제 InDesign에서 열리는지는 아직 검증하지 않았습니다.
//       검증 절차는 docs/idml-export/README.md 를 보세요.

import { assertValidModel, BUILTIN_COLORS } from './docModel.js'
import { buildStoredZip } from './zip.js'

// InDesign DOMVersion. 어떤 버전부터 열리는지는 아직 정하지 않은 결정 사항입니다.
export const DOM_VERSION = '19.0'

const PKG_NS = 'http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging'
const MIMETYPE = 'application/vnd.adobe.indesign-idml-package'
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const ID = Object.freeze({
  layer: 'ulay1',
  master: 'ub1',
  masterPage: 'ub1p1',
  spread: 'ud1',
  spreadPage: 'ud1p1',
  frame: 'ud1tf1',
  story: 'u1',
  normalPara: 'ParagraphStyle/$ID/NormalParagraphStyle',
  noneChar: 'CharacterStyle/$ID/[None]',
})

const JUSTIFY_MAP = Object.freeze({
  left: 'LeftAlign',
  center: 'CenterAlign',
  right: 'RightAlign',
  justify: 'FullyJustified',
})

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const num = (v) => {
  // 소수점 과다 표기를 피합니다 (예: 12.000000001 → 12)
  const r = Math.round(v * 1000) / 1000
  return String(Object.is(r, -0) ? 0 : r)
}

function colorsOf(model) {
  return { ...BUILTIN_COLORS, ...(model.colors ?? {}) }
}

function fontsOf(model) {
  // 사용 중인 (글꼴, 굵기) 조합을 모읍니다. 글꼴 파일 자체는 넣지 않습니다.
  const set = new Map()
  const add = (family, style) => {
    if (!family) return
    const s = style || 'Regular'
    set.set(`${family}\u0000${s}`, { family, style: s })
  }
  for (const s of Object.values(model.styles.paragraph)) add(s.fontFamily, s.fontStyle)
  for (const s of Object.values(model.styles.character ?? {})) add(s.fontFamily, s.fontStyle)
  return [...set.values()]
}

function marginsOf(model) {
  // 쪽 1은 오른쪽 면(홀수 쪽)으로 보고 inside를 왼쪽 여백으로 씁니다.
  const { top, bottom, inside, outside } = model.page.marginsPt
  const { widthPt: W, heightPt: H } = model.page
  return {
    top,
    bottom,
    left: inside,
    right: outside,
    frame: { top, left: inside, bottom: H - bottom, right: W - outside },
  }
}

function columnPositions(model) {
  const { count, gutterPt } = model.page.columns
  const { left, right } = marginsOf(model)
  const textW = model.page.widthPt - left - right
  const colW = (textW - (count - 1) * gutterPt) / count
  const out = []
  for (let i = 0; i < count; i++) {
    const start = i * (colW + gutterPt)
    out.push(num(start), num(start + colW))
  }
  return out.join(' ')
}

// ---- 개별 파일 ----

function containerXml() {
  return `${XML_DECL}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="designmap.xml" media-type="text/xml"/>
  </rootfiles>
</container>
`
}

function designmapXml() {
  return `${XML_DECL}
<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="${DOM_VERSION}(0)" ?>
<Document xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}" Self="d">
  <Layer Self="${ID.layer}" Name="Layer 1" Visible="true" Locked="false" />
  <idPkg:Graphic src="Resources/Graphic.xml"/>
  <idPkg:Fonts src="Resources/Fonts.xml"/>
  <idPkg:Styles src="Resources/Styles.xml"/>
  <idPkg:Preferences src="Resources/Preferences.xml"/>
  <idPkg:Tags src="XML/Tags.xml"/>
  <idPkg:BackingStory src="XML/BackingStory.xml"/>
  <idPkg:MasterSpread src="MasterSpreads/MasterSpread_${ID.master}.xml"/>
  <idPkg:Spread src="Spreads/Spread_${ID.spread}.xml"/>
  <idPkg:Story src="Stories/Story_${ID.story}.xml"/>
</Document>
`
}

function graphicXml(model) {
  const colors = colorsOf(model)
  const swatches = Object.entries(colors)
    .map(([name, [c, m, y, k]]) =>
      `  <Color Self="Color/${escapeXml(name)}" Model="Process" Space="CMYK" ColorValue="${[c, m, y, k].map(num).join(' ')}" Name="${escapeXml(name)}"/>`)
    .join('\n')
  return `${XML_DECL}
<idPkg:Graphic xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
${swatches}
  <Swatch Self="Swatch/None" Name="None" ColorEnabled="false"/>
</idPkg:Graphic>
`
}

function fontsXml(model) {
  const families = new Map()
  for (const { family, style } of fontsOf(model)) {
    if (!families.has(family)) families.set(family, [])
    const list = families.get(family)
    if (!list.includes(style)) list.push(style)
  }
  const body = [...families.entries()]
    .map(([family, styles]) => {
      const f = escapeXml(family)
      const fonts = styles
        .map((style) => {
          const s = escapeXml(style)
          return `    <Font Self="Font/${f}\t${s}" FontFamily="${f}" Name="${f} ${s}" FontStyleName="${s}" Status="Installed"/>`
        })
        .join('\n')
      return `  <FontFamily Self="FontFamily/${f}" Name="${f}">\n${fonts}\n  </FontFamily>`
    })
    .join('\n')
  return `${XML_DECL}
<idPkg:Fonts xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
${body}
</idPkg:Fonts>
`
}

function paragraphStyleXml(name, s) {
  const self = `ParagraphStyle/${escapeXml(name)}`
  const just = JUSTIFY_MAP[s.justification ?? 'left']
  const fill = escapeXml(s.color ?? 'Black')
  return `    <ParagraphStyle Self="${self}" Name="${escapeXml(name)}" BasedOn="${ID.normalPara}" FontStyle="${escapeXml(s.fontStyle ?? 'Regular')}" PointSize="${num(s.sizePt)}" Leading="${num(s.leadingPt)}" Justification="${just}" SpaceBefore="${num(s.spaceBeforePt ?? 0)}" SpaceAfter="${num(s.spaceAfterPt ?? 0)}" FillColor="Color/${fill}">
      <Properties>
        <AppliedFont type="string">${escapeXml(s.fontFamily)}</AppliedFont>
      </Properties>
    </ParagraphStyle>`
}

function characterStyleXml(name, s) {
  const attrs = [`Self="CharacterStyle/${escapeXml(name)}"`, `Name="${escapeXml(name)}"`]
  if (s.fontStyle) attrs.push(`FontStyle="${escapeXml(s.fontStyle)}"`)
  if (s.sizePt !== undefined) attrs.push(`PointSize="${num(s.sizePt)}"`)
  if (s.color) attrs.push(`FillColor="Color/${escapeXml(s.color)}"`)
  const font = s.fontFamily
    ? `\n      <Properties>\n        <AppliedFont type="string">${escapeXml(s.fontFamily)}</AppliedFont>\n      </Properties>\n    `
    : ''
  return `    <CharacterStyle ${attrs.join(' ')}>${font}</CharacterStyle>`
}

function stylesXml(model) {
  const paraStyles = Object.entries(model.styles.paragraph)
    .map(([name, s]) => paragraphStyleXml(name, s))
    .join('\n')
  const charEntries = Object.entries(model.styles.character ?? {})
  const charStyles = charEntries.map(([name, s]) => characterStyleXml(name, s)).join('\n')
  return `${XML_DECL}
<idPkg:Styles xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <RootCharacterStyleGroup Self="u_cs_root">
    <CharacterStyle Self="${ID.noneChar}" Name="$ID/[None]"/>
${charStyles}
  </RootCharacterStyleGroup>
  <RootParagraphStyleGroup Self="u_ps_root">
    <ParagraphStyle Self="${ID.normalPara}" Name="$ID/NormalParagraphStyle"/>
${paraStyles}
  </RootParagraphStyleGroup>
</idPkg:Styles>
`
}

function preferencesXml(model) {
  const { widthPt: W, heightPt: H } = model.page
  return `${XML_DECL}
<idPkg:Preferences xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <DocumentPreference PageHeight="${num(H)}" PageWidth="${num(W)}" PagesPerDocument="1" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="LeftToRightBinding"/>
</idPkg:Preferences>
`
}

function tagsXml() {
  return `${XML_DECL}
<idPkg:Tags xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <XMLTag Self="XMLTag/Root" Name="Root"/>
</idPkg:Tags>
`
}

function backingStoryXml() {
  return `${XML_DECL}
<idPkg:BackingStory xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <XmlStory Self="u_backing">
    <XMLElement Self="u_backing_root" MarkupTag="XMLTag/Root"/>
  </XmlStory>
</idPkg:BackingStory>
`
}

function pageGeometry(model) {
  const { widthPt: W, heightPt: H } = model.page
  return `0 0 ${num(H)} ${num(W)}` // "top left bottom right"
}

function masterSpreadXml(model) {
  const { top, bottom, left, right } = marginsOf(model)
  const { count, gutterPt } = model.page.columns
  return `${XML_DECL}
<idPkg:MasterSpread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <MasterSpread Self="${ID.master}" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" ItemTransform="1 0 0 1 0 0">
    <Page Self="${ID.masterPage}" GeometricBounds="${pageGeometry(model)}" ItemTransform="1 0 0 1 0 0" Name="A" AppliedMaster="n">
      <MarginPreference ColumnCount="${count}" ColumnGutter="${num(gutterPt)}" Top="${num(top)}" Bottom="${num(bottom)}" Left="${num(left)}" Right="${num(right)}" ColumnDirection="Horizontal" ColumnsPositions="${columnPositions(model)}"/>
    </Page>
  </MasterSpread>
</idPkg:MasterSpread>
`
}

function rectPath(f) {
  const pts = [
    [f.left, f.top],
    [f.right, f.top],
    [f.right, f.bottom],
    [f.left, f.bottom],
  ].map(([x, y]) => `${num(x)} ${num(y)}`)
  return pts
    .map((p) => `          <PathPointType Anchor="${p}" LeftDirection="${p}" RightDirection="${p}"/>`)
    .join('\n')
}

function spreadXml(model) {
  const m = marginsOf(model)
  const { count, gutterPt } = model.page.columns
  const f = m.frame
  const geom = `${num(f.top)} ${num(f.left)} ${num(f.bottom)} ${num(f.right)}`
  return `${XML_DECL}
<idPkg:Spread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Spread Self="${ID.spread}" PageCount="1" BindingLocation="0" ShowMasterItems="true" ItemTransform="1 0 0 1 0 0">
    <Page Self="${ID.spreadPage}" GeometricBounds="${pageGeometry(model)}" ItemTransform="1 0 0 1 0 0" Name="1" AppliedMaster="${ID.master}">
      <MarginPreference ColumnCount="${count}" ColumnGutter="${num(gutterPt)}" Top="${num(m.top)}" Bottom="${num(m.bottom)}" Left="${num(m.left)}" Right="${num(m.right)}" ColumnDirection="Horizontal" ColumnsPositions="${columnPositions(model)}"/>
    </Page>
    <TextFrame Self="${ID.frame}" ParentStory="${ID.story}" ContentType="TextType" ItemLayer="${ID.layer}" Locked="false" ItemTransform="1 0 0 1 0 0" GeometricBounds="${geom}" PreviousTextFrame="n" NextTextFrame="n">
      <Properties>
        <PathGeometry>
          <GeometryPathType PathOpen="false">
            <PathPointArray>
${rectPath(f)}
            </PathPointArray>
          </GeometryPathType>
        </PathGeometry>
      </Properties>
      <TextFramePreference TextColumnCount="${count}" TextColumnGutter="${num(gutterPt)}"/>
    </TextFrame>
  </Spread>
</idPkg:Spread>
`
}

function runXml(run) {
  const attrs = [`AppliedCharacterStyle="${run.characterStyle ? `CharacterStyle/${escapeXml(run.characterStyle)}` : ID.noneChar}"`]
  return { attrs: attrs.join(' '), text: escapeXml(run.text) }
}

function storyXml(model) {
  const paragraphs = model.blocks.length
    ? model.blocks
    : [{ style: Object.keys(model.styles.paragraph)[0], runs: [{ text: '' }] }]

  const body = paragraphs
    .map((block) => {
      const runs = block.runs.map(runXml)
      const last = runs.length - 1
      const inner = runs
        .map((r, i) => {
          const br = i === last ? '\n          <Br/>' : ''
          return `        <CharacterStyleRange ${r.attrs}>\n          <Content>${r.text}</Content>${br}\n        </CharacterStyleRange>`
        })
        .join('\n')
      return `      <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${escapeXml(block.style)}">\n${inner}\n      </ParagraphStyleRange>`
    })
    .join('\n')

  return `${XML_DECL}
<idPkg:Story xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Story Self="${ID.story}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
${body}
  </Story>
</idPkg:Story>
`
}

/**
 * 모델을 IDML 파일 목록(경로 → 내용)으로 만듭니다. 검증을 먼저 통과해야 합니다.
 * @returns {Array<{ name: string, data: string }>} mimetype을 포함하지 않습니다.
 */
export function modelToIdmlParts(model) {
  assertValidModel(model)
  return [
    { name: 'META-INF/container.xml', data: containerXml() },
    { name: 'designmap.xml', data: designmapXml() },
    { name: 'Resources/Graphic.xml', data: graphicXml(model) },
    { name: 'Resources/Fonts.xml', data: fontsXml(model) },
    { name: 'Resources/Styles.xml', data: stylesXml(model) },
    { name: 'Resources/Preferences.xml', data: preferencesXml(model) },
    { name: 'XML/Tags.xml', data: tagsXml() },
    { name: 'XML/BackingStory.xml', data: backingStoryXml() },
    { name: `MasterSpreads/MasterSpread_${ID.master}.xml`, data: masterSpreadXml(model) },
    { name: `Spreads/Spread_${ID.spread}.xml`, data: spreadXml(model) },
    { name: `Stories/Story_${ID.story}.xml`, data: storyXml(model) },
  ]
}

/**
 * 모델을 .idml 바이트(Uint8Array)로 만듭니다.
 * 구조 검증은 모델 검증과 zip 규칙(mimetype 첫 항목, 무압축)에 맞춰 이뤄집니다.
 */
export function modelToIdml(model) {
  const parts = modelToIdmlParts(model)
  return buildStoredZip([{ name: 'mimetype', data: MIMETYPE }, ...parts])
}
