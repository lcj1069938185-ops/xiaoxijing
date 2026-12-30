import { useRef, useState, useLayoutEffect, useEffect } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildHouse, clean } from './house'
import { type Layout, type Device, type Mode, center, position, X, Z } from './plan'
import {
  Plus,
  Minus,
  Scan,
  RotateCw,
  Footprints,
  Box,
  Navigation,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers3,
  Check,
  Download,
} from 'lucide-react'
import { symbols, label } from './devices'
import { type Side } from './geometry'
import { extent as footprint } from './design'
type Props = {
  mode: Mode
  sceneName: string | null
  layout: Layout
  devices: Device[]
  room: string
  selected: string
  onSelect: (d: Device) => void
  choose: (v: string) => void
  edit?: { index: number; select: (i: number) => void; move: (i: number, x: number, z: number) => void }
  startInside?: boolean
  onWalk?: (v: boolean) => void
  lighting?: string
  drafting?: boolean
  side?: Side
  resize?: (v: Partial<{ x: number; z: number; w: number; d: number }>) => void
}
const featured = [
  'light.living',
  'light.dining',
  'fan.study',
  'light.master',
  'switch.guest_ac',
  'camera.entry',
  'light.north',
  'switch.dryer',
  'light.ensuite',
  'light.kitchen',
]
type Command = (c: string) => void
export function Viewer(props: Props) {
  const { mode, layout, room, devices, selected, choose, onSelect } = props
  const canvas = useRef<HTMLDivElement>(null),
    labels = useRef<HTMLDivElement>(null),
    control = useRef<Command>(() => {})
  const [layer, setLayer] = useState('auto'),
    [menu, toggle] = useState(false),
    [walk, enter] = useState(!!props.startInside),
    [failed, fail] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [exporting, setExporting] = useState(false)
  const [samples, progress] = useState(-1)
  const rayBox = useRef<HTMLDivElement>(null)
  const startRay = useRef<() => void>(() => {})
  const stopRay = useRef<() => void>(() => {})
  async function exportHome() {
    if (exporting) return
    setExporting(true)
    toggle(false)
    const model = new T.Group()
    try {
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
      const house = buildHouse(model, layout, 2)
      house.show(devices, '')
      model.name = layout.custom?.name || '光谷之家'
      for (const floor of house.floorMeshes) floor.name = floor.userData.room
      for (const d of devices) {
        const [x, z] = position(d, layout)
        const anchor = new T.Object3D()
        anchor.position.set(x, d.kind === 'light' ? 2.65 : 1, z)
        anchor.name = d.id
        anchor.userData = { entity_id: d.id, room: d.room, name: d.name, value: d.value, unit: d.unit }
        model.add(anchor)
      }
      const bin = (await new GLTFExporter().parseAsync(model, { binary: true })) as ArrayBuffer
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([bin], { type: 'model/gltf-binary' }))
      a.download = model.name + '.glb'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      house.map.dispose()
    } catch {
      window.alert('导出失败，请检查浏览器可用内存。')
    } finally {
      clean(model)
      setExporting(false)
    }
  }
  const ref = useRef(props)
  ref.current = props
  const rooms = layout.rooms.filter((r) => layout.custom || !['玄关', '电梯', '设备平台'].includes(r.name))
  const actual =
    layer === 'auto'
      ? props.edit
        ? mode === 0 && props.drafting
          ? 'rooms'
          : 'none'
        : mode === 0 && !layout.design
          ? 'rooms'
          : 'devices'
      : layer
  let pins = devices.filter(
    (d) =>
      d.id === selected ||
      (actual === 'devices' &&
        (room
          ? d.room === room
          : !!layout.custom ||
            featured.includes(d.id) ||
            !!(d.value && ['gas', 'leak', 'smoke'].includes(d.kind)))),
  )
  const update = useRef<() => void>(() => {})
  const outline = useRef<HTMLDivElement>(null)
  const px = useRef(1)
  const grip = useRef<{ x: number; y: number; s: Side } | undefined>(undefined)
  const current = layout.rooms.find((r) => r.name === room)
  const [dragSize, setDragSize] = useState<{ w: number; d: number; x: number; z: number }>()
  function dragSide(e: React.PointerEvent<HTMLButtonElement>) {
    const hand = grip.current
    if (!hand || !current) return
    const dx = Math.round(((e.clientX - hand.x) / px.current) * 20) / 20,
      dz = Math.round(((e.clientY - hand.y) / px.current) * 20) / 20
    const { x, z, w, d } = current
    const v = { x, z, w, d }
    if (hand.s === '北') {
      v.d = d - dz
      v.z = z + dz
    }
    if (hand.s === '南') v.d = d + dz
    if (hand.s === '西') {
      v.w = w - dx
      v.x = x + dx
    }
    if (hand.s === '东') v.w = w + dx
    if (e.type === 'pointerup') {
      grip.current = undefined
      setDragSize(undefined)
      if (dx || dz) props.resize?.(v)
    } else if (v.w > 0.2 && v.d > 0.2) setDragSize(v)
  }
  const gpu = useRef<T.WebGLRenderer | null>(null)
  const previousView = useRef<
    | { key: string; position: T.Vector3; target: T.Vector3; zoom: number; yaw: number; pitch: number }
    | undefined
  >(undefined)
  useLayoutEffect(() => {
    try {
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
      const restore = () => {
        renderer.shadowMap.needsUpdate = true
        update.current()
      }
      renderer.domElement.addEventListener('webglcontextrestored', restore)
      gpu.current = renderer
      canvas.current!.append(renderer.domElement)
      return () => {
        renderer.domElement.removeEventListener('webglcontextrestored', restore)
        renderer.dispose()
        renderer.domElement.remove()
        gpu.current = null
      }
    } catch {
      fail(true)
    }
  }, [])
  useEffect(() => {
    enter(!!props.startInside && mode === 2)
  }, [mode, props.startInside])
  useLayoutEffect(() => {
    const el = canvas.current!
    const renderer = gpu.current
    if (!renderer) {
      fail(true)
      return
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio * 1.45, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    const scene = new T.Scene(),
      root = new T.Group()
    scene.add(root)
    const full = mode === 2,
      flat = mode === 0,
      first = full && walk
    const house = buildHouse(root, layout, mode, first)
    const pieces = root.children.filter((o) => typeof o.userData.piece === 'number')
    let selection: T.BoxHelper | undefined
    const cam = full
      ? new T.PerspectiveCamera(first ? 72 : 40, 1, 0.025, 400)
      : new T.OrthographicCamera(-10, 10, 10, -10, 0.01, 400)
    const controls = new OrbitControls(cam, renderer.domElement)
    controls.enableDamping = false
    controls.screenSpacePanning = true
    controls.minZoom = 0.45
    controls.maxZoom = 6
    controls.minDistance = 1.35
    controls.maxDistance = 90
    controls.enabled = !first
    controls.enableRotate = !flat
    controls.maxPolarAngle = full ? Math.PI * 0.485 : 1.27
    controls.minPolarAngle = full ? 0.04 : 0.02
    if (flat) {
      controls.mouseButtons.LEFT = T.MOUSE.PAN
      controls.touches.ONE = T.TOUCH.PAN
    }
    const corners = layout.rooms.flatMap((r) =>
      [r.x, r.x + r.w].flatMap((x) =>
        [r.z, r.z + r.d].flatMap((z) =>
          [0, full ? 2.85 : flat ? 0 : 1.2].map((y) => new T.Vector3(x, y, z)),
        ),
      ),
    )
    const bounds = new T.Box3().setFromPoints(corners)
    const target = bounds.getCenter(new T.Vector3())
    const span = Math.max(...bounds.getSize(new T.Vector3()).toArray(), 4)
    const sun = new T.DirectionalLight(0xfff4e0, flat ? 1.3 : 2.05)
    sun.position.copy(target).add(new T.Vector3(-6, 13, 7))
    sun.target.position.copy(target)
    sun.castShadow = true
    const extent = span * 0.76
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 0.1,
      far: 90,
    })
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.normalBias = 0.012
    sun.shadow.bias = -0.00012
    sun.shadow.radius = 3
    const ambient = new T.HemisphereLight(0xfffcf4, 0xe2e8fa, flat ? 2.12 : 1.83)
    const lamps = Array.from({ length: 5 }, () => new T.PointLight(0xffdc99, 0, 4.6, 1.65))
    scene.add(sun, sun.target, ambient, ...lamps)
    const shadow = new T.Mesh(new T.PlaneGeometry(170, 170), new T.ShadowMaterial({ opacity: 0.15 }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = -0.225
    shadow.receiveShadow = true
    scene.add(shadow)
    if (first) scene.background = new T.Color('#dcecf3')
    let rayGeneration = 0,
      release: (() => void) | undefined
    stopRay.current = () => {
      rayGeneration++
      release?.()
      release = undefined
      progress(-1)
    }
    startRay.current = async () => {
      const gen = ++rayGeneration
      progress(0)
      try {
        const { trace } = await import('./trace')
        if (!rayBox.current || gen !== rayGeneration) return
        if (selection) selection.visible = false
        release = trace(scene, cam, rayBox.current, progress, () => progress(-2), 64)
        if (selection) selection.visible = true
      } catch (e) {
        console.error(e)
        progress(-2)
      }
    }
    let width = 0,
      height = 0,
      distance = 1,
      yaw = 0,
      pitch = 0,
      dirty = 0,
      closed = false
    function render() {
      if (!width || !height || closed) return
      cam.updateMatrixWorld()
      renderer!.render(scene, cam)
      const rect = outline.current
      const r = layout.rooms.find((v) => v.name === ref.current.room)
      if (rect && r && cam instanceof T.OrthographicCamera) {
        const start = new T.Vector3(r.x, 0, r.z).project(cam)
        const ratio = (cam.zoom * width) / (cam.right - cam.left)
        px.current = ratio
        rect.style.left = ((start.x + 1) * width) / 2 + 'px'
        rect.style.top = ((1 - start.y) * height) / 2 + 'px'
        rect.style.width = r.w * ratio + 'px'
        rect.style.height = r.d * ratio + 'px'
        rect.style.visibility = 'visible'
      }
      const used: number[][] = []
      const candidates = Array.from(labels.current?.querySelectorAll<HTMLElement>('[data-x]') || [])
      candidates.sort((a, b) => Number(b.dataset.priority) - Number(a.dataset.priority))
      for (const node of candidates) {
        const p = new T.Vector3(
          Number(node.dataset.x),
          Number(node.dataset.y),
          Number(node.dataset.z),
        ).project(cam)
        const x = ((1 + p.x) * width) / 2,
          y = ((1 - p.y) * height) / 2
        const clashed = used.some(
          ([u, v]) => Math.abs(x - u) < (node.dataset.label ? 48 : 32) && Math.abs(y - v) < 30,
        )
        const visible =
          p.z > -1 &&
          p.z < 1 &&
          x > 5 &&
          x < width - 5 &&
          y > 2 &&
          y < height - 4 &&
          (!clashed || node.dataset.priority === '10')
        node.style.visibility = visible ? 'visible' : 'hidden'
        if (visible) {
          node.style.left = x + 'px'
          node.style.top = y + 'px'
          used.push([x, y])
        }
      }
      setZoom(Math.round((full ? distance / cam.position.distanceTo(controls.target) : cam.zoom) * 100))
    }
    function schedule() {
      if (!dirty)
        dirty = requestAnimationFrame(() => {
          dirty = 0
          render()
        })
    }
    function jump() {
      const r = ref.current
      const room = layout.rooms.find((d) => d.name === r.room) || layout.rooms[0]
      const [x, z] = center(room)
      cam.position.set(x, 1.58, z + room.d * 0.27)
      yaw = 0
      pitch = -0.2
      if (!layout.custom || layout.design?.original) {
        const starts: Record<string, number[]> = {
          客厅: [292, 581, 0.04],
          餐厅: [257, 397, -0.34],
          厨房: [230, 305, -0.87],
          主卧: [554, 561, -1.1],
          次卧: [424, 567, -1.0],
          北卧: [574, 315, -1.1],
          书房: [454, 337, 0.46],
          多功能厅: [365, 460, -2.97],
          衣帽间: [557, 431, -1.57],
          阳台: [390, 216, -1.39],
          主卫: [607, 395, 0],
          客卫: [539, 342, 0.23],
          走廊: [389, 388, -1.57],
          入户花园: [281, 212, -0.45],
          电梯厅: [227, 148, 0],
        }
        const p = starts[room.name]
        if (p) {
          cam.position.set(X(p[0]) + (layout.custom ? 1 : 0), 1.58, Z(p[1]) + (layout.custom ? 3.5 : 0))
          yaw = p[2]
        }
      }
      cam.rotation.set(pitch, yaw, 0, 'YXZ')
      schedule()
    }
    function reset() {
      if (!width || !height) return
      if (first) {
        jump()
        return
      }
      const dir = flat ? new T.Vector3(0, 1, 0.00001) : new T.Vector3(0.44, full ? 1.26 : 1.94, 1)
      cam.zoom = 1
      cam.position.copy(target).addScaledVector(dir.normalize(), 40)
      cam.lookAt(target)
      cam.updateMatrixWorld()
      const projected = corners.map((p) => p.clone().applyMatrix4(cam.matrixWorldInverse))
      const box = new T.Box3().setFromPoints(projected)
      const offset = box.getCenter(new T.Vector3())
      const { x: midX, y: midY } = offset
      offset.z = 0
      offset.applyQuaternion(cam.quaternion)
      const pivot = target.clone().add(offset)
      const size = box.getSize(new T.Vector3())
      const aspect = width / height
      const margin = flat ? 1.13 : width < 600 ? 1.06 : 1.08
      const scale = Math.max(size.x / aspect, size.y) * margin
      if (cam instanceof T.OrthographicCamera) {
        cam.left = (-scale * aspect) / 2
        cam.right = -cam.left
        cam.top = scale / 2
        cam.bottom = -cam.top
      } else {
        cam.aspect = aspect
        cam.clearViewOffset()
        distance = scale * 1.54
        for (const v of projected)
          distance = Math.max(
            distance,
            v.z + 40 + 1.58 * Math.max(Math.abs(v.x - midX) / aspect, Math.abs(v.y - midY)),
          )
      }
      cam.position.copy(pivot).addScaledVector(dir, full ? distance : 40)
      controls.target.copy(pivot)
      cam.updateProjectionMatrix()
      controls.update()
      if (cam instanceof T.PerspectiveCamera) {
        cam.updateMatrixWorld()
        const mid = new T.Box3()
          .setFromPoints(corners.map((c) => c.clone().project(cam)))
          .getCenter(new T.Vector3())
        cam.setViewOffset(width, height, (mid.x * width) / 2, (-mid.y * height) / 2, width, height)
      }
      schedule()
    }
    const viewKey = JSON.stringify([
      mode,
      first,
      layout.custom?.name,
      layout.custom?.width,
      layout.custom?.depth,
    ])
    const observer = new ResizeObserver(() => {
      width = el.clientWidth
      height = el.clientHeight
      if (!width || !height) return
      renderer.setSize(width, height)
      if (cam instanceof T.PerspectiveCamera) {
        cam.aspect = width / height
        cam.updateProjectionMatrix()
      }
      reset()
      const remembered = previousView.current
      if (remembered?.key === viewKey) {
        cam.position.copy(remembered.position)
        controls.target.copy(remembered.target)
        cam.zoom = remembered.zoom
        cam.updateProjectionMatrix()
        if (first) {
          yaw = remembered.yaw
          pitch = remembered.pitch
          cam.rotation.set(pitch, yaw, 0, 'YXZ')
        } else controls.update()
        schedule()
      }
      previousView.current = undefined
    })
    observer.observe(el)
    function command(c: string) {
      if (c === 'fit') return reset()
      if (c === 'jump') return first ? jump() : schedule()
      if (first) {
        if (c === 'left' || c === 'right') yaw += c === 'left' ? 0.34 : -0.34
        else if (c === 'up' || c === 'down') {
          const dir = c === 'up' ? 0.38 : -0.38
          const x = cam.position.x - dir * Math.sin(yaw),
            z = cam.position.z - dir * Math.cos(yaw)
          const hit = [...layout.walls, ...layout.windows].some(([ax, az, bx, bz]) => {
            const u = cam.position.x,
              v = cam.position.z
            if (ax === bx && Math.abs(x - u) > 1e-6) {
              const t = (ax - u) / (x - u),
                cross = v + (z - v) * t
              return t >= 0 && t <= 1 && cross >= az - 0.07 && cross <= bz + 0.07
            }
            if (az === bz && Math.abs(z - v) > 1e-6) {
              const t = (az - v) / (z - v),
                cross = u + (x - u) * t
              return t >= 0 && t <= 1 && cross >= ax - 0.07 && cross <= bx + 0.07
            }
            return false
          })
          const obstacle = layout.design?.items.some((item) => {
            if (!['bed', 'chair', 'sofa', 'table', 'cabinet', 'other', 'plant', 'fan'].includes(item.kind))
              return false
            const [w, d] = footprint(item)
            return Math.abs(item.x - x) < w / 2 + 0.075 && Math.abs(item.z - z) < d / 2 + 0.075
          })
          if (
            !hit &&
            !obstacle &&
            layout.rooms.some((r) => x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d)
          ) {
            cam.position.x = x
            cam.position.z = z
          }
        }
        cam.rotation.set(pitch, yaw, 0, 'YXZ')
      } else if (c === 'rotate' && !flat) {
        cam.position
          .sub(controls.target)
          .applyAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 4)
          .add(controls.target)
        controls.update()
      } else {
        const f = c === 'in' ? 1.24 : 1 / 1.24
        if (full) {
          cam.position.sub(controls.target).divideScalar(f).add(controls.target)
          controls.update()
        } else {
          cam.zoom = T.MathUtils.clamp(cam.zoom * f, 0.45, 6)
          cam.updateProjectionMatrix()
        }
      }
      schedule()
    }
    let start = [0, 0],
      drag = false
    let held: T.Object3D | undefined,
      delta = new T.Vector3()
    const plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
    function rayAt(e: PointerEvent) {
      const b = el.getBoundingClientRect(),
        ray = new T.Raycaster()
      ray.setFromCamera(
        new T.Vector2(((e.clientX - b.left) / width) * 2 - 1, 1 - (2 * (e.clientY - b.top)) / height),
        cam,
      )
      return ray
    }
    function down(e: PointerEvent) {
      start = [e.clientX, e.clientY]
      drag = true
      if (first || !ref.current.edit || e.button !== 0) return
      const ray = rayAt(e)
      const hit = ray.intersectObjects(pieces, true)[0]
      if (hit) {
        const idx = hit.object.userData.piece
        held = pieces.find((o) => o.userData.piece === idx)
        if (held) {
          controls.enabled = false
          el.setPointerCapture(e.pointerId)
          const p = ray.ray.intersectPlane(plane, new T.Vector3())
          if (p) delta.copy(held.position).sub(p)
          ref.current.edit.select(idx)
        }
      }
    }
    function move(e: PointerEvent) {
      if (held) {
        const p = rayAt(e).ray.intersectPlane(plane, new T.Vector3())
        if (p) {
          held.position.set(p.x + delta.x, held.position.y, p.z + delta.z)
          selection?.update()
          schedule()
        }
        return
      }
      if (!first || !drag) return
      yaw += (e.clientX - start[0]) * 0.007
      pitch = T.MathUtils.clamp(pitch + (e.clientY - start[1]) * 0.006, -1.45, 1.25)
      start = [e.clientX, e.clientY]
      cam.rotation.set(pitch, yaw, 0, 'YXZ')
      schedule()
    }
    function up(e: PointerEvent) {
      drag = false
      if (held) {
        const i = held.userData.piece,
          { x, z } = held.position
        const item = layout.design!.items[i]
        held.position.set(item.x, held.position.y, item.z)
        held = undefined
        controls.enabled = true
        selection?.update()
        schedule()
        if (e.type !== 'pointercancel' && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 3)
          ref.current.edit?.move(i, x, z)
        return
      }
      if (first || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return
      const ray = new T.Raycaster(),
        rect = el.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2(((e.clientX - rect.left) * 2) / width - 1, 1 - ((e.clientY - rect.top) * 2) / height),
        cam,
      )
      const name = ray.intersectObjects(house.floorMeshes, false)[0]?.object.userData.room
      ref.current.choose(layout.custom || !['玄关', '电梯', '设备平台'].includes(name) ? name || '' : '')
    }
    function key(e: KeyboardEvent) {
      if (!first || (e.target as HTMLElement)?.closest('input,textarea,select')) return
      const action = (
        {
          w: 'up',
          a: 'left',
          s: 'down',
          d: 'right',
          ArrowUp: 'up',
          ArrowDown: 'down',
          ArrowLeft: 'left',
          ArrowRight: 'right',
        } as Record<string, string>
      )[e.key]
      if (action) {
        e.preventDefault()
        command(action)
      }
    }
    control.current = command
    update.current = () => {
      const { devices, room, sceneName } = ref.current
      if (selection) {
        root.remove(selection)
        selection.dispose()
        selection = undefined
      }
      const picked = pieces.find((o) => o.userData.piece === ref.current.edit?.index)
      if (picked && !first) {
        selection = new T.BoxHelper(picked, 0x119571)
        root.add(selection)
      }
      const dim = !flat && (sceneName === 'sleep' || sceneName === 'movie')
      ambient.intensity = flat ? 2.12 : dim ? 0.84 : 1.83
      ambient.color.set(dim ? '#abc3fa' : '#fffcf4')
      sun.intensity = flat ? 1.3 : dim ? 0.27 : 2.05
      if (!flat && ref.current.lighting) {
        const night = ref.current.lighting === '夜晚',
          late = ref.current.lighting === '黄昏'
        sun.position.copy(target).add(new T.Vector3(late ? 10 : -6, late ? 5 : 13, 7))
        sun.color.set(late ? '#ffb16b' : '#fff4e0')
        sun.intensity = night ? 0.13 : late ? 2.15 : 2.05
        ambient.intensity = night ? 0.72 : late ? 1.34 : 1.83
        ambient.color.set(night ? '#a4c5ff' : '#fffcf4')
        renderer!.shadowMap.needsUpdate = true
      }
      const lights = devices.filter((d) => d.kind === 'light' && d.value).sort((a, b) => b.value - a.value)
      const used = new Set()
      const main = lights.filter((d) => !used.has(d.room) && used.add(d.room))
      lamps.forEach((l, i) => {
        const d = main[i]
        l.intensity = d && !flat ? ((dim || ref.current.lighting === '夜晚' ? 14 : 1.8) * d.value) / 100 : 0
        if (d) {
          const [x, z] = position(d, layout)
          l.position.set(x, 1.78, z)
        }
      })
      house.show(devices, room)
      schedule()
    }
    controls.addEventListener('change', schedule)
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
    return () => {
      closed = true
      if (width && height)
        previousView.current = {
          key: viewKey,
          position: cam.position.clone(),
          target: controls.target.clone(),
          zoom: cam.zoom,
          yaw,
          pitch,
        }
      cancelAnimationFrame(dirty)
      observer.disconnect()
      controls.dispose()
      stopRay.current()
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
      clean(scene)
      house.map.dispose()
      sun.shadow.dispose()
      renderer.renderLists.dispose()
    }
  }, [layout, mode, walk])
  useLayoutEffect(() => {
    update.current()
  }, [
    devices,
    room,
    selected,
    mode,
    layer,
    layout,
    walk,
    props.sceneName,
    props.edit?.index,
    props.drafting,
    props.lighting,
  ])
  useEffect(() => {
    if (walk && mode === 2) control.current('jump')
  }, [room])
  const cmd = (c: string) => () => control.current(c)
  return (
    <>
      <div className={'render ' + (walk ? 'indoors' : '')} ref={canvas} />
      <div className={'ray-render ' + (samples !== -1 ? 'show' : '')} ref={rayBox} />
      {samples !== -1 && (
        <div className="ray-actions">
          <span>
            {samples < 0
              ? '当前 GPU 不支持，请使用实时视图'
              : samples === 0
                ? '准备路径追踪…'
                : samples + ' / 64 采样'}
          </span>
          {samples > 0 && (
            <button
              onClick={() => {
                const a = document.createElement('a')
                a.href = rayBox.current!.querySelector('canvas')!.toDataURL()
                a.download = '栖境效果图.png'
                a.click()
              }}
            >
              保存 PNG
            </button>
          )}
          <button onClick={() => stopRay.current()}>关闭渲染</button>
        </div>
      )}
      {failed && <div className="web-error">当前浏览器无法创建 WebGL 画面，请启用硬件加速后刷新。</div>}
      <div className="markers" ref={labels}>
        {mode === 0 && props.drafting && current && (
          <div ref={outline} className="room-outline">
            <div
              className="resize-ghost"
              style={
                dragSize
                  ? {
                      width: dragSize.w * px.current,
                      height: dragSize.d * px.current,
                      left: (dragSize.x - current.x) * px.current,
                      top: (dragSize.z - current.z) * px.current,
                    }
                  : undefined
              }
            >
              {(['北', '南', '东', '西'] as Side[]).map((s) => (
                <button
                  key={s}
                  title={'拖动调整' + s + '侧'}
                  className={'edge-grab edge-' + s + (props.side === s ? ' highlight' : '')}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    grip.current = { x: e.clientX, y: e.clientY, s }
                  }}
                  onPointerMove={dragSide}
                  onPointerUp={dragSide}
                  onPointerCancel={() => {
                    grip.current = undefined
                    setDragSize(undefined)
                  }}
                />
              ))}
              <span>
                {current.name} · {(dragSize || current).w.toFixed(2)} × {(dragSize || current).d.toFixed(2)}{' '}
                m
              </span>
            </div>
          </div>
        )}
        {actual === 'rooms' &&
          !walk &&
          rooms
            .filter((r) => !props.drafting || room !== r.name)
            .map((r) => (
              <button
                className={'room-tag ' + (r.name === room ? 'chosen' : '')}
                key={r.name}
                data-x={r.x + r.w / 2}
                data-y={0.6}
                data-z={r.z + r.d / 2}
                data-label="1"
                data-priority={r.name === room ? 10 : 2}
                onClick={() => choose(r.name)}
              >
                {r.name}
              </button>
            ))}
        {pins
          .filter((d) => !walk || d.room === (room || rooms[0]?.name))
          .map((d) => {
            const [x, z] = position(d, layout)
            const Icon = symbols[d.kind] || Navigation
            const alarm = ['smoke', 'leak', 'gas'].includes(d.kind) && d.value
            return (
              <button
                key={d.id}
                className={
                  'pin ' +
                  (d.value ? 'on ' : '') +
                  (d.id === selected ? 'focus ' : '') +
                  (alarm ? 'alarm' : '')
                }
                title={d.room + ' · ' + d.name + ' ' + label(d)}
                data-x={x}
                data-y={mode === 0 ? 0.1 : walk ? 1.26 : 1.05}
                data-z={z}
                data-priority={d.id === selected ? 10 : alarm ? 9 : 1}
                onClick={() => onSelect(d)}
              >
                <Icon />
              </button>
            )
          })}
        {mode === 0 && !layout.custom && (
          <>
            <div className="measure" data-x={X(439)} data-y={0} data-z={Z(618)} data-priority="4">
              ←　12.60 m　→
            </div>
            <div className="measure side" data-x={X(716)} data-y={0} data-z={Z(381)} data-priority="4">
              ←　11.70 m　→
            </div>
          </>
        )}
      </div>
      <div className="view-tools">
        {mode === 2 && (
          <button className="enter" onClick={() => startRay.current()}>
            渲染
          </button>
        )}
        {mode === 2 && (
          <button
            className="enter"
            onClick={() => {
              enter(!walk)
              props.onWalk?.(!walk)
            }}
          >
            {walk ? <Box /> : <Footprints />}
            {walk ? '退出漫游' : '进入室内'}
          </button>
        )}
        <button className="layer" title="图层显示" onClick={() => toggle(!menu)}>
          <Layers3 />
          图层
        </button>
        {menu && (
          <div className="layer-menu">
            {Object.entries({
              auto: '自动显示',
              rooms: '房间名称',
              devices: '设备点位',
              none: '隐藏标记',
            }).map(([id, name]) => (
              <button
                key={id}
                onClick={() => {
                  setLayer(id)
                  toggle(false)
                  if (id === 'none') choose('')
                }}
              >
                {name}
                {layer === id && <Check />}
              </button>
            ))}
            <button disabled={exporting} onClick={exportHome}>
              <Download />
              导出 GLB
            </button>
          </div>
        )}
      </div>
      {walk ? (
        <div className="walking">
          {[
            ['up', ChevronUp],
            ['left', ChevronLeft],
            ['down', ChevronDown],
            ['right', ChevronRight],
          ].map(([c, Icon]) => (
            <button key={String(c)} onClick={cmd(String(c))}>
              <Icon />
            </button>
          ))}
        </div>
      ) : (
        <div className="zooms">
          <button onClick={cmd('in')} title="放大">
            <Plus />
          </button>
          <span>{zoom}%</span>
          <button onClick={cmd('out')} title="缩小">
            <Minus />
          </button>
          <i />
          {mode !== 0 && (
            <button title="旋转 45°" onClick={cmd('rotate')}>
              <RotateCw />
            </button>
          )}
          <button title="重置视角" onClick={cmd('fit')}>
            <Scan />
          </button>
        </div>
      )}
    </>
  )
}
