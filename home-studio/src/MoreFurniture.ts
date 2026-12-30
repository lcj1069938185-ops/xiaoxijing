import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Piece, Product } from './design';

export const moreKinds: Record<string, string> = {
  toilet: '马桶', shower: '淋浴房', bathroomvanity: '浴室柜', washer: '洗衣机', fridge: '冰箱',
  kitchen: '橱柜灶台', singlesofa: '单人沙发', floorlamp: '落地灯', pendant: '吊灯', desk: '书桌',
  wardrobe: '衣柜', tvstand: '电视柜', kidsbed: '儿童床', shoecabinet: '鞋柜', dressingtable: '梳妆台',
};

export const moreProducts: Product[] = [
  { sku: 'mtoilet', name: '虹吸式马桶', kind: 'toilet', w: .4, d: .7, h: .78, color: '#ece8df', price: 1299 },
  { sku: 'mshower', name: '玻璃淋浴房', kind: 'shower', w: .95, d: .95, h: 2.05, color: '#3c464b', price: 3599 },
  { sku: 'mvanity', name: '镜柜浴室柜', kind: 'bathroomvanity', w: .85, d: .5, h: 1.3, color: '#a87956', price: 1899 },
  { sku: 'mwasher', name: '滚筒洗衣机', kind: 'washer', w: .6, d: .62, h: .85, color: '#e7e9e6', price: 2899 },
  { sku: 'mfridge', name: '法式多门冰箱', kind: 'fridge', w: .83, d: .72, h: 1.9, color: '#b9c2c4', price: 5499 },
  { sku: 'mkitchen', name: '橱柜灶台', kind: 'kitchen', w: 1.8, d: .66, h: .95, color: '#768778', price: 3999 },
  { sku: 'msofa', name: '单人沙发', kind: 'singlesofa', w: .9, d: .9, h: .82, color: '#b46f54', price: 1699 },
  { sku: 'mfloorlamp', name: '落地灯', kind: 'floorlamp', w: .46, d: .46, h: 1.62, color: '#d8c5a5', price: 599 },
  { sku: 'mpendant', name: '黄铜吊灯', kind: 'pendant', w: .55, d: .55, h: 1.05, color: '#3b4a58', price: 899 },
  { sku: 'mdesk', name: '实木书桌', kind: 'desk', w: 1.4, d: .66, h: .8, color: '#9b6c49', price: 1399 },
  { sku: 'mwardrobe', name: '四门衣柜', kind: 'wardrobe', w: 1.8, d: .6, h: 2.1, color: '#a67b58', price: 2699 },
  { sku: 'mtvstand', name: '岩板电视柜', kind: 'tvstand', w: 1.8, d: .42, h: .48, color: '#6f8069', price: 1499 },
  { sku: 'mkidsbed', name: '童趣儿童床', kind: 'kidsbed', w: 1.05, d: 2.05, h: 1.15, color: '#7fa6a4', price: 1899 },
  { sku: 'mshoecabinet', name: '翻斗鞋柜', kind: 'shoecabinet', w: 1, d: .36, h: 1.05, color: '#b58a63', price: 899 },
  { sku: 'mdressingtable', name: '椭圆镜梳妆台', kind: 'dressingtable', w: 1.05, d: .46, h: 1.55, color: '#c8a27e', price: 1799 },
];

type G = T.Group; type V = [number, number, number];
const H = Math.PI / 2;
const std = (c: T.ColorRepresentation, rough = .62, metal = 0, o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...o });
const tone = (c: string, to: string, t: number) => '#' + new T.Color(c).lerp(new T.Color(to), t).getHexString();
const add = (g: G, geo: T.BufferGeometry, mat: T.Material, p: V, r: V = [0, 0, 0]) => { const m = new T.Mesh(geo, mat); m.position.set(p[0], p[1], p[2]); m.rotation.set(r[0], r[1], r[2]); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
const box = (g: G, w: number, h: number, d: number, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => add(g, new T.BoxGeometry(w, h, d), mat, [x, y, z], [rx, ry, rz]);
const rb = (g: G, w: number, h: number, d: number, r: number, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => add(g, new RoundedBoxGeometry(w, h, d, 3, Math.max(.001, Math.min(r, w / 2, h / 2, d / 2) * .9)), mat, [x, y, z], [rx, ry, rz]);
const cy = (g: G, rt: number, rbot: number, h: number, seg: number, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => add(g, new T.CylinderGeometry(rt, rbot, h, seg), mat, [x, y, z], [rx, ry, rz]);
const sp = (g: G, r: number, mat: T.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const m = add(g, new T.SphereGeometry(r, 24, 16), mat, [x, y, z]); m.scale.set(sx, sy, sz); return m; };
const tor = (g: G, r: number, tube: number, mat: T.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1) => { const m = add(g, new T.TorusGeometry(r, tube, 10, 36), mat, [x, y, z], [rx, ry, rz]); m.scale.set(sx, sy, 1); return m; };
const hring = (g: G, r: number, tube: number, mat: T.Material, x: number, y: number, z: number, sx = 1, sz = 1) => tor(g, r, tube, mat, x, y, z, H, 0, 0, sx, sz);
const make = (build: (g: G, c: string) => void) => (item: Piece) => { const g = new T.Group(); build(g, item.color || '#b0a89c'); return g; };

const toilet = make((g, c) => {
  const cer = std(tone(c, '#ffffff', .45), .2), cer2 = std(tone(c, '#8d8982', .2), .27), dark = std('#25292c', .4, .15), chrome = std('#dfe4e6', .16, .92), water = std('#a9d3de', .08, .15);
  rb(g, .78, .12, .72, .09, cer2, 0, .06, -.02); rb(g, .64, .36, .62, .16, cer, 0, .24, -.02); rb(g, .92, .28, .88, .14, cer, 0, .47, .02);
  hring(g, .38, .035, std(tone(c, '#ffffff', .6), .22), 0, .632, .095, 1.06, .774);
  sp(g, .31, dark, 0, .628, .09, .88, .07, .74); sp(g, .23, water, 0, .633, .09, .92, .065, .8);
  rb(g, .92, .45, .28, .075, cer, 0, .715, -.325); rb(g, .95, .05, .32, .03, std(tone(c, '#ffffff', .65), .22), 0, .959, -.32);
  rb(g, .28, .008, .14, .004, chrome, 0, .988, -.32); cy(g, .046, .046, .006, 24, chrome, -.07, .993, -.32); cy(g, .046, .046, .006, 24, chrome, .07, .993, -.32);
  rb(g, .05, .035, .06, .012, chrome, -.17, .635, -.21); rb(g, .05, .035, .06, .012, chrome, .17, .635, -.21);
});
const shower = make((g, c) => {
  const frame = std(tone(c, '#15191c', .45), .32, .7), chrome = std('#d8dde0', .16, .92), glass = std('#cfe7ee', .06, .08, { transparent: true, opacity: .26, depthWrite: false }), tray = std(tone(c, '#d7d4cc', .35), .45), dark = std('#22292d', .35, .3);
  rb(g, .94, .06, .94, .035, tray, 0, .03, 0); cy(g, .045, .045, .012, 24, dark, .3, .063, .3);
  rb(g, .85, .86, .025, .01, glass, 0, .52, -.435); rb(g, .025, .86, .85, .01, glass, .435, .52, 0);
  box(g, .9, .036, .04, frame, 0, .968, -.445); box(g, .04, .036, .88, frame, .445, .968, 0);
  rb(g, .04, .915, .04, .012, frame, .445, .5075, -.445); rb(g, .04, .915, .04, .012, frame, -.445, .5075, -.445);
  box(g, .88, .03, .04, frame, 0, .075, -.445); box(g, .04, .03, .86, frame, .445, .075, 0);
  cy(g, .024, .026, .66, 18, chrome, .1, .52, -.35); cy(g, .022, .022, .34, 18, chrome, .1, .89, -.205, H);
  cy(g, .17, .15, .035, 36, chrome, .1, .86, -.03); cy(g, .125, .125, .012, 32, dark, .1, .839, -.03);
  rb(g, .2, .075, .075, .03, chrome, .1, .47, -.35); cy(g, .034, .038, .045, 24, chrome, -.02, .47, -.305, H); cy(g, .034, .038, .045, 24, chrome, .22, .47, -.305, H);
  rb(g, .07, .05, .05, .02, chrome, -.19, .42, -.345); cy(g, .022, .018, .19, 16, chrome, -.19, .58, -.345, 0, 0, -.08); rb(g, .065, .035, .06, .016, chrome, -.2, .68, -.345);
  const hose = new T.CatmullRomCurve3([new T.Vector3(-.19, .67, -.345), new T.Vector3(-.27, .58, -.34), new T.Vector3(-.25, .44, -.34), new T.Vector3(-.15, .42, -.34)]);
  add(g, new T.TubeGeometry(hose, 16, .011, 8, false), chrome, [0, 0, 0]);
  rb(g, .28, .018, .1, .008, glass, -.29, .6, -.34); rb(g, .012, .05, .012, .005, chrome, -.425, .575, -.39); rb(g, .012, .05, .012, .005, chrome, -.155, .575, -.39);
});
const bathroomvanity = make((g, c) => {
  const wood = std(c, .55), door = std(tone(c, '#f5e8d6', .1), .58), edge = std(tone(c, '#3b2a20', .35), .5), stone = std('#e8e3da', .24), ceramic = std('#f4f3ee', .16), chrome = std('#dde2e3', .15, .92), brass = std('#c6a15e', .28, .82), mirror = std('#bed3da', .05, .9), glow = std('#ffe2a8', .4, 0, { emissive: '#ffd98a', emissiveIntensity: .55 }), water = std('#b5dbe2', .12, .1);
  for (const x of [-.36, .36]) for (const z of [-.32, .32]) cy(g, .018, .024, .09, 14, brass, x, .045, z);
  rb(g, .88, .48, .84, .04, wood, 0, .33, -.03);
  for (const x of [-.22, .22]) { rb(g, .42, .42, .04, .02, door, x, .33, .405); rb(g, .31, .31, .018, .012, edge, x, .33, .428); rb(g, .022, .18, .028, .009, brass, x + (x < 0 ? .15 : -.15), .35, .442); }
  rb(g, .95, .055, .95, .024, stone, 0, .5975, -.005);
  const basin = cy(g, .255, .2, .125, 36, ceramic, 0, .6675, .06); basin.scale.set(1.16, 1, 1.3);
  sp(g, .185, water, 0, .724, .06, 1.05, .05, 1.22); hring(g, .225, .026, ceramic, 0, .731, .06, 1.18, 1.36);
  cy(g, .026, .032, .2, 18, chrome, 0, .725, -.34); rb(g, .06, .055, .38, .025, chrome, 0, .82, -.165); cy(g, .022, .02, .07, 16, chrome, 0, .79, .015);
  rb(g, .055, .018, .1, .008, brass, .12, .78, -.34, 0, .3, 0);
  rb(g, .82, .225, .05, .025, brass, 0, .8675, -.435); rb(g, .86, .245, .02, .02, glow, 0, .8675, -.452); rb(g, .74, .155, .022, .02, mirror, 0, .8675, -.407);
});
const washer = make((g, c) => {
  const body = std(c, .38, .08), top = std(tone(c, '#ffffff', .35), .32, .12), panel = std(tone(c, '#1c2630', .72), .35, .25), chrome = std('#dfe4e6', .16, .9), dark = std('#22282c', .4, .25), glass = std('#2e4652', .08, .4), led = std('#7ad6f2', .2, .1, { emissive: '#4cc7ee', emissiveIntensity: .8 });
  for (const x of [-.35, .35]) for (const z of [-.28, .28]) cy(g, .035, .038, .07, 16, dark, x, .035, z);
  rb(g, .94, .9, .88, .05, body, 0, .515, -.02); rb(g, .94, .035, .88, .016, top, 0, .967, -.02);
  rb(g, .86, .14, .05, .022, panel, 0, .885, .425); cy(g, .06, .06, .045, 32, chrome, -.27, .885, .462, H); box(g, .012, .04, .012, dark, -.27, .885, .487);
  rb(g, .2, .07, .016, .008, std('#123445', .15, .1, { emissive: '#1e5f7a', emissiveIntensity: .25 }), .02, .885, .457);
  rb(g, .035, .025, .008, .004, led, -.04, .885, .467); rb(g, .035, .025, .008, .004, led, .015, .885, .467); rb(g, .035, .025, .008, .004, led, .07, .885, .467);
  for (const x of [.17, .23, .29]) rb(g, .04, .035, .022, .012, chrome, x, .885, .45);
  tor(g, .35, .014, chrome, 0, .44, .447, 0, 0, 0, 1, .74); tor(g, .33, .038, std(tone(c, '#8e9698', .35), .28, .55), 0, .44, .458, 0, 0, 0, 1, .74);
  const gl = cy(g, .3, .3, .025, 40, glass, 0, .44, .455, H); gl.scale.z = .74; tor(g, .14, .012, std('#9bb6c0', .12, .6), 0, .44, .466, 0, 0, 0, 1, .74);
  rb(g, .035, .1, .03, .014, chrome, .26, .44, .474); rb(g, .16, .1, .015, .01, dark, -.32, .16, .43);
});
const fridge = make((g, c) => {
  const steel = std(c, .32, .58), door = std(tone(c, '#ffffff', .16), .3, .55), dark = std(tone(c, '#161d21', .6), .36, .35), handle = std('#dfe3e5', .22, .92), chrome = std('#cfd5d8', .2, .9), glow = std('#7fdcf5', .2, .1, { emissive: '#45c8ef', emissiveIntensity: .8 });
  for (const x of [-.36, .36]) for (const z of [-.28, .28]) cy(g, .035, .035, .065, 14, dark, x, .0325, z);
  rb(g, .92, .93, .88, .055, steel, 0, .53, -.015); box(g, .86, .018, .015, dark, 0, .076, .432);
  box(g, .02, .63, .02, dark, 0, .66, .429); box(g, .9, .022, .02, dark, 0, .338, .429);
  rb(g, .44, .625, .05, .035, door, -.228, .66, .448); rb(g, .44, .625, .05, .035, door, .228, .66, .448); rb(g, .9, .25, .06, .035, door, 0, .21, .449);
  rb(g, .24, .23, .016, .014, dark, -.24, .7, .472); rb(g, .14, .055, .008, .004, glow, -.24, .755, .478); rb(g, .04, .028, .025, .01, chrome, -.24, .67, .478);
  for (const x of [-.055, .055]) { cy(g, .014, .014, .34, 18, handle, x, .67, .476); cy(g, .01, .01, .035, 10, handle, x, .57, .456, H); cy(g, .01, .01, .035, 10, handle, x, .77, .456, H); }
  rb(g, .58, .034, .028, .012, handle, 0, .28, .479); rb(g, .05, .05, .022, .012, handle, -.24, .28, .464); rb(g, .05, .05, .022, .012, handle, .24, .28, .464); rb(g, .1, .022, .008, .004, chrome, .23, .94, .473);
});
const kitchen = make((g, c) => {
  const cab = std(c, .55), doorM = std(tone(c, '#f4eadb', .12), .55), panel = std(tone(c, '#2d2a25', .22), .6), dark = std(tone(c, '#181a18', .72), .45, .2), stone = std('#d9d5cc', .32), brass = std('#c8a15e', .28, .85), steel = std('#d9dde0', .2, .92), black = std('#181b1d', .18, .3), iron = std('#25282a', .5, .5), ovenGlass = std('#111a20', .08, .45), glow = std('#6ecbe0', .2, .1, { emissive: '#3fb5d4', emissiveIntensity: .7 }), basin = std('#4c5558', .35, .65);
  box(g, .92, .07, .84, dark, 0, .035, -.01); rb(g, .94, .76, .88, .03, cab, 0, .45, -.01);
  rb(g, .97, .06, .95, .022, stone, 0, .86, -.005); rb(g, .95, .1, .04, .015, stone, 0, .94, -.46);
  rb(g, .29, .7, .04, .02, doorM, -.305, .45, .445); rb(g, .205, .56, .014, .012, panel, -.305, .44, .464); rb(g, .02, .2, .024, .008, brass, -.185, .47, .473);
  for (const y of [.2125, .4525, .6925]) { rb(g, .29, .225, .04, .02, doorM, 0, y, .445); rb(g, .22, .16, .012, .01, panel, 0, y, .464); rb(g, .14, .02, .024, .009, brass, 0, y, .475); }
  rb(g, .29, .7, .04, .025, black, .305, .45, .447); rb(g, .24, .43, .018, .015, ovenGlass, .305, .4, .465); rb(g, .25, .032, .03, .012, steel, .305, .683, .475);
  rb(g, .13, .04, .008, .004, glow, .305, .767, .467); cy(g, .018, .018, .02, 16, steel, .245, .767, .467, H); cy(g, .018, .018, .02, 16, steel, .365, .767, .467, H);
  rb(g, .36, .024, .74, .012, black, .18, .902, .04);
  for (const x of [.09, .27]) for (const z of [-.12, .2]) { hring(g, .048, .01, iron, x, .916, z, 1, 3); const cap = cy(g, .035, .035, .014, 20, iron, x, .917, z); cap.scale.z = 3; }
  for (const x of [.06, .14, .22, .3]) { cy(g, .016, .016, .022, 16, iron, x, .921, .378); cy(g, .01, .01, .008, 12, steel, x, .934, .378); }
  rb(g, .27, .02, .56, .012, steel, -.28, .899, .04); rb(g, .22, .012, .5, .009, basin, -.28, .906, .04); cy(g, .02, .02, .006, 16, steel, -.28, .913, .18);
  cy(g, .022, .026, .1, 16, brass, -.28, .94, -.36); rb(g, .045, .044, .25, .02, brass, -.28, .974, -.235); cy(g, .018, .016, .07, 16, brass, -.28, .949, -.115);
});
const singlesofa = make((g, c) => {
  const fab = std(c, .92), seat = std(tone(c, '#ffffff', .08), .9), piping = std(tone(c, '#2a1e18', .35), .85), accent = std(tone(c, '#f4e6ce', .68), .88), wood = std('#6b4a33', .55);
  for (const x of [-.36, .36]) for (const z of [-.37, .37]) cy(g, .028, .04, .12, 16, wood, x, .06, z);
  rb(g, .88, .24, .92, .12, fab, 0, .22, 0); rb(g, .86, .66, .22, .11, fab, 0, .61, -.35);
  for (const x of [-.412, .412]) { rb(g, .165, .4, .9, .075, fab, x, .43, .01); cy(g, .082, .082, .92, 24, fab, x, .658, 0, H); }
  rb(g, .66, .18, .64, .085, seat, 0, .41, .13); rb(g, .64, .46, .15, .07, seat, 0, .69, -.205, -.1);
  rb(g, .3, .3, .11, .055, accent, .15, .665, -.09, .05, .25, -.12); rb(g, .8, .022, .018, .009, piping, 0, .125, .458);
});
const floorlamp = make((g, c) => {
  const brass = std('#c8a15e', .28, .85), baseM = std(tone(c, '#1d1b18', .72), .45, .45), linen = std(tone(c, '#fff7e6', .55), .9, 0, { side: T.DoubleSide, emissive: '#ffd99a', emissiveIntensity: .3, transparent: true, opacity: .84, depthWrite: false }), bulb = std('#fff1cd', .35, 0, { emissive: '#fff0c4', emissiveIntensity: 1.8 });
  cy(g, .34, .37, .055, 40, baseM, 0, .0275, 0); hring(g, .345, .014, brass, 0, .062, 0);
  cy(g, .02, .026, .66, 18, brass, 0, .39, 0); cy(g, .035, .035, .022, 20, brass, 0, .24, 0); cy(g, .032, .032, .02, 20, brass, 0, .56, 0);
  add(g, new T.CylinderGeometry(.36, .46, .32, 48, 1, true), linen, [0, .8, 0]); hring(g, .36, .012, brass, 0, .96, 0); hring(g, .46, .012, brass, 0, .64, 0);
  sp(g, .085, bulb, 0, .77, 0); cy(g, .018, .03, .035, 18, brass, 0, .976, 0); rb(g, .045, .028, .045, .012, baseM, .025, .6, 0);
});
const pendant = make((g, c) => {
  const metal = std(c, .34, .55, { side: T.DoubleSide }), brass = std('#c8a15e', .28, .85), inner = std('#ffe2ac', .5, 0, { side: T.BackSide, emissive: '#ffd28a', emissiveIntensity: .65 }), bulb = std('#fff2cc', .3, 0, { emissive: '#ffe3a3', emissiveIntensity: 1.8 });
  cy(g, .14, .19, .03, 32, std(tone(c, '#1c2328', .55), .36, .6), 0, .985, 0); cy(g, .05, .06, .025, 24, brass, 0, .958, 0);
  cy(g, .014, .014, .205, 14, brass, 0, .8725, 0); sp(g, .028, brass, 0, .9, 0); sp(g, .022, brass, 0, .8, 0); cy(g, .09, .13, .055, 28, brass, 0, .748, 0);
  add(g, new T.SphereGeometry(.45, 48, 20, 0, Math.PI * 2, 0, H), metal, [0, .32, 0]); add(g, new T.SphereGeometry(.43, 48, 20, 0, Math.PI * 2, 0, H), inner, [0, .318, 0]);
  hring(g, .45, .018, brass, 0, .32, 0); hring(g, .416, .008, brass, 0, .5, 0); hring(g, .321, .008, brass, 0, .64, 0); sp(g, .095, bulb, 0, .47, 0);
});
const desk = make((g, c) => {
  const wood = std(c, .55), top = std(tone(c, '#f4e8d4', .18), .5), drawer = std(tone(c, '#f5e6d2', .12), .55), dark = std(tone(c, '#201915', .55), .4, .5), brass = std('#c8a15e', .28, .85), leather = std('#54483e', .72), paper = std('#e8e0d2', .85), bookA = std('#b06a4d', .75), bookB = std('#3e5a65', .75);
  rb(g, .96, .055, .92, .028, top, 0, .9125, 0); rb(g, .88, .12, .82, .025, wood, 0, .825, -.01);
  for (const x of [-.41, .41]) for (const z of [-.36, .36]) { rb(g, .055, .82, .055, .012, wood, x, .41, z); cy(g, .035, .036, .06, 16, brass, x, .03, z); }
  box(g, .78, .03, .03, dark, 0, .22, -.36); box(g, .03, .03, .72, dark, -.41, .22, 0); box(g, .03, .03, .72, dark, .41, .22, 0);
  for (const x of [-.245, .245]) { rb(g, .33, .105, .035, .018, drawer, x, .826, .414); rb(g, .13, .016, .026, .008, brass, x, .826, .445); }
  rb(g, .14, .09, .035, .016, drawer, 0, .825, .414); sp(g, .017, brass, 0, .825, .444, 1, 1, .7);
  rb(g, .4, .008, .28, .02, leather, -.12, .944, .08); rb(g, .15, .01, .22, .005, paper, -.1, .953, .08); cy(g, .006, .006, .21, 10, dark, -.02, .964, .07, H);
  rb(g, .17, .03, .34, .008, bookA, -.3, .955, -.14, 0, .1, 0); rb(g, .15, .022, .3, .007, bookB, -.3, .981, -.14, 0, .15, 0);
  const cup = cy(g, .04, .032, .055, 20, brass, .37, .9675, -.27); cup.scale.z = 2.2; cy(g, .006, .007, .07, 8, bookB, .365, .965, -.27, 0, 0, .22); cy(g, .006, .007, .07, 8, bookA, .375, .965, -.265, 0, 0, -.18);
  const gr = cy(g, .022, .022, .01, 24, dark, -.4, .943, -.36); gr.scale.z = 2.1;
});
const wardrobe = make((g, c) => {
  const wood = std(c, .55), doorM = std(tone(c, '#f3e6d4', .1), .56), panelM = std(tone(c, '#3a2a20', .22), .58), trim = std(tone(c, '#2b2019', .4), .46), brass = std('#c8a15e', .28, .85), dark = std(tone(c, '#1a1512', .6), .5);
  rb(g, .94, .08, .88, .02, dark, 0, .04, -.01); rb(g, .95, .84, .88, .035, wood, 0, .5, -.01);
  rb(g, .975, .065, .93, .022, trim, 0, .95, -.01); rb(g, .99, .03, .96, .012, trim, 0, .982, -.01);
  for (const x of [-.477, .477]) rb(g, .025, .84, .9, .01, trim, x, .5, -.01);
  for (const x of [-.3525, -.1175, .1175, .3525]) {
    rb(g, .2235, .7, .05, .02, doorM, x, .55, .438); rb(g, .158, .58, .018, .014, panelM, x, .55, .464);
    rb(g, .2235, .1, .04, .018, doorM, x, .14, .438); rb(g, .17, .055, .014, .01, panelM, x, .14, .462); rb(g, .1, .015, .022, .007, brass, x, .14, .474);
  }
  for (const x of [-.265, -.205, .205, .265]) rb(g, .022, .2, .024, .009, brass, x, .56, .482);
});
const tvstand = make((g, c) => {
  const wood = std(c, .5), topM = std(tone(c, '#2b211b', .38), .45), doorM = std(tone(c, '#f0e2cf', .25), .55), slat = std(tone(c, '#f7ecd9', .35), .55), brass = std('#c8a15e', .28, .85), dark = std(tone(c, '#1d1916', .6), .42, .5), vaseM = std(tone(c, '#f1e7d8', .65), .3), bookA = std('#d7b98e', .85), bookB = std('#9e5f48', .82);
  for (const x of [-.36, .36]) for (const z of [-.34, .34]) { cy(g, .024, .03, .12, 14, dark, x, .06, z); cy(g, .033, .033, .022, 16, brass, x, .011, z); }
  rb(g, .94, .66, .86, .04, wood, 0, .45, -.02); rb(g, .97, .055, .94, .022, topM, 0, .8075, -.01);
  for (const x of [-.305, 0, .305]) {
    rb(g, .292, .56, .04, .022, doorM, x, .46, .422);
    for (const d of [-.104, -.052, 0, .052, .104]) rb(g, .03, .46, .024, .012, slat, x + d, .445, .449);
    rb(g, .11, .018, .024, .008, brass, x, .708, .468);
  }
  const v = cy(g, .026, .045, .13, 28, vaseM, -.3, .9, .05); v.scale.z = 4; const nk = cy(g, .026, .033, .045, 24, vaseM, -.3, .9675, .05); nk.scale.z = 3.6;
  hring(g, .036, .008, brass, -.3, .988, .05, 1, 3.8); rb(g, .16, .045, .42, .01, bookA, .27, .8575, -.03, 0, .08, 0); rb(g, .14, .04, .36, .009, bookB, .27, .9, -.02, 0, -.1, 0);
});
const kidsbed = make((g, c) => {
  const frame = std(c, .6), trim = std(tone(c, '#f7ead4', .55), .62), sheet = std('#f6f1e6', .92), blanket = std(tone(c, '#f4e3cc', .45), .9), blanketL = std(tone(c, '#ffffff', .55), .9), pillow = std(tone(c, '#ffffff', .82), .9), wood = std('#b8875f', .55), woodD = std('#8a6448', .55), plush = std('#c99868', .95), cream = std('#f1ddc0', .92), eye = std('#272321', .4), pane = std('#ffe2a0', .4, 0, { emissive: '#ffd27a', emissiveIntensity: .6 });
  for (const x of [-.36, .36]) for (const z of [-.39, .39]) { cy(g, .036, .044, .12, 16, wood, x, .06, z); cy(g, .046, .05, .05, 14, woodD, x, .025, z); }
  rb(g, .88, .2, .94, .06, frame, 0, .22, 0); rb(g, .8, .18, .88, .07, sheet, 0, .39, 0);
  rb(g, .83, .1, .58, .045, blanket, 0, .477, .17); rb(g, .84, .045, .07, .03, blanketL, 0, .514, -.115); rb(g, .7, .006, .025, .006, blanketL, 0, .53, .17);
  rb(g, .56, .14, .28, .07, pillow, -.02, .56, -.27, -.1); rb(g, .045, .045, .72, .022, trim, .445, .71, .095); rb(g, .04, .035, .68, .016, trim, .445, .375, .095);
  for (const z of [-.24, .43]) rb(g, .045, .38, .045, .018, trim, .445, .52, z); for (const z of [-.13, -.02, .09, .2, .31]) cy(g, .014, .014, .31, 12, trim, .445, .53, z);
  const sh = new T.Shape(); sh.moveTo(-.445, .35); sh.lineTo(.445, .35); sh.lineTo(.445, .72); sh.lineTo(0, .96); sh.lineTo(-.445, .72); sh.closePath();
  const hole = new T.Path(); hole.absarc(0, .7, .09, 0, Math.PI * 2, true); sh.holes.push(hole);
  add(g, new T.ExtrudeGeometry(sh, { depth: .055, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2, curveSegments: 24 }), frame, [0, 0, -.46]);
  cy(g, .105, .105, .008, 32, pane, 0, .7, -.452, H); rb(g, .18, .012, .012, .005, trim, 0, .7, -.438); rb(g, .012, .18, .012, .005, trim, 0, .7, -.438);
  const ang = .494; rb(g, .51, .036, .04, .016, trim, -.2225, .84, -.385, 0, 0, ang); rb(g, .51, .036, .04, .016, trim, .2225, .84, -.385, 0, 0, -ang);
  sp(g, .08, plush, .18, .605, -.02, 1, 1.05, .52); sp(g, .065, plush, .18, .69, -.03, 1, 1, .52); sp(g, .026, plush, .13, .738, -.03, 1, 1, .52); sp(g, .026, plush, .23, .738, -.03, 1, 1, .52);
  sp(g, .03, cream, .18, .676, .003, 1, 1, .52); sp(g, .012, eye, .18, .689, .0135, 1, .85, .52); sp(g, .009, eye, .154, .718, .001, 1, 1, .52); sp(g, .009, eye, .206, .718, .001, 1, 1, .52);
});
const shoecabinet = make((g, c) => {
  const wood = std(c, .55), doorM = std(tone(c, '#f5e8d5', .12), .56), topM = std(tone(c, '#2a211a', .35), .46), slat = std(tone(c, '#f8eedf', .35), .55), brass = std('#c8a15e', .28, .85), dark = std(tone(c, '#1b1714', .6), .5), ceramic = std('#e9e3d8', .28), soil = std('#4b3d33', .9), green = std('#6f8f65', .85), terra = std('#b77a5e', .7), sole = std('#2d2a27', .65), leatherA = std('#c79a6c', .7), leatherB = std('#6f4a3a', .72), leatherC = std('#d8c7ae', .72);
  for (const x of [-.38, .38]) for (const z of [-.34, .34]) cy(g, .026, .034, .14, 16, dark, x, .07, z);
  rb(g, .94, .05, .9, .02, wood, 0, .165, -.005);
  [-.34, -.23, -.055, .055, .23, .34].forEach((x, i) => { const upper = i < 2 ? leatherA : i < 4 ? leatherC : leatherB; rb(g, .1, .03, .66, .014, sole, x, .208, .045); rb(g, .085, .065, .4, .03, upper, x, .255, .05); sp(g, .045, upper, x, .248, .265, 1, .8, 1.45); });
  rb(g, .94, .56, .88, .04, wood, 0, .6, -.015); rb(g, .97, .05, .92, .02, topM, 0, .905, -.01);
  for (const x of [-.23, .23]) {
    rb(g, .44, .52, .04, .02, doorM, x, .6, .44); for (const d of [-.16, -.08, 0, .08, .16]) rb(g, .03, .45, .024, .012, slat, x + d, .6, .467);
    rb(g, .12, .018, .024, .008, brass, x + (x < 0 ? .13 : -.13), .76, .474);
  }
  const bowl = cy(g, .09, .065, .04, 36, ceramic, -.27, .95, .02); bowl.scale.z = 3; const inner = cy(g, .075, .075, .006, 36, dark, -.27, .972, .02); inner.scale.z = 3; hring(g, .085, .012, brass, -.27, .971, .02, 1, 3);
  rb(g, .035, .008, .12, .004, brass, -.28, .978, .01); sp(g, .013, brass, -.28, .979, .04, 1, 1, 2.2);
  const pot = cy(g, .045, .035, .042, 24, terra, .27, .951, -.1); pot.scale.z = 2.8; const soilM = cy(g, .038, .038, .006, 24, soil, .27, .974, -.1); soilM.scale.z = 2.8;
  sp(g, .03, green, .27, .986, -.1, 1, .45, 2.6); sp(g, .024, green, .245, .986, -.045, 1, .45, 2.6); sp(g, .024, green, .295, .986, -.155, 1, .45, 2.6);
});
const dressingtable = make((g, c) => {
  const wood = std(c, .55), topM = std(tone(c, '#f5e8d6', .16), .52), brass = std('#c8a15e', .28, .85), mirrorM = std('#c1d5da', .05, .9), glassBottle = std('#b9d4da', .08, .25, { transparent: true, opacity: .55, depthWrite: false }), bottle2 = std('#e7b7a5', .08, .2, { transparent: true, opacity: .6, depthWrite: false }), velvet = std(tone(c, '#7c4650', .55), .86), velvetL = std(tone(c, '#a25d67', .5), .86);
  for (const x of [-.39, .39]) for (const z of [-.36, .36]) { cy(g, .025, .04, .42, 18, wood, x, .23, z); cy(g, .038, .04, .04, 18, brass, x, .02, z); }
  for (const x of [-.36, .36]) { rb(g, .2, .11, .82, .025, wood, x, .385, -.01); rb(g, .18, .085, .035, .016, topM, x, .385, .405); cy(g, .014, .014, .025, 18, brass, x, .385, .427, H); }
  box(g, .34, .09, .04, wood, 0, .395, -.42); rb(g, .94, .05, .94, .022, topM, 0, .465, -.005);
  sp(g, .23, wood, 0, .74, -.446, 1.3, .97, .05); sp(g, .24, mirrorM, 0, .74, -.425, 1.25, .93, .08); tor(g, .24, .02, brass, 0, .742, -.424, 0, 0, 0, 1.3, .95); sp(g, .02, brass, 0, .978, -.422);
  rb(g, .17, .07, .35, .025, velvet, -.32, .525, -.05); rb(g, .17, .028, .35, .018, velvetL, -.32, .574, -.05); rb(g, .03, .025, .015, .006, brass, -.32, .53, .132);
  rb(g, .24, .012, .22, .012, brass, .315, .496, .065); rb(g, .065, .08, .12, .025, glassBottle, .27, .542, .07); cy(g, .018, .022, .045, 20, brass, .27, .604, .07);
  rb(g, .055, .065, .1, .022, bottle2, .36, .536, .07); cy(g, .015, .018, .035, 18, brass, .36, .585, .07);
});

const builders: Record<string, (item: Piece) => T.Group> = { toilet, shower, bathroomvanity, washer, fridge, kitchen, singlesofa, floorlamp, pendant, desk, wardrobe, tvstand, kidsbed, shoecabinet, dressingtable };
export function extraModel(item: Piece): T.Group | null { const build = builders[item.kind]; return build ? build(item) : null; }
