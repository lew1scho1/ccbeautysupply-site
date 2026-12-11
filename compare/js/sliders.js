// 비교 슬라이더 둘: img-comparison-slider(MIT), two-up-element(Apache-2.0). 필요한 쪽만 늦게 불러온다.
// 둘 다 같은 크기(3:4 틀)의 이미지 두 장을 받는다. 이미지는 blob: 주소 — 서버로 가지 않는다.
let loadedImg = null
let loadedTwoUp = null

const BASE = new URL("../vendor/", import.meta.url).href

function loadImgSlider() {
  return (loadedImg ||= import(BASE + "img-comparison-slider/index.js"))
}

function loadTwoUp() {
  return (loadedTwoUp ||= new Promise((res, rej) => {
    if (customElements.get("two-up")) return res()
    const s = document.createElement("script")
    s.src = BASE + "two-up/two-up-min.js"
    s.onload = () => res()
    s.onerror = () => rej(new Error("two-up load failed"))
    document.head.appendChild(s)
  }))
}

function img(url, slot, alt) {
  const i = document.createElement("img")
  i.src = url
  i.alt = alt
  i.draggable = false
  if (slot) i.slot = slot
  return i
}

// host 안을 비우고 슬라이더를 새로 놓는다. choice: 'img-comparison-slider' | 'two-up'
// aborted(): 구성 요소를 불러오는 사이 호출한 쪽의 취소 표시가 바뀌었는지 — 그렇다면 늦게 끝난 이 호출은 host 에 아무것도 놓지 않는다.
export async function mount(host, choice, urlA, urlB, labelA, labelB, aborted = () => false) {
  host.replaceChildren()
  if (choice === "two-up") {
    await loadTwoUp()
    if (aborted()) return
    const el = document.createElement("two-up")
    el.append(img(urlA, null, labelA), img(urlB, null, labelB))
    host.replaceChildren(el)
  } else {
    await loadImgSlider()
    if (aborted()) return
    const el = document.createElement("img-comparison-slider")
    const h = document.createElement("div")
    h.slot = "handle"
    h.className = "bar-handle"
    el.append(img(urlA, "first", labelA), img(urlB, "second", labelB), h)
    host.replaceChildren(el)
  }
}
