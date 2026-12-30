// The 3D mini world behind every page: the HOMICARE workshop, vans on the road and
// houses being sprayed. Slow and quiet on purpose. Only loaded in the browser.
//
// Kept light for phones: 30 frames a second, shadows drawn once per time of day
// (moving things carry a simple dark patch instead), and nothing runs while hidden.
import * as THREE from 'three'
import type { Sky } from '@/lib/sky'

type V3 = [number, number, number]
type Look = { bg: string; sun: string; sunI: number; sunAt: V3; sky: string; ground: string; hemiI: number; expo: number; lights: number }
const LOOK: Record<Sky, Look> = {
  dawn:  { bg: '#C9A27C', sun: '#FFC79A', sunI: 3.0, sunAt: [70, 34, 40],  sky: '#FFD9D0', ground: '#8A7A4A', hemiI: 1.5, expo: 1.0,  lights: 0.35 },
  day:   { bg: '#8F9058', sun: '#FFDDB0', sunI: 2.9, sunAt: [-56, 44, 44], sky: '#DCE6EA', ground: '#7E7A4C', hemiI: 1.35, expo: 0.86, lights: 0 },
  dusk:  { bg: '#A06A4A', sun: '#FF9A54', sunI: 3.3, sunAt: [-72, 27, 34], sky: '#E7B6C4', ground: '#6E5A3C', hemiI: 1.2, expo: 0.98, lights: 0.8 },
  night: { bg: '#1B2840', sun: '#A9C0E8', sunI: 1.5, sunAt: [-40, 60, 30], sky: '#7F97C4', ground: '#4A4650', hemiI: 1.5, expo: 1.05,  lights: 1 },
}

// Where the camera rests for each tab: [look-at x, z, distance, turn in degrees].
const SPOTS: Record<string, [number, number, number, number]> = {
  '/': [1, 1, 126, 0], '/calendar': [30, 20, 108, 8], '/payment': [8, 6, 112, -7], '/tasks': [32, -4, 108, 10],
  '/machineries': [6, 12, 100, 4], '/material': [-4, -2, 92, -9], '/login': [6, 6, 136, 0],
}

export type World = { setSky: (s: Sky) => void; goTo: (path: string) => void; dispose: () => void }

export function createWorld(canvas: HTMLCanvasElement, sky: Sky, path: string, still: boolean): World {
  const phone = Math.min(window.innerWidth, window.innerHeight) < 600
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 1.5))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  const scene = new THREE.Scene()
  scene.background = new THREE.Color()
  scene.fog = new THREE.Fog('#fff', 150, 330)
  const camera = new THREE.PerspectiveCamera(27, 1, 1, 500)
  const hemi = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(phone ? 2048 : 3072, phone ? 2048 : 3072)
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 260 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.12
  scene.add(hemi, sun)

  // ---- building blocks ----
  const mats = new Map<string, THREE.MeshLambertMaterial>()
  const mat = (c: string) => {
    let m = mats.get(c)
    if (!m) mats.set(c, (m = new THREE.MeshLambertMaterial({ color: c, flatShading: true })))
    return m
  }
  const glow = (c: string) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0 })
  const windowLit = glow('#FFC766'), lampLit = glow('#FFE2A6'), headLit = glow('#FFF1CC')
  const box = new THREE.BoxGeometry(1, 1, 1)
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 18)
  const cone = new THREE.ConeGeometry(1, 1, 18)
  const ball = new THREE.IcosahedronGeometry(1, 2)
  // A triangular prism, 1 x 1 x 1, for house roofs.
  const gable = new THREE.BufferGeometry()
  {
    const a: V3 = [-.5, 0, .5], b: V3 = [.5, 0, .5], c: V3 = [0, 1, .5], d: V3 = [-.5, 0, -.5], e: V3 = [.5, 0, -.5], f: V3 = [0, 1, -.5]
    gable.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, e, d, f, b, e, f, b, f, c, d, a, c, d, c, f, a, d, e, a, e, b].flat(), 3))
    gable.computeVertexNormals()
  }
  function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: string | THREE.Material, at: V3, size: V3, shadow = true) {
    const o = new THREE.Mesh(geo, typeof m === 'string' ? mat(m) : m)
    o.position.set(...at); o.scale.set(...size)
    o.castShadow = shadow; o.receiveShadow = true
    parent.add(o)
    return o
  }
  const group = (x: number, z: number, turn = 0, parent: THREE.Object3D = scene) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; parent.add(g); return g
  }
  // Same "random" world every time.
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

  // ---- ground + roads ----
  const ground = put(scene, box, '#A39D54', [0, -0.5, 0], [700, 1, 700], false)
  ground.receiveShadow = true
  for (let i = 0; i < 26; i++) {
    const s = 7 + rnd() * 15
    put(scene, cyl, ['#97934C', '#ABA45E', '#8F9450'][i % 3], [(rnd() - .5) * 170, 0.005 + i * 0.0012, (rnd() - .5) * 150], [s, 0.02, s * (0.6 + rnd() * 0.5)], false)
  }
  const ROAD = '#5B5A60'
  const XS = [28, -36], ZS = [20, -34] // the four roads
  ZS.forEach(z => { put(scene, box, '#CFC3A0', [0, 0.05, z], [500, 0.06, 6.8], false); put(scene, box, ROAD, [0, 0.08, z], [500, 0.06, 5.6], false) })
  XS.forEach(x => { put(scene, box, '#CFC3A0', [x, 0.045, 0], [6.8, 0.06, 500], false); put(scene, box, ROAD, [x, 0.085, 0], [5.6, 0.06, 500], false) })
  put(scene, box, ROAD, [5, 0.082, 15], [4.6, 0.06, 6], false)
  {
    const spots: [number, number, boolean][] = []
    for (let p = -118; p <= 118; p += 4) {
      ZS.forEach(z => { if (!XS.some(x => Math.abs(p - x) < 4)) spots.push([p, z, true]) })
      XS.forEach(x => { if (!ZS.some(z => Math.abs(p - z) < 4)) spots.push([x, p, false]) })
    }
    const dash = new THREE.InstancedMesh(box, mat('#F0DFA8'), spots.length)
    const m = new THREE.Matrix4()
    spots.forEach(([x, z, along], i) => dash.setMatrixAt(i, m.makeScale(along ? 1.7 : 0.22, 0.02, along ? 0.22 : 1.7).setPosition(x, 0.125, z)))
    scene.add(dash)
  }

  // ---- the workshop ----
  put(scene, box, '#D8D2C4', [0, 0.1, 0.5], [40, 0.2, 25], false)
  for (let i = 0; i < 5; i++) put(scene, box, '#C9C2B2', [-16 + i * 8, 0.205, 0.5], [0.12, 0.02, 25], false)
  const shop = group(-3, -7.5)
  put(shop, box, '#8E8B86', [0, 4, -3.2], [30, 8, 0.6])           // back wall
  put(shop, box, '#A5A19A', [-14.8, 4, 0], [0.6, 8, 7])            // left wall
  put(shop, box, '#5E5B58', [0, 8.2, -0.2], [31, 0.5, 7.6])        // roof
  put(shop, box, '#77736E', [0, 8.7, -3.7], [31, 0.7, 0.5]); put(shop, box, '#77736E', [-15.2, 8.7, -0.2], [0.5, 0.7, 7.6])
  put(shop, box, '#3A393B', [0, 7.35, 3.6], [31, 1.7, 0.4])        // sign band
  put(shop, box, '#4A4745', [0, 0.35, 0.2], [29, 0.5, 6.4])
  for (let i = 0; i < 6; i++) put(shop, box, '#55524F', [-14.6 + i * 5.85, 3.3, 3.5], [0.35, 6.6, 0.35])
  for (let i = 0; i < 4; i++) { put(shop, box, '#8C8883', [-10 + i * 7, 9, 0], [2.2, 1.1, 1.8]); put(shop, cyl, '#4A4745', [-10 + i * 7, 9.62, 0], [0.7, 0.14, 0.7]) }
  put(shop, box, lampLit, [0, 7.9, 1.2], [27, 0.12, 0.4], false)
  // Mixing tanks: stone colours, like the granite coats.
  const COATS = ['#C9C6BF', '#E08A3A', '#8FA5A8', '#D9C39A', '#2F8F94', '#B9B4AB', '#C96F3B', '#7C8790', '#E6DCC6', '#2F8F94']
  COATS.forEach((c, i) => {
    const x = -12.9 + i * 2.85
    put(shop, cyl, c, [x, 4.1, 0.9], [1.05, 4.2, 1.05]); put(shop, cone, c, [x, 6.6, 0.9], [1.05, 0.8, 1.05])
    const hop = put(shop, cone, '#6B6864', [x, 1.5, 0.9], [1.0, 1.1, 1.0]); hop.rotation.x = Math.PI
    put(shop, cyl, '#4A4745', [x, 4.2, 0.9], [1.09, 0.12, 1.09], false)
  })
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 56
    const g = c.getContext('2d')!
    g.fillStyle = '#3A393B'; g.fillRect(0, 0, 1024, 56)
    g.fillStyle = '#FFE9BF'; g.font = '700 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.letterSpacing = '14px'; g.fillText('HOMICARE', 512, 30)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    const s = new THREE.Mesh(new THREE.PlaneGeometry(30, 1.64), new THREE.MeshBasicMaterial({ map: t }))
    s.position.set(0, 7.35, 3.82); shop.add(s)
  }
  // Store room on the right, with roller doors.
  put(scene, box, '#B8B2A6', [15.6, 2.6, -5.5], [7, 5.2, 12]); put(scene, box, '#5E5B58', [15.6, 5.4, -5.5], [7.6, 0.4, 12.6])
  for (let i = 0; i < 3; i++) { put(scene, box, '#2F8F94', [19.15, 1.8, -9.4 + i * 3.9], [0.12, 3.2, 2.7], false); put(scene, box, windowLit, [19.15, 4.3, -9.4 + i * 3.9], [0.12, 0.6, 2.4], false) }
  put(scene, box, '#E08A3A', [15.6, 1.8, 0.56], [3.4, 3.2, 0.12], false)
  // The orange silo in the yard.
  put(scene, cyl, '#D9622B', [-2.5, 4.6, 4.6], [1.5, 8.6, 1.5]); put(scene, cyl, '#8E3E1C', [-2.5, 9.1, 4.6], [1.62, 0.5, 1.62]); put(scene, cyl, '#4A4745', [-2.5, 0.4, 4.6], [2, 0.5, 2]); put(scene, cyl, '#F0B27A', [-2.5, 6.6, 4.6], [1.53, 0.5, 1.53], false)
  // Tea stall with a striped awning.
  const stall = group(-14, 6, 0.18)
  put(stall, box, '#8A5B3A', [0, 0.95, 0.8], [6, 1.5, 0.9]); put(stall, box, '#6E4A32', [0, 1.7, -1.7], [6.4, 3.2, 0.3])
  for (const x of [-3.1, 3.1]) put(stall, box, '#6E4A32', [x, 1.6, 1.7], [0.18, 3.2, 0.18])
  for (let i = 0; i < 9; i++) { const a = put(stall, box, i % 2 ? '#F6EBD8' : '#D9622B', [-3.2 + i * 0.8, 3.35, 0.2], [0.8, 0.16, 4.4]); a.rotation.x = 0.2 }
  for (const [x, z] of [[-1.8, 4.2], [2.2, 4]] as const) { put(stall, cyl, '#F6EBD8', [x, 1, z], [0.8, 0.12, 0.8]); put(stall, cyl, '#6E4A32', [x, 0.55, z], [0.12, 0.9, 0.12]) }
  // Pallets of paint drums.
  for (const [x, z, c] of [[7, 1.4, '#2F8F94'], [10, 3.6, '#E08A3A'], [-8.4, 0.6, '#C9C6BF'], [13.6, 7.4, '#D9C39A'], [9.6, 9.4, '#2F8F94']] as const) {
    put(scene, box, '#9A7248', [x, 0.33, z], [2, 0.26, 2])
    for (let i = 0; i < 4; i++) put(scene, cyl, c, [x + (i % 2 ? .48 : -.48), 0.95, z + (i > 1 ? .48 : -.48)], [0.42, 1, 0.42])
  }

  // ---- people ----
  type Walker = { o: THREE.Group; a: [number, number]; b: [number, number]; t: number; off: number }
  const walkers: Walker[] = []
  const shade = new THREE.MeshBasicMaterial({ color: '#1A1408', transparent: true, opacity: 0.28, depthWrite: false })
  function person(parent: THREE.Object3D, x: number, z: number, shirt: string, y = 0) {
    const g = group(x, z, rnd() * 6, parent); g.position.y = y
    put(g, box, '#34405A', [0, 0.45, 0], [0.42, 0.9, 0.3], false); put(g, box, shirt, [0, 1.2, 0], [0.62, 0.75, 0.38], false)
    put(g, ball, '#C68E63', [0, 1.8, 0], [0.24, 0.26, 0.24], false); put(g, ball, '#F5C542', [0, 1.93, 0], [0.29, 0.2, 0.29], false)
    put(g, cyl, shade, [0.12, 0.24, 0.1], [0.5, 0.01, 0.36], false).receiveShadow = false
    return g
  }
  const SHIRT = ['#2F8F94', '#E08A3A', '#F2EDE0']
  ;([[[-10, 3], [-4, -1.5], 26], [[5, 5], [11, 6.5], 30], [[0, 9], [-8, 8], 34], [[8, -2], [2, 1], 28], [[-16, 0], [-15, 10], 38]] as [[number, number], [number, number], number][])
    .forEach(([a, b, t], i) => walkers.push({ o: person(scene, ...a, SHIRT[i % 3]), a, b, t, off: i * 5 }))
  ;[[-15.5, 10.4], [-12, 10.6], [-13.4, 8.6], [4, 9.6], [6.2, 10]].forEach(([x, z], i) => person(scene, x, z, SHIRT[(i + 1) % 3]))

  // ---- houses ----
  const WALL = ['#F0E4CC', '#E9C9A6', '#DCE3DC', '#F3D9A4', '#E6B79A'], ROOF = ['#A9492E', '#7C4A3A', '#B8683A', '#5F6B74']
  const taken: [number, number, number][] = [[0, 0, 25], [16, -4, 12]]
  function house(x: number, z: number, turn: number, i: number) {
    taken.push([x, z, 6.5])
    const g = group(x, z, turn)
    put(g, box, '#CDBF8E', [0, 0.06, 1.2], [8.4, 0.12, 9.6], false)
    const w = put(g, box, WALL[i % 5], [0, 2, 0], [6, 4, 5.4]); w.material = mat(WALL[i % 5])
    put(g, gable, ROOF[i % 4], [0, 4, 0], [7, 2.5, 6.4])
    put(g, box, '#6E4A32', [-1.4, 1.1, 2.75], [1.1, 2.1, 0.1], false)
    for (const wx of [0.4, 2]) put(g, box, windowLit, [wx, 2.1, 2.75], [1, 1.1, 0.1], false)
    for (const wz of [-1.3, 1.3]) { put(g, box, windowLit, [3.03, 2.1, wz], [0.1, 1.1, 1], false); put(g, box, windowLit, [-3.03, 2.1, wz], [0.1, 1.1, 1], false) }
    put(g, box, '#D8D2C4', [-1.4, 0.13, 4.2], [1.5, 0.06, 3], false)
    put(g, box, '#8A5B3A', [1.8, 5.4, -1.2], [0.7, 1.7, 0.7])
    return g
  }
  const Q = Math.PI / 2
  ;[-24, -13, -2, 9].forEach((z, i) => house(37, z, -Q, i))
  ;[-26, -15, -4, 7, 18, 40, 51].forEach((x, i) => house(x, 29.5, Math.PI, i + 1))
  ;[33, 44, 55].forEach((z, i) => house(18.8, z + 9, Q, i + 3))
  ;[-22, -10, 2, 14].forEach((x, i) => house(x, -43, 0, i + 2))
  ;[-20, -8, 4].forEach((z, i) => house(-45.5, z, Q, i))

  // Two houses getting their granite coat: scaffolding, a painter going up and down, soft mist.
  type Job = { lift: THREE.Group; mist: THREE.Mesh[]; off: number }
  const jobs: Job[] = []
  const mistMat = new THREE.MeshBasicMaterial({ color: '#FFF4E0', transparent: true, opacity: 0.2, depthWrite: false })
  for (const [x, z, turn, off] of [[38, 33, Math.PI * 1.5, 0], [48, 8, Math.PI, 9]] as const) {
    const g = house(x + (x === 38 ? 3 : 4), z, turn, off ? 2 : 0)
    for (const px of [-2.8, 0, 2.8]) for (const pz of [3.5, 4.7]) put(g, box, '#D6A93A', [px, 2.5, pz], [0.12, 5, 0.12])
    for (const py of [1.6, 3.4]) { put(g, box, '#D6A93A', [0, py, 4.7], [5.7, 0.1, 0.1], false); put(g, box, '#D6A93A', [0, py, 3.5], [5.7, 0.1, 0.1], false) }
    put(g, box, '#8FA5A8', [1.5, 2, 2.72], [3, 3.9, 0.08], false)
    const lift = group(0, 4.1, 0, g)
    put(lift, box, '#9A7248', [0, 0, 0], [5.6, 0.12, 1.2], false); person(lift, 0.4, 0, SHIRT[off ? 1 : 0], 0.06).rotation.y = Math.PI
    const mist = [0, 1, 2, 3].map(() => { const m = put(lift, ball, mistMat, [0, 1.4, -0.7], [.3, .3, .3], false); m.receiveShadow = false; return m })
    jobs.push({ lift, mist, off })
  }

  // ---- vans + cars going round the block ----
  function loop(inset: number, r: number, reverse: boolean) {
    const x0 = XS[1] + inset, x1 = XS[0] - inset, z0 = ZS[1] + inset, z1 = ZS[0] - inset
    const v = (x: number, z: number) => new THREE.Vector3(x, 0.12, z)
    const p = new THREE.CurvePath<THREE.Vector3>()
    const c: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
      [v(x1 - r, z0), v(x1, z0), v(x1, z0 + r)], [v(x1, z1 - r), v(x1, z1), v(x1 - r, z1)],
      [v(x0 + r, z1), v(x0, z1), v(x0, z1 - r)], [v(x0, z0 + r), v(x0, z0), v(x0 + r, z0)],
    ]
    c.forEach(([a, b, d], i) => { p.add(new THREE.QuadraticBezierCurve3(a, b, d)); p.add(new THREE.LineCurve3(d, c[(i + 1) % 4][0])) })
    return { p, reverse, len: p.getLength() }
  }
  const inner = loop(1.35, 3, false), outer = loop(-1.35, 6, true)
  type Ride = { o: THREE.Group; on: ReturnType<typeof loop>; at: number; speed: number }
  const rides: Ride[] = []
  function vehicle(c: string, van: boolean) {
    const g = group(0, 0), h = van ? 1.9 : 0.9, l = van ? 4.2 : 3.4
    const s = put(g, box, shade, [0.35, 0.03, 0.25], [2, 0.01, l + 0.4], false); s.receiveShadow = false
    put(g, box, c, [0, 0.45 + h / 2, van ? -0.35 : 0], [1.75, h, van ? l - 0.9 : l], false)
    if (van) { put(g, box, c, [0, 0.95, 1.7], [1.7, 1, 1], false); put(g, box, '#2A3444', [0, 1.75, 1.42], [1.6, 0.7, 0.5], false); put(g, box, '#E08A3A', [0, 1.2, -0.35], [1.79, 0.35, l - 0.86], false) }
    else put(g, box, '#2A3444', [0, 1.6, -0.2], [1.5, 0.6, 1.8], false)
    for (const x of [-0.8, 0.8]) for (const z of [-1.2, 1.25]) { const w = put(g, cyl, '#222126', [x, 0.36, z], [0.36, 0.25, 0.36], false); w.rotation.z = Q }
    for (const x of [-0.55, 0.55]) put(g, box, headLit, [x, 0.9, l / 2 + (van ? 0.12 : 0.02)], [0.3, 0.22, 0.06], false)
    return g
  }
  ;([['#F6F1E6', true, inner, 0], ['#2F8F94', true, inner, .36], ['#C96F3B', false, inner, .7], ['#F6F1E6', true, outer, .12], ['#7C8790', false, outer, .5], ['#E9C24F', false, outer, .82]] as const)
    .forEach(([c, van, on, at]) => rides.push({ o: vehicle(c, van), on, at, speed: 2.6 }))
  // Parked in the yard.
  ;([['#F6F1E6', 16.5, 5, Math.PI], ['#F6F1E6', 16.5, 9.5, Math.PI], ['#2F8F94', 1.8, 8, 2.4]] as const).forEach(([c, x, z, turn]) => { const v = vehicle(c, true); v.position.set(x, 0.2, z); v.rotation.y = turn })

  // Street lamps.
  for (const [x, z] of [[24, 16], [32, -8], [-8, 24], [-30, 16], [10, 24], [32, 40], [24, -20], [-32, -10]] as const) {
    put(scene, cyl, '#4A4745', [x, 2.6, z], [0.1, 5.2, 0.1]); put(scene, ball, lampLit, [x, 5.3, z], [0.42, 0.42, 0.42], false); taken.push([x, z, 1.5])
  }

  // ---- trees ----
  {
    const spots: [number, number, number][] = []
    for (let i = 0; i < 4000 && spots.length < (phone ? 200 : 330); i++) {
      const x = (rnd() - .5) * 190, z = (rnd() - .5) * 190, s = 1.5 + rnd() * 1.7
      if (XS.some(r => Math.abs(x - r) < 5 + s * .5) || ZS.some(r => Math.abs(z - r) < 5 + s * .5)) continue
      if (taken.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + s)) continue
      if (spots.some(([a, b, q]) => Math.hypot(x - a, z - b) < (q + s) * .85)) continue
      spots.push([x, z, s])
    }
    const leaf = new THREE.InstancedMesh(ball, new THREE.MeshLambertMaterial({ flatShading: true }), spots.length * 2)
    const trunk = new THREE.InstancedMesh(cyl, mat('#6E4A32'), spots.length)
    const GREEN = ['#8E8A2E', '#A3922F', '#6F7F30', '#B7862C', '#7E8C38', '#C08A34']
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color()
    spots.forEach(([x, z, s], i) => {
      q.setFromEuler(e.set(rnd() * 3, rnd() * 3, 0))
      leaf.setMatrixAt(i * 2, m.compose(new THREE.Vector3(x, s * 1.55, z), q, new THREE.Vector3(s, s * 1.08, s)))
      leaf.setMatrixAt(i * 2 + 1, m.compose(new THREE.Vector3(x + s * .5, s * 1.15, z + s * .42), q, new THREE.Vector3(s * .66, s * .62, s * .66)))
      c.set(GREEN[Math.floor(rnd() * 6)]); leaf.setColorAt(i * 2, c); leaf.setColorAt(i * 2 + 1, c.offsetHSL(0, 0, .025))
      trunk.setMatrixAt(i, m.makeScale(.2 * s, s, .2 * s).setPosition(x, s * .5, z))
    })
    leaf.castShadow = leaf.receiveShadow = trunk.castShadow = true
    leaf.frustumCulled = trunk.frustumCulled = false
    scene.add(leaf, trunk)
  }

  // ---- quiet extras: silo steam, falling leaves, a few birds ----
  const steamMat = new THREE.MeshLambertMaterial({ color: '#FFF6EA', transparent: true, opacity: .34, depthWrite: false })
  const steam = Array.from({ length: 6 }, () => { const o = put(scene, ball, steamMat, [0, -9, 0], [1, 1, 1], false); o.receiveShadow = false; return o })
  const LEAVES = phone ? 26 : 48
  const leafGeo = new THREE.PlaneGeometry(.42, .26)
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: '#D79A35', side: THREE.DoubleSide }), LEAVES)
  leaves.frustumCulled = false; scene.add(leaves)
  const drift = Array.from({ length: LEAVES }, () => [(rnd() - .5) * 90, rnd() * 16, (rnd() - .5) * 80, rnd() * 6])
  const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .35, 0, 0, -.35, 1.3, 0, -.1], 3)); wing.computeVertexNormals()
  const birdMat = new THREE.MeshBasicMaterial({ color: '#F7F1E4', side: THREE.DoubleSide })
  const birds = [0, 1, 2, 3].map(i => {
    const g = new THREE.Group(), l = new THREE.Mesh(wing, birdMat), r = new THREE.Mesh(wing, birdMat); r.scale.x = -1
    g.add(l, r); scene.add(g); return { g, l, r, i }
  })

  // ---- camera ----
  const spot = (p: string) => SPOTS[p] ?? SPOTS['/']
  let goal = spot(path)
  const cam = { x: goal[0], z: goal[1], d: still ? goal[2] : goal[2] * 1.28, turn: goal[3] + (still ? 0 : -10) }
  let fit = 1
  function resize() {
    const w = window.innerWidth, h = window.innerHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    fit = w < 769 ? 1.25 : Math.max(1, 1.5 / (w / h))
    // Slide the picture so the workshop sits in the open space at the top, right of the menu.
    const right = w < 769 ? 0 : .13, up = w < 769 ? .27 : .21
    camera.setViewOffset(w, h, -w * right, h * up, w, h)
    camera.updateProjectionMatrix()
  }

  function setSky(s: Sky) {
    const k = LOOK[s]
    ;(scene.background as THREE.Color).set(k.bg); scene.fog!.color.set(k.bg)
    sun.color.set(k.sun); sun.intensity = k.sunI; sun.position.set(...k.sunAt)
    hemi.color.set(k.sky); hemi.groundColor.set(k.ground); hemi.intensity = k.hemiI
    renderer.toneMappingExposure = k.expo
    windowLit.emissiveIntensity = k.lights * 1.5; lampLit.emissiveIntensity = k.lights * 2.2; headLit.emissiveIntensity = k.lights * 2
    renderer.shadowMap.needsUpdate = true
    if (still) draw(0, 0)
  }

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
  const wave = (x: number) => .5 - .5 * Math.cos(x * Math.PI * 2)

  function draw(t: number, dt: number) {
    for (const r of rides) {
      let u = (r.at + t * r.speed / r.on.len) % 1
      if (r.on.reverse) u = 1 - u
      r.on.p.getPointAt(u, r.o.position)
      const g = r.on.p.getTangentAt(u, p4)
      r.o.rotation.y = Math.atan2(g.x, g.z) + (r.on.reverse ? Math.PI : 0)
    }
    for (const w of walkers) {
      const u = ((t + w.off) / w.t) % 1, k = Math.min(1, Math.max(0, wave(u) * 1.3 - .15)), back = u > .5
      w.o.position.set(w.a[0] + (w.b[0] - w.a[0]) * k, .2 + (k > 0 && k < 1 ? Math.abs(Math.sin(t * 4)) * .05 : 0), w.a[1] + (w.b[1] - w.a[1]) * k)
      const dir = back ? -1 : 1
      w.o.rotation.y = Math.atan2((w.b[0] - w.a[0]) * dir, (w.b[1] - w.a[1]) * dir)
    }
    for (const j of jobs) {
      j.lift.position.y = .5 + wave((t + j.off) / 40) * 2.1
      j.mist.forEach((m, i) => { const u = (t * .35 + i / 4) % 1; m.position.set(.4 + Math.sin(i * 9 + t * .3) * .5, 1.4 + u * .3, -.3 - u * .8); m.scale.setScalar(.12 + Math.sin(u * Math.PI) * .42) })
    }
    steam.forEach((o, i) => { const u = (t / 13 + i / 6) % 1; o.position.set(-2.5 + u * 3.4 + Math.sin(u * 5 + i) * .4, 9.6 + u * 8, 4.6 - u * 1.5); o.scale.setScalar(Math.sin(Math.PI * Math.min(1, u * 1.02)) * (.5 + u * 1.3) + .001) })
    drift.forEach(([x, y, z, o], i) => {
      const f = (y + 160 - (t * .5) % 16) % 16
      leaves.setMatrixAt(i, m4.compose(p4.set(x + Math.sin(t * .35 + o) * 2.4 + (16 - f) * .5, f + .1, z + Math.cos(t * .3 + o) * 1.6), q4.setFromEuler(e4.set(t * .5 + o, t * .4 + o * 2, 0)), one))
    })
    leaves.instanceMatrix.needsUpdate = true
    birds.forEach(({ g, l, r, i }) => {
      const a = t * .055 + i * .14
      g.position.set(Math.cos(a) * (34 + i * 2), 21 + i * .8 + Math.sin(t * .4 + i), Math.sin(a) * (26 + i * 2)); g.rotation.y = -a + Math.PI
      const flap = Math.sin(t * 5 + i * 2) * .45 * (Math.sin(t * .5 + i) > -.2 ? 1 : .15); l.rotation.z = flap; r.rotation.z = -flap
    })
    // Glide gently to the resting place of the open tab, with a very slow sway.
    const k = 1 - Math.exp(-dt * .9)
    cam.x += (goal[0] - cam.x) * k; cam.z += (goal[1] - cam.z) * k; cam.d += (goal[2] - cam.d) * k; cam.turn += (goal[3] - cam.turn) * k
    const turn = THREE.MathUtils.degToRad(38 + cam.turn + Math.sin(t * .05) * 3.5), tilt = THREE.MathUtils.degToRad(39 + Math.sin(t * .037) * 1.2), d = cam.d * fit
    camera.position.set(cam.x + Math.sin(turn) * Math.cos(tilt) * d, Math.sin(tilt) * d, cam.z + Math.cos(turn) * Math.cos(tilt) * d)
    camera.lookAt(cam.x, 2, cam.z)
    renderer.render(scene, camera)
  }

  let raf = 0, last = 0, t = 30, slow = 0, eased = 0
  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    if (now - last < 31) return // about 30 a second is plenty for something this slow
    const dt = Math.min(2, (now - last) / 1000 || 0)
    last = now; t += Math.min(dt, .1)
    draw(t, dt)
    // A slow phone: first draw it less sharp; if that isn't enough, leave a still picture.
    if (dt < .25) slow = dt > .07 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 45) {
      slow = 0
      if (eased++ === 0) { renderer.setPixelRatio(1); resize() } else { still = true; cancelAnimationFrame(raf); [cam.x, cam.z, cam.d, cam.turn] = goal; draw(t, 0) }
    }
  }
  const onResize = () => { resize(); if (still) draw(t, 0) }
  window.addEventListener('resize', onResize)
  resize(); setSky(sky)
  if (!still) { draw(t, 0); last = performance.now(); raf = requestAnimationFrame(frame) }

  return {
    setSky,
    goTo(p) { goal = spot(p); if (still) { [cam.x, cam.z, cam.d, cam.turn] = goal; draw(t, 0) } },
    dispose() {
      cancelAnimationFrame(raf); window.removeEventListener('resize', onResize)
      scene.traverse(o => { const x = o as THREE.Mesh; x.geometry?.dispose(); ([] as THREE.Material[]).concat(x.material ?? []).forEach(z => z.dispose()) })
      renderer.dispose()
    },
  }
}
