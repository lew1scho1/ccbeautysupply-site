// 사진 보관: IndexedDB(`pc-photos` / `kv`), 안 되면 메모리. 사진은 이 브라우저 밖으로 나가지 않는다.
// 마지막 사용 시각이 RETENTION_MS(3시간) 넘었으면 다시 열 때 먼저 지운다. 정확히 3시간에 지워진다는 보장은 없다
// (탭이 백그라운드면 타이머가 멈춘다) — 그래서 열 때와 화면에 돌아올 때 확인한다.
import { CONFIG } from "./config.js"
import { isExpired } from "./pure.js"

const DB_NAME = "pc-photos"
const STORE = "kv"
const DIRTY_FLAG = "pc-idb-dirty"       // IndexedDB 를 못 지운 채 닫힌 적이 있다는 표시. 한 곳이 막혀도 다른 곳에서 읽히도록 여러 곳에 남긴다.
const FLAG_DB = "pc-flag"               // 표시 전용 작은 IndexedDB(사진 저장소와 따로 열린다)
const MARKER_KEY = "dirty"              // 못 지운 저장소 안에도 표시를 시도한다(그 저장소 clear 가 성공하면 같이 사라진다)

function flagDbOpen() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("no indexedDB"))
    let r
    try { r = indexedDB.open(FLAG_DB, 1) } catch (e) { return rej(e) }
    r.onupgradeneeded = () => { r.result.createObjectStore("f") }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
    r.onblocked = () => rej(new Error("blocked"))
  })
}
// 쓰기·삭제는 요청 success 가 아니라 트랜잭션 complete 까지 기다린다. success 뒤에 트랜잭션이 abort 되면 변경은 되돌려지므로 실패로 처리한다.
function txDone(tx) {
  const p = new Promise((res, rej) => {
    tx.oncomplete = () => res()
    tx.onabort = () => rej(tx.error || new Error("transaction aborted"))
    tx.onerror = () => rej(tx.error || new Error("transaction error"))
  })
  p.catch(() => { /* 호출쪽이 await 할 때 처리 */ })
  return p
}
async function flagDbDo(fn) {
  const db = await flagDbOpen()
  try {
    const tx = db.transaction("f", "readwrite")
    const done = txDone(tx)
    const out = await fn(tx.objectStore("f"))
    await done
    return out
  } finally { try { db.close() } catch { /* */ } }
}
// 표시 값은 "세대" 문자열이다(예전 방문이 남긴 "1"·숫자 1 도 한 세대로 읽는다). 인스턴스(= 한 페이지)는 자기가 읽었거나 쓴 세대만 지운다 —
// 다른 탭이 그 사이에 남긴 표시를, 먼저 삭제를 끝낸 이 탭이 지워서 그 탭의 미삭제 사진이 다음 방문에 되살아나는 일을 막는다(13회차 G).
// 세대 값은 표시를 쓸 때(상태가 바뀔 때) 한 곳(markDirty·시작 때 저장소를 못 연 경우)에서만 만든다.
const newGen = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
const flag = {
  // 표시를 남긴 곳의 수를 돌려준다. durable = 탭을 닫아도 남는 곳(localStorage·표시 전용 IndexedDB), session = 탭을 닫으면 사라지는 sessionStorage.
  // sessionStorage 는 같은 탭을 새로고침할 때만 도움이 된다 — durable 이 0 이면 손님이 탭을 닫은 뒤에는 아무 표시도 없는 것이다(호출쪽이 바로 알린다).
  async set(gen) {
    let durable = 0, session = 0
    try { localStorage.setItem(DIRTY_FLAG, gen); durable++ } catch { /* */ }
    try { sessionStorage.setItem(DIRTY_FLAG, gen); session++ } catch { /* */ }
    try { await flagDbDo((st) => reqP(st.put(gen, DIRTY_FLAG))); durable++ } catch { /* */ }
    return { durable, session }
  },
  // 어느 곳에든 남아 있는 세대 값들(빈 배열 = 표시 없음)
  async read() {
    const out = new Set()
    try { const v = localStorage.getItem(DIRTY_FLAG); if (v) out.add(v) } catch { /* */ }
    try { const v = sessionStorage.getItem(DIRTY_FLAG); if (v) out.add(v) } catch { /* */ }
    try { const v = await flagDbDo((st) => reqP(st.get(DIRTY_FLAG))); if (v !== undefined && v !== null && v !== "") out.add(String(v)) } catch { /* */ }
    return [...out]
  },
  // known 에 든 세대만 지운다. 표시 전용 IndexedDB 는 읽기·삭제를 한 트랜잭션으로 한다.
  async clear(known) {
    try { const v = localStorage.getItem(DIRTY_FLAG); if (v !== null && known.has(v)) localStorage.removeItem(DIRTY_FLAG) } catch { /* */ }
    try { const v = sessionStorage.getItem(DIRTY_FLAG); if (v !== null && known.has(v)) sessionStorage.removeItem(DIRTY_FLAG) } catch { /* */ }
    try {
      await flagDbDo((st) => new Promise((res, rej) => {
        const g = st.get(DIRTY_FLAG)
        g.onerror = () => rej(g.error)
        g.onsuccess = () => {
          if (g.result === undefined || !known.has(String(g.result))) return res()
          const d = st.delete(DIRTY_FLAG)
          d.onsuccess = () => res()
          d.onerror = () => rej(d.error)
        }
      }))
    } catch { /* */ }
  },
}

function reqP(r) {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
}

function openDb() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("no indexedDB"))
    let r
    try { r = indexedDB.open(DB_NAME, 1) } catch (e) { return rej(e) }
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE) }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
    r.onblocked = () => rej(new Error("blocked"))
  })
}

class IdbBackend {
  constructor(db) { this.db = db; this.kind = "idb" }
  tx(mode) { return this.db.transaction(STORE, mode).objectStore(STORE) }
  get(k) { return reqP(this.tx("readonly").get(k)) }
  // 쓰기 계열: 트랜잭션 complete 까지 기다린다(abort·error 면 던진다)
  async w(fn) {
    const tx = this.db.transaction(STORE, "readwrite")
    const done = txDone(tx)
    const r = fn(tx.objectStore(STORE))
    await done
    return r.result
  }
  set(k, v) { return this.w((st) => st.put(v, k)) }
  del(k) { return this.w((st) => st.delete(k)) }
  keys() { return reqP(this.tx("readonly").getAllKeys()) }
  async clear() { await this.w((st) => st.clear()) }
}

class MemBackend {
  constructor() { this.m = new Map(); this.kind = "memory" }
  async get(k) { return this.m.get(k) }
  async set(k, v) { this.m.set(k, v) }
  async del(k) { this.m.delete(k) }
  async keys() { return [...this.m.keys()] }
  async clear() { this.m.clear() }
}

// 만료 등으로 이전 사진이 지워졌는지(wiped), 저장 방식(mode)을 돌려준다.
//   opts.forceMemory: 개발용 시험(?dev=1&idb=fail)에서 IndexedDB 실패를 흉내낸다
//   opts.clock: 시계(기본 Date.now). 시험이 시간을 돌려 보려고 주입한다. 시각은 작업이 대기열에서 실제로 실행될 때 읽는다.
// 변경 작업(putPhoto·touch·sweepIfExpired·clearAll·downgradeToMemory)은 한 줄 대기열(serial)로 하나씩 돈다 — 한 페이지 안의 일이다(여러 탭은 아니다).
// 안쪽에서 서로 부를 때는 대기열을 다시 타지 않는 _ 함수를 쓴다(자기 뒤에 넣은 작업을 기다려 멈추는 일을 막는다).
export async function openStore(opts = {}) {
  const clock = opts.clock || Date.now
  let tail = Promise.resolve()
  // 앞 작업이 끝나야 다음이 시작한다. 반환 Promise 는 호출자에게 실패를 그대로 전하고, 줄(tail)은 실패를 삼켜 다음 작업이 돈다.
  const serial = (fn) => { const run = tail.then(fn); tail = run.catch(() => {}); return run }
  let backend, fellBack = false
  if (opts.forceMemory) { backend = new MemBackend(); fellBack = true }
  else {
    try { backend = new IdbBackend(await openDb()) } catch { backend = new MemBackend(); fellBack = true }
  }
  // 저장소를 못 열어 메모리로 시작했다 = 이전 방문의 사진이 거기 남아 있어도 지울 수도 확인할 수도 없다. 나중에 다시 열 수 있으면 그때 지운다(개발용 forceMemory 는 계속 막힌 것으로 친다).
  const canReopen = !opts.forceMemory

  // 메모리로 바꾸기 전의 IndexedDB 등 "지우지 못한" 저장소. Done·다음 열기 때 다시 지운다. 비어야 사진이 정말 지워진 것이다.
  const leftovers = []
  // 이 인스턴스가 읽었거나 쓴 표시 세대. 이것만 지운다(flag 위 주석).
  const known = new Set()
  let myGen = null
  const setFlag = () => { if (!myGen) myGen = newGen(); known.add(myGen); return flag.set(myGen) }
  const knownDirty = async () => (await flag.read()).some((v) => known.has(v))

  const api = {
    mode: backend.kind,
    fellBack,
    wiped: false,
    get leftover() { return leftovers.length > 0 },     // true 면 지우지 못한 사진이 이 브라우저에 남아 있을 수 있다
    unchecked: fellBack,                                // true 면 저장소를 열지 못해 이전 방문의 사진이 남아 있는지 확인·삭제하지 못했다
    unmarked: false,                                    // true 면 미삭제 표시를 어디에도 못 남겼다(다음 열기 때 사진이 되살아날 수 있음)
    stale: false,                                       // true 면 이전 사진을 지우지 못해, 그 저장소는 읽지 않고 새 사진은 메모리로만 보관한다

    async lastUsed() {
      try { return (await backend.get("meta"))?.lastUsed ?? null } catch { return null }
    },
    // 이용 시각을 지금(실행되는 순간)으로 쓴다. 실패해도 던지지 않고 false — 화면 전환의 기다리지 않는 호출이 미처리 거절을 만들지 않게.
    touch() { return serial(_touch) },
    // 만료됐으면 지운다. 돌려주는 값: "none"(만료 아님) | "wiped"(지웠다) | "failed"(지우지 못했다 — 그 저장소는 격리하고 복원하지 않는다).
    sweepIfExpired() { return serial(_sweepIfExpired) },
    // 한 장 저장. 시각을 먼저 쓰고(사진이 있으면 시각도 항상 있다) 사진을 쓴다. 실패하면 던진다(호출쪽이 메모리 보관으로 바꾸고 안내한다).
    putPhoto(slot, rec) { return serial(() => _putPhoto(slot, rec)) },
    async getPhotos() {
      const out = []
      let keys
      try { keys = (await backend.keys()).filter((k) => String(k).startsWith("photo:")).sort() } catch { return out }
      for (const k of keys) {
        try { const v = await backend.get(k); if (v) out.push({ slot: Number(String(k).slice(6)), ...v }) } catch { /* 건너뜀 */ }
      }
      return out
    },
    async deletePhoto(slot) { try { await backend.del(`photo:${slot}`) } catch { /* */ } },
    // 현재 저장소와 지우지 못했던 저장소를 모두 지운다(본문은 아래 _clearAll). 전부 지워졌으면 true.
    clearAll() { return serial(_clearAll) },
    // 지우지 못한 저장소만 다시 지운다(화면의 사진은 그대로). 다 지워졌으면 true.
    async clearLeftovers() {
      const targets = leftovers.splice(0)
      const reopened = await reopenTarget()
      if (reopened) targets.push(reopened)
      for (const b of targets) { try { await b.clear(); if (b === reopened) api.unchecked = false } catch { leftovers.push(b) } }
      if (leftovers.length || api.unchecked) return false
      await flag.clear(known); api.stale = false; api.unmarked = false
      return true
    },
    // 못 지운 저장소가 있다는 표시를 쓸 수 있는 곳 모두에 남긴다(localStorage·sessionStorage·표시 전용 IndexedDB·그 저장소 안).
    // 한 곳도 못 남기면 unmarked=true — 다음 열기 때 되살아날 수 있으니 화면이 손님에게 바로 알려야 한다.
    async markDirty() {
      const r = await setFlag()
      let durable = r.durable                                  // sessionStorage 는 세지 않는다(탭을 닫으면 사라짐)
      for (const b of leftovers) { try { await b.set(MARKER_KEY, 1); durable++ } catch { /* */ } }
      api.unmarked = durable === 0
    },
    // 지우지 못한 저장소가 현재 저장소면 메모리로 바꾼다(읽지도 쓰지도 않는다).
    quarantine() {
      backend = new MemBackend()
      api.mode = "memory"; api.fellBack = true; api.stale = true
    },
    // 보관 방식을 메모리로 바꾸되 이미 가진 사진은 옮긴다(IndexedDB 쓰기가 도중에 실패했을 때; 본문은 아래 _downgradeToMemory).
    downgradeToMemory(currentPhotos) { return serial(() => _downgradeToMemory(currentPhotos)) },
  }

  // ── 대기열 안쪽 함수들. 대기열을 다시 타지 않는다(서로 불러도 멈추지 않는다). 시각은 여기서, 실행되는 순간 clock() 으로 잡는다.
  async function _touch() {
    try { await backend.set("meta", { lastUsed: clock() }); return true } catch { return false }   // 보관 실패는 호출쪽(화면)이 알려 준다
  }
  async function _putPhoto(slot, rec) {
    if (!(await _touch())) throw new Error("touch failed")           // 시각을 못 쓰면 사진도 쓰지 않고 던진다(호출쪽이 메모리 보관으로 바꾼다)
    await backend.set(`photo:${slot}`, rec)
  }
  async function _sweepIfExpired() {
    let keys
    // 목록을 못 읽으면 만료인지 알 수 없다 → 실패로 치고 그 저장소는 격리한다(그냥 두면 곧바로 복원이 성공해 만료된 사진이 되살아날 수 있다).
    try { keys = await backend.keys() } catch {
      if (backend.kind !== "idb") return "none"
      leftovers.push(backend)
      api.quarantine()
      await api.markDirty()
      return "failed"
    }
    if (!keys.some((k) => String(k).startsWith("photo:"))) return "none"
    const last = await api.lastUsed()
    if (last === null || isExpired(last, clock(), CONFIG.RETENTION_MS)) return (await _clearAll()) ? "wiped" : "failed"
    return "none"
  }
  // 미삭제 표시는 IndexedDB 를 실제로 지운 뒤에만 내린다(저장소를 못 열어 메모리만 지운 경우엔 그대로 둔다 — 다음 열기 때 다시 지운다).
  // 하나라도 지우지 못하면 기억해 두고 false(성공으로 치지 않는다). 지우지 못한 저장소가 현재 저장소였다면 격리한다: 메모리로 바꾸고, 그 저장소는 다시 읽거나 쓰지 않는다.
  async function _clearAll() {
    const targets = [backend, ...leftovers.splice(0)]
    const reopened = await reopenTarget()
    if (reopened) targets.push(reopened)
    let idbCleared = false
    for (const b of targets) {
      try { await b.clear(); if (b.kind === "idb") idbCleared = true; if (b === reopened) api.unchecked = false } catch { if (b.kind === "idb") leftovers.push(b) }
    }
    if (leftovers.includes(backend)) api.quarantine()
    if (leftovers.length) await api.markDirty()
    else if (idbCleared && !api.unchecked) { await flag.clear(known); api.stale = false; api.unmarked = false }
    return leftovers.length === 0 && !api.unchecked && !(await knownDirty())
  }
  // 새 메모리 저장소에 시각을 먼저 쓰고 사진을 옮긴 뒤 backend 를 바꾼다(공개 전에 사진·시각이 짝으로 준비된다).
  // 옮긴 뒤 옛 IndexedDB 는 지운다 — 안 그러면 앞서 저장된 사진이 남아, Done 이 메모리만 지우고 다시 열면 3시간 안에 되살아난다.
  async function _downgradeToMemory(currentPhotos) {
    const mem = new MemBackend()
    await mem.set("meta", { lastUsed: clock() })
    for (const p of currentPhotos) { const { slot, ...rest } = p; await mem.set(`photo:${slot}`, rest) }
    const old = backend
    backend = mem
    api.mode = "memory"
    api.fellBack = true
    if (old.kind === "idb") {
      try { await old.clear() } catch {
        leftovers.push(old)
        await api.markDirty()
      }
    }
  }

  // 저장소가 다시 열리면 그 안(이전 방문의 사진)을 지울 대상으로 돌려준다. 열 수 없으면 null.
  async function reopenTarget() {
    if (!api.unchecked || !canReopen) return null
    try { return new IdbBackend(await openDb()) } catch { return null }
  }

  // 저장소를 못 열고 시작했다면 이전 방문의 사진이 남아 있을 수 있다 → 지속 표시를 남겨 다음에 열릴 때 지운다.
  // 지속 표시를 하나도 못 썼으면(sessionStorage 에만 남음 포함) 시작하자마자 알린다 — Done 까지 미루지 않는다.
  if (fellBack) { const r = await setFlag(); if (r.durable === 0) api.unmarked = true }

  // 지난번에 못 지우고 닫았다면(표시가 남아 있음) 사진이 되살아나기 전에 먼저 지운다. 표시는 여러 곳에 남겼으니 어느 한 곳에서라도 보이면 된다.
  // 또 못 지우면 그 저장소는 읽지도 않는다(사진을 화면에 되살리지 않음). 새 사진은 메모리로만 보관하고, 재삭제는 다음 열기·Done·「다시 지우기」에서 또 시도한다.
  if (backend.kind === "idb") {
    const found = await flag.read()
    for (const v of found) known.add(v)
    let dirty = found.length > 0
    if (!dirty) { try { dirty = (await backend.get(MARKER_KEY)) === 1 } catch { /* */ } }
    if (dirty) {
      try { await backend.clear(); await flag.clear(known) } catch {
        leftovers.push(backend)
        api.quarantine()
        await api.markDirty()
      }
    }
  }
  const swept = await api.sweepIfExpired()
  api.wiped = swept === "wiped"
  return api
}
