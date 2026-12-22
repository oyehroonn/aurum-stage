// macOS: keep AURUM's windows exactly where they are when you click the wallpaper ("reveal desktop"),
// use Mission Control / Exposé or swipe between Spaces. Electron has no API for this, so we set the
// NSWindow collectionBehavior directly through the Objective-C runtime (koffi FFI). Any failure → no-op.
let api = null,
  tried = false;
function load() {
  if (tried) return api;
  tried = true;
  if (process.platform !== 'darwin') return null;
  try {
    const koffi = require('koffi');
    const objc = koffi.load('/usr/lib/libobjc.A.dylib');
    const sel = objc.func('void *sel_registerName(const char *)');
    const msgPtr = objc.func('objc_msgSend', 'void *', ['void *', 'void *']);
    const msgU64 = objc.func('objc_msgSend', 'uint64', ['void *', 'void *']);
    const msgSetU64 = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'uint64']);
    api = {
      koffi,
      sel,
      msgPtr,
      msgU64,
      msgSetU64,
      S: { window: sel('window'), get: sel('collectionBehavior'), set: sel('setCollectionBehavior:') },
    };
  } catch (e) {
    api = null;
  }
  return api;
}
const B = {
  canJoinAllSpaces: 1 << 0,
  moveToActiveSpace: 1 << 1,
  managed: 1 << 2,
  transient: 1 << 3,
  stationary: 1 << 4,
  participatesInCycle: 1 << 5,
  ignoresCycle: 1 << 6,
  fullScreenAuxiliary: 1 << 8,
};

// stationary: unaffected by Exposé / "click wallpaper to reveal desktop"; stays on every Space; never in ⌘` cycling
function pin(win) {
  const A = load();
  if (!A || !win || win.isDestroyed()) return false;
  try {
    const buf = win.getNativeWindowHandle();
    const view = A.koffi.decode(buf, 'void *');
    if (!view) return false;
    const nsw = A.msgPtr(view, A.S.window);
    if (!nsw) return false;
    let b = Number(A.msgU64(nsw, A.S.get));
    b =
      (b | B.stationary | B.canJoinAllSpaces | B.ignoresCycle | B.fullScreenAuxiliary) &
      ~B.managed &
      ~B.moveToActiveSpace &
      ~B.transient &
      ~B.participatesInCycle;
    A.msgSetU64(nsw, A.S.set, b);
    return true;
  } catch (e) {
    return false;
  }
}
module.exports = { pin, available: () => !!load() };
