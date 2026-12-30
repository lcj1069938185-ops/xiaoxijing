import { useEffect, useRef, useState } from 'react'
import { status, type Device } from './types'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const rooms = ['客厅', '卧室', '书房']
function apartment(devices: Device[]) {
  const g = new T.Group()
  function block(x: number, z: number, w: number, d: number, h: number, color: string, y = 0) {
    const b = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color, roughness: 0.75 }),
    )
    b.position.set(x, y + h / 2, z)
    g.add(b)
    return b
  }
  const on = (id: string) => devices.find((d) => d.id === id)?.on
  block(0, 0, 10, 7, 0.3, '#46547b', -0.31)
  const floor = ['#be967b', '#aea5d4', '#70b6b8']
  const wall = '#d4dded'
  block(-2, 0, 5.92, 6.9, 0.08, floor[0])
  block(3, -1.75, 3.9, 3.4, 0.08, floor[1])
  block(3, 1.75, 3.9, 3.4, 0.08, floor[2])
  block(0, -3.5, 10, 0.15, 2.6, wall)
  for (const x of [-5, 5]) block(x, 0, 0.15, 7, 1.75, wall)
  block(1, -2.3, 0.14, 2.4, 2.3, wall)
  block(1, 0, 0.14, 1.7, 1.7, wall)
  block(1, 2.9, 0.14, 1.2, 1.5, wall)
  block(3, 0, 4, 0.15, 1.7, wall)
  // Sofa, rug, coffee table and media console
  block(-2, 0, 3.6, 3, 0.05, '#ecd4bc', 0.09)
  block(-2, 1.45, 3.8, 1.4, 0.64, '#6575a6')
  block(-2, 2.05, 3.8, 0.25, 1.25, '#5c6890')
  for (const x of [-3.75, -0.25]) block(x, 1.45, 0.36, 1.35, 0.97, '#54608b')
  for (const x of [-3, -2, -1]) block(x, 1.35, 0.95, 1, 0.19, '#899aca', 0.64)
  block(-2, -0.25, 1.85, 0.98, 0.46, '#875542')
  block(-2, -0.25, 2, 1.05, 0.1, '#e7b486', 0.46)
  block(-2, -2.93, 3, 0.75, 0.6, '#725556')
  block(-2, -3.31, 2.5, 0.17, 1.33, on('tv') ? '#76cfff' : '#162641', 0.75)
  block(-0.1, -3.2, 1.45, 0.45, 0.46, on('ac') ? '#6dfff4' : '#effaff', 1.95)
  block(-4.8, -1, 0.2, on('curtain') ? 0.6 : 3, 2, '#8a92ba')
  block(3, -3.33, on('shade') ? 0.55 : 2.8, 0.2, 1.75, '#777eae', 0.65)
  // Bed, pillows, desk, chair, purifier
  block(3.4, -1.8, 2.1, 2.65, 0.65, '#654d5e')
  block(3.4, -1.8, 2.05, 2.6, 0.2, '#fffaf8', 0.65)
  block(3.4, -1.4, 2.1, 1.9, 0.22, '#bb99d6', 0.82)
  for (const x of [2.9, 3.9]) block(x, -2.7, 0.84, 0.56, 0.25, '#fffdfa', 0.85)
  block(1.8, -2.7, 0.7, 0.75, 0.75, '#865d45')
  block(1.8, -2.7, 0.45, 0.45, 0.55, on('lamp') ? '#fff495' : '#babcc3', 0.75)
  block(3, 1, 2.6, 1, 0.86, '#997262')
  block(3, 1, 1.25, 0.18, 0.8, '#1e3558', 0.87)
  block(3, 2.05, 0.92, 0.8, 0.66, '#366881')
  block(3, 2.38, 0.92, 0.16, 1.35, '#366881')
  block(4.4, 2.45, 0.66, 0.66, 1.2, '#e7edfc')
  block(4.4, 2.45, 0.63, 0.63, 0.08, on('fan') ? '#28e5b8' : '#738092', 1.2)
  if (on('light')) {
    const l = new T.PointLight(0xffdf9a, 17, 7)
    l.position.set(-2, 2, 0)
    g.add(l)
  }
  return g
}
function dispose(root: T.Object3D) {
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      for (const m of [o.material].flat()) {
        for (const v of Object.values(m)) if (v instanceof T.Texture) v.dispose()
        m.dispose()
      }
    }
  })
}
export default function Space({ devices }: { devices: Device[] }) {
  const host = useRef<HTMLDivElement>(null)
  const [file, load] = useState<File>()
  const [note, setNote] = useState('')
  const [room, choose] = useState('客厅')
  const state = JSON.stringify(devices)
  useEffect(() => {
    const el = host.current!
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setNote('此浏览器无法启动 WebGL，可查看下方房间状态。')
      return
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    el.append(renderer.domElement)
    const scene = new T.Scene()
    const camera = new T.OrthographicCamera(-7, 7, 6, -6, 0.1, 500)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.maxPolarAngle = Math.PI * 0.48
    controls.minZoom = 0.6
    controls.maxZoom = 3
    const sun = new T.DirectionalLight(0xfff0db, 2.2)
    sun.position.set(3, 10, 6)
    scene.add(sun, new T.HemisphereLight(0xf3f8ff, 0x828caf, 1.8))
    camera.position.set(5, 11, 12)
    controls.update()
    const render = () => renderer.render(scene, camera)
    controls.addEventListener('change', render)
    let active = true
    const resize = new ResizeObserver(() => {
      const width = el.clientWidth,
        height = el.clientHeight
      const scale = Math.max(13 / width, 12 / height)
      camera.left = (-width * scale) / 2
      camera.right = -camera.left
      camera.top = (height * scale) / 2
      camera.bottom = -camera.top
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
      render()
    })
    resize.observe(el)
    if (file) {
      setNote('正在本地读取模型…')
      const manager = new T.LoadingManager()
      manager.setURLModifier((url) => {
        if (!/^(blob:|data:)/.test(url)) throw Error('只接受内嵌资源')
        return url
      })
      file
        .arrayBuffer()
        .then((buf) => new GLTFLoader(manager).parseAsync(buf, ''))
        .then((gltf) => {
          const model = gltf.scene
          if (!active) {
            dispose(model)
            return
          }
          const bounds = new T.Box3().setFromObject(model)
          const factor = 10 / Math.max(...bounds.getSize(new T.Vector3()).toArray())
          if (!Number.isFinite(factor) || factor <= 0) throw Error()
          model.position.sub(bounds.getCenter(new T.Vector3())).multiplyScalar(factor)
          model.scale.multiplyScalar(factor)
          const labels = new Set<string>()
          model.traverse((o) => {
            for (const [i, re] of [/客厅|living/i, /卧室|bedroom/i, /书房|study|office/i].entries())
              if (re.test(o.name)) labels.add(rooms[i])
          })
          setNote(
            file.name +
              ' · ' +
              (labels.size ? '节点名称匹配到' + [...labels].join('、') : '未匹配到房间名称') +
              '，设备尚未绑定。',
          )
          scene.add(model)
          render()
        })
        .catch(() => {
          if (active) setNote('无法读取，请使用内嵌资源的标准 GLB 文件。')
        })
    } else {
      scene.add(apartment(devices))
      setNote('示例户型 · 拖动旋转，滚轮或双指缩放')
    }
    return () => {
      active = false
      resize.disconnect()
      controls.dispose()
      dispose(scene)
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [file, state])
  return (
    <>
      <div className="space-view" ref={host} />
      <p>{note}</p>
      <div className="space-row">
        {rooms.map((name) => (
          <button className={room === name ? 'picked' : ''} key={name} onClick={() => choose(name)}>
            {name}
          </button>
        ))}
        <label>
          导入 GLB
          <input
            hidden
            type="file"
            accept=".glb"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f && f.size < 50_000_000) load(f)
              else setNote('请选择 50 MB 以下的 GLB。')
            }}
          />
        </label>
        {file && <button onClick={() => load(undefined)}>示例</button>}
      </div>
      {devices
        .filter((d) => d.room === room)
        .map((d) => (
          <div className="sense-line" key={d.id}>
            {d.name}
            <span>{status(d)}</span>
          </div>
        ))}
    </>
  )
}
