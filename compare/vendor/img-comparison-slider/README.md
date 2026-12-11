# img-comparison-slider — 받은 파일 기록

Photo Compare(`PHOTO_COMPARE_PLAN.md` 3.4) 슬라이더 후보 둘 중 하나. **2026-12-09 본인 허락**(「라이브러리 2개 다 붙여」)으로 받았다. 손님 화면에서는 `?lab=1`이 주소에 있을 때만 전환 단추가 보인다.

| 파일 | 출처 | 버전 | 라이선스 | 크기(원본 / gzip) | sha256 |
|---|---|---|---|---|---|
| `index.js` | npm `img-comparison-slider` 8.0.7 (`npm pack` → `dist/index.js`) | 8.0.7 | MIT | 11,382 / 3,634 | `6e01335000bbafdd053f851db4e0025dc3e0fadd677deca51548d6fe95b42162` |
| `styles.css` | 같은 묶음 `dist/styles.css` | 8.0.7 | MIT | 237 | `2e08fb99add8309d261056a13e9eac187832ddd76a777f2ffb2954c92c1b9a00` |
| `LICENSE` | `github.com/sneas/img-comparison-slider` `master/LICENSE` (글자 그대로) | — | MIT, Copyright (c) 2019 Dmytro Snisarenko | 1,074 | — |

- 묶음 `img-comparison-slider-8.0.7.tgz` sha256: `380e9461edbf4ccba6a8dce989079de310085f90a9ebccf3be90f937fee45151`.
- **npm 묶음에는 LICENSE 파일이 없다**(`package.json`에 `"license": "MIT"`만). 그래서 LICENSE는 위 GitHub 저장소 글을 읽어 그대로 옮겼다.
- 의존 없음(모두 한 파일), `fetch`·`XMLHttpRequest`·외부 주소 없음. 웹 컴포넌트 `<img-comparison-slider>`를 정의하고, 그림자 DOM 스타일은 `adoptedStyleSheets`로 넣는다(CSP `style-src 'self'`에서도 된다).
- 받은 곳은 작업용 임시 빈 폴더(풀어서 파일만 복사, 받은 코드를 실행하지 않았다). 파일은 바뀌면 안 된다 — 올릴 때 위 sha256과 맞는지 본다.
- `index.js` 끝의 `//# sourceMappingURL=index.js.map`은 개발자 도구용이라 `.map`은 안 받았다(404가 나도 동작 영향 없음, 폰에서는 읽지 않는다).
