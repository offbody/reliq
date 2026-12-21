import { Marker, type Map as RailMap } from 'maplibre-gl'

type Point = [number, number, number]
type Face = { vertices: Point[]; color: string }

// Cross sections in metres, measured from the centre towards the cab.
const sections = [
  [-12, 1.26, 3.55], [-11.6, 1.6, 4.1], [4.2, 1.6, 4.1],
  [6, 1.58, 4], [8.1, 1.52, 3.45], [10.3, 1.32, 2.12],
  [10.65, 1.27, 1.93], [11.65, 0.98, 1.48], [12, 0.58, 1.12],
]
const body = '#F2F1EF'
const windowColor = '#343638'
const orange = '#FF7A3D'
const cyan = '#8FE7FF'

function crossSection([x, width, height]: number[]): Point[] {
  const edge: [number, number][] = [
    [-0.8, 0.05], [-1, 0.17], [-1, 0.23], [-1, 0.46], [-1, 0.79],
    [-0.92, 0.91], [-0.69, 1], [0.69, 1], [0.92, 0.91],
    [1, 0.79], [1, 0.46], [1, 0.23], [1, 0.17], [0.8, 0.05],
  ]
  return edge.map(([y, z]) => [x, y * width, z * height])
}

function buildMesh() {
  const rings = sections.map(crossSection)
  const faces: Face[] = []
  rings.slice(1).forEach((ring, segment) => {
    const prev = rings[segment]
    ring.forEach((point, side) => {
      const next = (side + 1) % ring.length
      let color = side === 6 ? body : '#d8d7d4'
      if (side === 0 || side >= 12) color = '#939393'
      if (side === 1 || side === 11) color = orange
      if (segment === 1 && (side === 3 || side === 9)) color = windowColor
      if (segment >= 3 && segment <= 5 && side >= 5 && side <= 7) {
        color = segment === 5 ? cyan : windowColor
      }
      faces.push({ vertices: [prev[side], point, ring[next], prev[next]], color })
    })
  })
  faces.push({ vertices: rings[0], color: '#c5c4c2' }, { vertices: rings[rings.length - 1], color: body })
  return faces
}

// Adjacent faces share vertices. Project each unique point once per pose and
// reuse the scratch buffer across synchronous canvas draws.
const mesh = buildMesh()
const vertices = [...new Set(mesh.flatMap(face => face.vertices))]
const projected = vertices.map((): Point => [0, 0, 0])
const faces = mesh.map(face => ({
  points: face.vertices.map(point => projected[vertices.indexOf(point)]),
  color: face.color,
  depth: 0,
}))
const radians = Math.PI / 180

/** Project the same small mesh for each map marker, keeping it legible at country zoom. */
function paintModel(canvas: HTMLCanvasElement, heading: number, pitch: number, length: number) {
  const size = Math.ceil(length + 8)
  const ratio = Math.min(3, window.devicePixelRatio || 1)
  const pixels = Math.ceil(size * ratio)
  if (canvas.width !== pixels || canvas.height !== pixels) {
    canvas.width = canvas.height = pixels
    canvas.style.width = canvas.style.height = size + 'px'
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, size, size)
  const sin = Math.sin(heading * radians), cos = Math.cos(heading * radians)
  const tilt = Math.sin(pitch * radians), top = Math.cos(pitch * radians)
  const scale = length / 24
  for (let i = 0; i < vertices.length; i++) {
    const [x, y, z] = vertices[i]
    const south = -x * cos + y * sin
    projected[i][0] = size / 2 + (x * sin + y * cos) * scale
    projected[i][1] = size / 2 + (south * top - z * tilt) * scale
    projected[i][2] = south * tilt + z * top
  }
  for (const face of faces) {
    let depth = 0
    for (const point of face.points) depth += point[2]
    face.depth = depth / face.points.length
  }
  const ordered = faces.slice().sort((a, b) => a.depth - b.depth)
  ctx.lineWidth = 0.48
  ctx.lineJoin = 'round'
  for (const { points, color } of ordered) {
    ctx.beginPath()
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
    ctx.closePath()
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.fill()
    ctx.stroke()
  }
}

export class LocomotiveMarker {
  private readonly canvas = document.createElement('canvas')
  private readonly marker: Marker
  private pose = ''

  constructor(map: RailMap, label: string, position: [number, number], select: () => void) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'locomotive-marker'
    button.setAttribute('aria-label', label)
    button.title = label
    button.append(this.canvas)
    button.onclick = (event) => { event.stopPropagation(); select() }
    this.marker = new Marker({ element: button, subpixelPositioning: true }).setLngLat(position).addTo(map)
  }

  update(position: [number, number], heading: number, pitch: number, zoom: number) {
    const { lng, lat } = this.marker.getLngLat()
    if (position[0] !== lng || position[1] !== lat) this.marker.setLngLat(position)
    const length = Math.round(Math.max(29, Math.min(62, 29 + (zoom - 6) * 3)))
    const angle = Math.round(heading), tilt = Math.round(pitch)
    const pose = [angle, tilt, length].join('/')
    if (pose !== this.pose) {
      paintModel(this.canvas, angle, tilt, length)
      this.pose = pose
    }
  }

  setSelected(selected: boolean) { this.marker.getElement().classList.toggle('selected', selected) }

  remove() { this.marker.remove() }
}

export function courseBetween(from: [number, number], to: [number, number]) {
  const delta = (to[0] - from[0]) * radians
  const a = from[1] * radians, b = to[1] * radians
  return Math.atan2(Math.sin(delta) * Math.cos(b),
    Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(delta)) / radians
}
