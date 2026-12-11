// Photo Compare 설정 상수 — 이 파일 하나만 고치면 된다. (계획서 PHOTO_COMPARE_PLAN.md v2.2)
//
// ⚠ ENTRY_ORIGINS 를 바꾸면 index.html 의 CSP `connect-src` 도 같은 주소로 맞춘다.
//    tests/test_pure.mjs 가 둘이 어긋나면 실패한다.

export const CONFIG = {
  // 가입 전송 주소. **비어 있으면 전송이 꺼진 상태**다(2단계 Intake가 생기기 전).
  // 비어 있으면: localhost 계열에서만 ?mock=ok|error|unavailable 또는 ?dev=1 로 시험 응답을 흉내 낸다(pure.signupMode).
  // 그 밖의 주소에서 비어 있으면 가입이 "unavailable" 이 된다 — 배포 때 빠뜨려도 가입 없이 열리지 않는다. 채워지면 mock 은 무시한다.
  // 2단계 계약: POST {SUBMIT_URL}  JSON {first_name, phone, consent, consent_version, hp}
  //   → {"status":"ok"} | {"status":"error","field":"phone|first_name|consent","message":"..."} | {"status":"unavailable"}
  SUBMIT_URL: "https://lew-cc-server-1.tail80d772.ts.net/compare/submit",

  // 페이지가 연결해도 되는 곳(같은 사이트 외). 가입 Intake의 출처. 2단계에서 경로가 정해지면 SUBMIT_URL 도 이 출처 아래로 쓴다.
  // 지금 값은 SERVERS.md 의 funnel 443 주소다(아직 /compare 경로는 없다 — 연결 허용만 미리 둔 것).
  ENTRY_ORIGINS: ["https://lew-cc-server-1.tail80d772.ts.net"],

  CONSENT_VERSION: "v1",
  PRIVACY_URL: "https://ccbeautysupply.hair/privacy.html",
  SUBMIT_TIMEOUT_MS: 10000,

  // 사진
  MAX_PHOTOS: 4,
  LONG_EDGE: 1600,          // 폰 안에 두는 사진의 긴 변(px)
  JPEG_QUALITY: 0.9,
  FRAME_W: 1080,            // 맞춘 사진 틀(세로 3:4)
  FRAME_H: 1440,
  TIMER_SEC: 3,
  // 밝기 칩(촬영 화면, DEC 11): 첫 사진이 없을 때 이 범위 밖이면 어둡다/너무 밝다, 있으면 첫 사진과 MATCH 이상 다르면. 추정값 — 폰 시험으로 조정
  LIGHT: { DARK: 70, BRIGHT: 210, MATCH: 15 },

  // 보관
  RETENTION_MS: 3 * 60 * 60 * 1000,   // 마지막 사용 3시간 뒤 정리(다시 열 때 먼저 지운다. 정확히 3시간 뒤 삭제는 보장 안 함)
  SWEEP_CHECK_MS: 60 * 1000,

  // 맞춤
  ALIGN: {
    TARGET_CY: 0.45,        // 눈 중심의 세로 위치(틀 높이 비율). DEC 10 촬영 안내선을 내리면서 0.42 → 0.45(머리 위 공간)
    MAX_COVER_ZOOM: 1.1,    // 맞춘 뒤 틀 가장자리가 비면 모든 사진을 같은 배율로 이만큼까지 더 키워 채운다(남는 곳은 흐린 배경). DEC 11 1.35 → 1.1: 크게 키우면 옆머리가 다시 잘린다
    MIN_FRAC: 0.14,         // 눈 사이 거리 / 틀 너비. DEC 11 사장님 「얼굴이 너무 커서 옆머리가 안 보인다」 — 기준 사진이 얼마나 가까웠든
    MAX_FRAC: 0.14,         //   늘 같은 크기(안내선 크기, 얼굴 너비 ≈ 틀의 36%)로 놓는다. 예전 0.16~0.30 은 첫 사진 크기를 따라가 가까이 찍으면 얼굴이 커졌다
    MAX_ROT_DEG: 25,        // 눈 줄을 수평으로(DEC 11: 8 → 25, 남은 기울기 때문에 턱·볼이 처져 보였다). 더 기울면 QUALITY.ROLL_MAX 로 다시 찍기 안내
    // 표정·고개 기준(478점 모델 값이 있을 때만). 추정값 — 폰 시험으로 조정(DEC 11)
    QUALITY: { YAW_MAX: 20, PITCH_MAX: 25, ROLL_MAX: 25 },   // 다시 찍기는 고개 돌림·숙임·기울임만(입 벌림·찡그림은 뺌, DEC 11 사장님)
    RATIO_MIN: 0.6,         // 기준 사진 대비 얼굴 크기 배율 허용 범위(계획서 3.3)
    RATIO_MAX: 1.6,
    HEADROOM_MIN: 0.10,     // 얼굴 상자 위쪽 여백이 틀 높이의 이 비율보다 작으면 경고(머리 잘림은 감지로 못 잰다)
    MULTI_AREA_RATIO: 0.30, // 둘째 얼굴이 가장 큰 얼굴의 이 비율 넘게 크면 「얼굴 여럿」
    MIN_SCORE: 0.5,
    RETRY_SCORE: 0.3,       // 첫 시도에 못 찾았을 때 다시 찾기(낮은 점수·가운데 자르기·뒤집기)에서 받는 최저 점수
  },

  // 슬라이더. 'img-comparison-slider' | 'two-up'. ?lab=1 일 때만 손님 화면에 전환 단추가 보인다.
  // 본인이 고른 뒤에는 SLIDER_CHOICE 를 정하고 안 쓴 쪽 파일을 뺀다(계획서 6절 1단계 끝).
  SLIDER_CHOICE: "img-comparison-slider",

  // 보정(DEC 10 사장님 「조명 뽀사시·잡티 없애 주고」). 모든 사진에 같은 세기 — 비교가 공정하게. 주소 ?beauty=0~3 이 배수.
  BEAUTY: {
    SMOOTH: 0.6,      // 얼굴 타원 안 피부 부드럽게(0~1). 눈·입·눈썹처럼 밝기 차가 큰 경계는 덜 건드린다
    EDGE: 14,         // 경계로 보는 밝기 차(클수록 더 많이 부드럽게)
    GLOW: 0.16,       // 흐린 사본을 「screen」 으로 겹치는 세기(화사한 빛 번짐)
    LIFT: 0.05,       // 어두운 곳을 살짝 들어 밝게(0~1)
  },

  // 익명 사용 숫자(/compare/stat)는 1단계에서 보내지 않는다. 2단계에서 여기에 훅을 단다.
  // STAT_URL: "",
}

// 개발 전용 기능(가짜 카메라 등)은 이 주소에서만 켠다. 배포 주소에서는 ?dev=1 을 붙여도 꺼져 있다.
export function isDevHost() {
  const h = location.hostname
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost")
}
