import { handMetrics } from './hand-pose.js'
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision'
import { pages, mirror, download } from './asset-download.js'
import { model, runtime } from './gesture-assets.js'

let recognizer
const report = (stage, percent) => self.postMessage({ stage, percent })

async function loadModel(base) {
  const root = new URL(base)
  if (root.origin !== self.location.origin) throw Error('Unexpected asset origin')
  // This version of the runtime needs WebAssembly SIMD (v128 parameter).
  if (!WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,1,123,0))) {
    self.postMessage({ error: 'compatibility' })
    return false
  }
  const files = await FilesetResolver.forVisionTasks(root.href.replace(/\/$/, ''), true)
  const modelURL = new URL(model.name, root).href
  const read = self.fetch.bind(self)
  // Only the two pinned downloads below may use the mirror. MediaPipe's
  // own fetches stay confined to packaged assets, excluding usage metrics.
  const allowed = new Set([modelURL, files.wasmBinaryPath])
  let wasm
  self.fetch = async (input, options) => {
    const request = new Request(input, options)
    if (request.method !== 'GET' || !allowed.has(request.url)) {
      throw new TypeError('Offline recognition only')
    }
    if (wasm && request.url === files.wasmBinaryPath) {
      return new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })
    }
    return read(request, { redirect: 'error', credentials: 'omit' })
  }

  let source = { modelAssetPath: modelURL }
  if (root.protocol === 'https:' || root.protocol === 'http:') {
    const { signal } = new AbortController()
    const accelerated = root.href === pages + 'gestures/' && !!self.crypto?.subtle
    const loaded = new Map()
    let fallback = false, previous = -1, last = 0
    async function bytes(asset) {
      const progress = fraction => {
        loaded.set(asset, asset.size * fraction)
        const total = (loaded.get(model) || 0) + (loaded.get(runtime) || 0)
        const percent = Math.floor(100 * total / (model.size + runtime.size))
        // The heartbeat keeps a slow but moving download alive.
        if (percent !== previous || performance.now() - last > 1500) {
          report(fallback ? 'fallback' : 'download', percent)
          previous = percent
          last = performance.now()
        }
      }
      if (accelerated) {
        try {
          return await download(mirror + asset.file, asset, signal, true, progress, { read })
        } catch {
          fallback = true
          previous = -1
          progress(0)
        }
      }
      return download(new URL(asset.name, root).href, asset, signal, false, progress, { read, idleMs: 40000 })
    }
    report('download', 0)
    try {
      const [binary, task] = await Promise.all([bytes(runtime), bytes(model)])
      wasm = binary
      source = { modelAssetBuffer: new Uint8Array(task) }
    } catch {
      throw Error('assets')
    }
  }
  report('initialize')
  recognizer = await GestureRecognizer.createFromOptions(files, {
    baseOptions: { ...source, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6
  })
  wasm = null
  return true
}

function recognize(frame, time) {
  const result = recognizer.recognizeForVideo(frame, time)
  const points = result.landmarks[0]
  return handMetrics(result.gestures[0]?.[0], points, result.worldLandmarks?.[0], frame.width, frame.height)
}

self.onmessage = async ({ data }) => {
  const { frame, time } = data
  try {
    if (data.base) {
      if (await loadModel(data.base)) self.postMessage({ ready: true })
    } else {
      self.postMessage({ sample: recognize(frame, time), time })
    }
  } catch (error) {
    self.postMessage({ error: !data.base ? 'frame' : error.message === 'assets' ? 'assets' : 'initialize' })
  } finally {
    frame?.close()
  }
}
