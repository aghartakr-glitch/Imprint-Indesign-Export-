# Imprint — IDML(InDesign) 내보내기

`Imprint(Text)` 앱(LaTeX 미리보기 + 자연어 수정)의 기준선 복사본에, InDesign(IDML) 내보내기 기반을 쌓는 저장소입니다.
현재 단계와 검증 방법, 열린 결정 사항은 [docs/idml-export/README.md](docs/idml-export/README.md)를 보세요.

- 내보내기 테스트: `npm run test:idml`
- 샘플 IDML 만들기: `npm run export:idml-sample`
- 앱 UI는 아직 내보내기와 연결하지 않았습니다. 원본 운영 시스템과는 별개의 저장소입니다.

---

## 아래는 기존 Vite 템플릿 안내입니다

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
