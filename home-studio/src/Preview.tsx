import { useEffect, useState } from 'react'
import * as T from 'three'
import { makePiece } from './pieces'
import { clean } from './house'
import type { Product } from './design'
const cache = new Map<string, string>()
let renderer: T.WebGLRenderer | undefined
function photo(item: Product) {
  if (!renderer) {
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(272, 170)
  }
  const scene = new T.Scene()
  const subject = makePiece({ ...item, angle: 0, room: '', x: 0, z: 0 }, 0)
  const bounds = new T.Box3().setFromObject(subject),
    center = bounds.getCenter(new T.Vector3())
  subject.position.sub(center)
  scene.add(subject)
  const sun = new T.DirectionalLight(0xfff6eb, 2)
  sun.position.set(-2, 5, 4)
  scene.add(sun, new T.HemisphereLight(0xf6fcff, 0xd4d0cf, 1.75))
  const cam = new T.OrthographicCamera(-1.6, 1.6, 1, -1, 0.01, 90)
  cam.position.set(8, 6, 13)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  const box = new T.Box3().setFromObject(subject).applyMatrix4(cam.matrixWorldInverse)
  const size = box.getSize(new T.Vector3())
  cam.zoom = Math.min(2.9 / size.x, 1.76 / size.y)
  cam.updateProjectionMatrix()
  renderer.render(scene, cam)
  const url = renderer.domElement.toDataURL('image/png')
  clean(scene)
  return url
}
export function Preview({ item }: { item: Product }) {
  const [url, show] = useState(cache.get(item.sku))
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const src = cache.get(item.sku) || photo(item)
        cache.set(item.sku, src)
        show(src)
      } catch {
        show(undefined)
      }
    })
    return () => cancelAnimationFrame(id)
  }, [item.sku])
  return (
    <span style={{ background: item.color + '29' }}>
      {url ? (
        <img
          src={url}
          alt=""
          style={{
            width: '100%',
            height: 76,
            objectFit: 'contain',
            filter: 'drop-shadow(0 5px 3px #32281a22)',
          }}
        />
      ) : (
        item.name
      )}
    </span>
  )
}
