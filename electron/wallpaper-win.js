// Keep desktop pieces at the bottom of the Windows z-order without starting
// a separate PowerShell process and compiling C# for every new window.
const koffi = require('koffi');
const user32 = koffi.load('user32.dll');
const setWindowPos = user32.func(
  'int __stdcall SetWindowPos(void *, intptr_t, int, int, int, int, unsigned int)'
);
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 1,
  SWP_NOMOVE = 2,
  SWP_NOACTIVATE = 16;

function bottom(window) {
  const handle = koffi.decode(window.getNativeWindowHandle(), 'void *');
  setWindowPos(handle, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
}

module.exports = { bottom };
