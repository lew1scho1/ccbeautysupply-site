// 밖으로 나가는 요청 감시·차단 — 가장 먼저 불러온다(index.html 에서 첫 번째 module).
//
// 이유(2026-12-09): vendor/mediapipe 번들에 https://odml.pa.googleapis.com/v1/log 로 사용 통계를 보내는 코드가 있다.
// 파일은 바꾸지 않으니(sha256 고정) 두 겹으로 막는다: ① index.html 의 CSP connect-src ② 이 파일의 네트워크 함수 감싸기.
// 허용 = 같은 출처 + CONFIG.ENTRY_ORIGINS. blob:/data: 는 폰 안 주소라 허용.
// 시험용으로 window.__egress 에 막은 것·허용한 것을 센다(주소만, 본문은 절대 안 담는다).

import { CONFIG } from "./config.js"

const allowed = new Set([location.origin, ...CONFIG.ENTRY_ORIGINS])
export const egressLog = { blocked: [], allowed: [] }
window.__egress = egressLog

function originOf(url) {
  try {
    const u = new URL(String(url), location.href)
    if (u.protocol === "blob:" || u.protocol === "data:") return "local"
    return u.origin
  } catch { return null }
}
function check(url, kind) {
  const o = originOf(url)
  const ok = o === "local" || (o !== null && allowed.has(o))
  const entry = `${kind} ${o === "local" ? String(url).slice(0, 5) : o}`
  if (ok) egressLog.allowed.push(entry); else egressLog.blocked.push(entry)
  return ok
}

const realFetch = window.fetch?.bind(window)
if (realFetch) {
  window.fetch = (input, init) => {
    const url = typeof input === "string" || input instanceof URL ? input : input?.url
    if (!check(url, "fetch")) return Promise.reject(new TypeError("Blocked by egress guard"))
    return realFetch(input, init)
  }
}

const realOpen = XMLHttpRequest.prototype.open
XMLHttpRequest.prototype.open = function (method, url, ...rest) {
  if (!check(url, "xhr")) throw new DOMException("Blocked by egress guard", "NetworkError")
  return realOpen.call(this, method, url, ...rest)
}

if (navigator.sendBeacon) {
  const realBeacon = navigator.sendBeacon.bind(navigator)
  navigator.sendBeacon = (url, data) => (check(url, "beacon") ? realBeacon(url, data) : false)
}

for (const name of ["WebSocket", "EventSource"]) {
  const Real = window[name]
  if (!Real) continue
  window[name] = function (url, ...rest) {
    if (!check(url, name)) throw new DOMException("Blocked by egress guard", "SecurityError")
    return new Real(url, ...rest)
  }
  window[name].prototype = Real.prototype
}
