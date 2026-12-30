import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Furniture dimensions in the source plan's local coordinates. Horizontal
 * extents are calibrated independently against its two dimension lines.
 * Vertical distances use 38 drawing units per metre.
 */
export function furnish(parent: THREE.Group): void {
  const model = new THREE.Group()
  model.name = '软装与家具'
  model.scale.set(1 / 39.5, 1 / 38, 1 / 37)
  model.position.set(-190 / 39.5, 0, -165 / 37)
  const sketch = new THREE.Group()
  const geos = new Map<string, THREE.BufferGeometry>()
  const mat = new Map<string, THREE.MeshStandardMaterial>()
  const cream = '#f8f0df',
    white = '#fffaf3',
    linen = '#e8d9c4',
    oatmeal = '#cdbb9e',
    oak = '#c79261',
    pale = '#e7bd90',
    teak = '#a36c47',
    walnut = '#805239',
    dark = '#493838',
    iron = '#334246',
    brass = '#c89248',
    metal = '#9dabae',
    screen = '#233645',
    green = '#829783',
    blue = '#728fa4',
    clay = '#cf794c'
  const halfPi = Math.PI / 2
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#553a29',
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  })
  const glass = new THREE.MeshStandardMaterial({
    color: '#addddd',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    roughness: 0.18,
    side: THREE.DoubleSide,
  })
  function cached(key: string, fn: () => THREE.BufferGeometry) {
    let g = geos.get(key)
    if (!g) {
      g = fn()
      geos.set(key, g)
    }
    return g
  }
  function material(c: string) {
    let m = mat.get(c)
    if (!m) {
      const polished = [metal, iron, brass].includes(c)
      m = new THREE.MeshStandardMaterial({
        color: c,
        roughness: polished ? 0.36 : 0.83,
        metalness: polished ? 0.32 : 0,
      })
      mat.set(c, m)
    }
    return m
  }
  let root = sketch
  type Paint = string | THREE.Material
  const put = (g: THREE.BufferGeometry, c: Paint, x: number, z: number, y: number, ry = 0) => {
    const part = new THREE.Mesh(g, typeof c === 'string' ? material(c) : c)
    part.position.set(x, y, z)
    part.rotation.y = ry
    root.add(part)
    return part
  }
  const box = (
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    c: Paint,
    r = 0,
    ry = 0,
  ) => {
    const round = Math.min(r, w / 2, d / 2, h / 2)
    const shape = cached([w, d, h, round].join('-'), () =>
      round > 0 ? new RoundedBoxGeometry(w, h, d, 1, round) : new THREE.BoxGeometry(w, h, d),
    )
    return put(shape, c, x, z, y + h / 2, ry)
  }
  const disc = (
    x: number,
    z: number,
    y: number,
    r: number,
    h: number,
    c: Paint,
    bottom = r,
    segments = 20,
  ) => {
    const g = cached('c' + segments, () => new THREE.CylinderGeometry(1, 1, 1, segments))
    const obj = put(
      r === bottom
        ? g
        : cached(
            'c' + [r, bottom, segments].join('-'),
            () => new THREE.CylinderGeometry(r, bottom, 1, segments),
          ),
      c,
      x,
      z,
      y + h / 2,
    )
    obj.scale.set(r === bottom ? r : 1, h, r === bottom ? r : 1)
    return obj
  }
  const oval = (x: number, z: number, y: number, w: number, d: number, h: number, c: Paint, ry = 0) => {
    const b = put(
      cached('ball', () => new THREE.SphereGeometry(1, 10, 6)),
      c,
      x,
      z,
      y,
      ry,
    )
    b.scale.set(w / 2, h / 2, d / 2)
    return b
  }
  const group = (x: number, z: number, y: number, angle: number, fn: () => void) => {
    const prev = root
    root = new THREE.Group()
    root.position.set(x, y, z)
    root.rotation.y = angle
    prev.add(root)
    fn()
    root = prev
  }
  const shadow = (x: number, z: number, w: number, d: number, y = 0.12) => {
    const m = disc(x, z, y, 1, 0.04, shadowMat)
    m.scale.x = w / 2
    m.scale.z = d / 2
  }
  const legs = (x: number, z: number, w: number, d: number, y: number, h: number, c = walnut, b = 1.65) => {
    for (const i of [-1, 1]) for (const j of [-1, 1]) box(x + (i * w) / 2, z + (j * d) / 2, y, b, b, h, c)
  }
  const bookColors = ['#6c8278', '#cda782', '#f4e6c8', '#e09d6d', '#8f5444', '#465e73']
  function stack(x: number, z: number, y: number, angle = 0) {
    group(x, z, y, angle, () => {
      for (let i = 0; i < 3; i++) {
        box(0, 0, 1.3 * i, 6.4, 8, 1.2, bookColors[i * 2], 0.28, i * 0.14)
        box(0.3, 0, 1.3 * i + 0.2, 6.1, 8.1, 0.73, cream, 0, i * 0.14)
      }
    })
  }
  function pot(x: number, z: number, y: number, s = 1, c = cream) {
    group(x, z, y, 0, () => {
      disc(0, 0, 0, 5 * s, 9 * s, c, 3.6 * s)
      disc(0, 0, 8.2 * s, 5.5 * s, 1.6 * s, c)
      disc(0, 0, 9.8 * s, 4.4 * s, 0.5 * s, walnut)
      disc(0, 0, 9 * s, 0.45 * s, 10 * s, '#627440', 0.72 * s, 7)
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4
        const spread = (6 - i * 0.33) * s
        const leaf = oval(
          Math.cos(angle) * spread,
          Math.sin(angle) * spread,
          (14 + i * 1.1) * s,
          12 * s,
          4.5 * s,
          2.2 * s,
          ['#537543', '#769559', '#abc178', '#859e61'][i % 4],
          -angle,
        )
        leaf.rotateZ((i - 4) * 0.13)
      }
    })
  }
  function lamp(x: number, z: number, y: number) {
    disc(x, z, y, 3.5, 0.85, brass)
    disc(x, z, y + 0.7, 0.56, 8.3, brass)
    disc(x, z, y + 8, 4, 6.5, '#f9dda0', 5.6)
    disc(x, z, y + 14.51, 3.2, 0.23, '#fff1c4')
    disc(x, z, y + 14.75, 0.57, 0.7, brass)
  }
  function rug(x: number, z: number, w: number, d: number, base: string, border: string) {
    box(x, z, 0.2, w, d, 0.5, base, 0.2)
    for (const k of [-1, 1]) {
      box(x + k * (w / 2 - 3), z, 0.7, 1, d - 4, 0.09, border)
      box(x, z + k * (d / 2 - 3), 0.7, w - 4, 1, 0.09, border)
      for (let i = 4; i < w - 4; i += 3) box(x - w / 2 + i, z + k * (d / 2 + 0.8), 0.2, 1.5, 2, 0.32, base)
    }
  }
  function chair(x: number, z: number, angle: number, seat = linen, frame = teak) {
    // Local orientation faces -Z.
    group(x, z, 0, angle, () => {
      shadow(0, 0, 20, 19)
      legs(0, 0, 12, 12, 0, 16, frame, 1.6)
      box(0, 0, 14, 17, 16, 2, frame, 1)
      box(0, -0.6, 16, 16.8, 15.8, 3.2, seat, 1.5)
      for (const k of [-1, 1]) box(k * 7, 7.3, 14, 1.5, 1.6, 15, frame)
      box(0, 7.9, 22, 17.6, 3.3, 10, frame, 1.4).rotation.x = 0.1
      box(0, 6.4, 22.8, 15, 2.1, 8, seat, 1).rotation.x = 0.1
    })
  }
  function lounge(x: number, z: number, angle: number, seat: string) {
    group(x, z, 0, angle, () => {
      shadow(0, 0, 30, 30, 0.82)
      legs(0, 0, 18, 18, 0, 9, walnut)
      box(0, -1, 7, 25, 23, 6, seat, 2)
      box(0, -2, 12, 23, 20, 6, seat, 2.8)
      for (const k of [-1, 1]) box(k * 11.6, 0, 10, 4, 23, 11, seat, 1.8)
      box(0, 10, 10, 24, 6, 17, seat, 2.7).rotation.x = 0.2
      box(0, 5, 17, 14.5, 5, 10, cream, 2).rotation.x = 0.21
    })
  }
  function wardrobe(x: number, z: number, length: number, depth: number, angle = 0, h = 55) {
    // Cabinet front faces +Z. Handles and shallow reveals survive at overview scale.
    group(x, z, 0, angle, () => {
      box(0, 0, 0, length - 1, depth - 2, 3, walnut)
      box(0, 0, 3, length, depth, h - 3, teak, 0.5)
      const n = Math.max(1, Math.round(length / 15))
      const step = length / n
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * step
        box(u, depth / 2, 3.7, step - 0.55, 1.1, h - 4.3, i % 2 ? '#d6ae83' : '#deb890', 0.35)
        box(u + (i % 2 ? -1 : 1) * (step / 2 - 2), depth / 2 + 0.8, h * 0.34, 0.6, 0.6, h * 0.27, walnut)
        box(u, 0, h, step - 0.3, depth + 0.8, 1.3, '#e7c39e', 0.24)
      }
    })
  }
  // Living area. Wall-mounted TV, console, rug and modular chaise.
  rug(284, 500, 101, 127, '#c5c4b4', '#f7e7c9')
  for (let i = -2; i <= 2; i++) box(285, 500 + i * 17, 0.8, 29, 0.6, 0.12, '#ece5cd', 0, 0.45)
  shadow(208, 502, 16, 89)
  box(207, 502, 2, 14, 87, 13, walnut, 1.3)
  box(207, 502, 15, 15, 89, 1.6, pale, 0.6)
  for (let i = 0; i < 4; i++) box(214, 470.5 + i * 21, 3, 1, 20.4, 11, oak, 0.4)
  box(203, 502, 16, 2, 67, 1.4, iron)
  box(201, 502, 17, 1.9, 68, 37, iron, 0.8)
  const tv = box(202, 502, 18, 0.35, 66, 35, screen)
  tv.name = 'screen'
  box(211, 502, 16.8, 2.5, 39, 2.8, iron, 1)
  pot(207, 469, 16.6, 0.47)
  for (const z of [460, 544]) {
    box(206, z, 16.6, 8, 8, 17, iron, 0.65)
    for (const h of [21, 29]) disc(210, z, h, 2.6, 0.8, '#1a2228').rotation.z = -halfPi
  }
  group(325, 503, 0, halfPi, () => {
    shadow(0, 0, 84, 32, 0.88)
    legs(0, 0, 71, 22, 0, 7, walnut, 2)
    box(0, 0, 5, 79, 32, 10, '#d3be9e', 2.5)
    box(0, 12, 9, 79, 8, 19, linen, 3)
    for (const k of [-1, 1]) box(k * 37.6, 0, 9, 6, 31, 13, linen, 2.5)
    for (let i = -1; i <= 1; i++) {
      box(i * 22.8, -4, 13, 22.5, 24, 6.7, '#f2e5d0', 2.6)
      box(i * 22.8, 6, 18, 22.3, 6.8, 14, cream, 2.8).rotation.x = 0.2
    }
    for (const i of [-1, 1]) {
      const cushion = box(i * 26, -1, 18, 14, 6, 13, i === 1 ? '#7a9684' : clay, 2.8)
      cushion.rotation.set(0.28, i * -0.36, 0.15)
    }
  })
  // Separate upholstered bench along the back of the lounge.
  legs(274, 443, 36, 13, 0, 9, walnut)
  box(274, 443, 8, 46, 19, 7, green, 3)
  for (let i = -3; i <= 3; i++) box(274 + i * 6.1, 443, 14, 5.7, 18, 2.4, '#99ad96', 1)
  lounge(268, 560, 0.42, '#b86f43')
  for (const [x, z, r, h] of [
    [281, 491, 15.5, 13],
    [287, 521, 13.5, 10],
  ]) {
    shadow(x, z, r * 2, r * 2, 0.92)
    disc(x, z, 1, r * 0.46, h, walnut, r * 0.7)
    disc(x, z, h, r, 1.65, h === 13 ? '#f4e3c8' : '#bc8d65')
  }
  stack(280, 492, 14.7, 0.35)
  pot(287, 521, 11.7, 0.36, '#937058')
  for (const z of [452, 554]) {
    disc(327, z, 0, 6, 18, walnut, 7)
    disc(327, z, 18, 9, 1.4, pale)
  }
  lamp(327, 452, 19.5)
  pot(327, 554, 19.5, 0.55)
  pot(225, 574, 0, 1.22, '#e8ccae')
  // Six place settings, centrepiece and mixed oak dining chairs.
  shadow(289, 347, 70, 37)
  legs(289, 347, 50, 19, 0, 28, teak, 2.8)
  box(289, 347, 26, 61, 26, 3, teak, 1.3)
  box(289, 347, 28.5, 64, 29, 2, pale, 1)
  box(289, 347, 30.55, 65, 6, 0.25, green)
  for (const x of [268, 289, 310]) {
    for (const s of [-1, 1]) {
      chair(x, 347 + 19 * s, s === 1 ? 0 : Math.PI, '#9ba793')
      disc(x, 347 + 7.4 * s, 30.6, 5, 0.5, white)
      disc(x, 347 + 7.4 * s, 31.1, 3.8, 0.2, linen)
      box(x + 6, 347 + 7.4 * s, 30.6, 0.55, 6, 0.4, metal)
    }
  }
  pot(289, 347, 30.8, 0.34, '#be8858')
  // Kitchen: lower cupboards with stone worktop, flush sink, cooktop and fridge.
  function lowUnits(x: number, z: number, length: number, depth: number, angle: number) {
    group(x, z, 0, angle, () => {
      box(0, 0, 0, length - 2, depth - 2, 4, walnut)
      box(0, 0, 4, length, depth, 27, teak, 0.3)
      const n = Math.round(length / 17)
      for (let i = 0; i < n; i++) {
        const u = ((i - (n - 1) / 2) * length) / n
        box(u, depth / 2, 4, length / n - 0.6, 1, 26, '#ad8061', 0.4)
        box(u, depth / 2 + 0.7, 27, (length / n) * 0.63, 0.9, 0.64, iron)
      }
      box(0, 0, 31, length + 0.4, depth + 1.6, 2.5, cream, 0.55)
    })
  }
  lowUnits(311, 244, 102, 21, 0)
  lowUnits(351, 287, 64, 21, -halfPi)
  box(319, 244, 33.51, 33, 17, 0.4, metal, 1)
  for (const x of [311, 327]) {
    box(x, 244, 34, 14, 14, 0.45, '#6e8086', 0.25)
    disc(x, 244, 34.5, 1.1, 0.3, '#38484f')
  }
  function tap(x: number, z: number, y: number) {
    disc(x, z, y, 1.15, 7.9, metal)
    box(x, z + 2.7, y + 7, 1.75, 6.3, 1.4, metal, 0.6)
    disc(x, z + 5.6, y + 6, 1, 1.6, metal)
  }
  tap(319, 235, 34)
  box(351, 285, 33.6, 18, 34, 1, iron, 0.45)
  for (const z of [277, 293]) {
    disc(351, z, 34.6, 6.6, 0.5, '#677276')
    disc(351, z, 35.1, 5.4, 0.45, iron)
    disc(351, z, 35.6, 3, 0.3, '#0c1e25')
  }
  disc(351, 276, 35.6, 5.2, 4, '#bc7b4c', 4.5)
  disc(351, 276, 39.6, 5.5, 0.7, metal)
  disc(351, 276, 40.3, 1, 1, iron)
  for (let i = 0; i < 3; i++) disc(345 + i * 5, 246, 33.6, 2, 4 + i * 1.4, clay, 2.2)
  // Espresso machine and small cutting board.
  box(276, 244, 33.5, 13, 10, 10, iron, 1)
  box(276, 249, 36, 10, 2, 6, metal, 0.5)
  disc(276, 251, 33.5, 2, 3.4, white)
  box(294, 243, 33.5, 8, 14, 0.7, oak, 0.3, 0.25)
  box(352, 340, 1, 22, 39, 69, '#a6b2b2', 1.6)
  for (const z of [330.5, 349.5]) {
    box(341, z, 1.8, 2.4, 18.5, 67, '#c7cecc', 1)
    box(339.5, z < 340 ? 337 : 343, 23, 1.2, 1.2, 25, iron, 0.5)
  }
  box(339, 332, 39, 0.55, 6, 10, screen)
  // Bookcases fit the narrow mullion walls; a dedicated desk faces east.
  function books(x: number, z: number, length: number, depth: number, angle: number) {
    group(x, z, 0, angle, () => {
      box(0, -depth / 2, 0, length, 0.8, 52, teak)
      for (const k of [-1, 1]) box(k * (length / 2 - 0.5), 0, 0, 1, depth, 53, pale)
      for (let level = 0; level < 4; level++) {
        const y = level * 13
        box(0, 0, y, length, depth, 1.1, pale)
        for (let j = 0; j < Math.floor(length / 17); j++) {
          const u = -length / 2 + j * 17 + 3
          if ((j + level) % 4 === 1) stack(u + 6, 0, y + 1.1)
          else
            for (let i = 0; i < 5; i++)
              box(
                u + i * 2.6,
                0,
                y + 1.1,
                2.4,
                depth * 0.76,
                7 + ((i * 2 + j + level) % 4),
                bookColors[(i + j * 3 + level) % 6],
              )
        }
      }
      box(0, 0, 52, length, depth, 1.35, pale)
    })
  }
  books(386, 296, 94, 10, halfPi)
  function workstation(x: number, z: number, angle: number) {
    group(x, z, 0, angle, () => {
      legs(0, 0, 45, 17, 0, 27, iron, 1.6)
      box(0, 0, 26, 54, 24, 2.3, pale, 1)
      box(-16, 0, 2, 17, 21, 24, teak, 0.5)
      for (let i = 0; i < 3; i++) {
        box(-16, 10.5, 3 + i * 7.5, 16.5, 1.2, 7, oak, 0.4)
        box(-16, 11, 8 + i * 7.5, 8, 0.9, 0.75, iron)
      }
      box(0, -5, 28.4, 11, 7, 0.8, iron)
      box(0, -6, 29, 2, 1.5, 10, metal)
      box(0, -6, 34, 24, 1.4, 14, iron, 0.7)
      box(0, -5.25, 34.8, 22.7, 0.2, 12.5, '#455e75')
      box(0, 4, 28.3, 23, 10, 0.35, green, 0.16)
      box(-2, 4, 28.75, 14, 5, 0.6, iron, 0.2)
      for (let i = 0; i < 4; i++) box(-2, 2 + i * 1.15, 29.35, 13, 0.43, 0.1, metal)
      oval(8, 4, 29.65, 3, 4, 1.8, white)
      stack(-19, -2, 28.3)
      pot(19, -5, 28.3, 0.42)
      chair(0, 24, 0, blue, iron)
    })
  }
  workstation(433, 293, -halfPi)
  // Small piano in the multipurpose nook and stool.
  box(352, 505, 1, 20, 85, 23, walnut, 0.8)
  box(351, 505, 23, 21, 85, 11, teak, 0.8)
  box(357, 505, 23, 10, 79, 1.2, cream)
  for (let i = 0; i < 34; i++) box(360, 467 + i * 2.29, 24.25, 7, 0.32, 0.3, dark)
  for (let i = 0; i < 23; i++) box(357, 468 + i * 3.26, 24.45, 5, 1.15, 1.35, iron)
  box(347, 505, 34, 9, 83, 1.3, pale)
  pot(347, 470, 35.3, 0.47)
  legs(379, 511, 10, 16, 0, 15, teak)
  box(379, 511, 15, 15, 21, 3.6, '#92715b', 1.7)
  books(398, 460, 87, 10, -halfPi)
  wardrobe(399, 546, 72, 10, -halfPi, 33)
  // Bedding runs from the right-hand headboard to the left. Use different
  // textiles/throws for the owner's suite, the guest room and the child's room.
  function bed(right: number, z: number, w: number, length: number, accent: string, cover: string) {
    const center = right - length / 2
    rug(center - 11, z, length - 10, w + 20, '#d1c4ae', '#f5e7d1')
    shadow(center, z, length + 4, w + 5, 0.93)
    legs(center, z, length - 8, w - 9, 0, 7, teak, 3.5)
    box(center, z, 5, length, w + 2, 9, teak, 1.7)
    box(center, z, 12, length - 1, w + 1, 8, white, 2.9)
    box(right - 1, z, 3, 3, w + 4, 32, walnut, 1.4)
    for (let i = -1; i <= 1; i++) box(right - 3, z + (i * w) / 3, 15, 4, w / 3 - 0.35, 19, accent, 1.6)
    box(center - 9, z, 15, length - 15, w + 2.3, 7.7, cover, 3.7)
    box(center + length / 2 - 21, z, 21, 8, w + 2, 3.6, cream, 1.7)
    for (const n of [-1, 1]) {
      box(right - 11, z + n * w * 0.24, 19, 13, w * 0.44, 7.6, white, 3.3).rotation.z = 0.15
      box(right - 16, z + n * w * 0.23, 22, 8, w * 0.36, 6.6, accent, 3).rotation.z = 0.32
    }
    const edge = right - length + 13
    box(edge, z, 22, 17, w + 3.8, 2.5, accent, 1.2)
    for (const k of [-1, 1]) {
      box(edge + k * 6.4, z, 24.5, 0.8, w + 3, 0.24, linen)
      box(edge, z + k * (w / 2 + 1.6), 11, 16.8, 1.4, 12, accent, 0.69)
      for (let j = 0; j < 6; j++)
        box(edge - 6.7 + j * 2.6, z + k * (w / 2 + 1.7), 9, 1.25, 1.17, 2.5, accent)
      const cz = z + k * (w / 2 + 11)
      box(right - 8, cz, 1, 17, 17, 17, walnut, 1.1)
      box(right - 8, cz, 17, 18, 18, 1.6, pale, 0.6)
      for (const h of [4, 11]) box(right - 16.7, cz, h, 0.75, 15, 6.5, oak)
      if (k === 1) lamp(right - 8, cz, 18.6)
      else {
        stack(right - 8, cz, 18.6, -0.2)
        disc(right - 4, cz + 4.2, 18.6, 1.7, 3.6, cream)
      }
    }
  }
  bed(682, 534, 68, 81, '#658780', '#f4e9d8')
  bed(533, 529, 56, 80, '#738ba2', '#e6edee')
  bed(682, 291, 56, 80, '#c68058', '#f3e8d5')
  wardrobe(570, 268, 68, 19, halfPi)
  wardrobe(467, 438, 55, 19, -halfPi)
  wardrobe(495, 437, 52, 21, halfPi)
  wardrobe(632, 465, 84, 19, Math.PI)
  wardrobe(672, 433, 41, 19, -halfPi)
  // Dual bathrooms: compact toilet, bowl basin, thermostatic shower and glass.
  function wc(x: number, z: number, angle: number) {
    group(x, z, 0, angle, () => {
      shadow(0, 1, 20, 25)
      box(0, -8, 1, 16, 7, 26, white, 1.9)
      disc(0, -8, 27, 1.4, 0.4, metal)
      oval(0, 1, 9, 17, 22, 17, cream)
      oval(0, 4, 16, 18.5, 21.5, 5.1, white)
      oval(0, 4.6, 17.7, 12, 15.5, 2.7, '#9dafb7')
      oval(0, 4.6, 18.1, 9, 12, 2.6, '#d5eef5')
    })
  }
  function wash(x: number, z: number, angle: number) {
    group(x, z, 0, angle, () => {
      box(0, 0, 7, 38, 17, 22, teak, 0.7)
      box(0, 0, 29, 40, 18, 2.5, cream, 0.84)
      for (const k of [-1, 1]) box(k * 9, 8.6, 8, 17.5, 1.4, 20, oak, 0.5)
      box(0, 1, 31.5, 25, 13, 3, white, 1.35)
      box(0, 1, 34.5, 20, 9, 0.3, '#bcd2d3', 0.12)
      disc(0, 1, 34.8, 1.2, 0.25, metal)
      tap(0, -6, 32)
      box(0, -8.8, 37, 34, 1.2, 25, metal, 0.5)
      box(0, -8, 38, 32, 0.6, 23, '#d3e4e2')
      disc(-16, 4, 31.6, 1.5, 4.5, green)
    })
  }
  function shower(x: number, z: number, angle: number) {
    group(x, z, 0, angle, () => {
      box(0, 0, 0.3, 58, 29, 1.1, '#afbfc3', 0.5)
      box(-23, -1, 1.4, 3, 21, 0.35, metal)
      for (let i = 0; i < 7; i++) box(-23, -9 + i * 2.75, 1.75, 2, 0.8, 0.15, iron)
      box(-26, 0, 30, 2, 11, 3, metal, 0.6)
      disc(-26, 0, 30, 0.65, 37, metal)
      box(-21, 0, 66, 11, 1.3, 1.2, metal)
      disc(-15, 0, 64, 6.1, 1.7, metal)
      for (const k of [-28, 5]) box(k, 14, 1, 1.2, 1.2, 57, metal)
      box(-11, 14, 1, 33, 0.72, 56, glass)
      box(-11, 14, 57, 34, 1.2, 1.2, metal)
      box(19, 14, 1, 20, 1, 25, glass)
      box(17, -11, 24, 17, 5, 1, metal)
      for (let i = 0; i < 3; i++) disc(12 + i * 5, -11, 25, 1.4, 5 + i, [clay, green, cream][i])
    })
  }
  shower(521, 248, 0)
  shower(668, 376, -halfPi)
  wc(500, 284, halfPi)
  wc(575, 360, 0)
  wash(499, 331, halfPi)
  wash(618, 357, 0)
  // Arrival sequence: bench and runner, coat cabinet and the sheltered garden.
  rug(214, 107, 39, 67, '#c6ab89', '#e6ceb0')
  box(224, 54, 0, 44, 14, 14, teak, 1.3)
  box(224, 54, 14, 45, 15, 5, green, 2)
  for (let i = -1; i <= 1; i++) box(224 + i * 14, 61, 2, 13, 0.9, 10, oak, 0.3)
  pot(191, 71, 0, 0.93, '#c08553')
  wardrobe(202, 215, 76, 11, halfPi, 46)
  wardrobe(202, 325, 126, 11, halfPi, 48)
  pot(337, 152, 0, 1.1, teak)
  lounge(304, 170, -2.3, '#97a485')
  disc(332, 191, 0, 7.3, 11, teak, 5.5)
  disc(332, 191, 11, 8.6, 1.75, pale)
  disc(332, 192, 12.75, 1.8, 2.65, cream)
  pot(279, 150, 0, 0.68, clay)
  // Balcony laundry, plant rail and reading corner.
  for (const x of [379, 406]) {
    box(x, 181, 0.4, 25, 25, 32, '#e1e5e2', 1.1)
    box(x, 194, 25, 23, 1, 5, metal)
    box(x - 4, 194.6, 26, 10, 0.55, 3, screen)
    disc(x + 7, 195, 27, 1.45, 1, white).rotation.x = halfPi
    for (const [i, r] of [10.4, 8.7, 6.9].entries()) {
      const o = disc(x, 194 + i * 0.6, 14, r, 1.5, [metal, iron, '#516674'][i])
      o.rotation.x = halfPi
    }
  }
  box(392.5, 181, 32.5, 53, 26, 1.8, pale, 0.4)
  for (let i = 0; i < 3; i++) box(383, 181, 34.4 + i * 2, 15, 13, 2, i === 1 ? green : cream, 0.85)
  disc(409, 182, 34.35, 2.6, 9, blue)
  disc(409, 182, 43.35, 1.5, 2, white)
  for (const x of [446, 474]) {
    box(x, 178, 1, 25, 12, 9, teak, 1)
    box(x, 178, 10, 23, 10, 0.6, walnut)
    for (let i = -1; i <= 1; i++) pot(x + 7.7 * i, 178, 10.6, 0.56 + i * 0.16, '#937452')
  }
  lounge(543, 198, -1.25, '#b17449')
  disc(511, 194, 0.6, 6, 15, iron, 4.9)
  disc(511, 194, 15, 10, 1.6, pale)
  stack(511, 194, 16.6, 0.3)
  pot(563, 179, 0, 0.95, '#dcc29a')
  // Robotic vacuum with its docking station and purifier cylinder.
  box(220, 389, 0, 6, 17, 12, iron, 1.3)
  disc(229, 389, 0.25, 7.7, 3.3, white)
  disc(229, 389, 3.55, 3.1, 1.5, '#b8c3be')
  disc(229, 389, 5.05, 1.6, 0.2, iron)
  disc(464, 248, 0.1, 6.8, 23.5, white)
  disc(464, 248, 23.6, 5.9, 1, iron)
  for (let i = 0; i < 5; i++) box(464, 244 + i * 2, 24.6, 8, 0.6, 0.15, metal)
  // Combine static meshes by material. Preserve the separate addressable display.
  // Baking in plan units (before calibration) keeps shared parent transforms intact.
  sketch.updateMatrixWorld(true)
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  sketch.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const src = obj.geometry as THREE.BufferGeometry
    const baked = src.index ? src.toNonIndexed() : src.clone()
    baked.applyMatrix4(obj.matrixWorld)
    if (obj.name === 'screen') {
      const display = new THREE.Mesh(baked, (obj.material as THREE.Material).clone())
      display.name = 'screen'
      model.add(display)
    } else {
      const m = obj.material as THREE.Material
      const chunk = batches.get(m) ?? []
      chunk.push(baked)
      batches.set(m, chunk)
    }
  })
  for (const [paint, geometries] of batches) {
    const joined = mergeGeometries(geometries)
    for (const geo of geometries) geo.dispose()
    if (!joined) continue
    const part = new THREE.Mesh(joined, paint)
    part.name = paint === glass ? '卫浴玻璃' : paint === shadowMat ? '接触阴影' : '室内陈设'
    part.castShadow = part.receiveShadow = !paint.transparent
    model.add(part)
  }
  for (const geo of geos.values()) geo.dispose()
  parent.add(model)
}
