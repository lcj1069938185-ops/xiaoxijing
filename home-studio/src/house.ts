import {addDetails,surfaceTexture} from './details'
import * as T from 'three'
import { furnish } from './furnish'
import { finishes } from './design'
import { makePiece } from './pieces'
import { type Line, type Layout, type Device, type Mode, center, position } from './plan'

const originals=new Map<string,T.CanvasTexture>()
function surface(kind:string){
 let t=originals.get(kind)
 if(!t){t=surfaceTexture(kind);originals.set(kind,t)}
 const clone=t.clone()
 clone.anisotropy=8;clone.needsUpdate=true
 return clone
}
function gradient() {
  const el = document.createElement('canvas')
  el.width = el.height = 128
  const ctx = el.getContext('2d')!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.42, '#ffffff90')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(el)
}
export function buildHouse(root: T.Group, layout: Layout, mode: Mode, inside = false) {
  const full = mode === 2,
    flat = mode === 0
  const mat = new Map<string, T.MeshStandardMaterial>()
  const boxShape = new T.BoxGeometry(1, 1, 1)
  const floorMeshes: T.Mesh[] = []
  function paint(c: string) {
    if (!mat.has(c)) mat.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.86 }))
    return mat.get(c)!
  }
  function box(x: number, z: number, w: number, d: number, y: number, h: number, c: string | T.Material) {
    const mesh = new T.Mesh(boxShape, typeof c === 'string' ? paint(c) : c)
    mesh.position.set(x, y + h / 2, z)
    mesh.scale.set(w, h, d)
    mesh.receiveShadow = true
    mesh.castShadow = y >= 0
    root.add(mesh)
    return mesh
  }
  for (const r of layout.rooms) {
    const [x, z] = center(r)
    const texture = surface(r.material)
    texture.repeat.set(r.w / 3.6, r.d / 3.6)
    const floor = new T.Mesh(new T.PlaneGeometry(r.w, r.d), new T.MeshStandardMaterial({ map: texture }))
    floor.rotation.x = -Math.PI / 2
    floor.position.set(x, 0, z)
    floor.receiveShadow = true
    floor.userData.room = r.name
    floorMeshes.push(floor)
    root.add(floor)
    box(x, z, r.w + 0.015, r.d + 0.015, -0.21, 0.205, '#ada497')
  }
  const high = full ? 2.8 : flat ? 0.23 : 0.99
  const wall = '#f8f5ea',
    cap = flat ? '#49483f' : '#fdfbf3'
  function beam([x, z, a, b]: Line, t: number, y: number, h: number, c: string | T.Material, lap = 0) {
    return box(
      (x + a) / 2,
      (z + b) / 2,
      x === a ? t : Math.abs(a - x) + lap,
      z === b ? t : Math.abs(b - z) + lap,
      y,
      h,
      c,
    )
  }
  for (const l of layout.walls) {
    const [ax, az, bx, bz] = l
    const r = layout.rooms.find(
      (r) =>
        (ax + bx) / 2 >= r.x - 0.03 &&
        (ax + bx) / 2 <= r.x + r.w + 0.03 &&
        (az + bz) / 2 >= r.z - 0.03 &&
        (az + bz) / 2 <= r.z + r.d + 0.03,
    )
    const coat = layout.design && r ? finishes[layout.design.finishes[r.name]?.paint]?.[1] : null
    beam(l, 0.163, -0.19, high + 0.19, coat || wall, 0.16)
    beam(l, 0.166, high, 0.024, cap, 0.16)
    beam(l, 0.19, 0.01, 0.075, '#c1ae95', 0.15)
  }
  const glass = new T.MeshStandardMaterial({
    color: '#94cbd2',
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
    metalness: 0.18,
  })
  for (const l of layout.windows) {
    const [x, z, a, b] = l
    const height = full ? 2.36 : flat ? 0.16 : 0.69
    const frame = flat ? '#687373' : '#646661'
    const pane = beam(l, 0.034, 0.08, height - 0.08, glass)
    pane.castShadow = false
    beam(l, 0.14, 0, 0.075, frame)
    beam(l, 0.09, height, 0.043, frame)
    const count = Math.ceil(Math.hypot(x - a, z - b) / 1.2)
    for (let i = 0; i <= count; i++)
      box(x + ((a - x) * i) / count, z + ((b - z) * i) / count, 0.055, 0.055, 0, height, frame)
    if (full) beam(l, 0.165, 2.41, 0.39, wall)
  }
  for (const l of layout.doors) {
    const [x, z, a, b] = l
    if (!layout.custom && Math.abs(x - 71 / 39.5) < 0.01 && z < 0) continue
    if (full) beam(l, 0.16, 2.15, 0.65, wall)
    for (const [u, v] of [
      [x, z],
      [a, b],
    ])
      box(u, v, 0.164, 0.164, 0, full ? 2.15 : high, '#917458')
    const len = Math.hypot(x - a, z - b),
      vertical = x === a
    const side = vertical ? 1 : x < 4 && z < 3 ? 1 : -1
    const px = vertical ? x : a,
      pz = vertical ? z : b
    const leaf = box(
      px + (vertical ? side * len * 0.46 : -len * 0.13),
      pz + (vertical ? len * 0.13 : side * len * 0.46),
      0.046,
      len * 0.96,
      0,
      full ? 2.1 : flat ? 0.18 : 0.68,
      '#be9369',
    )
    leaf.rotation.y = vertical ? 1.295 : side > 0 ? -0.275 : 0.275
    if (flat) {
      const points = Array.from({ length: 24 }, (_, i) => {
        const rad = (i / 23) * 1.3
        return new T.Vector3(
          px + (vertical ? Math.sin(rad) : -Math.cos(rad)) * len,
          0.25,
          pz + (vertical ? Math.cos(rad) : side * Math.sin(rad)) * len,
        )
      })
      const arc = new T.Line(
        new T.BufferGeometry().setFromPoints(points),
        new T.LineDashedMaterial({ color: '#8e7b64', dashSize: 0.07, gapSize: 0.04 }),
      )
      arc.computeLineDistances()
      root.add(arc)
    }
  }
  if (layout.design) {
    layout.design.items.forEach((item, index) => {
      const part = makePiece(item, index, flat)
      root.add(part)
    })
  } else if (!layout.custom) {
    furnish(root)
    // Lift car, utility platform, living room and suite HVAC.
    box(3, -2.08, 2.12, 2.22, 0.02, 0.05, '#a4afb0')
    box(3, -2.08, 1.9, 2, 0.08, 0.03, '#dadede')
    for (let i = 0; i < 2; i++) box(1.8, -2.4 + i * 0.6, 0.06, 0.58, 0, full ? 2.18 : 0.77, '#86999e')
    box(-0.45, 1.48, 0.63, 1.35, 0, 0.9, '#c6c9c2')
    for (let i = 0; i < 10; i++) box(-0.45, 1 + i * 0.1, 0.49, 0.025, 0.9, 0.02, '#7a8987')
    if (full)
      for (const [x, z, side] of [
        [0.19, 9.72, 1],
        [8.62, 9.95, -1],
        [8.98, 10.54, 1],
        [9.43, 2.53, 1],
      ]) {
        box(x, z, 0.2, 1.05, 2.12, 0.32, '#fffef9')
        box(x + side * 0.108, z, 0.02, 0.88, 2.15, 0.035, '#7e8380')
      }
  } else
    for (const { x, z, kind } of layout.custom.items) {
      if (kind === 'bed') {
        box(x, z, 1.55, 2, 0, 0.48, '#a1846c')
        box(x, z, 1.52, 1.98, 0.48, 0.18, '#f9efe1')
        box(x, z + 0.31, 1.55, 1.4, 0.66, 0.065, '#9bb4be')
        for (const side of [-1, 1]) box(x + side * 0.38, z - 0.65, 0.66, 0.38, 0.67, 0.11, '#fffafa')
      } else if (kind === 'sofa') {
        box(x, z, 2, 0.88, 0, 0.43, '#8a9e8e')
        box(x, z - 0.37, 2, 0.17, 0.43, 0.45, '#7f9982')
        for (const side of [-1, 1]) box(x + side * 0.93, z, 0.14, 0.88, 0.43, 0.23, '#627966')
      } else if (kind === 'table' || kind === 'chair') {
        const table = kind === 'table',
          h = table ? 0.75 : 0.46,
          w = table ? 1.4 : 0.42,
          d = table ? 0.8 : 0.4
        box(x, z, w, d, h, 0.08, '#cd9465')
        for (const dx of [-1, 1])
          for (const dz of [-1, 1]) box(x + dx * w * 0.42, z + dz * d * 0.42, 0.05, 0.05, 0, h, '#634738')
        if (!table) box(x, z - 0.2, 0.42, 0.04, h, 0.45, '#b49376')
      } else if (kind === 'plant') {
        box(x, z, 0.33, 0.33, 0, 0.38, '#b46748')
        const plant = new T.Mesh(new T.IcosahedronGeometry(0.34, 1), paint('#557950'))
        plant.position.set(x, 0.59, z)
        root.add(plant)
      } else if (kind === 'cabinet' || kind === 'other') box(x, z, 1.2, 0.56, 0, 1.25, '#cba982')
    }
  if(full&&layout.design?.details)addDetails(root,layout,inside)
  const map = gradient()
  const fixtures = new Map<string, T.MeshStandardMaterial>()
  if (inside)
    for (const r of layout.rooms) {
      const [x, z] = center(r)
      const ceiling = box(x, z, r.w + 0.02, r.d + 0.02, 2.8, 0.1, '#fff9f0')
      ceiling.userData.ceiling = true
      if (!layout.design && !['阳台', '电梯', '设备平台'].includes(r.name)) {
        const m = new T.MeshStandardMaterial({ color: '#f2e8d9' })
        const lamp = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.065, 40), m)
        lamp.position.set(x, 2.76, z)
        root.add(lamp)
        fixtures.set(r.name, m)
      }
    }
  const active = new T.Group()
  root.add(active)
  function clear() {
    active.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    active.clear()
  }
  function show(devices: Device[], room: string) {
    clear()
    if (layout.design) {
      for (const group of root.children) {
        const i = group.userData.piece
        if (typeof i !== 'number') continue
        const item = layout.design.items[i]
        const d = devices.find((v) => v.id === (item.entityId || 'preview.' + i))
        if (!d) continue
        if (item.kind === 'curtain') group.scale.x = item.w * (1 - 0.009 * d.value)
        if (item.kind === 'light' || item.kind === 'tv')
          group.traverse((m) => {
            if (m instanceof T.Mesh && m.material instanceof T.MeshStandardMaterial) {
              m.material.emissive.set(item.kind === 'light' ? '#fff4d6' : '#3685bc')
              m.material.emissiveIntensity = item.kind === 'light' ? d.value / 100 : d.value ? 0.42 : 0
            }
          })
      }
    }
    for (const [name, material] of fixtures) {
      const brightness = Math.max(
        0,
        ...devices.filter((d) => d.kind === 'light' && d.room === name).map((d) => d.value),
      )
      material.emissive.set('#ffefbc').multiplyScalar(brightness / 65)
    }
    for (const m of floorMeshes)
      (m.material as T.MeshStandardMaterial).color.set(
        !room || room === m.userData.room ? 'white' : '#dddeda',
      )
    for (const d of devices) {
      const [x, z] = position(d, layout)
      if (d.kind === 'light' && d.value > 0) {
        const size = d.name.includes('主灯') ? 3 : 1.55
        const spot = new T.Mesh(
          new T.PlaneGeometry(size, size),
          new T.MeshBasicMaterial({
            map,
            color: '#ffda87',
            opacity: (0.54 * d.value) / 100,
            transparent: true,
            depthWrite: false,
          }),
        )
        spot.rotation.x = -Math.PI / 2
        spot.position.set(x, 0.022, z)
        active.add(spot)
      }
      if (d.kind === 'curtain' && !flat && !layout.design) {
        const width =
          (
            {
              'cover.living': 3.3,
              'cover.flex': 1.15,
              'cover.master': 2.62,
              'cover.guest': 2.25,
              'cover.study': 1.87,
              'cover.north': 2.63,
            } as Record<string, number>
          )[d.id] || 1.9
        const h = full ? 2.42 : 0.65
        const length = width * (1 - d.value * 0.009)
        const drape = new T.Mesh(
          new T.BoxGeometry(length, 0.99 * h, 0.078),
          new T.MeshStandardMaterial({ color: '#d0b9a0' }),
        )
        drape.position.set(x + (width - length) / 2, h / 2 + 0.01, z)
        active.add(drape)
      }
      if (d.kind === 'tv' && d.room === '客厅') {
        const screen = root.getObjectByName('screen') as T.Mesh
        if (screen && screen.material instanceof T.MeshStandardMaterial)
          screen.material.emissive.set(d.value ? '#305c84' : '#000000')
      }
    }
  }
  root.traverse((o) => {
    if (o instanceof T.Mesh && !o.material.transparent) {
      o.receiveShadow = true
      if (!floorMeshes.includes(o) && o.position.y > -0.001) o.castShadow = !o.userData.ceiling
    }
  })
  return { floorMeshes, show, map }
}
export function clean(root: T.Object3D) {
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line) {
      o.geometry.dispose()
      for (const mat of [o.material].flat()) {
        mat.map?.dispose()
        mat.dispose()
      }
    }
  })
}
