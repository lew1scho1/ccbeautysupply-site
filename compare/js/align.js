// 얼굴 맞춤: MediaPipe FaceLandmarker(478점, DEC 11)로 눈꼬리를 찾고(못 쓰면 FaceDetector BlazeFace short range), 순수 함수(pure.js)가 변환을 만든다.
// 이 파일은 감지기를 느리게(처음 필요할 때) 불러오고, 그린 결과를 캔버스에 놓는 일만 한다.
//
// ⚠ 번들에 구글로 사용 통계를 보내는 코드가 있다(vendor/mediapipe/README.md). CSP 와 js/egress.js 가 막는다.
//    그래서 감지기를 close() 하지 않는다(닫을 때 마지막 통계를 보내려 한다 — 막히긴 하지만 굳이 시도하지 않는다).
import { CONFIG } from "./config.js"
import { classifyFaces, finalMatrix, meanLuma, coverMatrix, detFromLandmarks } from "./pure.js"

const BASE = new URL("../vendor/mediapipe/", import.meta.url).href

// SIMD 가 없는 브라우저에는 일반 wasm 만 받아 두지 않았다 — 이 경우 자동 맞춤을 포기하고 손으로 맞춘다.
function simdOk() {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]))
  } catch { return false }
}

let detectorP = null
export let lastError = null                       // 시험·점검용: 마지막 감지기 오류 이름(사진·URL 은 담지 않는다)
export function loadDetector() {
  if (detectorP) return detectorP
  detectorP = (async () => {
    if (!simdOk()) throw new Error("no-simd")
    const mod = await import(BASE + "vision_bundle.mjs")
    const fileset = {
      wasmLoaderPath: BASE + "wasm/vision_wasm_internal.js",
      wasmBinaryPath: BASE + "wasm/vision_wasm_internal.wasm",
    }
    return mod.FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + "blaze_face_short_range.tflite", delegate: "CPU" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.3,   // 걸러 내기는 classifyFaces 가 한다(첫 시도 MIN_SCORE, 다시 찾기 RETRY_SCORE)
    })
  })()
  detectorP.catch(() => { detectorP = null })   // 실패하면 다음에 다시 시도할 수 있게(그래도 화면은 손 맞춤으로 간다)
  return detectorP
}

// 감지 결과를 픽셀 좌표 {box, eyes, score} 로 바꾼다.
function toDets(res, w, h) {
  return (res.detections || []).map((d) => {
    const bb = d.boundingBox
    const k = d.keypoints || []
    return {
      box: { x: bb.originX, y: bb.originY, w: bb.width, h: bb.height },
      eyes: k.length >= 2 ? [{ x: k[0].x * w, y: k[0].y * h }, { x: k[1].x * w, y: k[1].y * h }] : [],
      score: d.categories?.[0]?.score ?? 1,
    }
  })
}

// 원본의 가운데 frac 만큼(같은 비율)을 잘라, 필요하면 좌우를 뒤집어 run(canvas, cw, ch) 으로 감지하고, 결과를 원본 좌표로 되돌린다.
export function viewDets(run, source, w, h, frac, flip) {
  const cw = Math.round(w * frac), ch = Math.round(h * frac)
  const ox = Math.round((w - cw) / 2), oy = Math.round((h - ch) / 2)
  const c = document.createElement("canvas")
  c.width = cw; c.height = ch
  const g = c.getContext("2d")
  if (flip) g.setTransform(-1, 0, 0, 1, cw, 0)
  g.drawImage(source, ox, oy, cw, ch, 0, 0, cw, ch)
  const back = (x) => (flip ? cw - x : x) + ox
  return run(c, cw, ch).map((d) => ({
    ...d,
    box: { x: flip ? ox + cw - d.box.x - d.box.w : d.box.x + ox, y: d.box.y + oy, w: d.box.w, h: d.box.h },
    eyes: d.eyes.map((e) => ({ x: back(e.x), y: e.y + oy })),
  }))
}

// ── 478점 모델(FaceLandmarker, DEC 11 사장님 「478점 모델」) ──
// 같은 wasm·번들을 쓴다. 통계 전송 코드는 같은 번들이라 CSP·egress.js 가 똑같이 막는다. close() 하지 않는다.
let lmP = null
export function loadLandmarker() {
  if (lmP) return lmP
  lmP = (async () => {
    if (!simdOk()) throw new Error("no-simd")
    const mod = await import(BASE + "vision_bundle.mjs")
    const fileset = {
      wasmLoaderPath: BASE + "wasm/vision_wasm_internal.js",
      wasmBinaryPath: BASE + "wasm/vision_wasm_internal.wasm",
    }
    return mod.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + "face_landmarker.task", delegate: "CPU" },
      runningMode: "IMAGE",
      numFaces: 2,
      minFaceDetectionConfidence: 0.35,   // 찡그림·입 벌림도 받도록 조금 낮춤(DEC 11). 얼굴 여럿 판정은 classifyFaces 가 상자 넓이로
      minFacePresenceConfidence: 0.5,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    })
  })()
  lmP.catch(() => { lmP = null })
  return lmP
}

// source: ImageBitmap 또는 canvas(w·h = 그 픽셀 크기). 결과: classifyFaces 와 같은 모양 + 감지기를 못 쓰면 { status: "unavailable" }
// 478점 모델을 쓴다. 못 찾으면 같은 모델로 가운데 자르기·좌우 뒤집기를 해 본다.
// BlazeFace 는 478점 모델을 못 불러오거나 오류가 날 때만 쓴다 — 둘을 다 부르면 4MB wasm 을 두 번 받는다(DEC 11 flow 시험).
//   face.src: "lm"(478점) | "blaze"(478점 모델이 오류 → 표정·고개 확인 못 함, 다시 찍기 권함) | "blaze-only"(478점 모델을 못 불러옴)
export async function detect(source, w, h) {
  let lm = null
  try { lm = await loadLandmarker() } catch (e) { lastError = "lm load: " + (e?.message || e) }
  if (lm) {
    try {
      const run = (img, iw, ih) => {
        const res = lm.detect(img)
        return (res.faceLandmarks || []).map((l, i) => detFromLandmarks(l, iw, ih, res.faceBlendshapes?.[i]?.categories, res.facialTransformationMatrixes?.[i]?.data)).filter(Boolean)
      }
      const first = classifyFaces(run(source, w, h), CONFIG.ALIGN)
      if (first.status !== "none") return first
      for (const [frac, flip] of [[0.72, false], [1, true], [0.72, true]]) {
        const r = classifyFaces(viewDets(run, source, w, h, frac, flip), CONFIG.ALIGN)
        if (r.status !== "none") return r
      }
      return first
    } catch (e) { lastError = "lm detect: " + (e?.message || e) }
  }
  const r = await detectBlaze(source, w, h)
  if (r.status === "ok") r.face.src = lm ? "blaze" : "blaze-only"
  return r
}

async function detectBlaze(source, w, h) {
  let det
  try { det = await loadDetector() } catch (e) { lastError = "load: " + (e?.message || e); return { status: "unavailable" } }
  try {
    const blazeRun = (img, iw, ih) => toDets(det.detect(img), iw, ih)
    const raw = blazeRun(source, w, h)
    const first = classifyFaces(raw, CONFIG.ALIGN)
    if (first.status !== "none") return first
    // 못 찾으면 더 찾아 본다(DEC 11 사장님 폰: 찡그린 사진 한 장만 못 찾아 크기가 안 맞았다).
    // ① 낮은 점수까지 받기 ② 가운데를 잘라 크게 ③ 좌우 뒤집기 — 찾은 좌표는 원본 좌표로 되돌린다.
    const loose = { ...CONFIG.ALIGN, MIN_SCORE: CONFIG.ALIGN.RETRY_SCORE }
    const tries = [
      () => raw,
      () => viewDets(blazeRun, source, w, h, 0.72, false),
      () => viewDets(blazeRun, source, w, h, 1, true),
      () => viewDets(blazeRun, source, w, h, 0.72, true),
    ]
    for (const t of tries) {
      const r = classifyFaces(t(), loose)
      if (r.status !== "none") return r
    }
    return first
  } catch (e) {
    lastError = "detect: " + (e?.message || e)
    return { status: "unavailable" }
  }
}

// 개발 전용: 가짜 카메라가 알려 준 정답 얼굴(눈 두 점·상자)로 판정한다
export function fromTruth(truth) {
  return classifyFaces([{ box: truth.box, eyes: [truth.eyeL, truth.eyeR], score: 1 }], CONFIG.ALIGN)
}

// 틀(frame) 크기의 캔버스에 사진을 변환해서 놓는다. 항상 같은 크기라 비교 슬라이더가 두 장을 그대로 겹칠 수 있다.
// gamma: 얼굴 밝기 맞춤. beauty: { face: pure.faceEllipseInFrame 결과 또는 null, k: 세기 배수 } — 모든 사진에 같은 k.
export function renderAligned(bitmap, base, adj, frame, canvas, gamma = 1, beauty = null) {
  canvas.width = frame.w
  canvas.height = frame.h
  const g = canvas.getContext("2d", { willReadFrequently: true })
  g.fillStyle = "#111"
  g.fillRect(0, 0, frame.w, frame.h)
  // 빈 가장자리는 검게 두지 않고 같은 사진을 꽉 채워 흐리게 깔아 메운다(DEC 10 「검은색 여백이 안 이쁘게」)
  try {
    const cv = coverMatrix(bitmap.width, bitmap.height, frame)
    const s = document.createElement("canvas")
    s.width = Math.max(1, Math.round(frame.w / 24)); s.height = Math.max(1, Math.round(frame.h / 24))
    const sg = s.getContext("2d")
    sg.imageSmoothingQuality = "high"
    sg.setTransform(cv[0] / 24, 0, 0, cv[3] / 24, cv[4] / 24, cv[5] / 24)
    sg.drawImage(bitmap, 0, 0)
    g.imageSmoothingQuality = "high"
    g.drawImage(s, 0, 0, frame.w, frame.h)
  } catch { /* 배경 채우기는 덤 */ }
  const m = finalMatrix(base, adj, frame)
  g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5])
  g.imageSmoothingQuality = "high"
  g.drawImage(bitmap, 0, 0)
  g.setTransform(1, 0, 0, 1, 0, 0)
  const k = beauty ? beauty.k : 0
  applyTone(canvas, gamma, CONFIG.BEAUTY.LIFT * k)
  if (k > 0) {
    try { beautify(canvas, beauty.face, k) } catch { /* 보정은 덤 — 실패하면 보정 없이 */ }
  }
  return canvas
}

// 보정: ① 얼굴 타원 안 피부를 부드럽게(밝기 차가 큰 눈·입·눈썹 경계는 덜) ② 화면 전체에 약한 빛 번짐(뽀사시).
// 흐림은 작게 줄였다 키우는 방법(폰에서 가볍다). 머리카락은 얼굴 타원 밖이라 ①에 안 걸리고, ②는 약하게 겹치기만 한다.
function beautify(canvas, face, k) {
  const B = CONFIG.BEAUTY
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  const W = canvas.width, H = canvas.height
  const blurred = (sx, sy, sw, sh, div) => {
    const s = document.createElement("canvas")
    s.width = Math.max(1, Math.round(sw / div)); s.height = Math.max(1, Math.round(sh / div))
    const sg = s.getContext("2d"); sg.imageSmoothingQuality = "high"; sg.drawImage(canvas, sx, sy, sw, sh, 0, 0, s.width, s.height)
    const b = document.createElement("canvas")
    b.width = sw; b.height = sh
    const bg = b.getContext("2d", { willReadFrequently: true }); bg.imageSmoothingQuality = "high"; bg.drawImage(s, 0, 0, sw, sh)
    return b
  }
  const smooth = Math.min(0.9, B.SMOOTH * k)
  if (face && smooth > 0) {
    const x0 = Math.max(0, Math.floor(face.cx - face.rx)), y0 = Math.max(0, Math.floor(face.cy - face.ry))
    const x1 = Math.min(W, Math.ceil(face.cx + face.rx)), y1 = Math.min(H, Math.ceil(face.cy + face.ry))
    const rw = x1 - x0, rh = y1 - y0
    if (rw > 8 && rh > 8) {
      const bl = blurred(x0, y0, rw, rh, 6).getContext("2d").getImageData(0, 0, rw, rh).data
      const img = ctx.getImageData(x0, y0, rw, rh)
      const o = img.data
      const s2 = 2 * B.EDGE * B.EDGE
      for (let y = 0; y < rh; y++) {
        const ey = (y + y0 - face.cy) / face.ry
        for (let x = 0; x < rw; x++) {
          const ex = (x + x0 - face.cx) / face.rx
          const r2 = ex * ex + ey * ey
          if (r2 >= 1) continue
          const fall = r2 < 0.6 ? 1 : (1 - r2) / 0.4                     // 타원 가장자리는 부드럽게 줄인다(경계 자국 없게)
          const i = (y * rw + x) * 4
          const d = (0.299 * (o[i] - bl[i]) + 0.587 * (o[i + 1] - bl[i + 1]) + 0.114 * (o[i + 2] - bl[i + 2]))
          const w = smooth * fall * Math.exp(-(d * d) / s2)              // 밝기 차가 크면(경계) 거의 안 섞는다
          o[i] += w * (bl[i] - o[i]); o[i + 1] += w * (bl[i + 1] - o[i + 1]); o[i + 2] += w * (bl[i + 2] - o[i + 2])
        }
      }
      ctx.putImageData(img, x0, y0)
    }
  }
  const glow = Math.min(0.5, B.GLOW * k)
  if (glow > 0) {
    const b = blurred(0, 0, W, H, 16)
    ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = glow; ctx.drawImage(b, 0, 0); ctx.restore()
  }
}

// 감마(밝기 맞춤)와 어두운 곳 살짝 들기(보정)를 한 번에. 둘 다 없으면 아무것도 안 한다.
function applyTone(canvas, gamma, lift) {
  if ((!(gamma > 0) || Math.abs(gamma - 1) < 1e-3) && !(lift > 0)) return
  const g = gamma > 0 ? gamma : 1, L = Math.max(0, Math.min(0.3, lift || 0))
  const lut = new Uint8ClampedArray(256)
  for (let i = 0; i < 256; i++) { const v = 255 * Math.pow(i / 255, g); lut[i] = Math.round(v + (255 - v) * L) }
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]] }
  ctx.putImageData(img, 0, 0)
}

// 캔버스 한 부분의 평균 밝기(0~255). rect = pure.faceRectInFrame 결과.
export function regionLuma(canvas, rect) {
  const d = canvas.getContext("2d").getImageData(rect.x, rect.y, rect.w, rect.h).data
  return meanLuma(d)
}

export const frameSize = () => ({ w: CONFIG.FRAME_W, h: CONFIG.FRAME_H })
