// These two files are the pinned binaries in public/gestures. Only the published
// site can read a second copy, and only after verifying the complete contents.
function asset(name, size, sha) {
  const file = 'gestures/' + name.replace(/\./, '-' + sha.slice(0, 16) + '.')
  return { name, file, size, sha }
}
export const model = asset('gesture_recognizer.task', 8373440,
  '97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482')
export const runtime = asset('vision_wasm_module_internal.wasm', 14754828,
  '14066d89e6339d0a5957754adb33f95e2e8b68a1276183d77dc7125e360cf48f')
