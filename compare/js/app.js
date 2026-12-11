// Photo Compare — 손님 폰 화면 흐름. 가입 → 촬영(최대 4장) → 맞추기 → 비교 → 저장 → Done(삭제).
// 사진은 이 파일이 만드는 blob·canvas·IndexedDB 에만 있다. fetch·URL·Cache API 로 내보내는 코드는 없다(egress.js 가 막고 센다).
import "./egress.js"                                  // 반드시 첫 줄: 이후 모든 모듈의 요청을 감싼다
import { CONFIG, isDevHost } from "./config.js"
import { normalizeName, normalizeInitial, normalizePhone, formatPhoneInput, targetFromRef, assessPhoto, faceRectInFrame, gammaToMatch, faceEllipseInFrame, finalMatrix, coverZoom, zoomAbout, eyeInfo, cropWidth, pickRefIndex, qualityReason, headroomOk, fitFrame, lightState } from "./pure.js"
import { openStore } from "./store.js"
import * as cam from "./camera.js"
import * as align from "./align.js"
import * as sliders from "./sliders.js"
import * as share from "./share.js"
import * as signup from "./signup.js"

const $ = (id) => document.getElementById(id)
const q = new URLSearchParams(location.search)
const DEV = isDevHost() && q.get("dev") === "1"
const LAB = q.get("lab") === "1"
// 맞춤은 자동만, 맞춤 화면은 손님에게 안 보인다(DEC 10 사장님 「사람한테 하라고 하지 말고」「사진 찍고 바로 그 비교 단계로」).
// 개발 시험(?dev=1&alignscreen=1)에서만 예전 맞춤 화면을 거친다(기존 흐름 시험용).
const ALWAYS_ALIGN_SCREEN = DEV && q.get("alignscreen") === "1"
// 「사진 저장했나요?」 질문은 손님 화면에서 뺐다(DEC 10 사장님 「네, 빼 줘」). Done 을 누를 때 확인창 하나만 뜬다.
// 개발 시험(?dev=1&asksaved=1)에서만 예전 질문을 거친다(기존 흐름 시험용).
const ASK_SAVED = DEV && q.get("asksaved") === "1"
// 보정 세기 배수(DEC 10 「뽀사시·잡티」). 기본 1, 주소에 ?beauty=0 이면 끔, 0.5·1.5·2 처럼 바꿔 볼 수 있다(사장님이 보고 정한다).
const DEBUG = q.get("debug") === "1"   // 폰 시험용 진단 표(DEC 11). 숫자만 보여 주고 어디로도 보내지 않는다
const BEAUTY_K = q.has("beauty") ? Math.min(3, Math.max(0, Number(q.get("beauty")) || 0)) : 1
const FRAME = align.frameSize()

const TXT = {
  unavailable: "Sign-up is temporarily unavailable — please try again in a few minutes",
  memory: "Your photos will be lost if you close this tab.",
  stale: "We couldn't clear your earlier photos from this browser. Close this page and clear this site's data in your browser settings. New photos will be lost if you close this tab.",
  staleNoMark: "We couldn't delete your earlier photos from this browser, and this page can't remember to try again. Before you leave, close this tab and clear this site's data in your browser settings. New photos will be lost if you close this tab.",
  uncheckedNoMark: "We couldn't open this browser's storage, so photos from an earlier visit may still be on this phone, and this page can't remember to check again. Before you leave, close this tab and clear this site's data in your browser settings. Your new photos will be lost if you close this tab.",
  unchecked: "Photos were deleted from this page. We couldn't open this browser's storage, so we can't confirm that photos from an earlier visit are gone. If you used this page before, clear this site's data in your browser settings.",
  retryDone: "Your earlier photos were deleted from this browser.",
  notCleared: "We couldn't delete every photo from this browser. Close this tab, then clear this site's data in your browser settings.",
  noSimd: "Automatic face alignment isn't available on this phone, so photos are centered instead.",
  cam: {
    denied: "Camera access is blocked. Allow the camera for this site in your browser settings, then try again.",
    none: "No camera was found on this device.",
    busy: "The camera is being used by another app. Close it, then try again.",
    insecure: "The camera needs a secure (https) connection.",
    unsupported: "This browser can't use the camera.",
    other: "The camera couldn't start. Try again.",
  },
  align: {
    ok: "Lined up with the guide photo. You can still drag or pinch to fine-tune.",
    headroom: "There's very little space above the head. Check that the top of the head and wig are in the frame — or retake.",
    far: "The face looks much smaller than in the guide photo. Please retake it closer.",
    near: "The face looks much larger than in the guide photo. Please retake it farther away.",
    multiple: "More than one face was found. Please retake with only you in the frame.",
    none: "We couldn't find a face. You can line it up by hand, or retake.",
    noref: "No photo had a clear face to use as a guide. Line this one up by hand.",
    unavailable: "Automatic alignment isn't available here. Line it up by hand.",
    ref: "This is the guide photo. The others are lined up to it.",
  },
}
const BADGE = { ok: "OK", warn: "Check", retake: "Retake", manual: "Hand" }

const state = {
  store: null,
  facing: "user",
  timer: true,
  torch: false,
  photos: [],            // { slot, blob, w, h, bitmap, thumb, truth, det, assess, adj, canvas, url, dirty }
  retakeSlot: null,
  refLuma: null,
  locked: null,          // 첫 사진 때 건 고정의 결과 { exposure, whiteBalance } (null = 아직 안 걸었음)
  current: null,         // 맞추기 화면에서 보는 슬롯
  screen: null,
  aligned: false,
  pair: [null, null],
  side: 0,               // 비교 화면에서 지금 고르는 쪽 (0 = Left, 1 = Right)
  lastV: null,           // 마지막으로 잰 카메라 밝기
  files: null,           // { key, all: File[], pair: File }
  saved: false,          // 현재 사진·결과를 폰에 저장했다고 손님이 확인했는가
  savedScope: null,      // "all"(맞춘 사진 4장 저장) | "pair"(비교 이미지만 저장)
  ask: null,             // 열려 있는 「저장했나요?」 질문이 묻는 대상: { scope: "all"|"pair", pair: "a,b"(질문이 뜬 때의 비교 조합) }. 질문이 닫히면 null
  sliderChoice: CONFIG.SLIDER_CHOICE,
  extraUrls: [],         // 길게 눌러 저장 화면용 임시 주소(지울 때 같이 거둔다)
}

// ───────────── 화면 공통 ─────────────
const SCREENS = ["signup", "camera", "align", "compare", "done"]
const NAMES = { signup: "Step 1 · Sign up", camera: "", align: "Line up", compare: "Compare", done: "" }

function show(name) {
  flushPaint()                                 // 미뤄 둔 맞춤 그리기를 화면을 떠나기 전에 끝낸다(bump 가 지우기 전에)
  bump()                                       // 화면이 바뀌면 돌던 비동기 작업(촬영·감지·맞춤·파일 생성·저장)의 결과는 모두 버린다
  if (name !== "camera") stopCamera()
  if (name !== "compare") { hideFallback(); hideSavedAsk() }   // 비교 화면을 떠나면 남은 저장 이미지·확인 질문을 거둔다
  state.screen = name
  for (const s of SCREENS) $("s-" + s).hidden = s !== name
  $("app").dataset.screen = name
  $("brand").textContent = name === "signup" ? "CC Beauty Supply" : "CC Beauty"
  if (name !== "camera") $("light-chip").hidden = true
  refreshStep()
  window.scrollTo(0, 0)
  state.store?.touch()
  fitFrames()
}

function refreshStep() {
  $("stepname").textContent = state.screen === "camera" ? `${state.photos.length} / ${CONFIG.MAX_PHOTOS}` : NAMES[state.screen] ?? ""
}

// ───────────── 틀 크기(3:4 사진 영역이 한 화면에 들어가게) ─────────────
// 위쪽 띠(T)·독(D)·화면(A)을 재서 틀 너비를 정한다(pure.fitFrame). 값은 CSS 변수로만 넣는다(CSP 때문에 인라인 style 없음).
const topZone = () => ({ camera: $("slots"), align: $("slots2"), compare: $("cmp-top") })[state.screen] || $("top")
let lastFloat = ""
function placeFloat() {
  const r = topZone().getBoundingClientRect()
  if (!r.height) return
  const v = Math.round(r.bottom + 6) + "px"
  if (v !== lastFloat) { lastFloat = v; document.documentElement.style.setProperty("--float-top", v) }
}
const fitLast = {}
function fitFrames() {
  placeFloat()
  const onCam = state.screen === "camera"
  if (!onCam && state.screen !== "compare") return
  const main = $(onCam ? "s-camera" : "s-compare")
  const dock = $(onCam ? "cam-dock" : "cmp-dock")
  const availW = main.clientWidth, A = main.clientHeight
  if (!availW || !A || !dock.offsetHeight) return
  const T = $(onCam ? "slots" : "cmp-top").offsetHeight + 8
  const D = dock.offsetHeight + 8
  const { W, overlap } = fitFrame({ availW, A, T, D })
  const key = `${W}|${overlap}`
  if (fitLast[main.id] === key) return
  fitLast[main.id] = key
  main.style.setProperty("--frame-w", W + "px")
  main.style.setProperty("--overlap", overlap + "px")
}
function setupFit() {
  let raf = 0
  const kick = () => { if (!raf) raf = setTimeout(() => { raf = 0; fitFrames() }, 0) }   // rAF 가 아니라 timer — 맞춤 그리기의 rAF 와 섞이지 않게
  const ro = new ResizeObserver(kick)
  for (const id of ["s-camera", "s-compare", "slots", "cam-dock", "cmp-dock", "cmp-top"]) ro.observe($(id))
  addEventListener("resize", kick)
  addEventListener("orientationchange", kick)
  document.fonts?.ready.then(kick)
  // 아이콘 글꼴이 실제로 올라온 것을 확인한 뒤에만 아이콘을 보인다(안 되면 이름 글자가 새어 나오지 않게 숨긴 채로 둔다)
  document.fonts?.load("400 24px 'Material Symbols Outlined'", "timer")
    .then((f) => { if (f && f.length) { document.documentElement.classList.add("icons-ready"); kick() } }, () => {})
}

// 알림은 누르면 닫힌다(DEC 11 사장님). 3시간 정리 같은 일상 정리는 아예 알리지 않는다.
function banner(text) {
  const b = $("banner")
  b.textContent = text || ""
  b.hidden = !text
  placeFloat()
}

// 지우지 못한 사진이 이 브라우저에 남아 있을 때의 안내(표시를 못 남겼으면 더 분명히). 「다시 지우기」 단추도 같이 맞춘다.
function leftoverText() { return state.store.unmarked ? TXT.staleNoMark : TXT.stale }
// 저장소를 못 열어 확인 못 한 경우(unchecked)는 Done 화면에서만 단추를 보인다(비공개 모드처럼 늘 못 여는 폰에서 내내 띄워 두지 않는다).
function refreshRetry() { $("retry-clear").hidden = !(state.store && (state.store.leftover || (state.store.unchecked && state.screen === "done"))) }
async function onRetryClear() {
  $("retry-clear").disabled = true
  const ok = await state.store.clearLeftovers()
  $("retry-clear").disabled = false
  banner(ok ? TXT.retryDone : state.store.leftover ? leftoverText() : state.store.unmarked ? TXT.uncheckedNoMark : TXT.unchecked)
  refreshRetry()
}

function modal(text, yesLabel) {
  return new Promise((res) => {
    $("modal-text").textContent = text
    $("modal-yes").textContent = yesLabel
    $("modal").hidden = false
    const done = (v) => { $("modal").hidden = true; $("modal-yes").onclick = $("modal-no").onclick = null; res(v) }
    $("modal-yes").onclick = () => done(true)
    $("modal-no").onclick = () => done(false)
    $("modal-no").focus()
  })
}

// 저장 확인(Yes, saved)은 그때의 사진·결과에 대한 것이다. 사진이 새로 찍히거나 바뀌면 되돌리고 다시 확인받는다.
function invalidateSaved() {
  if (state.saved) $("save-msg").textContent = ""
  state.saved = false
  state.savedScope = null
  hideSavedAsk()
  hideFallback()                       // 사진이 바뀌었으니 「길게 눌러 저장」 으로 띄운 이전 이미지도 거둔다
}

// 비동기 작업의 취소 표시 하나(epoch). 촬영·카메라 시작·얼굴 감지·맞춤·파일 생성·공유·저장 확인이 모두 이것 하나로 취소된다.
//   · 작업은 시작할 때 `const ep = epoch` 로 쥐고, 결과를 state·화면·저장소에 넣기 직전에 `fresh(ep)` 로 확인한다. 아니면 만든 것을 버린다.
//   · 표시를 바꾸는(`bump()`) 때: 화면 이동(show) · 삭제(wipeAll) · 카메라 (재)시작 · 조합 변경 · 카메라 화면에서 탭이 숨겨질 때.
//   · 다시 찍기·Done 은 화면 이동·삭제를 거치므로 따로 부르지 않는다.
let epoch = {}
const bump = () => { epoch = {} }
const fresh = (ep) => ep === epoch
// 배타 줄: 만료 검사(sweep 전체)·촬영의 저장 구간·복원(restorePhotos)이 서로 끼어들지 않게 하나씩 돈다(화면 메모리의 Promise 사슬 하나, 영속 상태 아님).
//   · 반환 Promise 는 호출자에게 실패를 그대로 전하고, 사슬 꼬리는 실패를 삼켜 다음 작업이 돈다.
//   · 규칙: 이 줄 안에서 exclusive()·sweep() 를 다시 부르지 않는다(자기 뒤에 넣은 작업을 기다려 멈춘다). goCamera()·카메라 시작도 줄 밖에서 한다.
//     사용자의 「지우기」(wipeAll 직접 호출)는 줄 밖이다 — 줄에서 기다리던 촬영은 wipeAll 의 bump() 로 줄 안 재확인(gone)에서 버려진다.
let line = Promise.resolve()
const exclusive = (fn) => { const run = line.then(fn); line = run.catch(() => {}); return run }
let sweepsInLine = 0                 // 줄에 들어 있는(기다리거나 도는) sweep 수. 타이머는 0 일 때만 새로 넣는다
let capturing = 0                    // 진행 중인 촬영 수. 0 보다 크면 Next 를 막는다(사진이 정리되기 전에 맞춤 화면으로 넘어가지 않게)

const byslot = (n) => state.photos.find((p) => p.slot === n)
const nextFreeSlot = () => [1, 2, 3, 4].find((n) => !byslot(n)) ?? null
const sortPhotos = () => state.photos.sort((a, b) => a.slot - b.slot)

function renderSlots(ol, mode) {
  ol.replaceChildren()
  const target = mode === "camera" ? (state.retakeSlot ?? nextFreeSlot()) : null
  for (let n = 1; n <= CONFIG.MAX_PHOTOS; n++) {
    const li = document.createElement("li")
    const b = document.createElement("button")
    b.type = "button"
    const p = byslot(n)
    const bad = !!p && unaligned(p)
    const num = document.createElement("span")
    num.className = "n"
    num.textContent = String(n)
    if (p) {
      b.classList.add("filled")
      if (bad) b.classList.add("unaligned")
      const img = document.createElement("img")
      img.alt = ""
      img.src = p.thumb
      b.append(img)
      b.setAttribute("aria-label", (mode === "camera" ? `Photo ${n}. Tap to retake` : `Photo ${n}`) + (bad ? ", needs retake" : ""))
    } else {
      b.setAttribute("aria-label", `Photo ${n}, empty`)
    }
    b.append(num)
    if (p && !(mode === "camera" && target === n)) {
      const bd = document.createElement("span")
      if (mode === "align" && p.assess) {
        bd.className = "badge txt " + p.assess.state
        bd.textContent = BADGE[p.assess.state]
      } else {
        bd.className = "badge " + (bad ? "warn" : "ok")
        const ic = document.createElement("span")
        ic.className = "msym"
        ic.setAttribute("aria-hidden", "true")
        ic.textContent = bad ? "priority_high" : "check"
        bd.append(ic)
      }
      b.append(bd)
    }
    // 촬영 화면: 다음 셔터가 채울 칸(고른 칸, 없으면 첫 빈칸)을 분명히 표시한다(DEC 10 사장님 「어떤 번호를 찍고 있는지 확실하지 않아」)
    if ((mode === "camera" && target === n) || (mode === "align" && state.current === n)) b.classList.add("current")
    if (mode === "camera" && target === n) {
      const tag = document.createElement("span")
      tag.className = "tag"
      tag.textContent = p ? "Retake" : "Now"
      b.append(tag)
      b.setAttribute("aria-current", "true")
    }
    b.onclick = () => {
      if (mode === "camera") {
        if (capturing > 0) return                    // 촬영 중에는 찍을 칸을 바꾸지 못한다
        // 찍힌 칸을 누르면 그 칸을 다시 찍는다. 빈칸을 누르면 그 칸을 다음에 찍는다. 같은 칸을 다시 누르면 고른 것을 푼다.
        state.retakeSlot = state.retakeSlot === n || (!p && n === nextFreeSlot() && state.retakeSlot === null) ? null : n
        renderSlots(ol, "camera")
        updateCamUi()
      } else if (p) {
        flushPaint()                                 // 앞 사진의 미룬 그리기를 먼저 끝낸다
        state.current = n
        renderSlots(ol, "align")
        paintAlign()
      }
    }
    li.append(b)
    ol.append(li)
  }
  if (mode === "camera") refreshStep()
}

// ───────────── 1. 가입 ─────────────
const FIELD_INPUT = { first_name: "f-name", last_initial: "f-initial", phone: "f-phone" }
function showFieldError(field, msg) {
  const key = field || "form"
  const el = $("e-" + key)
  el.textContent = msg || ""
  el.hidden = !msg
  const input = FIELD_INPUT[key] && $(FIELD_INPUT[key])
  if (input) {
    if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid")
    input.closest(".field")?.classList.toggle("invalid", !!msg)
  }
  // Stitch 의 오류 줄: 칸 오류가 하나라도 있으면 맨 위에 한 줄 요약
  $("e-form-summary").hidden = !["first_name", "last_initial", "phone", "consent"].some((f) => !$("e-" + f).hidden)
}
function clearErrors() { for (const f of ["first_name", "last_initial", "phone", "consent", "form"]) showFieldError(f, "") }

function refreshSignupButton() {
  $("btn-signup").disabled = !($("f-consent").checked && $("f-name").value.trim() && $("f-initial").value.trim() && $("f-phone").value.trim())
}

// 번호 칸: 치는 대로 XXX-XXX-XXXX (pure.formatPhoneInput)
let phonePrev = ""
function onPhoneInput(ev) {
  const el = $("f-phone")
  const r = formatPhoneInput(el.value, el.selectionStart ?? el.value.length, { backspace: ev.inputType === "deleteContentBackward", prev: phonePrev })
  if (r.value !== el.value) {
    el.value = r.value
    try { el.setSelectionRange(r.caret, r.caret) } catch { /* 커서를 못 옮기는 브라우저는 끝에 둔다 */ }
  }
  phonePrev = el.value
}

async function onSignup(ev) {
  ev.preventDefault()
  clearErrors()
  const n = normalizeName($("f-name").value)
  const li = normalizeInitial($("f-initial").value)
  const ph = normalizePhone($("f-phone").value)
  let bad = false
  if (!n.ok) { showFieldError("first_name", n.msg); bad = true }
  if (!li.ok) { showFieldError("last_initial", li.msg); bad = true }
  if (!ph.ok) { showFieldError("phone", ph.msg); bad = true }
  if (!$("f-consent").checked) { showFieldError("consent", "Please check the box to continue."); bad = true }
  if (bad) return
  const btn = $("btn-signup")
  btn.disabled = true
  btn.querySelector("span").textContent = "Sending…"
  const r = await signup.submit({ first_name: n.value, last_initial: li.value, phone: ph.value, consent: true, hp: $("f-hp").value })
  btn.querySelector("span").textContent = "Continue"
  refreshSignupButton()
  if (r.kind === "ok") {
    signup.markOk()
    // 새 가입 = 새 손님. 이 폰에 남은 앞 사진을 지운다(DEC 10 사장님 「네, 지워 줘」 — 폰 한 대를 여러 손님이 돌려 쓸 때 앞 사람 사진이 보이지 않게).
    // 같은 손님이 새로고침만 하면 가입 화면을 다시 거치지 않으므로(sessionStorage) 사진이 남는다.
    if (state.photos.length || state.store.leftover || state.store.stale) {
      const cleared = await wipeAll()
      if (!cleared) banner(TXT.notCleared)
    }
    await goCamera()
    return
  }
  if (r.kind === "error") { showFieldError(r.field || "form", r.message); return }
  showFieldError("form", TXT.unavailable)       // 가입이 필수라서 통과시키지 않는다
}

// ───────────── 2. 촬영 ─────────────
const video = () => $("video")
let brightTimer = null
let counting = null

function setCamMsg(text, retry) {
  const m = $("cam-msg")
  m.replaceChildren()
  if (!text) { m.hidden = true; return }
  const p = document.createElement("p")
  p.textContent = text
  m.append(p)
  if (retry) {
    const b = document.createElement("button")
    b.type = "button"
    b.textContent = "Try again"
    b.onclick = () => startCamera()
    m.append(b)
  }
  m.hidden = false
}

function camFlags() {
  const sup = cam.support()
  const L = state.locked
  const st = (supported, r) => (L ? (r === "locked" ? "ok" : r === "unverified" ? "unverified" : "auto") : supported ? "ok" : "auto")
  return { ae: st(sup.exposureLock, L && L.exposure), wb: st(sup.whiteBalanceLock, L && L.whiteBalance), locked: L }
}
// ?debug=1 — 밝기·고정 상태 진단(숫자만, 저장 사진에는 안 들어간다)
function renderCamDebug() {
  const el = $("cam-debug")
  if (!DEBUG) { el.hidden = true; return }
  const f = camFlags()
  const r = (v) => (v == null ? "-" : String(Math.round(v)))
  el.textContent = `ae=${f.ae} wb=${f.wb} locked=${f.locked ? JSON.stringify(f.locked) : "-"} ref=${r(state.refLuma)} v=${r(state.lastV)}`
  el.hidden = false
}

function updateCamUi() {
  const full = !nextFreeSlot() && !state.retakeSlot
  const live = cam.isLive()
  const retake = !!(state.retakeSlot && byslot(state.retakeSlot))
  $("btn-shutter").disabled = !live || full || !!counting || capturing > 0
  $("btn-next").disabled = state.photos.length < 2 || capturing > 0
  const tm = $("btn-timer")
  tm.setAttribute("aria-pressed", String(state.timer))
  tm.setAttribute("aria-label", state.timer ? "Timer 3s" : "Timer off")
  tm.querySelector(".label").textContent = state.timer ? "3s" : "Off"
  const fl = state.facing === "user" ? "Use back camera" : "Use front camera"
  $("btn-flip").setAttribute("aria-label", fl)
  $("btn-flip").querySelector(".label").textContent = fl
  const sup = cam.support()
  const tb = $("btn-torch")
  tb.hidden = !sup.torch
  tb.setAttribute("aria-label", state.torch ? "Light off" : "Light on")
  tb.querySelector(".msym").textContent = state.torch ? "flashlight_off" : "flashlight_on"
  const sh = $("btn-shutter")
  sh.setAttribute("aria-label", retake ? "Retake photo" : "Take photo")
  sh.querySelector(".msym").textContent = retake ? "refresh" : "photo_camera"
  $("camwrap").classList.toggle("mirror", state.facing === "user")
  $("camwrap").classList.toggle("retaking", retake)
  let h
  if (retake) h = `Tap shutter to retake Look ${state.retakeSlot}`
  else if (full) h = "All 4 taken · Tap a photo to retake"
  else h = `Center face in guide · Tap shutter to capture Look ${state.retakeSlot ?? nextFreeSlot()}` + (state.facing === "user" ? " · Face the light" : "")
  $("cam-hint").textContent = h
  $("cam-hintbox").dataset.kind = retake ? "retake" : "normal"
  renderCamDebug()
}

async function startCamera() {
  setCamMsg("")
  bump()                                           // 새 시작 — 이전 시작·촬영의 결과는 버린다
  const ep = epoch
  if (document.hidden) return                      // 숨은 탭에서는 켜지 않는다(보이게 되면 visibilitychange 가 다시 켠다)
  const r = await cam.start(video(), state.facing, () => !fresh(ep))
  if (r.cancelled || !fresh(ep)) return            // 기다리는 사이 취소·숨김 — 늦게 받은 스트림은 camera.js 가 이미 껐다
  if (r.error) {
    setCamMsg(TXT.cam[r.error] || TXT.cam.other, r.error !== "insecure" && r.error !== "unsupported")
    updateCamUi()
    return
  }
  state.facing = r.facing
  state.torch = false
  if (state.refLuma !== null) {
    const l = await cam.lockAuto(true)
    if (!fresh(ep)) return                         // 취소한 쪽이 카메라를 멈춘다(show·wipeAll·숨김) 또는 새 시작이 이어받는다
    state.locked = l
  }
  updateCamUi()
  clearInterval(brightTimer)
  brightTimer = setInterval(tickBrightness, 500)
}

function tickBrightness() {
  if (state.screen !== "camera") return
  const v = cam.brightness(video())
  if (v === null) return
  state.lastV = v
  const s = lightState(v, state.refLuma, CONFIG.LIGHT)
  if (s) {
    const chip = $("light-chip")
    chip.className = "light-chip " + s.level
    chip.querySelector(".t").textContent = s.text
    chip.querySelector(".msym").textContent = s.level === "good" ? "wb_sunny" : "wb_twilight"
    chip.hidden = false
  }
  if (DEBUG) renderCamDebug()
}

async function goCamera() {
  show("camera")
  renderSlots($("slots"), "camera")
  updateCamUi()
  fitFrames()
  await startCamera()
}

function stopCamera() {
  clearInterval(brightTimer)
  brightTimer = null
  cancelCountdown()
  cam.stop()
}

function cancelCountdown() {
  if (counting) { clearInterval(counting); counting = null }
  $("countdown").hidden = true
}

async function onShutter() {
  if (!cam.isLive() || counting || capturing > 0) return
  if (state.timer) {
    let n = CONFIG.TIMER_SEC
    $("countdown").textContent = String(n)
    $("countdown").hidden = false
    $("btn-shutter").disabled = true
    counting = setInterval(async () => {
      n -= 1
      if (n > 0) { $("countdown").textContent = String(n); return }
      cancelCountdown()
      await takePhoto()
    }, 1000)
  } else {
    await takePhoto()
  }
}

async function takePhoto() {
  if (capturing > 0) return                      // 한 번에 한 장만 — 두 촬영이 같은 빈 칸을 고르지 못하게 한다(칸은 사진이 들어간 뒤에야 찬 것으로 보인다)
  const slot = state.retakeSlot ?? nextFreeSlot()
  if (!slot || !cam.isLive()) { updateCamUi(); return }
  capturing++
  updateCamUi()
  try { await captureAndStore(slot, epoch) } finally { capturing--; updateCamUi() }
}

// 한 장 촬영·보관. 사진을 state 에 넣기 전(줄 대기 포함)에는 epoch 를 확인하고(취소됐으면 만든 비트맵·주소를 버린다),
// 넣은 뒤에는 그 사진이 아직 state 에 있는지로 확인한다(저장소에 쓴 것이 남지 않게). 탭 숨김 같은 지우기가 아닌 취소는 이미 들어간 사진을 지우지 않는다.
// 저장 구간(옛 사진 처리 → state 에 넣기 → 저장소 쓰기 → 정리)은 배타 줄 안에서 돈다 — 만료 검사가 그 사이에 끼어 새 사진을 지우거나 저장 실패 경로가 지운 사진을 되살리지 못한다.
async function captureAndStore(slot, ep) {
  const gone = () => !fresh(ep)
  const luma = cam.brightness(video())
  let shot
  try { shot = await cam.capture(video()) } catch { if (!gone()) setCamMsg("The photo couldn't be taken. Try again.", true); return }
  if (gone()) return
  const bitmap = await createImageBitmap(shot.blob)
  if (gone()) { try { bitmap.close() } catch { /* */ } return }
  let p = null, lockFirst = false
  await exclusive(async () => {
    if (gone()) { try { bitmap.close() } catch { /* */ } return }   // 줄에서 기다리는 사이 취소됐다(만료 삭제·Done·화면 이동…)
    const old = byslot(slot)
    if (old) disposePhoto(old)
    p = makePhoto(slot, shot.blob, shot.w, shot.h, bitmap, shot.truth ? scaleTruth(shot.truth, shot.w, shot.h) : null)
    state.photos = state.photos.filter((x) => x.slot !== slot).concat(p)
    sortPhotos()
    const mine = p
    const inState = () => state.photos.includes(mine)
    state.retakeSlot = null
    state.aligned = false
    state.files = null
    invalidateSaved()
    if (state.refLuma === null && luma !== null) { state.refLuma = luma; lockFirst = true }
    align.loadLandmarker().catch(() => {})          // 첫 사진을 찍으면 478점 모델을 미리 받아 둔다(비교 화면 대기 줄이기). BlazeFace 는 이 모델을 못 쓸 때만(DEC 11)
    try {
      await state.store.putPhoto(slot, { blob: shot.blob, w: shot.w, h: shot.h })
    } catch {
      if (!inState()) return
      await state.store.downgradeToMemory(state.photos.map((x) => ({ slot: x.slot, blob: x.blob, w: x.w, h: x.h })))
      banner(state.store.leftover ? leftoverText() : TXT.memory)
      refreshRetry()
    }
    // 쓰는 사이 삭제가 끝났다면 방금 쓴 사진이 다시 저장소에 남았으니 지운다(그 칸에 새 사진이 이미 있으면 그것을 지우지 않는다)
    if (!inState()) { if (!byslot(slot)) await state.store.deletePhoto(slot); return }
    renderSlots($("slots"), "camera")
  })
  // 첫 사진의 카메라 고정(노출·화이트밸런스)은 줄을 놓은 뒤에 한다 — 카메라가 멈춰도 만료 검사가 같이 멈추지 않게. 결과는 그 사진이 아직 있을 때만 쓴다.
  if (lockFirst) {
    const l = await cam.lockAuto(true)
    if (p && state.photos.includes(p)) state.locked = l
  }
}

function scaleTruth(t, w, h) {
  const pt = (o) => ({ x: o.x * w, y: o.y * h })
  return { eyeL: pt(t.eyeL), eyeR: pt(t.eyeR), box: { x: t.box.x * w, y: t.box.y * h, w: t.box.w * w, h: t.box.h * h } }
}

// 사진 한 장의 모든 조각(원본 blob·비트맵·미리보기 주소·맞춘 캔버스)을 한 곳에서 만들고 한 곳(disposePhoto)에서 거둔다.
function makePhoto(slot, blob, w, h, bitmap, truth) {
  const p = {
    slot, blob, w, h, bitmap, thumb: URL.createObjectURL(blob), truth,
    det: null, assess: null, adj: { k: 1, dx: 0, dy: 0 }, canvas: document.createElement("canvas"), url: null, dirty: true,
  }
  if (DEV) (window.__canvases ||= []).push(p.canvas)      // 시험용: 사진이 그려진 캔버스가 남지 않았는지 보려고
  return p
}
function disposePhoto(p) {
  p.canvas.width = p.canvas.height = 0                    // 그려 둔 사진 픽셀을 놓는다
  try { p.bitmap.close() } catch { /* */ }
  if (p.thumb) URL.revokeObjectURL(p.thumb)
  if (p.url) URL.revokeObjectURL(p.url)
}

async function onFlip() {
  if (capturing > 0) return       // 촬영 중에 카메라를 바꾸면 그 촬영이 버려진다
  state.facing = state.facing === "user" ? "environment" : "user"
  state.refLuma = null            // 카메라가 바뀌면 밝기 기준도 새로
  state.locked = null
  await startCamera()
}

async function onTorch() {
  state.torch = !state.torch
  const ok = await cam.setTorch(state.torch)
  if (!ok) state.torch = false
  updateCamUi()
}

// ───────────── 3. 맞추기 ─────────────
function setAlignMsg(kind, text) {
  const m = $("align-msg")
  m.className = "align-msg " + kind
  m.textContent = text
}

async function detectOne(p) {
  if (DEV && window.__alignGate) await window.__alignGate   // 시험용: 감지가 오래 걸리는 상황을 흉내
  if (DEV && window.__alignDelay) await window.__alignDelay()
  if (DEV && window.__forceNoFace && window.__forceNoFace.includes(p.slot)) return { status: "none" }   // 시험용: 얼굴 못 찾음
  if (DEV && q.get("fakeface") === "1" && p.truth) {
    const r = align.fromTruth(p.truth)
    if (r.status === "ok" && window.__faceMeta && window.__faceMeta[p.slot]) Object.assign(r.face, window.__faceMeta[p.slot])   // 시험용: 표정·고개 값 흉내
    return r
  }
  return align.detect(p.bitmap, p.w, p.h)
}

async function runAlignment() {
  const ep = epoch
  const set = state.photos.slice()
  // 결과를 적용하기 전에 같은 계산인지(epoch) 그리고 사진 집합이 그대로인지 다시 본다
  const same = () => fresh(ep) && state.photos.length === set.length && set.every((p, i) => state.photos[i] === p)
  $("btn-compare").disabled = true
  setAlignMsg("", "Finding faces…")
  let unavailable = false
  for (const p of set) {
    if (!p.det) {
      let d
      try { d = await detectOne(p) } catch (e) { if (!same()) return false; throw e }
      if (!same()) return false
      p.det = d
      if (d.status === "unavailable") unavailable = true
    }
  }
  if (unavailable) banner(TXT.noSimd)
  // 기준 사진: 표정·고개가 괜찮은 사진 중 얼굴 크기가 가운데쯤인 사진(DEC 11 — 예전엔 처음 찾은 사진이라 그 사진이 이상하면 모두 따라갔다)
  const refIdx = pickRefIndex(set.map((p) => p.det.status === "ok"
    ? { raw: eyeInfo(p.det.face).dist / cropWidth(p.w, p.h), good: !qualityReason(p.det.face, CONFIG.ALIGN) }
    : { raw: NaN }))
  const refPhoto = refIdx >= 0 ? set[refIdx] : null
  const ref = refPhoto ? targetFromRef(refPhoto.det.face, refPhoto.w, refPhoto.h, CONFIG.ALIGN) : null
  state.ref = refPhoto ? refPhoto.slot : null
  for (const p of set) {
    const det = p.det.status === "unavailable" ? { status: "none" } : p.det
    p.assess = assessPhoto(det, p.w, p.h, ref, FRAME, CONFIG.ALIGN)
    if (p.det.status === "unavailable") p.assess.reason = "unavailable"
    if (refPhoto && p.slot === refPhoto.slot) p.assess.reason = p.assess.state === "ok" ? "ref" : p.assess.reason
    p.adj = { k: 1, dx: 0, dy: 0 }
    p.gamma = 1
  }
  // 맞춘 사진들의 틀 가장자리가 비면(머리 위 공간 부족 등) 모두 같은 배율로 눈 중심을 기준으로 키운다 — 같은 배율이라 서로 맞춘 상태는 그대로다.
  // 배율 한도를 넘어 남는 빈 곳은 renderAligned 가 흐린 배경으로 채운다.
  // 대상 = 눈 맞춤 행렬을 받은 사진 모두(다시 찍기 안내가 붙은 사진 포함). 예전엔 retake 를 빼서 사진끼리 배율이 갈렸다(DEC 11 Codex 확인).
  const aligned = set.filter(eyeAligned)
  const ecx = 0.5 * FRAME.w, ecy = CONFIG.ALIGN.TARGET_CY * FRAME.h
  const z = Math.max(1, ...aligned.map((p) => coverZoom(p.assess.base, p.w, p.h, FRAME, ecx, ecy, CONFIG.ALIGN.MAX_COVER_ZOOM)))
  if (z > 1) for (const p of aligned) p.assess.base = zoomAbout(p.assess.base, z, ecx, ecy)
  state.coverZ = z
  // 머리 위 여백은 확대 뒤 최종 행렬로 다시 본다
  for (const p of aligned) {
    if (p.assess.state !== "ok" && p.assess.state !== "warn") continue
    const room = headroomOk(p.det.face, p.assess.base, FRAME, CONFIG.ALIGN)
    if (!room) { p.assess.state = "warn"; if (p.assess.reason !== "ref") p.assess.reason = "headroom" }
    else if (p.assess.state === "warn" && p.assess.reason === "headroom") { p.assess.state = "ok"; p.assess.reason = "" }
  }
  for (const p of set) renderPhoto(p)
  matchBrightness(set)
  state.aligned = true
  $("btn-compare").disabled = false
  return true
}

// 얼굴 밝기 맞춤: 얼굴을 찾은 사진들의 얼굴 부분 평균 밝기를 재서, 어두운 사진을 가장 밝은 얼굴에 맞춘다(감마, 밝게만).
// 얼굴을 못 찾은 사진은 그대로 둔다. 실패해도 맞춤 자체는 막지 않는다.
function matchBrightness(set) {
  try {
    const faces = set.filter(eyeAligned)          // 다시 찍기 안내가 붙어도 눈 맞춤을 받았으면 밝기도 맞춘다(DEC 11)
    for (const p of faces) {
      const r = faceRectInFrame(p.det.face, p.assess.base, FRAME)
      p.faceLuma = r ? align.regionLuma(p.canvas, r) : null
    }
    const target = Math.max(0, ...faces.map((p) => p.faceLuma ?? 0))
    for (const p of faces) {
      const g = p.faceLuma ? gammaToMatch(p.faceLuma, target) : 1
      if (g !== 1) { p.gamma = g; renderPhoto(p) }
    }
  } catch { /* 밝기 맞춤은 덤 — 실패하면 그대로 */ }
}

// 사진 하나를 틀 캔버스에 그린다: 맞춤(base·adj) + 밝기 맞춤(gamma) + 보정(얼굴 타원·BEAUTY_K). 모든 사진에 같은 보정 세기.
function drawPhoto(p, canvas) {
  const face = eyeAligned(p)
    ? faceEllipseInFrame(p.det.face, finalMatrix(p.assess.base, p.adj, FRAME)) : null
  return align.renderAligned(p.bitmap, p.assess.base, p.adj, FRAME, canvas, p.gamma ?? 1, { face, k: BEAUTY_K })
}

function renderPhoto(p) {
  invalidateSaved()
  drawPhoto(p, p.canvas)
  p.dirty = true
  state.files = null
}

function paintAlign() {
  const p = byslot(state.current)
  if (!p || !p.assess) return
  const c = $("aligncanvas")
  if (c.width !== FRAME.w) { c.width = FRAME.w; c.height = FRAME.h }
  c.getContext("2d").drawImage(p.canvas, 0, 0)
  const a = p.assess
  setAlignMsg(a.state, a.state === "ok" ? (a.reason === "ref" ? TXT.align.ref : TXT.align.ok) : TXT.align[a.reason] || TXT.align.none)
}

// 맞춤 조정은 조정값(p.adj)에 바로 적히고, 캔버스에 그리는 것만 다음 프레임으로 미룬다.
// 미룬 그리기는 「현재 사진의 마지막 상태 반영」이라 epoch 와 상관없다 — 화면을 떠나기 직전(show)에 바로 실행(flush)해
// Compare·저장 파일이 항상 마지막 조정을 담게 한다. 사진이 이미 지워졌거나 바뀌었으면(state.photos 에 없으면) 그냥 버린다.
let pendingPaint = null
function flushPaint() {
  const p = pendingPaint
  pendingPaint = null
  if (!p || !state.photos.includes(p) || !p.assess) return
  renderPhoto(p)
  if (state.screen === "align" && byslot(state.current) === p) paintAlign()
}
function adjustCurrent(fn) {
  const p = byslot(state.current)
  if (!p || !p.assess) return
  fn(p.adj)
  p.adj.k = Math.min(3, Math.max(0.5, p.adj.k))
  if (pendingPaint && pendingPaint !== p) flushPaint()    // 다른 사진의 미룬 그리기가 남았으면 먼저 끝낸다
  if (pendingPaint) return
  pendingPaint = p
  requestAnimationFrame(flushPaint)
}

function setupGestures() {
  const el = $("alignwrap")
  const pts = new Map()
  let last = null
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = pts.size === 2 ? dist() : null })
  el.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId)
    if (!prev) return
    const cur = { x: e.clientX, y: e.clientY }
    pts.set(e.pointerId, cur)
    const scale = FRAME.w / el.clientWidth
    if (pts.size === 1) {
      adjustCurrent((a) => { a.dx += (cur.x - prev.x) * scale; a.dy += (cur.y - prev.y) * scale })
    } else if (pts.size === 2) {
      const d = dist()
      if (last) adjustCurrent((a) => { a.k *= d / last })
      last = d
    }
  })
  const up = (e) => { pts.delete(e.pointerId); last = pts.size === 2 ? dist() : null }
  el.addEventListener("pointerup", up)
  el.addEventListener("pointercancel", up)
  el.addEventListener("wheel", (e) => { e.preventDefault(); adjustCurrent((a) => { a.k *= Math.exp(-e.deltaY / 500) }) }, { passive: false })
}

async function goAlign() {
  if (capturing > 0 || state.photos.length < 2) return
  if (!ALWAYS_ALIGN_SCREEN) { await goCompareDirect(); return }
  show("align")                                // show 가 카메라도 멈춘다
  if (!byslot(state.current)) state.current = state.photos[0].slot
  renderSlots($("slots2"), "align")
  if (!state.aligned) {
    if (!(await runAlignment())) return           // 도중에 화면을 떠났거나 사진이 바뀌었다 — 새 계산이 따로 돈다
    renderSlots($("slots2"), "align")
  }
  paintAlign()
}

// 맞춤 화면 없이 곧바로 비교(DEC 10 사장님 「사진 찍고 바로 그 비교 단계로」). 자동 맞춤·밝기 맞춤·보정은 그 사이에 화면 없이 한다.
// 얼굴을 못 찾은 사진은 손 맞춤으로 보내지 않고 가운데를 꽉 채운 기본값(coverMatrix)으로 비교에 넣는다.
async function goCompareDirect() {
  show("compare")
  $("slider-host").replaceChildren()
  $("save-msg").textContent = "Getting your photos ready…"
  setSaveEnabled(false)
  if (!state.aligned && !(await runAlignment())) return   // 도중에 화면을 떠났거나 사진이 바뀌었다
  await goCompare()
}

// 비교 화면의 Back: 맞춤 화면이 없으니 카메라로(개발 시험 ?alignscreen=1 에서만 맞춤 화면으로).
async function onBackFromCompare() {
  if (ALWAYS_ALIGN_SCREEN) await goAlign()
  else await goCamera()
}

async function onRetake() {
  state.retakeSlot = state.current
  state.aligned = false
  for (const p of state.photos) if (p.slot === state.current) p.det = null
  await goCamera()
}

// ───────────── 4. 비교·저장 ─────────────
function ensureUrls(ep) {
  return Promise.all(state.photos.map(async (p) => {
    if (!p.dirty && p.url) return
    const blob = await new Promise((res) => p.canvas.toBlob(res, "image/jpeg", CONFIG.JPEG_QUALITY))
    if (!fresh(ep) || !state.photos.includes(p)) return   // 인코딩 중에 취소·삭제됐다면 주소를 새로 만들지 않는다(다음 mountSlider 가 다시 만든다)
    if (p.url) URL.revokeObjectURL(p.url)
    p.url = URL.createObjectURL(blob)
    p.dirty = false
  }))
}

// 사진 고르기(Stitch 식): 위쪽 Left/Right 탭이 어느 쪽을 바꿀지 정하고, 아래 작은 사진 넷 중 하나를 누르면 그 쪽 사진이 바뀐다.
function renderPick() {
  const host = $("pick-a")
  for (const t of host.querySelectorAll(".thumb")) t.remove()
  for (let n = 1; n <= CONFIG.MAX_PHOTOS; n++) {
    const p = byslot(n)
    const lab = document.createElement("label")
    lab.className = "thumb"
    lab.dataset.slot = String(n)
    const inp = document.createElement("input")
    inp.type = "radio"
    inp.name = "pick"
    inp.value = String(n)
    if (p) {
      const img = document.createElement("img")
      img.alt = ""
      img.src = p.thumb
      const nn = document.createElement("span")
      nn.className = "n"
      nn.textContent = String(n)
      lab.append(inp, img, nn)
    } else {
      lab.classList.add("empty")
      lab.setAttribute("aria-disabled", "true")
      inp.disabled = true
      inp.setAttribute("aria-label", `Photo ${n}, empty`)
      lab.append(inp, document.createTextNode(String(n)))
    }
    host.append(lab)
  }
  syncPick()
}

function syncPick() {
  const side = state.side
  const sel = state.pair[side]
  for (const [i, id] of [[0, "tab-left"], [1, "tab-right"]]) {
    $(id).classList.toggle("active", side === i)
    $(id).setAttribute("aria-pressed", String(side === i))
  }
  $("left-num").textContent = state.pair[0] ? "#" + state.pair[0] : ""
  $("right-num").textContent = state.pair[1] ? "#" + state.pair[1] : ""
  const host = $("pick-a")
  host.querySelector("legend").textContent = side === 0 ? "Photo for Left" : "Photo for Right"
  for (const lab of host.querySelectorAll(".thumb")) {
    const n = Number(lab.dataset.slot)
    const p = byslot(n)
    if (!p) continue
    const inp = lab.querySelector("input")
    const on = sel === n
    inp.checked = on
    lab.classList.toggle("on", on)
    const bad = unaligned(p)
    lab.classList.toggle("unaligned", bad)
    inp.setAttribute("aria-label", `Photo ${n} for ${side === 0 ? "Left" : "Right"}${bad ? ", needs retake" : ""}`)
    if (bad) inp.setAttribute("aria-describedby", "align-note"); else inp.removeAttribute("aria-describedby")
  }
  $("btn-save").querySelector(".label").textContent = `Save all ${state.photos.length}`
  // 자동으로 못 맞춘 사진(얼굴을 못 찾음·얼굴 여럿)은 크기·위치가 다른 사진과 다를 수 있다 — 어느 사진인지와 다시 찍는 법을 한 줄로(DEC 11)
  const bad = state.photos.filter(unaligned)
  const noSimd = state.photos.some((p) => p.det?.status === "unavailable")
  const note = $("align-note")
  if (noSimd) note.textContent = TXT.noSimd
  else if (bad.length) note.textContent = `Retake suggested: ${bad.map((p) => `#${p.slot} ${WHY[p.assess.reason] || WHY.none}`).join(", ")}. Tap Back, then the photo.`
  note.hidden = !(bad.length || noSimd)
  renderDebug()
}
// 다시 찍기 이유(손님에게 보이는 말)
const WHY = {
  none: "no face", multiple: "2+ faces",
  far: "too far", near: "too close",
  turned: "head turned", tilted: "head tilted",
}

// 진단 표(?debug=1 — 폰 시험용, 저장 사진에는 들어가지 않는다). 사진·이름은 담지 않고 숫자만.
function renderDebug() {
  const el = $("debug")
  if (!DEBUG) { el.hidden = true; return }
  const f = (v, d = 2) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "-")
  const rows = state.photos.map((p) => {
    const fc = p.det?.status === "ok" ? p.det.face : null
    const e = fc ? eyeInfo(fc) : null
    const roll = e ? (e.angle * 180) / Math.PI : null
    return `#${p.slot} ${p.det?.status ?? "-"} src=${fc?.src ?? "-"} eye=${f(e ? e.dist / cropWidth(p.w, p.h) : null, 3)} ratio=${f(p.assess?.ratio)} by=${p.assess?.by ?? "-"} roll=${f(roll, 1)} yaw=${f(fc?.yaw, 1)} pitch=${f(fc?.pitch, 1)} jaw=${f(fc?.jawOpen)} squint=${f(fc?.squint)} -> ${p.assess?.state ?? "-"}/${p.assess?.reason || ""} gamma=${f(p.gamma)}`
  })
  el.textContent = `ref=#${state.ref ?? "-"} zoom=${f(state.coverZ)} err=${align.lastError ?? "-"}\n` + rows.join("\n")
  el.hidden = false
}
// 눈 맞춤 행렬을 받은 사진(얼굴을 하나 찾았고 손 맞춤 상태가 아님). 다시 찍기 안내가 붙어도 포함한다.
const eyeAligned = (p) => !!p.assess && !!p.det && p.det.status === "ok" && p.assess.state !== "manual"
// 「!」 표시 대상: 못 맞춤(얼굴 없음·여럿) + 다시 찍기 안내(크기 차·표정·고개·확인 못 함)
const unaligned = (p) => !!p.assess && (p.assess.state === "manual" || p.assess.state === "retake")

async function applyPair(next) {
  state.pair = next
  hideFallback()                                    // 조합이 바뀌었으니 이전 조합의 「길게 눌러 저장」 이미지를 거둔다
  setSaveEnabled(false)
  bump(); state.files = null                        // 이전 조합의 저장 파일·진행 중 생성·열린 질문도 버린다(새 조합 파일은 mountSlider 가 만든다)
  // 비교 이미지만 저장했다면(또는 그 저장을 확인하는 질문이 열려 있다면) 조합이 바뀐 결과는 저장 안 된 것
  if (state.savedScope === "pair" || (state.ask && state.ask.scope === "pair")) {
    const pending = !!state.ask
    invalidateSaved()
    if (pending) $("save-msg").textContent = "The comparison changed. Save again."
  }
  syncPick()
  await mountSlider()
}

async function choosePair(idx, slot) {
  const other = 1 - idx
  const next = state.pair.slice()
  if (next[other] === slot) next[other] = next[idx]   // 같은 사진 두 번이면 서로 바꾼다
  next[idx] = slot
  await applyPair(next)
}

async function mountSlider() {
  const ep = epoch
  await ensureUrls(ep)
  if (!fresh(ep)) return
  const [a, b] = state.pair.map(byslot)
  if (!a || !b || !a.url || !b.url) return
  await sliders.mount($("slider-host"), state.sliderChoice, a.url, b.url, `Photo ${a.slot}`, `Photo ${b.slot}`, () => !fresh(ep))
  if (!fresh(ep)) return
  prepareFiles(ep)
}

// 저장 단추는 저장 파일(state.files)이 현재 사진·조합으로 만들어져 있을 때만 켠다.
function setSaveEnabled(on) { $("btn-save").disabled = !on; $("btn-save-pair").disabled = !on }

async function prepareFiles(ep) {
  state.files = null
  setSaveEnabled(false)
  const [a, b] = state.pair.map(byslot)
  const key = state.photos.map((p) => p.slot).join() + "|" + state.pair.join()
  try {
    const all = await Promise.all(state.photos.map((p) => share.canvasToFile(p.canvas, `ccbeauty-photo-${p.slot}.jpg`)))
    const pair = [await share.pairImage(a.canvas, b.canvas, a.slot, b.slot), await share.splitImage(a.canvas, b.canvas, a.slot, b.slot)]   // 나란히 + 반반(DEC 11)
    // 인코딩이 끝난 뒤에도 그 사이 사진이 지워졌거나 화면을 떠났거나 사진이 바뀌었으면 결과를 보관하지 않는다(File 은 그대로 버려져 가비지 수거된다)
    if (!fresh(ep) || !state.photos.includes(a) || !state.photos.includes(b)) return
    state.files = { key, all, pair }
    setSaveEnabled(true)
  } catch {
    if (fresh(ep)) $("save-msg").textContent = "Couldn't prepare the images. Go back and try again."
  }
}

async function goCompare() {
  if (state.photos.length < 2) return
  show("compare")
  $("lab").hidden = !LAB
  hideFallback()
  $("save-msg").textContent = ""
  hideSavedAsk()
  if (!state.pair[0] || !byslot(state.pair[0]) || !byslot(state.pair[1]) || state.pair[0] === state.pair[1]) {
    state.pair = [state.photos[0].slot, state.photos[1].slot]
  }
  state.side = 0
  renderPick()
  await mountSlider()
  fitFrames()
}

async function doSave(which) {
  if (!state.files) return
  const files = which === "pair" ? state.files.pair : state.files.all
  const ep = epoch
  const out = await share.save(files)
  const msg = $("save-msg")
  hideSavedAsk()
  if (!fresh(ep)) { msg.textContent = "The photos changed while saving. Save again."; return }   // 시트가 열린 사이 결과가 바뀌었다
  // 공유 시트가 끝난 것 ≠ 저장했다. Web Share 는 어디로 보냈는지(사진 앱/메시지/…) 알려 주지 않으므로 한 줄로 묻는다.
  // 질문은 그때 저장한 범위·조합에 묶어 둔다 — 답하기 전에 조합이 바뀌면 그 질문은 닫힌다.
  if (out === "shared" && !ASK_SAVED) msg.textContent = "Check your Photos app to make sure they're there."
  else if (out === "shared") {
    state.ask = { scope: which === "pair" ? "pair" : "all", ep }
    msg.textContent = ""; $("saved-ask").hidden = false; $("saved-yes").focus()
  }
  else if (out === "canceled") msg.textContent = "Nothing was saved."
  else if (out === "error") msg.textContent = "The save sheet couldn't open. Try again."
  else showFallback(files, msg)
}

function hideSavedAsk() { $("saved-ask").hidden = true; state.ask = null }
function answerSaved(yes) {
  const ask = state.ask
  hideSavedAsk()
  // 질문이 뜬 때의 범위에 대해서만 saved 를 세운다. 질문이 이미 무효(조합·사진이 바뀜)면 저장 확인으로 치지 않는다.
  if (yes && (!ask || (ask.scope === "pair" && !fresh(ask.ep)))) {   // 「전부 저장」 질문은 조합이 바뀌어도 유효 — 사진이 바뀌면 invalidateSaved 가 질문을 닫는다
    $("save-msg").textContent = "The photos changed. Save again."
  } else if (yes) { state.saved = true; state.savedScope = ask.scope; $("save-msg").textContent = "Check your Photos app." }
  else $("save-msg").textContent = "OK — nothing is marked as saved yet."
}

let fbReturn = null
function hideFallback() {
  $("fallback-imgs").replaceChildren()
  for (const u of state.extraUrls) URL.revokeObjectURL(u)
  state.extraUrls = []
  const wasOpen = !$("fallback").hidden
  $("fallback").hidden = true
  $("app").inert = false
  $("float-top").inert = false
  if (wasOpen && fbReturn && fbReturn.isConnected && state.screen === "compare") fbReturn.focus()
  fbReturn = null
}

function showFallback(files, msg) {
  msg.textContent = ""
  hideFallback()
  const host = $("fallback-imgs")
  for (const f of files) {
    const img = document.createElement("img")
    img.alt = f.name
    const u = URL.createObjectURL(f)
    state.extraUrls.push(u)
    img.src = u
    host.append(img)
  }
  const a = document.activeElement
  fbReturn = a instanceof HTMLElement && $("app").contains(a) && a.tagName === "BUTTON" ? a : $("btn-save")
  $("fallback").hidden = false
  $("app").inert = true                 // 시트 뒤 화면은 눌리지도 읽히지도 않게
  $("float-top").inert = true
  $("fallback-close").focus()
}

async function onDone() {
  if (!ASK_SAVED) {
    const yes = await modal("This deletes the photos from this page. Photos you saved to your phone stay. Delete now?", "Delete photos")
    if (!yes) return
  } else if (!state.saved) {
    const yes = await modal("You haven't saved these photos to your phone. Delete them anyway?", "Delete photos")
    if (!yes) return
  }
  const cleared = await wipeAll()
  $("done-msg").textContent = cleared
    ? "Photos were deleted from this page. Copies you saved or shared to your phone aren't deleted."
    : state.store.unchecked && !state.store.leftover ? (state.store.unmarked ? "Photos were deleted from this page. " + TXT.uncheckedNoMark : TXT.unchecked) : TXT.notCleared
  show("done")
  refreshRetry()
}

async function wipeAll() {
  pendingPaint = null
  bump()                             // 진행 중인 모든 비동기 작업을 무효로 한다(촬영·카메라 시작·감지·맞춤·파일 생성·저장)
  stopCamera()
  for (const p of state.photos) disposePhoto(p)
  state.photos = []
  state.files = null
  state.pair = [null, null]
  state.current = null
  state.retakeSlot = null
  state.refLuma = null
  state.locked = null
  state.aligned = false
  state.saved = false
  state.savedScope = null
  $("slider-host").replaceChildren()
  $("slots").replaceChildren()
  $("slots2").replaceChildren()
  for (const t of $("pick-a").querySelectorAll(".thumb")) t.remove()
  state.side = 0
  $("aligncanvas").width = 0                  // 맞춤 화면에 그려 둔 사진도 지운다(paintAlign 이 다시 그릴 때 크기를 되돌린다)
  hideFallback()
  hideSavedAsk()
  setSaveEnabled(false)
  updateCamUi()                      // 촬영 화면의 Next·칸 표시도 빈 사진 집합에 맞춘다
  return await state.store.clearAll()
}

// ───────────── 3시간 정리·화면 복귀 ─────────────
// 만료 검사 전체(처음에 못 열었던 저장소 정리 → 만료 판정 → 화면·저장소 지우기 → 안내)가 줄 안에서 돈다. 카메라 다시 시작은 줄을 놓은 뒤에 한다.
async function sweep() {
  if (!state.store) return
  let wiped = false
  sweepsInLine++
  try {
    await exclusive(async () => {
      if (state.store.unchecked) { await state.store.clearLeftovers(); refreshRetry() }   // 처음에 못 열었던 저장소가 이제 열리면 이전 방문의 사진을 지운다
      if ((await state.store.sweepIfExpired()) !== "none") {
        await wipeAll()               // 화면의 사진도 지우고, 못 지운 저장소가 있으면 한 번 더 지워 본다
        if (state.store.leftover) banner(leftoverText())   // 3시간 지나 지운 것은 알리지 않는다(DEC 11 사장님 「알아서 리셋」). 못 지웠을 때만 알린다
        refreshRetry()
        wiped = true
      }
    })
  } finally { sweepsInLine-- }
  if (wiped && state.screen !== "signup" && state.screen !== "done") await goCamera()
}

document.addEventListener("visibilitychange", async () => {
  if (document.hidden) {
    if (state.screen === "camera") { bump(); stopCamera() }
  } else {
    await sweep()
    if (state.screen === "camera") await startCamera()
  }
})
document.addEventListener("pc-camera-ended", () => { if (state.screen === "camera") { cancelCountdown(); setCamMsg("The camera stopped.", true); updateCamUi() } })

// ───────────── 시작 ─────────────
// 저장소의 사진을 화면으로 복원한다(배타 줄 안). 도중에 Done·만료 삭제·화면 이동(epoch 변경)이 있었으면 그 뒤로는 넣지 않는다.
async function restorePhotos() {
  const ep = epoch
  for (const r of await state.store.getPhotos()) {
    const bitmap = await createImageBitmap(r.blob)
    if (!fresh(ep)) { try { bitmap.close() } catch { /* */ } return }
    state.photos.push(makePhoto(r.slot, r.blob, r.w, r.h, bitmap, null))
  }
  sortPhotos()
}

async function init() {
  $("privacy-link").href = CONFIG.PRIVACY_URL
  if (isDevHost()) {                                              // 시험용: 노치·홈 막대가 있는 폰 흉내(?safe=top,bottom)
    const sf = (q.get("safe") || "").split(",")
    if (sf.includes("top")) document.documentElement.style.setProperty("--dev-sat", "47px")
    if (sf.includes("bottom")) document.documentElement.style.setProperty("--dev-sab", "34px")
  }
  setupFit()
  if (DEV) {
    try { await (await import("../dev/fakecam.js")).install(cam.hooks, q) } catch { banner("dev: fake camera not available") }
    window.__pc = state
    window.__pendingPaint = () => pendingPaint
    window.__canvasMatchesAdj = (p) => {       // 시험용: 사진의 캔버스가 지금 조정값(p.adj)대로 그려져 있나
      if (!p.assess || !p.canvas.width) return true
      const c = document.createElement("canvas")
      drawPhoto(p, c)
      return c.toDataURL() === p.canvas.toDataURL()
    }
    window.__wipeAll = wipeAll        // 시험용: 진행 중인 촬영 도중에 삭제를 걸어 보려고
    window.__reset = async () => { await wipeAll(); state.facing = "user"; state.timer = false; await goCamera() }   // 무작위 시험이 매 회 처음 상태에서 시작하려고
  }
  // 478점 모델(약 8MB, 대부분 wasm·모델)을 페이지를 열자마자 뒤에서 받기 시작한다 — 손님이 이름·번호를 넣고 사진을 찍는 동안 받아진다(DEC 11 사장님).
  // 가짜 얼굴 시험(fakeface)은 모델을 안 쓰니 받지 않는다. 실패해도 맞출 때 다시 시도한다.
  if (!(DEV && q.get("fakeface") === "1")) setTimeout(() => align.loadLandmarker().catch(() => {}), 0)
  state.store = await openStore({ forceMemory: DEV && q.get("idb") === "fail" })
  if (state.store.stale || state.store.leftover) banner(leftoverText())
  else if (state.store.unchecked && state.store.unmarked) banner(TXT.uncheckedNoMark)
  else if (state.store.fellBack) banner(TXT.memory)
  refreshRetry()
  $("retry-clear").onclick = onRetryClear
  $("banner").onclick = () => banner("")
  try { await exclusive(restorePhotos) } catch { /* 깨진 기록은 건너뜀 */ }

  $("signup-form").addEventListener("submit", onSignup)
  $("f-phone").addEventListener("input", onPhoneInput)            // 먼저 맞춘 뒤 단추 상태를 본다
  for (const id of ["f-name", "f-initial", "f-phone", "f-consent"]) $(id).addEventListener("input", refreshSignupButton)
  $("f-consent").addEventListener("change", refreshSignupButton)
  $("btn-shutter").onclick = onShutter
  $("btn-flip").onclick = onFlip
  $("btn-timer").onclick = () => { state.timer = !state.timer; updateCamUi() }
  $("btn-torch").onclick = onTorch
  $("btn-next").onclick = goAlign
  $("btn-back-cam").onclick = goCamera
  $("btn-compare").onclick = goCompare
  $("btn-retake").onclick = onRetake
  $("btn-reset").onclick = () => adjustCurrent((a) => { a.k = 1; a.dx = 0; a.dy = 0 })
  $("btn-zoom-in").onclick = () => adjustCurrent((a) => { a.k *= 1.1 })
  $("btn-zoom-out").onclick = () => adjustCurrent((a) => { a.k /= 1.1 })
  $("btn-back-align").onclick = onBackFromCompare
  $("saved-yes").onclick = () => answerSaved(true)
  $("saved-no").onclick = () => answerSaved(false)
  $("tab-left").onclick = () => { state.side = 0; syncPick() }
  $("tab-right").onclick = () => { state.side = 1; syncPick() }
  $("btn-swap").onclick = () => applyPair([state.pair[1], state.pair[0]])
  $("pick-a").addEventListener("change", (e) => { const r = e.target; if (r instanceof HTMLInputElement && r.name === "pick") choosePair(state.side, Number(r.value)) })
  $("fallback-close").onclick = () => hideFallback()
  document.addEventListener("keydown", (e) => {
    if ($("fallback").hidden) return
    if (e.key === "Escape") { e.preventDefault(); hideFallback() }
    else if (e.key === "Tab") { e.preventDefault(); $("fallback-close").focus() }   // 시트 안에서 눌릴 것은 닫기 단추 하나뿐
  })
  $("btn-save").onclick = () => doSave("all")
  $("btn-save-pair").onclick = () => doSave("pair")
  $("btn-done").onclick = onDone
  $("btn-restart").onclick = goCamera
  for (const r of document.querySelectorAll('input[name="slider"]')) {
    r.addEventListener("change", async () => { state.sliderChoice = r.value; await mountSlider() })
  }
  setupGestures()
  setInterval(() => { if (sweepsInLine === 0) sweep() }, CONFIG.SWEEP_CHECK_MS)   // 줄에 이미 만료 검사가 있으면 새로 넣지 않는다(줄이 막혀도 쌓이지 않게)

  if (signup.alreadyOk()) await goCamera()
  else show("signup")
}

init()
