import {extraModel} from './MoreFurniture'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Piece } from './design'

export function makePiece(item: Piece, index: number, flat = false) {
  const { kind, color, w, d, h, x, z, angle } = item
  const extra=extraModel(item)
  if(extra){
   const bounds=new T.Box3().setFromObject(extra)
   const size=bounds.getSize(new T.Vector3()),c=bounds.getCenter(new T.Vector3())
   extra.position.set(-c.x,-bounds.min.y,-c.z)
   const group=new T.Group()
   group.add(extra)
   group.name=item.name
   group.scale.set(w/size.x,h/size.y,d/size.z)
   group.position.set(x,kind==='pendant'&&!flat?2.8-h:0,z)
   group.rotation.y=-angle*Math.PI/180
   group.traverse(o=>{o.userData.piece=index})
   return group
  }
  const g = new T.Group()
  g.name = item.name
  g.userData.piece = index
  g.position.set(x, 0, z)
  g.rotation.y = (-angle * Math.PI) / 180
  const mat = (c: string) =>
    new T.MeshStandardMaterial({ color: c, roughness: c === '#383f40' ? 0.42 : 0.8 })
  const part = (geo: T.BufferGeometry, c: string, a: number, b: number, y: number) => {
    const m = new T.Mesh(geo, mat(c))
    m.position.set(a, y, b)
    m.castShadow = m.receiveShadow = true
    m.userData.piece = index
    g.add(m)
    return m
  }
  const box = (a: number, b: number, y: number, s: number, t: number, v: number, c: string, r = 0) =>
    part(
      r
        ? new RoundedBoxGeometry(s, v, t, 2, Math.min(r, s * 0.45, t * 0.45, v * 0.45))
        : new T.BoxGeometry(s, v, t),
      c,
      a,
      b,
      y + v / 2,
    )
  const cylinder = (a: number, b: number, y: number, r: number, t: number, c: string) =>
    part(new T.CylinderGeometry(r, r, t, 36), c, a, b, y + t / 2)
  const cream = '#f7f1e7',
    walnut = '#70513d',
    iron = '#383f40'
  function legs(y: number) {
    for (const i of [-1, 1])
      for (const j of [-1, 1]) box(i * 0.405, j * 0.405, 0, 0.052, 0.055, y, walnut, 0.012)
  }
  if (kind === 'sofa') {
    legs(0.2)
    box(0, 0, 0.13, 0.99, 0.97, 0.255, color, 0.077)
    box(0, -0.407, 0.22, 1, 0.18, 0.77, color, 0.065)
    for (const s of [-1, 1]) {
      box(s * 0.215, 0.065, 0.35, 0.42, 0.79, 0.19, color, 0.066)
      box(s * 0.216, -0.29, 0.49, 0.42, 0.2, 0.47, color, 0.069).rotation.x = -0.14
      box(s * 0.456, 0.015, 0.19, 0.087, 0.93, 0.5, color, 0.044)
      const pillow = box(s * 0.318, -0.04, 0.52, 0.177, 0.166, 0.36, s === 1 ? '#cb8962' : cream, 0.075)
      pillow.rotation.set(-0.22, s * 0.26, s * 0.11)
    }
  } else if (kind === 'bed') {
    box(0, 0, 0.03, 1, 1, 0.31, walnut, 0.033)
    box(0, -0.46, 0, 1, 0.065, 1, color, 0.046)
    box(0, 0.02, 0.32, 0.97, 0.94, 0.2, cream, 0.066)
    box(0, 0.17, 0.49, 1, 0.65, 0.15, color, 0.07)
    box(0, 0.34, 0.634, 1, 0.19, 0.032, '#839789', 0.012)
    for (const s of [-1, 1]) box(s * 0.23, -0.3, 0.5, 0.406, 0.206, 0.138, cream, 0.08)
  } else if (kind === 'table' || kind === 'chair') {
    const chair = kind === 'chair'
    legs(chair ? 0.53 : 0.93)
    box(0, 0, chair ? 0.49 : 0.905, 1, 1, chair ? 0.12 : 0.095, color, 0.029)
    if (chair) {
      box(0, -0.445, 0.54, 0.94, 0.1, 0.46, color, 0.046)
      box(0, 0.026, 0.6, 0.95, 0.86, 0.052, '#e6d4b9', 0.025)
    } else if (h < 0.6) {
      box(0, 0, 0.29, 0.78, 0.8, 0.056, color)
      box(0.16, 0, 1, 0.21, 0.27, 0.053, '#b77b52', 0.012)
    }
  } else if (kind === 'cabinet' || kind === 'other') {
    box(0, -0.465, 0, 1, 0.06, 1, color)
    for (const i of [-1, 1]) box(i * 0.482, 0, 0, 0.036, 1, 1, color)
    for (let k = 0; k <= 4; k++) box(0, 0, 0.242 * k, 1, 1, 0.03, color)
    for (let k = 0; k < 4; k++)
      for (let j = 0; j < 4; j++)
        box(
          -0.34 + j * 0.1 + (k % 2) * 0.27,
          0.04,
          0.03 + 0.242 * k,
          0.085,
          0.64,
          0.124 + 0.02 * j,
          ['#655249', '#a9ac96', '#ecdac5', '#a46a4d'][(k + j) % 4],
        )
  } else if (kind === 'plant') {
    cylinder(0, 0, 0, 0.28, 0.31, '#d6996d')
    cylinder(0, 0, 0.27, 0.025, 0.58, walnut)
    for (let i = 0; i < 15; i++) {
      const m = part(
        new T.SphereGeometry(0.18, 10, 7),
        i % 2 ? color : '#719364',
        0.22 * Math.sin(i * 2.4),
        0.22 * Math.cos(i * 2.4),
        0.46 + i * 0.033,
      )
      m.scale.set(0.72, 0.63, 1.36)
      m.rotation.set(-0.21, i * 2.4, 0.1)
    }
  } else if (kind === 'rug') {
    box(0, 0, 0.005, 1, 1, 1, color, 0.04)
    for (const i of [-1, 1]) box(0.46 * i, 0, 1, 0.009, 0.94, 0.05, cream)
  } else if (kind === 'light' || kind === 'vacuum') {
    const m = cylinder(0, 0, 0, 0.49, 1, color)
    if (kind === 'light') {
      m.material.emissive.set('#ffedba')
      g.position.y = flat ? 0.028 : 2.8 - h
    } else cylinder(0.15, 0, 1, 0.145, 0.21, '#777d7a')
  } else if (kind === 'tv') {
    box(0, 0, 0, 1, 1, 1, iron, 0.03)
    box(0, 0.5, 0.027, 0.968, 0.05, 0.945, '#182c39')
    g.position.y = 0.79
  } else if (kind === 'curtain') {
    for (let i = 0; i < 26; i++)
      box((i - 12.5) / 26, 0.13 * Math.sin(i * 2), 0, 0.042, 0.69, 1, color, 0.018)
  } else {
    box(0, 0, 0, 1, 1, 1, color, 0.112)
    box(0, 0.496, 0.166, 0.76, 0.018, 0.107, iron)
    if (kind === 'camera') part(new T.SphereGeometry(0.21, 20, 14), '#132226', 0, 0.38, 0.56)
    g.position.y = flat ? 0 : kind === 'ac' ? 2.15 : kind === 'camera' ? 2.04 : kind === 'fan' ? 0 : 1.12
  }
  g.scale.set(w, h, d)
  return g
}
