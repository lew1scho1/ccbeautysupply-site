// 카메라: 기본은 앞(셀카)카메라. 기능(손전등·노출 고정)은 기기 이름이 아니라 getCapabilities()로 판단한다.
// 미리보기는 거울(CSS)로 보여 주고, 저장하는 사진은 좌우 반전하지 않는다(계획서 2절 — 가발 가르마 방향이 뒤집히면 안 된다).
import { CONFIG } from "./config.js"
import { fitSize, meanLuma, cameraErrorKind } from "./pure.js"

// 개발 전용 갈고리: dev/fakecam.js 가 ?dev=1 일 때만 채운다. 배포본에서는 비어 있다(isDevHost 가 아니면 채우지 않음).
export const hooks = { getStream: null, faceTruth: null }

let cur = null   // { stream, track, facing, caps }

export const hasApi = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
export const isSecure = () => window.isSecureContext !== false

function caps(track) {
  try { return track.getCapabilities ? track.getCapabilities() : {} } catch { return {} }
}

export function support() {
  const c = cur?.caps || {}
  return {
    torch: cur?.facing === "environment" && !!c.torch,
    exposureLock: Array.isArray(c.exposureMode) && c.exposureMode.includes("manual") || Array.isArray(c.exposureMode) && c.exposureMode.includes("locked"),
    whiteBalanceLock: Array.isArray(c.whiteBalanceMode) && c.whiteBalanceMode.includes("manual"),
    facing: cur?.facing || null,
  }
}

// 성공하면 { stream, facing }, 실패하면 { error: 'denied'|'none'|'busy'|'insecure'|'unsupported'|'other' }
// aborted() 는 호출한 쪽의 취소 표시(app.js 의 epoch)를 알려 준다. 기다리는 사이 취소됐거나 탭이 숨겨졌다면
// { cancelled: true } 를 돌려주고, 늦게 받은 스트림은 여기서 바로 끈다.
export async function start(video, facing = "user", aborted = () => false) {
  stop()
  if (document.hidden || aborted()) return { cancelled: true }
  if (!hasApi() || !isSecure()) return { error: cameraErrorKind(null, { secure: isSecure(), hasApi: hasApi() }) }
  let stream
  try {
    if (hooks.getStream) stream = await hooks.getStream(facing)
    else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      })
    }
  } catch (e) {
    if (aborted()) return { cancelled: true }
    return { error: cameraErrorKind(e) }
  }
  if (aborted() || document.hidden) {             // 권한을 기다리는 사이 취소됐거나 탭이 숨겨졌다 → 켜 두지 않는다
    try { stream.getTracks().forEach((t) => t.stop()) } catch { /* */ }
    return { cancelled: true }
  }
  const track = stream.getVideoTracks()[0]
  const settings = (track.getSettings && track.getSettings()) || {}
  // 요청한 쪽과 실제가 다를 수 있다(앞카메라 없는 기기 등). 실제 값을 따른다.
  const actual = settings.facingMode === "environment" ? "environment" : settings.facingMode === "user" ? "user" : facing
  cur = { stream, track, facing: actual, caps: caps(track) }
  video.srcObject = stream
  video.muted = true
  video.setAttribute("playsinline", "")
  try { await video.play() } catch { /* 자동재생 거부: 사용자 동작 뒤 다시 시도 */ }
  if (aborted() || document.hidden) {              // play() 를 기다리는 사이 취소됐다 — 내 스트림만 끈다(그 사이 새 시작이 끼어들었어도 건드리지 않는다)
    if (cur && cur.stream === stream) stop()
    else try { stream.getTracks().forEach((t) => t.stop()) } catch { /* */ }
    return { cancelled: true }
  }
  track.addEventListener("ended", () => { if (cur && cur.track === track) { cur.ended = true; document.dispatchEvent(new CustomEvent("pc-camera-ended")) } })
  return { stream, facing: actual }
}

export function stop() {
  if (!cur) return
  try { cur.stream.getTracks().forEach((t) => t.stop()) } catch { /* */ }
  cur = null
}

export const isLive = () => !!cur && !cur.ended && cur.track.readyState === "live"

export async function setTorch(on) {
  if (!cur || !support().torch) return false
  try { await cur.track.applyConstraints({ advanced: [{ torch: !!on }] }); return true } catch { return false }
}

// 제약을 걸고, 트랙이 알려 주는 설정값(getSettings)으로 실제로 걸렸는지 확인한다.
//   "locked"     — 설정값이 그 모드를 알려 준다
//   "unverified" — 거부는 안 됐지만 설정값으로 확인할 수 없다(트랙이 그 항목을 안 알림) → 고정됐다고 단정하지 않는다
//   "failed"     — 거부됐거나, 설정값이 다른 모드를 알린다(제약을 무시함)
async function applyAndVerify(adv, key) {
  try {
    await cur.track.applyConstraints({ advanced: [adv] })
    const now = (cur.track.getSettings && cur.track.getSettings() || {})[key]
    if (now === undefined) return "unverified"
    return now === adv[key] ? "locked" : "failed"
  } catch { return "failed" }
}

// 노출 고정(지원할 때만). 자동 밝기 보정은 하지 않는다 — 두 사진의 밝기 차이를 손님이 직접 보는 것이 이 앱의 쓸모다.
// 돌려주는 값: "locked" | "unverified" | "failed" | "none"(이 트랙이 지원하지 않음)
export async function lockExposure(lock) {
  if (!cur || !support().exposureLock) return "none"
  const c = cur.caps.exposureMode
  const mode = lock ? (c.includes("manual") ? "manual" : "locked") : "continuous"
  return applyAndVerify({ exposureMode: mode }, "exposureMode")
}

// 화이트밸런스 고정(지원할 때만, 첫 사진 때). 트랙이 whiteBalanceMode "manual" 을 알릴 때만 건다.
// 켜 둔 값 그대로 굳히려고 지금의 colorTemperature 를 함께 넘긴다(알려 줄 때만). 돌려주는 값은 lockExposure 와 같다.
export async function lockWhiteBalance(lock) {
  if (!cur || !support().whiteBalanceLock) return "none"
  const adv = { whiteBalanceMode: lock ? "manual" : "continuous" }
  if (lock) {
    const t = (cur.track.getSettings && cur.track.getSettings() || {}).colorTemperature
    const r = cur.caps.colorTemperature
    if (typeof t === "number" && (!r || (t >= r.min && t <= r.max))) adv.colorTemperature = t
  }
  return applyAndVerify(adv, "whiteBalanceMode")
}

// 첫 사진 때·카메라를 바꾼 뒤 노출과 화이트밸런스를 함께 고정한다. 각각의 결과(위 4가지 중 하나)를 돌려준다.
export async function lockAuto(lock) {
  return { exposure: await lockExposure(lock), whiteBalance: await lockWhiteBalance(lock) }
}

// 현재 화면의 평균 밝기(0~255). 32×32 로 줄여서 잰다.
const probe = document.createElement("canvas")
probe.width = 32; probe.height = 32
export function brightness(video) {
  if (!video.videoWidth) return null
  const g = probe.getContext("2d", { willReadFrequently: true })
  g.drawImage(video, 0, 0, 32, 32)
  return meanLuma(g.getImageData(0, 0, 32, 32).data)
}

// 한 장 찍기: 긴 변 LONG_EDGE 이하, JPEG 0.9, 좌우 반전 없음. { blob, w, h } 를 돌려준다.
export async function capture(video) {
  const vw = video.videoWidth, vh = video.videoHeight
  if (!vw || !vh) throw new Error("no frame")
  const { w, h } = fitSize(vw, vh, CONFIG.LONG_EDGE)
  const c = document.createElement("canvas")
  c.width = w; c.height = h
  c.getContext("2d").drawImage(video, 0, 0, w, h)
  const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", CONFIG.JPEG_QUALITY))
  if (!blob) throw new Error("encode failed")
  const out = { blob, w, h }
  if (hooks.faceTruth) out.truth = hooks.faceTruth()             // 개발 전용: 가짜 영상이 알려 주는 정답 얼굴(0~1 비율 좌표)
  return out
}
