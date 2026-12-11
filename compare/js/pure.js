// 순수 함수 모음 — 브라우저 없이 `node tests/test_pure.mjs` 로 시험한다. DOM·네트워크를 쓰지 않는다.
//
// 행렬은 캔버스 setTransform(a,b,c,d,e,f) 모양이다: x' = a·x + c·y + e,  y' = b·x + d·y + f

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// 긴 변이 longEdge 를 넘으면 줄인다(키우지 않는다).
export function fitSize(w, h, longEdge) {
  const m = Math.max(w, h)
  if (!(m > longEdge)) return { w, h }
  const k = longEdge / m
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

// RGBA 바이트 배열의 평균 밝기(0~255, Rec.709 가중).
export function meanLuma(data) {
  const n = Math.floor(data.length / 4)
  if (!n) return 0
  let sum = 0
  for (let i = 0; i < n; i++) {
    const o = i * 4
    sum += 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]
  }
  return sum / n
}

// 마지막 사용 시각이 없거나 읽을 수 없으면 만료로 본다(안전한 쪽 = 지운다).
export function isExpired(lastUsedMs, nowMs, ttlMs) {
  if (!Number.isFinite(lastUsedMs) || !Number.isFinite(nowMs)) return true
  return nowMs - lastUsedMs >= ttlMs
}

// ── 가입 입력 검사(서버 4.2절과 같은 모양. 서버가 다시 검사한다) ──
export function normalizePhone(raw) {
  let d = String(raw ?? "").replace(/\D/g, "")
  if (d.length === 11 && d[0] === "1") d = d.slice(1)
  if (d.length !== 10) return { ok: false, msg: "Enter a 10-digit US mobile number." }
  // 무엇이 틀렸는지 말한다(DEC 10 사장님 폰 시험: 「뭐가 잘못된 건지 모르겠네」). 서버 compare_common.normalize_phone 과 같은 검사.
  if (/^[01]/.test(d)) return { ok: false, msg: "US area codes don't start with 0 or 1. Please check the first digit." }
  if (/^(\d)\1{9}$/.test(d) || /^(\d)\1{6}$/.test(d.slice(3))) return { ok: false, msg: "Please enter your real mobile number, not a sample like 555-555-5555." }
  return { ok: true, value: `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` }
}

// 번호 칸에 치는 대로 「XXX-XXX-XXXX」 로 맞춘다. 커서는 같은 숫자 뒤에 둔다.
// 「-」 하나만 지운 경우(backspace)에는 그 앞 숫자를 지운다 — 안 그러면 「-」 가 바로 다시 생겨 안 지워지는 것처럼 보인다.
// 붙여 넣은 「+1 (512) 555-0134」 처럼 1 로 시작하는 11자리는 앞 1을 뗀다. 10자리를 넘는 숫자는 버린다.
export function formatPhoneInput(raw, caret, { backspace = false, prev = "" } = {}) {
  const s = String(raw ?? "")
  const digitsOf = (x) => x.replace(/\D/g, "")
  let d = digitsOf(s)
  let k = digitsOf(s.slice(0, Math.max(0, Math.min(caret ?? s.length, s.length)))).length
  if (backspace && d === digitsOf(prev) && s.length < prev.length && k > 0) { d = d.slice(0, k - 1) + d.slice(k); k -= 1 }
  if (d.length > 10 && d[0] === "1") { d = d.slice(1); k = Math.max(0, k - 1) }
  d = d.slice(0, 10)
  k = Math.min(k, d.length)
  const value = d.length <= 3 ? d : d.length <= 6 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  let pos = 0
  for (let seen = 0; pos < value.length && seen < k; pos++) if (/\d/.test(value[pos])) seen++
  return { value, caret: pos }
}

// 성 첫 글자 한 자(A–Z). POS Last_Name 에 들어간다.
export function normalizeInitial(raw) {
  const s = String(raw ?? "").trim()
  if (!s) return { ok: false, msg: "Enter the first letter of your last name." }
  if (!/^[A-Za-z]$/.test(s)) return { ok: false, msg: "Enter one letter, A–Z." }
  return { ok: true, value: s.toUpperCase() }
}

export function normalizeName(raw) {
  const s = String(raw ?? "").trim().replace(/\s+/g, " ")
  if (!s) return { ok: false, msg: "Enter your first name." }
  if (s.length > 40) return { ok: false, msg: "That name is too long." }
  if (/[\u0000-\u001f\u007f-\u009f]/.test(s)) return { ok: false, msg: "That name has characters we can't use." }
  return { ok: true, value: s }
}

// 서버 응답(JSON 객체) → 화면이 할 일. 계획서 2절 「응답 규칙」.
//   ok → 통과, error(필드 있음) → 칸 옆 문구, 그 밖(unavailable·모르는 모양·네트워크 오류) → 「temporarily unavailable」
export function interpretSubmit(resp) {
  if (resp && resp.status === "ok") return { kind: "ok" }
  if (resp && resp.status === "error") {
    const field = ["phone", "first_name", "last_initial", "consent"].includes(resp.field) ? resp.field : null
    const message = typeof resp.message === "string" && resp.message ? resp.message.slice(0, 160) : "Please check what you entered."
    return { kind: "error", field, message }
  }
  return { kind: "unavailable" }
}

// getUserMedia 오류 → 화면 안내 종류
export function cameraErrorKind(err, { secure = true, hasApi = true } = {}) {
  if (!hasApi) return secure ? "unsupported" : "insecure"
  if (!secure) return "insecure"
  const n = err && err.name
  if (n === "NotAllowedError" || n === "PermissionDeniedError" || n === "SecurityError") return "denied"
  if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") return "none"
  if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "busy"
  return "other"
}

// navigator.share 결과(오류 이름 또는 null) → 화면 종류. 공유 시트가 떴다고 저장 끝이라고 단정하지 않는다.
export function shareOutcome(err) {
  if (!err) return "shared"          // 시트가 닫히며 성공으로 끝남(저장 확인은 사진 앱에서)
  if (err.name === "AbortError") return "canceled"
  return "error"
}

// ── 얼굴 맞춤 ──
export function eyeInfo(face) {
  const L = face.eyeL, R = face.eyeR
  const dx = R.x - L.x, dy = R.y - L.y
  return { dist: Math.hypot(dx, dy), angle: Math.atan2(dy, dx), cx: (L.x + R.x) / 2, cy: (L.y + R.y) / 2 }
}

// 3:4 틀로 가운데를 자를 때 원본에서 쓰는 너비(px)
export const cropWidth = (w, h) => Math.min(w, (h * 3) / 4)

export function mulMatrix(A, B) {            // A∘B — B 를 먼저 적용하고 A 를 적용
  return [
    A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
  ]
}
export const applyMatrix = (m, x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] })

// 기준 사진의 얼굴 크기에서 목표(틀 안 눈 사이 거리 비율·눈 중심 위치)를 만든다.
// 크기 기준은 얼굴 윤곽(face.oval, 478점 모델일 때)이다 — 눈 사이만 맞추면 눈은 맞아도 얼굴 윤곽이 달라 보였다(DEC 11 사장님 폰 화면).
// 윤곽이 없는 사진(예비 감지기)은 예전처럼 눈 사이 거리로 맞춘다. 눈 사이 비율의 한계(MIN/MAX_FRAC)로 자른 만큼 윤곽 목표도 같이 줄인다.
export function targetFromRef(face, srcW, srcH, cfg) {
  const e = eyeInfo(face)
  const cw = cropWidth(srcW, srcH)
  const raw = e.dist / cw                            // 기준 사진에서 눈 사이 거리가 3:4 틀 너비의 몇 배인가
  const frac = clamp(raw, cfg.MIN_FRAC, cfg.MAX_FRAC)
  const t = { raw, frac, cx: 0.5, cy: cfg.TARGET_CY }
  if (face.oval > 0) { t.ovalRaw = face.oval / cw; t.ovalFrac = t.ovalRaw * (frac / raw) }
  if (face.pts && face.pts.length >= FIT_MIN_PTS) { t.refFace = face; t.srcW = srcW; t.srcH = srcH }   // 점 맞춤용(DEC 11)
  return t
}

// ── 점 여러 개로 맞추기(DEC 11 사장님 「450개 점 맞추는 걸로 정하지 않았니」) ──
// 478점 모델의 얼굴 윤곽 36점 + 눈꼬리 4점 + 콧대 2점. 이 점들이 기준 사진의 같은 점들과 가장 잘 겹치는 크기·회전·이동을 최소제곱으로 구한다.
// 표정에 크게 흔들리는 입·눈썹 안쪽 점은 뺐다. 턱선(윤곽 아래쪽)이 들어 있어 턱이 같이 맞는다.
export const FIT_IDX = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  33, 133, 263, 362, 168, 6]
const FIT_MIN_PTS = 20

// src 점들을 dst 점들에 겹치는 닮음 변환(크기·회전·이동) [a,b,c,d,e,f] — applyMatrix 와 같은 꼴
export function fitSimilarity(src, dst) {
  const n = Math.min(src.length, dst.length)
  let sx = 0, sy = 0, dx = 0, dy = 0
  for (let i = 0; i < n; i++) { sx += src[i].x; sy += src[i].y; dx += dst[i].x; dy += dst[i].y }
  sx /= n; sy /= n; dx /= n; dy /= n
  let num1 = 0, num2 = 0, den = 0
  for (let i = 0; i < n; i++) {
    const x = src[i].x - sx, y = src[i].y - sy, u = dst[i].x - dx, v = dst[i].y - dy
    num1 += x * u + y * v
    num2 += x * v - y * u
    den += x * x + y * y
  }
  const A = num1 / den, B = num2 / den
  return [A, B, -B, A, dx - (A * sx - B * sy), dy - (B * sx + A * sy)]
}

// 이 사진의 눈 두 점을 목표 자리에 놓는 변환(크기·이동·약한 회전)
export function alignMatrix(face, srcW, srcH, target, frame, cfg) {
  const rf = target.refFace
  if (rf && face.pts && face.pts.length === rf.pts.length) {
    const refM = alignByEyes(rf, target.srcW, target.srcH, target, frame, cfg).m   // 기준 사진이 틀에 놓이는 자리(지금과 같음)
    const T = fitSimilarity(face.pts, rf.pts)                                      // 이 사진 → 기준 사진
    const m = mulMatrix(refM, T)
    const sT = Math.hypot(T[0], T[1])
    const ratio = (1 / sT) * (cropWidth(target.srcW, target.srcH) / cropWidth(srcW, srcH))   // 기준 사진 대비 얼굴 크기 배율
    return { m, ratio, scale: Math.hypot(m[0], m[1]), theta: Math.atan2(m[1], m[0]), by: "points" }
  }
  return alignByEyes(face, srcW, srcH, target, frame, cfg)
}

// 눈(과 윤곽 크기)으로 맞추기 — 기준 사진 자신, 점이 없는 사진(예비 감지기)
function alignByEyes(face, srcW, srcH, target, frame, cfg) {
  const e = eyeInfo(face)
  const byOval = face.oval > 0 && target.ovalFrac > 0
  const s = byOval ? (target.ovalFrac * frame.w) / face.oval : (target.frac * frame.w) / e.dist
  const maxRot = (cfg.MAX_ROT_DEG * Math.PI) / 180
  const theta = clamp(-e.angle, -maxRot, maxRot)
  const cos = Math.cos(theta), sin = Math.sin(theta)
  const a = s * cos, b = s * sin, c = -s * sin, d = s * cos
  const tx = target.cx * frame.w, ty = target.cy * frame.h
  const m = [a, b, c, d, tx - (a * e.cx + c * e.cy), ty - (b * e.cx + d * e.cy)]
  const ratio = byOval ? face.oval / cropWidth(srcW, srcH) / target.ovalRaw : e.dist / cropWidth(srcW, srcH) / target.raw   // 기준 사진 대비 얼굴 크기 배율
  return { m, ratio, scale: s, theta, by: byOval ? "oval" : "eyes" }
}

// 얼굴을 못 찾았을 때: 3:4 로 가운데를 꽉 채워 자른다
export function coverMatrix(srcW, srcH, frame) {
  const s = Math.max(frame.w / srcW, frame.h / srcH)
  return [s, 0, 0, s, (frame.w - srcW * s) / 2, (frame.h - srcH * s) / 2]
}

// 손으로 하는 미세 조정: 틀 가운데를 기준으로 k 배, dx·dy 만큼 이동
export function adjustMatrix(adj, frame) {
  const k = adj?.k ?? 1, dx = adj?.dx ?? 0, dy = adj?.dy ?? 0
  const cx = frame.w / 2, cy = frame.h / 2
  return [k, 0, 0, k, cx - k * cx + dx, cy - k * cy + dy]
}
export const finalMatrix = (base, adj, frame) => mulMatrix(adjustMatrix(adj, frame), base)

// 감지 결과(dets: [{box:{x,y,w,h}, eyes:[{x,y},{x,y}], score}], 픽셀 좌표) → 쓸 얼굴 하나 또는 상태
export function classifyFaces(dets, cfg) {
  const good = (dets || []).filter((d) => d && d.box && d.eyes && d.eyes.length >= 2 && (d.score ?? 1) >= cfg.MIN_SCORE)
  if (!good.length) return { status: "none" }
  const area = (d) => d.box.w * d.box.h
  good.sort((p, q) => area(q) - area(p))
  if (good.length > 1 && area(good[1]) >= cfg.MULTI_AREA_RATIO * area(good[0])) return { status: "multiple" }
  const d = good[0]
  const [p, q] = d.eyes[0].x <= d.eyes[1].x ? [d.eyes[0], d.eyes[1]] : [d.eyes[1], d.eyes[0]]
  return { status: "ok", face: { eyeL: { x: p.x, y: p.y }, eyeR: { x: q.x, y: q.y }, box: { ...d.box }, ...(d.meta || {}) } }
}

// ── 478점 모델(FaceLandmarker) 결과 → 감지 한 개 (DEC 11 사장님 「478점 모델」) ──
// 눈 중심 = 눈꼬리 두 점의 가운데(시선·깜빡임에 덜 흔들린다). 33·133 = 한쪽 눈, 263·362 = 다른 쪽 눈.
// lms: 정규화 좌표 [{x,y,z}…], w·h: 입력 픽셀 크기. blend: faceBlendshapes[i].categories, mat: facialTransformationMatrixes[i].data(열 우선 4×4)
export function detFromLandmarks(lms, w, h, blend, mat) {
  if (!lms || lms.length < 468) return null
  const P = (i) => ({ x: lms[i].x * w, y: lms[i].y * h })
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const e1 = mid(P(33), P(133)), e2 = mid(P(263), P(362))
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const l of lms) { const x = l.x * w, y = l.y * h; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  const bs = (name) => { const b = (blend || []).find((c) => c.categoryName === name); return b ? b.score : null }
  // 찡그림: 눈 찡그림·눈썹 내림 중 가장 큰 값(jawOpen 만으로는 못 잡는다 — Codex 계획 검토)
  const ex = ["eyeSquintLeft", "eyeSquintRight", "browDownLeft", "browDownRight"].map(bs).filter((v) => v != null)
  const pose = mat ? poseFromMatrix(mat) : null
  // 얼굴 윤곽 크기 = √(얼굴 너비 × 이마~턱 높이). 234·454 = 양쪽 볼 바깥(귀 앞), 10 = 이마 위, 152 = 턱 끝.
  // 고개를 돌리면 너비가, 숙이면 높이가 줄어서 둘을 곱해 한쪽 흔들림을 반으로 줄인다(DEC 11 크기 맞춤 개선).
  const dist = (a, b) => Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y)
  const oval = Math.sqrt(dist(234, 454) * dist(10, 152))
  return {
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    eyes: [e1, e2],
    score: 1,
    meta: { src: "lm", oval, pts: FIT_IDX.map(P), jawOpen: bs("jawOpen"), squint: ex.length ? Math.max(...ex) : null, yaw: pose ? pose.yaw : null, pitch: pose ? pose.pitch : null },
  }
}

// 4×4 변환 행렬(열 우선: data[0..3] = 첫째 열)에서 고개 각도(도). 부호는 쓰지 않고 크기만 본다.
export function poseFromMatrix(d) {
  if (!d || d.length < 11) return null
  // d[4*열+행]. 행렬에 균일 배율이 섞여 있어 asin 대신 atan2 로 배율을 상쇄한다(Codex 계획 검토 DEC 11). R = Rz(roll)·Ry(yaw)·Rx(pitch)
  const deg = (v) => (v * 180) / Math.PI
  return { yaw: deg(Math.atan2(-d[2], Math.hypot(d[0], d[1]))), pitch: deg(Math.atan2(d[6], d[10])), roll: deg(Math.atan2(d[1], d[0])) }
}

// 기준 사진 고르기: 품질 좋은 사진(good) 중 얼굴 크기(raw)가 중앙값에 가장 가까운 것. good 이 없으면 전체에서. 후보가 없으면 -1.
export function pickRefIndex(cands) {
  const idx = cands.map((c, i) => ({ ...c, i })).filter((c) => Number.isFinite(c.raw))
  const pool = idx.some((c) => c.good) ? idx.filter((c) => c.good) : idx
  if (!pool.length) return -1
  const s = pool.map((c) => c.raw).sort((a, b) => a - b)
  const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
  return pool.reduce((best, c) => (Math.abs(c.raw - med) < Math.abs(best.raw - med) ? c : best)).i
}

// 표정·고개 때문에 다른 사진과 맞추기 어려운가(랜드마크 값이 있을 때만). 없으면 "".
export function qualityReason(face, cfg) {
  const Q = cfg.QUALITY || {}
  const roll = Math.abs((eyeInfo(face).angle * 180) / Math.PI)
  if (Q.ROLL_MAX != null && roll > Q.ROLL_MAX) return "tilted"
  // 입 벌림·찡그림·예비 감지기는 다시 찍게 하지 않는다 — 눈 기준 맞춤에는 문제가 없다(DEC 11 사장님 「진짜 맞추기 어려운 것만」).
  // jawOpen·squint 는 진단 표(?debug=1)에만 보인다.
  if (face.yaw != null && Q.YAW_MAX != null && Math.abs(face.yaw) > Q.YAW_MAX) return "turned"
  if (face.pitch != null && Q.PITCH_MAX != null && Math.abs(face.pitch) > Q.PITCH_MAX) return "tilted"
  return ""
}

// 얼굴 상자 위쪽 여백이 충분한가(머리·가발 윗부분이 잘렸는지는 못 안다 — 여백이 너무 적을 때만 경고)
export function headroomOk(face, m, frame, cfg) {
  // 회전 뒤 가장 높은 곳을 본다(상자 네 귀퉁이 중 가장 위). 공통 확대 뒤에도 app 이 최종 행렬로 다시 부른다(DEC 11)
  const b = face.box
  const top = Math.min(...[[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => applyMatrix(m, x, y).y))
  return top >= cfg.HEADROOM_MIN * frame.h
}

// 한 사진의 맞춤 판정. ref = targetFromRef 결과(없으면 이 사진이 기준이거나 기준 없음)
//   state: 'ok' | 'warn'(여백 부족) | 'retake'(배율 차·얼굴 여럿) | 'manual'(얼굴 없음)
export function assessPhoto(det, srcW, srcH, ref, frame, cfg) {
  if (det.status === "multiple") return { state: "retake", reason: "multiple", base: coverMatrix(srcW, srcH, frame), ratio: null }
  if (det.status !== "ok" || !ref) return { state: "manual", reason: det.status === "ok" ? "noref" : det.status, base: coverMatrix(srcW, srcH, frame), ratio: null }
  const r = alignMatrix(det.face, srcW, srcH, ref, frame, cfg)
  if (r.ratio < cfg.RATIO_MIN || r.ratio > cfg.RATIO_MAX) return { state: "retake", reason: r.ratio < cfg.RATIO_MIN ? "far" : "near", base: r.m, ratio: r.ratio, by: r.by }
  const qr = qualityReason(det.face, cfg)
  if (qr) return { state: "retake", reason: qr, base: r.m, ratio: r.ratio, by: r.by }   // 눈 맞춤 행렬은 그대로 쓴다 — 안내만 「다시 찍기」
  if (!headroomOk(det.face, r.m, frame, cfg)) return { state: "warn", reason: "headroom", base: r.m, ratio: r.ratio, by: r.by }
  return { state: "ok", reason: "", base: r.m, ratio: r.ratio, by: r.by }
}

// ── 맞춘 뒤 빈 가장자리 줄이기(DEC 10 사장님 「위쪽에 검은색 여백이 안 이쁘게」) ──
export function invertMatrix(m) {
  const [a, b, c, d, e, f] = m
  const det = a * d - b * c
  if (!det) return null
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}
// (cx,cy) 를 중심으로 z 배 키운 뒤의 변환: Z∘m
export const zoomAbout = (m, z, cx, cy) => mulMatrix([z, 0, 0, z, cx - z * cx, cy - z * cy], m)

// 틀의 네 귀퉁이가 모두 원본 사진 안에 들어오게 하는 가장 작은 배율(1 ~ zmax). zmax 로도 안 되면 zmax.
export function coverZoom(m, srcW, srcH, frame, cx, cy, zmax) {
  const inside = (z) => {
    const inv = invertMatrix(zoomAbout(m, z, cx, cy))
    if (!inv) return false
    return [[0, 0], [frame.w, 0], [0, frame.h], [frame.w, frame.h]].every(([x, y]) => {
      const p = applyMatrix(inv, x, y)
      return p.x >= -0.5 && p.y >= -0.5 && p.x <= srcW + 0.5 && p.y <= srcH + 0.5
    })
  }
  if (inside(1)) return 1
  if (!inside(zmax)) return zmax
  let lo = 1, hi = zmax
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (inside(mid)) hi = mid; else lo = mid }
  return hi
}

// ── 밝기 맞춤(DEC 10 사장님 「양쪽 조명 밝기 차이 … 네가 맞추고」) ──
// 얼굴 상자(원본 좌표)를 맞춘 틀 좌표로 옮겨, 머리카락·배경이 덜 들어가게 가운데 부분만 쓴다(너비 60%·높이 70%).
export function faceRectInFrame(face, m, frame) {
  const b = face.box
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => applyMatrix(m, x, y))
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x))
  const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y))
  const w = x1 - x0, h = y1 - y0
  const r = { x: x0 + w * 0.2, y: y0 + h * 0.15, w: w * 0.6, h: h * 0.7 }
  const cx = clamp(Math.round(r.x), 0, frame.w), cy = clamp(Math.round(r.y), 0, frame.h)
  const cw = clamp(Math.round(r.x + r.w), 0, frame.w) - cx, ch = clamp(Math.round(r.y + r.h), 0, frame.h) - cy
  return cw >= 8 && ch >= 8 ? { x: cx, y: cy, w: cw, h: ch } : null
}

// 피부 보정에 쓰는 얼굴 타원(틀 좌표). 감지 상자는 이마~턱이라 위아래로 조금 넓힌다. 머리카락은 타원 밖이라 뭉개지 않는다.
export function faceEllipseInFrame(face, m) {
  const b = face.box
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => applyMatrix(m, x, y))
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x))
  const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y))
  const w = x1 - x0, h = y1 - y0
  if (!(w > 4 && h > 4)) return null
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 + h * 0.04, rx: w * 0.52, ry: h * 0.6 }
}

// 어두운 얼굴(mean)을 밝은 얼굴(target)에 맞추는 감마. out = 255·(in/255)^g. 밝게만 한다(g ≤ 1), 너무 세게는 안 한다(g ≥ 0.5).
// 차이가 3% 안이면 1(그대로).
export function gammaToMatch(mean, target) {
  if (!(mean > 1 && target > 1 && mean < 254 && target < 255)) return 1
  if (mean >= target * 0.97) return 1
  const g = Math.log(target / 255) / Math.log(mean / 255)
  return clamp(g, 0.5, 1)
}

export const pairFileName = (a, b) => `ccbeauty-compare-${a}-vs-${b}.jpg`
export const splitFileName = (a, b) => `ccbeauty-compare-${a}-vs-${b}-half.jpg`

// 로컬 개발 호스트인가(localhost·127.0.0.1·[::1]·*.localhost). config.isDevHost 와 같은 규칙을 값으로 받아 시험할 수 있게 뺐다.
export function isLocalHostname(h) {
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || String(h).endsWith(".localhost")
}

// 가입 전송 방식을 정한다. 가입은 필수라서 "서버 주소를 빠뜨린" 배포가 가입 없이 열리면 안 된다.
//   submitUrl 이 있으면            → "live"        (실제 전송, mock 은 무시)
//   없고 로컬 호스트이며 ?mock=ok|error|unavailable 이 있으면 → "mock:<값>"
//   없고 로컬 호스트이며 ?dev=1 (mock 없음) → "mock:ok"   (가짜 카메라 시험이 계속 되게)
//   그 밖의 전부(배포 주소, 로컬이라도 mock·dev 둘 다 없음) → "unavailable"
export function signupMode({ submitUrl, hostname, search }) {
  if (submitUrl) return "live"
  if (!isLocalHostname(hostname)) return "unavailable"
  const p = new URLSearchParams(search || "")
  const m = p.get("mock")
  if (["ok", "error", "unavailable"].includes(m)) return `mock:${m}`
  if (p.get("dev") === "1") return "mock:ok"
  return "unavailable"
}

// ── 화면 틀(3:4 사진 영역) 크기 — 스크롤 없이 한 화면(DEC 10·11 「무조건 화면 스크롤 안 생기게」) ──
// availW: 틀이 쓸 수 있는 폭, A: 화면 본문 높이, T: 틀 위에 놓인 줄들의 높이(간격 포함), D: 아래 독의 높이.
// 틀 아래 독이 사진 아래쪽(턱선 아래)을 겹쳐 덮을 수 있다: 겹침 r = 0.18(틀 높이의 18%), 틀 폭이 220 미만이면 0.26(상한 — 턱 278/400=69.5% 아래 여유).
// 반환 {W, H, overlap}: W 는 정수 px(틀 너비), H = W×4/3(실제 높이), overlap = 독이 틀을 덮는 px(올림 — 합이 A 를 넘지 않게).
export const FRAME_OVERLAP = { R: 0.18, R_MAX: 0.26, W_MIN_SOFT: 220 }
export function fitFrame({ availW, A, T, D }) {
  const room = A - T - D
  const maxH = (availW * 4) / 3
  let H
  if (maxH <= room) H = maxH                                    // 겹침 없이 들어간다
  else {
    H = room / (1 - FRAME_OVERLAP.R)
    if (Math.floor((Math.min(H, maxH) * 3) / 4) < FRAME_OVERLAP.W_MIN_SOFT) H = room / (1 - FRAME_OVERLAP.R_MAX)
    H = Math.min(H, maxH)
  }
  const W = Math.max(1, Math.floor((H * 3) / 4))
  const Hf = (W * 4) / 3
  return { W, H: Hf, overlap: Math.max(0, Math.ceil(Hf - room - 1e-9)) }
}

// ── 밝기 칩(B2, DEC 11 「스티치 방식」) ──
// v: 지금 영상의 평균 밝기(0~255) 또는 null, ref: 첫 사진(기준)의 밝기 또는 null. 반환 null(칩 숨김) | {level, text}
// level: "good" | "dark" | "bright". 경계(DARK·BRIGHT·MATCH)는 「좋음」 쪽.
export function lightState(v, ref, cfg) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null
  const BRIGHT_TEXT = "Too bright · Step out of direct light"
  if (ref === null || ref === undefined || !Number.isFinite(ref)) {
    if (v < cfg.DARK) return { level: "dark", text: "Turn toward light" }
    if (v > cfg.BRIGHT) return { level: "bright", text: BRIGHT_TEXT }
    return { level: "good", text: "Lighting: Good" }
  }
  if (v < ref - cfg.MATCH) return { level: "dark", text: "Turn toward light" }
  if (v > ref + cfg.MATCH) return { level: "bright", text: BRIGHT_TEXT }
  return { level: "good", text: "Lighting: Good match" }
}
