# two-up-element — 받은 파일 기록

Photo Compare(`PHOTO_COMPARE_PLAN.md` 3.4) 슬라이더 후보 둘 중 하나. **2026-12-09 본인 허락**(「라이브러리 2개 다 붙여」)으로 받았다. 손님 화면에서는 `?lab=1`이 주소에 있을 때만 전환 단추가 보인다.

| 파일 | 출처 | 버전 | 라이선스 | 크기(원본 / gzip) | sha256 |
|---|---|---|---|---|---|
| `two-up-min.js` | npm `two-up-element` 1.0.1 (`npm pack` → `dist/two-up-min.js`) | 1.0.1 | Apache-2.0 | 8,229 / 2,508 | `72726efb17af94fbe07339eacd59e2b7caa0a416fb9eb263f873923357c4ff99` |
| `two-up.js` | 같은 묶음 `dist/two-up.js`(압축 안 한 것, 읽기용) | 1.0.1 | Apache-2.0 | 17,470 | `29fb1a53e3f4b2a5a4be3c7bb29570ec24273f06bae53a70cec5127900d6acb8` |
| `LICENSE` | 같은 묶음 `LICENSE` | — | Apache-2.0 | 11,357 | `c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4` |

- 묶음 `two-up-element-1.0.1.tgz` sha256: `d7812d80f7bf9be2bd27464ddab02007576b8e603227a39a70ff8f83e50b8d83`.
- **사이트가 싣는 것은 `two-up-min.js` 하나**다(`two-up.js`는 같은 코드를 읽기 좋게 풀어 둔 것). `dist/two-up.mjs`는 `import PointerTracker from 'pointer-tracker'`(맨 이름)이 있어 빌드 도구 없이는 못 써서 안 받았다. `two-up-min.js`는 `pointer-tracker`를 안에 합쳐 두었고 전역 `TwoUp`을 노출하며 `<two-up>` 요소를 정의한다.
- **CSP 주의:** 이 라이브러리는 불러올 때 `<style>` 요소를 문서에 끼워 넣는다(`styleInject`). 그래서 `style-src 'self'`만으로는 막힌다. 페이지의 CSP에는 그 스타일 글의 sha256 해시를 하나 더 허용해 둔다(`index.html` 주석 참고). 코드를 바꾸면 해시가 달라지므로 파일은 바꾸지 않는다.
- `fetch`·`XMLHttpRequest`·외부 주소 없음.
- 받은 곳은 작업용 임시 빈 폴더(풀어서 파일만 복사, 받은 코드를 실행하지 않았다). 올릴 때 위 sha256과 맞는지 본다.

## CSP 해시 (index.html `style-src`)

`two-up-min.js` 는 로드될 때 `<style>` 을 `document.head` 에 직접 붙인다. 인라인 스타일을 막는 CSP 에서는 해시가 있어야 적용된다. 2026-12-09 브라우저(Chromium)가 알려 준 값:

| 대상 | sha256 (base64) |
|---|---|
| two-up CSS(3,028자) | `sElVftGD15pRcjEoDCb+AJvvvFskLFXaeYvk/FjuhA0=` |
| 빈 `<style>`(붙인 직후, 글이 채워지기 전에 한 번 더 검사됨) | `47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=` |

파일을 새 버전으로 바꾸면 해시도 달라진다 — `?lab=1` 로 two-up 을 불러 콘솔의 CSP 위반 메시지에서 새 해시를 읽어 `index.html` 을 고친다(`tests/flow.mjs` 시나리오 5 가 위반 0건인지 확인한다).
