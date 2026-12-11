# MediaPipe 얼굴 감지 — 받은 파일 기록

Photo Compare(`PHOTO_COMPARE_PLAN.md` 3.3)의 얼굴 맞춤용. **2026-12-09 본인 허락**(「얼굴 감지 파일 받고」)으로 받았다. 외부 CDN을 쓰지 않으려고 사이트에 같이 올린다.

| 파일 | 출처 | 버전 | 라이선스 | 크기(원본 / gzip) | sha256 |
|---|---|---|---|---|---|
| `vision_bundle.mjs` | npm `@mediapipe/tasks-vision` 1.3.0 (`npm pack`, 묶음 `3cd0ef3e…9e7a`) | 1.3.0 | Apache-2.0 (`LICENSE`·`NOTICE` 같이 둠) | 155,808 / 44,797 | `3fafd86d571630b39ca04db9b4c86e78b08cee5aade8896f67e6adc806c058f6` |
| `wasm/vision_wasm_internal.js` | 같은 묶음 | 1.3.0 | 같음 | 336,957 / 81,179 | `63ccda62678e13d5070d638e067406717c299a6e72936979d7c6efc4ae9c272d` |
| `wasm/vision_wasm_internal.wasm` | 같은 묶음 | 1.3.0 | 같음 | 14,936,533 / 4,246,582 | `c17c385bfc0000852dacf350f92c19a0e4bc353c2e17d96a866259bc9f68fe8e` |
| `blaze_face_short_range.tflite` | `storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/` | float16 v1 | Apache-2.0(MediaPipe 모델, 모델 카드 확인 필요) | 229,746 / 198,763 | `b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f` |
| `face_landmarker.task` | `storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/` (Last-Modified 2023-05-03) — **2026-12-11 본인 허락**(「받아」, 478점 모델로 크기 맞춤) | float16 v1 | Apache-2.0(MediaPipe 모델, 모델 카드 확인 필요) | 3,758,596 / 3,332,893 — zip 안: face_detector.tflite·face_landmarks_detector.tflite·geometry_pipeline_metadata_landmarks.binarypb·face_blendshapes.tflite | `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` |
| `NOTICE` | 같은 묶음 | 1.3.0 | Apache-2.0 | 1,363,782 / 102,146 (26,002줄) | `62b454ca2d54c648503d8b90f0143a223ca1152b328b3fb4a7c13286f6a574ff` |
| `LICENSE` | 같은 묶음 | 1.3.0 | Apache-2.0 | 12,331 / 4,332 (218줄) | `8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8` |

- **전송 크기(gzip) 합계 약 4.6MB** — 계획서 3.3 기준(8MB 이하)을 만족한다. **2026-12-11 `face_landmarker.task` 를 더해 약 7.9MB**(여전히 8MB 이하, 여유가 거의 없다). 얼굴 맞춤은 이 모델을 먼저 쓰고, 못 쓰면 `blaze_face_short_range.tflite` 로 돌아간다. 서버가 gzip을 주는지(GitHub Pages는 준다)는 1단계에서 실제로 잰다.
- 안 받은 것: `vision_wasm_module_internal.*`(모듈 워커용), `.cjs`·`.js` 번들, `.map` 파일.
- 받은 날 2026-12-09, 받은 곳은 작업용 임시 폴더(풀어서 열어 보기만 했고 실행하지 않았다). 파일은 바뀌면 안 된다 — 올릴 때 위 sha256과 맞는지 본다.
- **모델 라이선스 확인(2026-12-09, 1단계):** 모델 파일 공개처 Hugging Face `litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range`의 메타데이터에 `license: apache-2.0`, 본문에 「Apache License, Version 2.0 (Google 모델 카드 PDF에 그렇게 적혀 있다고)」라고 적혀 있다. 구글 모델 카드 PDF(`MediaPipe BlazeFace Model Card (Short Range).pdf`) 안에는 Apache 2.0 링크가 있으나 이 PC에는 PDF 읽는 도구가 없어 그 글자를 직접 읽지는 못했다. 즉 **라이선스는 Apache-2.0으로 확인(2차 출처), PDF 원문 확인은 못 함.**
- 모델 카드의 **의도한 사용 범위**: 「감시·신원 인식은 범위 밖」, 「카메라에서 2m 넘게 떨어진 얼굴·카메라를 외면한 얼굴 감지」도 범위 밖. 이 페이지는 손님이 직접 가까이서 찍는 얼굴 위치만 쓰므로 범위 안이다.
- **⚠ 외부 전송 코드가 번들에 있다(2026-12-09 발견):** `vision_bundle.mjs`에 `https://odml.pa.googleapis.com/v1/log`로 POST하는 사용 통계 코드가 있다(`NOTICE`에도 「성능·사용 통계를 구글에 보낸다」고 적혀 있다. `FaceDetector`를 만들면 로거가 생기고 60초마다·`close()` 때 보낸다). 파일은 바꾸지 않는다(sha256 고정). 대신 페이지가 막는다: ① `index.html`의 CSP `connect-src`에 구글 주소가 없어 브라우저가 거부한다 ② `js/egress.js`가 `fetch`·`XMLHttpRequest`·`sendBeacon`·`WebSocket`·`EventSource`를 감싸 허용 목록 밖 주소를 막고 센다. 로컬 시험으로 실제로 막히는 것을 확인한다(`compare/PHONE_TEST.md`·`tests/`).
