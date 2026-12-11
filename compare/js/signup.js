// 가입 요청. 서버 계약은 PHOTO_COMPARE_PLAN.md 2절·4절:
//   POST JSON {"first_name","last_initial":"K","phone":"XXX-XXX-XXXX","consent":true,"consent_version":"v1","hp":""}
//   → {"status":"ok"} | {"status":"error","field":"phone|first_name|last_initial|consent","message":"..."} | {"status":"unavailable"}
//   last_initial 은 DEC 10 사장님 요청으로 더했다. 서버(compare_common.with_last_initial)는 이름 뒤에 붙여 한 칸으로 저장한다(`Jane K`, DEC 11).
// SUBMIT_URL 이 비어 있으면 보내지 않는다. 그때 mock 응답은 **로컬 개발 호스트에서만** 준다(pure.signupMode):
//   localhost 등 + ?mock=ok|error|unavailable, 또는 ?dev=1(→ ok). 그 밖에서는 unavailable — 배포 때 주소를 빠뜨려도 가입 없이 열리지 않는다.
// 세 가지 응답 규칙(정상·이미 회원·재전송·숨은 칸은 전부 같은 ok)은 서버 몫이고, 화면은 ok 하나만 안다.
import { CONFIG } from "./config.js"
import { interpretSubmit, signupMode } from "./pure.js"

const FLAG = "pc-signup-ok"

export const alreadyOk = () => { try { return sessionStorage.getItem(FLAG) === "1" } catch { return false } }
export const markOk = () => { try { sessionStorage.setItem(FLAG, "1") } catch { /* 저장 불가면 이번 탭만 */ } }

export function mode() {
  return signupMode({ submitUrl: CONFIG.SUBMIT_URL, hostname: location.hostname, search: location.search })
}

// 반환: { kind: 'ok' } | { kind: 'error', field, message } | { kind: 'unavailable' }
export async function submit({ first_name, last_initial, phone, consent, hp }) {
  const body = { first_name, last_initial, phone, consent: consent === true, consent_version: CONFIG.CONSENT_VERSION, hp: hp || "" }

  const m = mode()
  if (m === "unavailable") return { kind: "unavailable" }       // 주소 없음 + 로컬 시험도 아님 → 가입 불가(카메라 안 열림)
  if (m.startsWith("mock:")) {
    await new Promise((r) => setTimeout(r, 250))
    if (m === "mock:error") return interpretSubmit({ status: "error", field: "phone", message: "That number doesn't look right. Please check it." })
    if (m === "mock:unavailable") return interpretSubmit({ status: "unavailable" })
    return { kind: "ok" }
  }

  // /compare/stat 같은 통계는 이 단계에서 보내지 않는다(서버가 생기면 여기에 한 줄 — 사진 정보는 절대 넣지 않는다).
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), CONFIG.SUBMIT_TIMEOUT_MS)
  try {
    const r = await fetch(CONFIG.SUBMIT_URL, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      signal: ctl.signal, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
    })
    let j = null
    try { j = await r.json() } catch { /* JSON 아님 → unavailable */ }
    return interpretSubmit(j)
  } catch {
    return { kind: "unavailable" }
  } finally {
    clearTimeout(t)
  }
}
