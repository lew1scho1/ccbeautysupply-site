// 저장: 폰 공유 시트(Web Share API). 사용자 동작(탭) 안에서 부르려면 파일을 미리 만들어 둬야 한다 —
// 버튼을 누른 뒤에 JPEG 를 만들면 일부 브라우저가 「사용자 동작이 아님」으로 거부한다.
// 공유 시트가 떴다고 저장이 끝났다고 말하지 않는다. 취소와 오류를 구분하고, 끝난 뒤는 「Check your Photos app」만 안내한다.
import { CONFIG } from "./config.js"
import { pairFileName, splitFileName, shareOutcome } from "./pure.js"

const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, "image/jpeg", CONFIG.JPEG_QUALITY))

// 틀 크기 캔버스(맞춘 사진) 하나 → 파일
export async function canvasToFile(canvas, name) {
  const blob = await toBlob(canvas)
  if (!blob) throw new Error("encode failed")
  return new File([blob], name, { type: "image/jpeg" })
}

// 비교 중인 두 장을 좌우로 붙인 사진. 칸 번호 배지는 어느 사진이 어느 쪽인지 알려 주려고 넣었다(계획서에 없는 추가).
export async function pairImage(canvasA, canvasB, numA, numB) {
  const w = canvasA.width, h = canvasA.height, gap = Math.round(w * 0.01)
  const c = document.createElement("canvas")
  c.width = w * 2 + gap
  c.height = h
  const g = c.getContext("2d")
  g.fillStyle = "#fff"
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(canvasA, 0, 0)
  g.drawImage(canvasB, w + gap, 0)
  const r = Math.round(w * 0.045)
  g.font = `bold ${Math.round(r * 1.2)}px sans-serif`
  g.textAlign = "center"
  g.textBaseline = "middle"
  for (const [x, n] of [[r * 1.6, numA], [w + gap + r * 1.6, numB]]) {
    g.fillStyle = "rgba(0,0,0,.65)"
    g.beginPath(); g.arc(x, r * 1.6, r, 0, Math.PI * 2); g.fill()
    g.fillStyle = "#fff"
    g.fillText(String(n), x, r * 1.6 + 1)
  }
  return new File([await toBlob(c)], pairFileName(numA, numB), { type: "image/jpeg" })
}

// 반반 사진: 왼쪽 반은 A, 오른쪽 반은 B, 가운데 흰 줄 — 화면의 비교 슬라이더를 가운데에 둔 모습(DEC 11 사장님 「반반씩 딱 가운데로」).
export async function splitImage(canvasA, canvasB, numA, numB) {
  const w = canvasA.width, h = canvasA.height, half = Math.round(w / 2)
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const g = c.getContext("2d")
  g.drawImage(canvasA, 0, 0, half, h, 0, 0, half, h)
  g.drawImage(canvasB, half, 0, w - half, h, half, 0, w - half, h)
  const lw = Math.max(2, Math.round(w * 0.004))
  g.fillStyle = "#fff"
  g.fillRect(half - lw / 2, 0, lw, h)
  const r = Math.round(w * 0.045)
  g.font = `bold ${Math.round(r * 1.2)}px sans-serif`
  g.textAlign = "center"
  g.textBaseline = "middle"
  for (const [x, n] of [[r * 1.6, numA], [w - r * 1.6, numB]]) {
    g.fillStyle = "rgba(0,0,0,.65)"
    g.beginPath(); g.arc(x, r * 1.6, r, 0, Math.PI * 2); g.fill()
    g.fillStyle = "#fff"
    g.fillText(String(n), x, r * 1.6 + 1)
  }
  return new File([await toBlob(c)], splitFileName(numA, numB), { type: "image/jpeg" })
}

export function shareSupported(files) {
  try {
    return !!(navigator.share && navigator.canShare && files.length && navigator.canShare({ files }))
  } catch { return false }
}

// 반환: 'shared'(시트가 정상 종료) | 'canceled' | 'error' | 'unsupported'
export async function save(files) {
  if (!shareSupported(files)) return "unsupported"
  try {
    await navigator.share({ files })
    return shareOutcome(null)
  } catch (e) {
    return shareOutcome(e)
  }
}
