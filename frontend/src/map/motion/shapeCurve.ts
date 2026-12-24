type LngLat = [number, number]

const SAMPLE_SPACING_METERS = 5
const METERS_PER_DEGREE_LATITUDE = 110_574
const METERS_PER_DEGREE_LONGITUDE = 111_320

/**
 * Densifies a GTFS shape with a centripetal Catmull-Rom curve through its points.
 * Shape points can be tens of metres apart on bends, so straight chords would cut the curve;
 * the curve passes through every original point and never overshoots.
 */
export function smoothShape(coordinates: LngLat[]): LngLat[] {
  const points = coordinates.filter((point, index) =>
    index === 0 || point[0] !== coordinates[index - 1][0] || point[1] !== coordinates[index - 1][1],
  )
  if (points.length < 3) return points

  const first = points[0]
  const last = points[points.length - 1]
  // Reflected end points give the curve a natural tangent at both ends of the shape.
  const padded: LngLat[] = [
    [2 * first[0] - points[1][0], 2 * first[1] - points[1][1]],
    ...points,
    [2 * last[0] - points[points.length - 2][0], 2 * last[1] - points[points.length - 2][1]],
  ]

  const smoothed: LngLat[] = []
  for (let index = 1; index < padded.length - 2; index++) {
    const p1 = padded[index]
    const p2 = padded[index + 1]
    const segmentMeters = Math.hypot(
      (p2[0] - p1[0]) * METERS_PER_DEGREE_LONGITUDE * Math.cos((p1[1] * Math.PI) / 180),
      (p2[1] - p1[1]) * METERS_PER_DEGREE_LATITUDE,
    )
    const steps = Math.max(1, Math.ceil(segmentMeters / SAMPLE_SPACING_METERS))
    for (let step = 0; step < steps; step++) {
      smoothed.push(catmullRomPoint(padded[index - 1], p1, p2, padded[index + 2], step / steps))
    }
  }
  smoothed.push(last)
  return smoothed
}

function catmullRomPoint(p0: LngLat, p1: LngLat, p2: LngLat, p3: LngLat, fraction: number): LngLat {
  const t0 = 0
  const t1 = t0 + knotDistance(p0, p1)
  const t2 = t1 + knotDistance(p1, p2)
  const t3 = t2 + knotDistance(p2, p3)
  const t = t1 + (t2 - t1) * fraction

  const a1 = blend(p0, p1, t0, t1, t)
  const a2 = blend(p1, p2, t1, t2, t)
  const a3 = blend(p2, p3, t2, t3, t)
  const b1 = blend(a1, a2, t0, t2, t)
  const b2 = blend(a2, a3, t1, t3, t)
  return blend(b1, b2, t1, t2, t)
}

function knotDistance(from: LngLat, to: LngLat): number {
  return Math.hypot(to[0] - from[0], to[1] - from[1]) ** 0.5
}

function blend(from: LngLat, to: LngLat, tFrom: number, tTo: number, t: number): LngLat {
  const span = tTo - tFrom
  if (span === 0) return from
  const weightFrom = (tTo - t) / span
  const weightTo = (t - tFrom) / span
  return [weightFrom * from[0] + weightTo * to[0], weightFrom * from[1] + weightTo * to[1]]
}
