# IDML 내보내기 — 기반(foundation) 단계

이 저장소는 `Imprint(Text)` 앱의 기준선 복사본 위에 **InDesign(IDML) 내보내기**를 쌓기 위한 작업 공간입니다.
원본 저장소(`aghartakr-glitch/Imprint`)와 그 안의 운영 중인 미리보기·채팅 시스템은 건드리지 않습니다.

## 지금 상태

| 항목 | 상태 |
|---|---|
| 기준선 복사 | 완료. 원본 `feat/sty-patch-word-weight-keys` @ `611a094`의 추적 파일 그대로 (첫 커밋 `chore: 기반 복사`) |
| 앱 UI 연결 | **없음.** `src/App.jsx`는 수정하지 않았습니다. 내보내기 모듈은 아직 아무 화면에서도 불러오지 않습니다 |
| 중간 문서 모델 (IR) | 스키마 v1, 검증기 포함 (`src/export/idml/docModel.js`) |
| IDML 작성기 | 쪽 1장 + 마스터 1장 + 텍스트 프레임 1개, 단락/글자 스타일, 색, 글꼴 이름 선언 |
| zip 작성기 | 무압축(STORE), `mimetype` 첫 항목, UTF-8 이름 (외부 의존성 없음) |
| 자동 테스트 | 25개 통과 (`npm run test:idml`) |
| InDesign에서 열어 보기 | **아직 안 함.** 검증 절차는 아래 참고 |

## 구조

```
src/export/idml/
  docModel.js     중간 문서 모델(IR) 스키마와 검증 (단위 pt, InDesign 기준)
  idmlWriter.js   모델 → IDML 파일 목록 → .idml 바이트
  zip.js          최소 zip 작성기 (CRC-32 포함)
  sampleModel.js  검증용 예시 문서 (실제 .sty 값이 아님)
  index.js        공개 진입점
scripts/export-idml-sample.mjs   샘플 .idml 파일 만들기
test/idml/                        node:test 기반 테스트
```

흐름은 원래 계획대로 `LLM → 중간 모델 → (나중에) LaTeX 렌더러 / IDML 렌더러`입니다.
지금은 IDML 쪽만 만들었고, LaTeX 쪽은 기존 코드를 그대로 두었습니다.

## 실행 방법

```powershell
npm install
npm run test:idml
npm run export:idml-sample        # out/sample.idml 생성
```

## 검증 현황과 한계

- 자동 테스트: 모델 검증 규칙, zip 구조(첫 항목, 무압축, CRC, 중복 이름), XML 태그 균형, 스타일·색·프레임 참조 무결성, 이스케이프, 페이지 크기와 여백.
- 외부 확인: Windows PowerShell의 `System.IO.Compression`으로 샘플을 열어 `mimetype` 내용과 모든 XML 파트가 정상 파싱되는지 확인했습니다.
- **미확인:** InDesign에서 실제로 열리는지, 글꼴이 맞게 잡히는지. 이 환경에는 InDesign이 없고, `indesign` MCP 서버는 이 세션에서 연결 실패(CONNECTION_CLOSED)였습니다.

## InDesign에서 확인하는 절차 (다음 단계 1)

1. `npm run export:idml-sample` 로 `out/sample.idml` 을 만듭니다.
2. InDesign에서 **파일 → 열기**로 엽니다. 경고 없이 열리는지, 쪽 크기(431×638pt)와 여백이 맞는지 봅니다.
3. 문단 스타일 `Heading`, `Body`, 글자 스타일 `Emphasis`가 패널에 나타나는지, 글꼴이 `Pretendard`로 잡히는지 봅니다. 없으면 분홍 대체 글꼴이 됩니다.
4. 열리지 않으면 InDesign이 알려 주는 오류와 `out/sample.idml`을 함께 기록합니다. 그 결과로 `Fonts.xml`, `Styles.xml`, `designmap.xml`의 요소·속성을 고칩니다.
5. 결과를 이 문서의 "검증 기록"에 날짜와 InDesign 버전과 함께 남깁니다.

## 기준으로 삼은 값과 이유

- **단위**: 모든 치수는 pt입니다. TeX pt(1/72.27in)와 InDesign pt(1/72in)가 달라서 LaTeX 값을 옮길 때 약 0.4% 차이가 납니다. 변환은 렌더러에서 합니다.
- **DOMVersion `19.0`**: 임시 값입니다. 지원할 최소 InDesign 버전을 정하면 `src/export/idml/idmlWriter.js`의 `DOM_VERSION`을 바꿉니다.
- **쪽 1은 오른쪽 면**으로 보고 `inside`를 왼쪽 여백으로 씁니다. 여백 이름은 `inside`/`outside`입니다.
- **글꼴**: `Fonts.xml`에는 글꼴 이름과 굵기만 씁니다. 글꼴 파일은 넣지 않습니다. 가변 폰트의 굵기 이름, 합성 글꼴(`CompositeFont`)은 아직 분석하지 않았습니다.

## 아직 하지 않은 것 (다음 단계)

2. 본문이 프레임보다 길면 넘침(overset)을 어떻게 알릴지 정하고, 쪽을 자동으로 늘릴지 결정합니다.
3. 각주, 러닝헤드/쪽번호(마스터 텍스트 변수), 이미지 링크.
4. 합성 글꼴과 한글 금칙 설정.
5. 충실도 검증: 같은 문서를 XeLaTeX PDF와 InDesign PDF로 내보내 이미지 비교.
6. 인쇄 사양: 재단 여유, CMYK 프로파일.

## 열린 결정 사항

원래 검토 문서의 8장 목록과 같습니다. 답이 정해지기 전에는 기본값으로 진행합니다.

1. 앱 안 미리보기: A(LaTeX 유지 + IDML 추가)를 기본값으로 둡니다.
2. 최소 InDesign 버전과 한국어판 여부: 미정.
3. 사용자 PC의 글꼴 설치 여부와 라이선스: 미정.
4. LLM 출력을 중간 모델(JSON)로 바꿀지, `.tex`를 제한된 부분집합으로 강제할지: 미정. 현재 모델은 JSON 중간 표현만 정의했습니다.
5. 충실도 검증 방법: 위 "다음 단계 5".
6. 인쇄 사양: 미정.
7. 스타일 세트만 `.indt`로 내보내는 저위험 1단계: 보류.
8. 연구 로그(Supabase)와의 관계: 미정.
9. 변수별 매핑표와 자동 테스트 범위: 현재는 모델 규칙과 IDML 구조 테스트만 있습니다.

## 운영 시스템과의 격리 (중요)

- 이 저장소는 **원본과 별개의 git 저장소**입니다. `origin`은 `aghartakr-glitch/Imprint-Indesign-Export-` 하나뿐입니다. 원본 폴더 `Imprint(Text)`에는 아무 변경도 하지 않았습니다.
- `.env`, `.env.local`은 복사하지 않았습니다. 이 저장소에서 Supabase 키를 쓰지 마세요. 연구 로그가 운영 DB에 섞일 수 있습니다.
- Railway, Vercel 등 배포 서비스를 이 저장소에 **연결하지 마세요.** 운영 중인 미리보기 서버의 배포 설정을 복사한 상태이므로, 연결하면 같은 서비스가 두 벌 생깁니다.
- 기존 앱 기능을 바꾸는 변경은 이 저장소에서 하지 않습니다. 내보내기 기능이 안정된 뒤에 별도로 합칩니다.

## 검증 기록

| 날짜 | 대상 | InDesign 버전 | 결과 |
|---|---|---|---|
| 2026-11-30 | `out/sample.idml` | 미기재 | 열림. 제목(Heading)과 본문(Body) 단락 스타일, 굵은 글자(Emphasis) 문자 스타일이 적용되어 보임. 글자가 대체 글꼴 강조(분홍)로 표시되지 않음. 쪽 여백 안에 텍스트 프레임이 놓임 |

확인이 남은 항목
- 본문이 양쪽 정렬(FullyJustified)이라 짧은 줄의 어절 간격이 넓게 벌어짐. 샘플 값 문제인지 정렬 설정 문제인지 보려면 왼쪽 정렬 비교가 필요함.
- 본문 프레임 아래쪽에 작은 점선 사각형이 보임. 정체를 아직 확인하지 않음. 생성 코드는 프레임을 하나만 만듦.
- 글꼴 이름(Pretendard 설치 여부)과 InDesign 버전은 아직 기록하지 않음.

## Imprint 화면에서 내보내기 (현재 구현)

앱의 main.tex 패널에 **⬇ InDesign(.idml)** 버튼이 있습니다. 현재 `main.tex`와 `imprint-style.sty`를 읽어 `book.idml`을 저장합니다. 변환은 브라우저에서 바로 하므로 컴파일 서버는 필요하지 않습니다.

명령줄에서도 같은 변환을 할 수 있습니다.

```
node scripts/export-imprint-idml.mjs <main.tex> <imprint-style.sty> out/result.idml
```

### 변환하는 것
- 판형, 여백(inside/outside), 단 수와 단 간격 (`\geometry`, `\columnsep`, `multicols*`)
- 제목 `\hone`, `\htwo`, `\hthree`, 본문 `\bodyf`, 각주 `\notef`의 크기와 행간, 굵기
- `\begin{center}` 가운데 정렬 (제목 가운데 스타일로 바뀜)
- 각주: 본문에는 위첨자 번호, 뒤에 번호 붙은 각주 문단 (**네이티브 InDesign 각주가 아님**)
- `\textbf`, `\textit`, `\emph`, `\textsuperscript`, `\%` 같은 이스케이프
- `\renewcommand{\imprintrunninghead}`: 마스터 페이지의 러닝헤드(고정 문구)
- 마스터 페이지의 쪽번호(InDesign 자동 쪽번호 마커)
- 본문 길이에 따른 쪽 수 **추정** (정확한 조판은 InDesign에서 다시 확인)

### 변환하지 못하는 것 (경고로 표시됨)
- `\begin{paracol}`의 두 단 구조와 주석 단: 내용은 한 흐름으로 옮김
- `\ImpFN` 각주 구조
- 이미지, 표, `figure`/`table` 환경: 건너뜀
- 수식: 원문 글자로 둠
- 짝쪽/홀쪽 다른 머리말, 짝수 쪽 쪽번호 위치

### 확인하지 않은 것
- 이 기능으로 만든 IDML을 InDesign에서 여는 것은 `out/imprint-sample.idml`(Imprint 산출물 기반) 기준으로 **아직 확인하지 않았습니다.** 샘플 모델(`sampleModel.js`)만 InDesign에서 열어 봤습니다.
- 쪽번호 마커(`<?ACE 18?>`), 글자 위치 속성(`Position="Superscript"`), 들여쓰기 속성(`LeftIndent`)은 InDesign 내보내기 예시를 바탕으로 했지만 확인되지 않았습니다.
