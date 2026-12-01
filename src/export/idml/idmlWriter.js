// 문서 모델 → IDML 패키지 작성기
//
// 지원 범위:
//   - 쪽 N장(각 쪽은 독립 spread, 본문 프레임은 앞뒤로 연결된 threaded frame)
//   - 마스터 1장: 러닝헤드(고정 문구), 쪽번호(InDesign 자동 쪽번호 마커)
//   - 단락 스타일(크기, 행간, 정렬, 들여쓰기, 단락 위아래 간격), 글자 스타일(굵게, 기울임, 첨자)
//   - 색(CMYK 견본), 글꼴 이름 선언
//   - 단 수 지정(페이지 전체 공통)
// 아직 없는 것: 네이티브 각주, 이미지, 쪽 자동 계산의 정밀도, 짝쪽/홀쪽 구분 머리말, 오버셋 표시.
//
// 산출 구조(IDML = zip):
//   mimetype, META-INF/container.xml, designmap.xml,
//   Resources/{Graphic,Fonts,Styles,Preferences}.xml,
//   MasterSpreads/MasterSpread_ub1.xml,
//   Spreads/Spread_ud{1..N}.xml,
//   Stories/Story_u1.xml (본문), Stories/Story_urh.xml (러닝헤드), Stories/Story_upn.xml (쪽번호),
//   XML/{BackingStory,Tags}.xml
//
// 주의: 아래 XML 요소/속성 이름은 IDML 공개 스펙과 InDesign 내보내기 예시를 바탕으로 한 것이며,
//       실제 InDesign에서 열리는지는 샘플로 확인했습니다(docs/idml-export/README.md 검증 기록 참고).
//       쪽번호 마커(<?ACE 18?>)와 Position 속성은 아직 InDesign에서 확인하지 않았습니다.

import { assertValidModel, BUILTIN_COLORS } from './docModel.js'
import { buildStoredZip } from './zip.js'

// InDesign DOMVersion. 어떤 버전부터 열리는지는 아직 정하지 않은 결정 사항입니다.
export const DOM_VERSION = '19.0'

const PKG_NS = 'http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging'
const MIMETYPE = 'application/vnd.adobe.indesign-idml-package'
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

const LAYER = 'ulay1'
const MASTER = 'ub1'
const MASTER_PAGE = 'ub1p1'
const STORY_BODY = 'u1'
const STORY_RUNNING_HEAD = 'urh'
const STORY_PAGE_NUMBER = 'upn'
const RH_FRAME = 'ub1rh'
const PN_FRAME = 'ub1pn'
const NORMAL_PARA = 'ParagraphStyle/$ID/NormalParagraphStyle'
const NONE_CHAR = 'CharacterStyle/$ID/[None]'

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

const pageCountOf = (model) => model.page.pageCount ?? 1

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
  // 홀수 쪽(오른쪽 면)으로 보고 inside를 왼쪽 여백으로 씁니다. 쪽마다 독립 spread이므로 모두 같은 값입니다.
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

function pageGeometry(model) {
  const { widthPt: W, heightPt: H } = model.page
  return `0 0 ${num(H)} ${num(W)}` // "top left bottom right"
}

function rectPathXml(f) {
  return [
    [f.left, f.top],
    [f.right, f.top],
    [f.right, f.bottom],
    [f.left, f.bottom],
  ]
    .map(([x, y]) => {
      const p = `${num(x)} ${num(y)}`
      return `          <PathPointType Anchor="${p}" LeftDirection="${p}" RightDirection="${p}"/>`
    })
    .join('\n')
}

// 텍스트 프레임 한 개. prev/next는 threading용 프레임 id 또는 null
function textFrameXml({ id, story, rect, layer = LAYER, columns = 1, gutter = 0, prev = null, next = null }) {
  const geom = `${num(rect.top)} ${num(rect.left)} ${num(rect.bottom)} ${num(rect.right)}`
  return `    <TextFrame Self="${id}" ParentStory="${story}" ContentType="TextType" ItemLayer="${layer}" Locked="false" ItemTransform="1 0 0 1 0 0" GeometricBounds="${geom}" PreviousTextFrame="${prev ?? 'n'}" NextTextFrame="${next ?? 'n'}">
      <Properties>
        <PathGeometry>
          <GeometryPathType PathOpen="false">
            <PathPointArray>
${rectPathXml(rect)}
            </PathPointArray>
          </GeometryPathType>
        </PathGeometry>
      </Properties>
      <TextFramePreference TextColumnCount="${columns}" TextColumnGutter="${num(gutter)}"/>
    </TextFrame>`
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

function designmapXml(model) {
  const n = pageCountOf(model)
  const spreads = Array.from({ length: n }, (_, i) => `  <idPkg:Spread src="Spreads/Spread_ud${i + 1}.xml"/>`).join('\n')
  const stories = [
    `  <idPkg:Story src="Stories/Story_${STORY_BODY}.xml"/>`,
    model.page.runningHead ? `  <idPkg:Story src="Stories/Story_${STORY_RUNNING_HEAD}.xml"/>` : null,
    `  <idPkg:Story src="Stories/Story_${STORY_PAGE_NUMBER}.xml"/>`,
  ].filter(Boolean).join('\n')
  return `${XML_DECL}
<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="${DOM_VERSION}(0)" ?>
<Document xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}" Self="d">
  <Layer Self="${LAYER}" Name="Layer 1" Visible="true" Locked="false" />
  <idPkg:Graphic src="Resources/Graphic.xml"/>
  <idPkg:Fonts src="Resources/Fonts.xml"/>
  <idPkg:Styles src="Resources/Styles.xml"/>
  <idPkg:Preferences src="Resources/Preferences.xml"/>
  <idPkg:Tags src="XML/Tags.xml"/>
  <idPkg:BackingStory src="XML/BackingStory.xml"/>
  <idPkg:MasterSpread src="MasterSpreads/MasterSpread_${MASTER}.xml"/>
${spreads}
${stories}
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
  const indents = [
    s.leftIndentPt !== undefined ? ` LeftIndent="${num(s.leftIndentPt)}"` : '',
    s.rightIndentPt !== undefined ? ` RightIndent="${num(s.rightIndentPt)}"` : '',
  ].join('')
  return `    <ParagraphStyle Self="${self}" Name="${escapeXml(name)}" BasedOn="${NORMAL_PARA}" FontStyle="${escapeXml(s.fontStyle ?? 'Regular')}" PointSize="${num(s.sizePt)}" Leading="${num(s.leadingPt)}" Justification="${just}" SpaceBefore="${num(s.spaceBeforePt ?? 0)}" SpaceAfter="${num(s.spaceAfterPt ?? 0)}"${indents} FillColor="Color/${fill}">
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
  if (s.position === 'superscript') attrs.push('Position="Superscript"')
  const font = s.fontFamily
    ? `\n      <Properties>\n        <AppliedFont type="string">${escapeXml(s.fontFamily)}</AppliedFont>\n      </Properties>\n    `
    : ''
  return `    <CharacterStyle ${attrs.join(' ')}>${font}</CharacterStyle>`
}

function stylesXml(model) {
  const paraStyles = Object.entries(model.styles.paragraph)
    .map(([name, s]) => paragraphStyleXml(name, s))
    .join('\n')
  const charStyles = Object.entries(model.styles.character ?? {})
    .map(([name, s]) => characterStyleXml(name, s))
    .join('\n')
  return `${XML_DECL}
<idPkg:Styles xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <RootCharacterStyleGroup Self="u_cs_root">
    <CharacterStyle Self="${NONE_CHAR}" Name="$ID/[None]"/>
${charStyles}
  </RootCharacterStyleGroup>
  <RootParagraphStyleGroup Self="u_ps_root">
    <ParagraphStyle Self="${NORMAL_PARA}" Name="$ID/NormalParagraphStyle"/>
${paraStyles}
  </RootParagraphStyleGroup>
</idPkg:Styles>
`
}

function preferencesXml(model) {
  const { widthPt: W, heightPt: H } = model.page
  return `${XML_DECL}
<idPkg:Preferences xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <DocumentPreference PageHeight="${num(H)}" PageWidth="${num(W)}" PagesPerDocument="${pageCountOf(model)}" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="LeftToRightBinding"/>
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

function marginPreferenceXml(model) {
  const m = marginsOf(model)
  const { count, gutterPt } = model.page.columns
  return `<MarginPreference ColumnCount="${count}" ColumnGutter="${num(gutterPt)}" Top="${num(m.top)}" Bottom="${num(m.bottom)}" Left="${num(m.left)}" Right="${num(m.right)}" ColumnDirection="Horizontal" ColumnsPositions="${columnPositions(model)}"/>`
}

// 러닝헤드와 쪽번호는 마스터 페이지의 프레임으로 둡니다.
function masterFramesXml(model) {
  const { top, bottom, left: inside, right: outside } = marginsOf(model)
  const { widthPt: W, heightPt: H } = model.page
  const frames = []
  if (model.page.runningHead) {
    frames.push(textFrameXml({
      id: RH_FRAME,
      story: STORY_RUNNING_HEAD,
      rect: { top: top - 27, left: inside, bottom: top - 12, right: W - outside },
    }))
  }
  frames.push(textFrameXml({
    id: PN_FRAME,
    story: STORY_PAGE_NUMBER,
    rect: { top: H - bottom + 14, left: inside, bottom: H - bottom + 28, right: W - outside },
  }))
  return frames.join('\n')
}

function masterSpreadXml(model) {
  return `${XML_DECL}
<idPkg:MasterSpread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <MasterSpread Self="${MASTER}" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" ItemTransform="1 0 0 1 0 0">
    <Page Self="${MASTER_PAGE}" GeometricBounds="${pageGeometry(model)}" ItemTransform="1 0 0 1 0 0" Name="A" AppliedMaster="n">
      ${marginPreferenceXml(model)}
    </Page>
${masterFramesXml(model)}
  </MasterSpread>
</idPkg:MasterSpread>
`
}

function spreadXml(model, index, total) {
  const m = marginsOf(model)
  const { count, gutterPt } = model.page.columns
  const id = `ud${index}`
  const frameId = `${id}tf1`
  const prev = index > 1 ? `ud${index - 1}tf1` : null
  const next = index < total ? `ud${index + 1}tf1` : null
  return `${XML_DECL}
<idPkg:Spread xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Spread Self="${id}" PageCount="1" BindingLocation="0" ShowMasterItems="true" ItemTransform="1 0 0 1 0 0">
    <Page Self="${id}p1" GeometricBounds="${pageGeometry(model)}" ItemTransform="1 0 0 1 0 0" Name="${index}" AppliedMaster="${MASTER}">
      ${marginPreferenceXml(model)}
    </Page>
${textFrameXml({ id: frameId, story: STORY_BODY, rect: m.frame, columns: count, gutter: gutterPt, prev, next })}
  </Spread>
</idPkg:Spread>
`
}

function runXml(run) {
  const style = run.characterStyle ? `CharacterStyle/${escapeXml(run.characterStyle)}` : NONE_CHAR
  return { attrs: `AppliedCharacterStyle="${style}"`, text: escapeXml(run.text) }
}

function paragraphXml(styleName, runs) {
  const rendered = runs.map(runXml)
  const last = rendered.length - 1
  const inner = rendered
    .map((r, i) => {
      const br = i === last ? '\n          <Br/>' : ''
      return `        <CharacterStyleRange ${r.attrs}>\n          <Content>${r.text}</Content>${br}\n        </CharacterStyleRange>`
    })
    .join('\n')
  return `      <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${escapeXml(styleName)}">\n${inner}\n      </ParagraphStyleRange>`
}

function storyDocXml(storyId, bodyXml) {
  return `${XML_DECL}
<idPkg:Story xmlns:idPkg="${PKG_NS}" DOMVersion="${DOM_VERSION}">
  <Story Self="${storyId}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
${bodyXml}
  </Story>
</idPkg:Story>
`
}

function bodyStoryXml(model) {
  const fallback = Object.keys(model.styles.paragraph)[0]
  const paragraphs = model.blocks.length ? model.blocks : [{ style: fallback, runs: [{ text: '' }] }]
  const body = paragraphs.map((b) => paragraphXml(b.style, b.runs)).join('\n')
  return storyDocXml(STORY_BODY, body)
}

function runningHeadStoryXml(model) {
  const style = model.styles.paragraph['Running Head'] ? 'Running Head' : Object.keys(model.styles.paragraph)[0]
  return storyDocXml(STORY_RUNNING_HEAD, paragraphXml(style, [{ text: model.page.runningHead }]))
}

// InDesign 자동 쪽번호 마커(<?ACE 18?>)를 씁니다.
function pageNumberStoryXml(model) {
  const style = model.styles.paragraph['Page Number'] ? 'Page Number' : Object.keys(model.styles.paragraph)[0]
  const body = `      <ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/${escapeXml(style)}">
        <CharacterStyleRange AppliedCharacterStyle="${NONE_CHAR}">
          <Content><?ACE 18?></Content>
        </CharacterStyleRange>
      </ParagraphStyleRange>`
  return storyDocXml(STORY_PAGE_NUMBER, body)
}

/**
 * 모델을 IDML 파일 목록(경로 → 내용)으로 만듭니다. 검증을 먼저 통과해야 합니다.
 * @returns {Array<{ name: string, data: string }>} mimetype을 포함하지 않습니다.
 */
export function modelToIdmlParts(model) {
  assertValidModel(model)
  const n = pageCountOf(model)
  const parts = [
    { name: 'META-INF/container.xml', data: containerXml() },
    { name: 'designmap.xml', data: designmapXml(model) },
    { name: 'Resources/Graphic.xml', data: graphicXml(model) },
    { name: 'Resources/Fonts.xml', data: fontsXml(model) },
    { name: 'Resources/Styles.xml', data: stylesXml(model) },
    { name: 'Resources/Preferences.xml', data: preferencesXml(model) },
    { name: 'XML/Tags.xml', data: tagsXml() },
    { name: 'XML/BackingStory.xml', data: backingStoryXml() },
    { name: `MasterSpreads/MasterSpread_${MASTER}.xml`, data: masterSpreadXml(model) },
  ]
  for (let i = 1; i <= n; i++) {
    parts.push({ name: `Spreads/Spread_ud${i}.xml`, data: spreadXml(model, i, n) })
  }
  parts.push({ name: `Stories/Story_${STORY_BODY}.xml`, data: bodyStoryXml(model) })
  if (model.page.runningHead) {
    parts.push({ name: `Stories/Story_${STORY_RUNNING_HEAD}.xml`, data: runningHeadStoryXml(model) })
  }
  parts.push({ name: `Stories/Story_${STORY_PAGE_NUMBER}.xml`, data: pageNumberStoryXml(model) })
  return parts
}

/**
 * 모델을 .idml 바이트(Uint8Array)로 만듭니다.
 * 구조 검증은 모델 검증과 zip 규칙(mimetype 첫 항목, 무압축)에 맞춰 이뤄집니다.
 */
export function modelToIdml(model) {
  const parts = modelToIdmlParts(model)
  return buildStoredZip([{ name: 'mimetype', data: MIMETYPE }, ...parts])
}
