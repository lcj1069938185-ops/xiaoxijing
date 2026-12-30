import * as T from 'three'
import { WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial } from 'three-gpu-pathtracer'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
export function trace(
  source: T.Scene,
  camera: T.Camera,
  container: HTMLElement,
  progress: (n: number) => void,
  failed: () => void,
  limit: number,
) {
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
  const width = Math.min(1440, Math.max(320, container.clientWidth))
  renderer.setSize(width, Math.round((width * container.clientHeight) / container.clientWidth))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.38
  const scene = source.clone()
  const environment = new GradientEquirectTexture(256)
  environment.topColor.set('#e0f1ff')
  environment.bottomColor.set('#c1b89f')
  environment.update()
  scene.background = scene.environment = environment
  const night = scene.children.some((o) => o instanceof T.DirectionalLight && o.intensity < 0.2)
  scene.environmentIntensity = night ? 0.22 : 1.8
  scene.backgroundIntensity = night ? 0.12 : 1.2
  const mats: T.Material[] = []
  const lights: T.RectAreaLight[] = []
  scene.traverse((o) => {
    if (o instanceof T.Mesh) {
      if (o.userData.ceiling) {
        const panel = new T.RectAreaLight(
          night ? 0xffcf94 : 0xfff7ed,
          night ? 0.6 : 1.55,
          Math.min(2.6, o.scale.x * 0.62),
          Math.min(2.6, o.scale.z * 0.6),
        )
        panel.position.copy(o.position)
        panel.position.y = 2.69
        panel.rotation.x = -Math.PI / 2
        lights.push(panel)
      }
      if (o.material.isShadowMaterial || o.material.isMeshBasicMaterial || o.material.opacity < 0.16) {
        o.visible = false
        return
      }
      const m = (o.material = o.material.clone())
      mats.push(m)
      if (m.transparent) {
        m.opacity = 0.08
        m.side = T.DoubleSide
      }
      if (m.emissive?.getHex()) m.emissiveIntensity = 3
    }
  })
  scene.add(...lights)
  const pt = new WebGLPathTracer(renderer)
  const denoise = new DenoiseMaterial({ sigma: 2, kSigma: 1.5, threshold: 0.25 })
  const quad = new FullScreenQuad(denoise)
  pt.renderToCanvasCallback = (target, r) => {
    denoise.map = target.texture
    denoise.threshold = pt.samples < 18 ? 0.54 : 0.25
    quad.render(r)
  }
  let frame = 0,
    disposed = false
  function close() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(frame)
    pt.dispose()
    quad.dispose()
    denoise.dispose()
    renderer.dispose()
    renderer.domElement.remove()
    environment.dispose()
    mats.forEach((m) => m.dispose())
  }
  function sample() {
    try {
      pt.renderSample()
      progress(Math.floor(pt.samples))
      if (pt.samples < limit) frame = requestAnimationFrame(sample)
    } catch (e) {
      console.error(e)
      close()
      failed()
    }
  }
  try {
    pt.tiles.set(3, 3)
    pt.bounces = 5
    pt.filterGlossyFactor = 0.45
    pt.renderDelay = 0
    pt.minSamples = 1
    pt.fadeDuration = 0
    pt.textureSize.set(512, 512)
    pt.setScene(scene, camera.clone())
    container.append(renderer.domElement)
    sample()
  } catch (e) {
    console.error(e)
    close()
    failed()
  }
  return close
}
