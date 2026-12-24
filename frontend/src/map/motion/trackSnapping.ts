import { MercatorCoordinate } from 'maplibre-gl'
import type { ShapeFeature } from '../../api/transit'
import { smoothShape } from './shapeCurve'

export interface Point {
  x: number
  y: number
}

export interface Polyline {
  points: Point[]
  distances: number[]
  length: number
}

interface TrackProjection {
  point: Point
  distanceAlong: number
  distanceFromTrack: number
}

const EARTH_CIRCUMFERENCE_METERS = 40_075_016.68557849
const DEGREES_TO_RADIANS = Math.PI / 180
export const MAX_TRACK_OFFSET_METERS = 150

export function toMercator(longitude: number, latitude: number): Point {
  const point = MercatorCoordinate.fromLngLat([longitude, latitude], 0)
  return { x: point.x, y: point.y }
}

export function toLngLat(point: Point): [number, number] {
  const lngLat = new MercatorCoordinate(point.x, point.y, 0).toLngLat()
  return [lngLat.lng, lngLat.lat]
}

export function metersPerMercatorUnit(latitude: number): number {
  return EARTH_CIRCUMFERENCE_METERS * Math.max(0.1, Math.cos(latitude * DEGREES_TO_RADIANS))
}

export function mercatorDistanceMeters(from: Point, to: Point, latitude: number): number {
  return Math.hypot(to.x - from.x, to.y - from.y) * metersPerMercatorUnit(latitude)
}

export function buildPolyline(points: Point[]): Polyline {
  const distances = [0]
  for (let index = 1; index < points.length; index++) {
    distances.push(distances[index - 1] + Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].y - points[index - 1].y,
    ))
  }
  return { points, distances, length: distances[distances.length - 1] ?? 0 }
}

export function buildTrackPaths(shapes: ShapeFeature[]): Map<string, Polyline> {
  const paths = new Map<string, Polyline>()
  for (const shape of shapes) {
    if (shape.geometry.coordinates.length < 2) continue
    paths.set(
      shape.properties.shape_id,
      buildPolyline(smoothShape(shape.geometry.coordinates).map(([longitude, latitude]) => toMercator(longitude, latitude))),
    )
  }
  return paths
}

/** Point at `fraction` (0..1) of the polyline's length. */
export function samplePolyline(line: Polyline, fraction: number): Point {
  const { points, distances, length } = line
  if (points.length === 1 || length === 0) return points[0]
  const distance = Math.min(1, Math.max(0, fraction)) * length
  let segment = 0
  while (segment < points.length - 2 && distances[segment + 1] < distance) segment++
  const segmentLength = distances[segment + 1] - distances[segment]
  const t = segmentLength === 0 ? 1 : (distance - distances[segment]) / segmentLength
  const start = points[segment]
  const end = points[segment + 1]
  return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
}

function projectOntoTrack(point: Point, track: Polyline): TrackProjection | undefined {
  let closest: TrackProjection | undefined
  let closestDistanceSquared = Number.POSITIVE_INFINITY

  for (let index = 0; index < track.points.length - 1; index++) {
    const start = track.points[index]
    const end = track.points[index + 1]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const segmentLengthSquared = dx * dx + dy * dy
    if (segmentLengthSquared === 0) continue

    const progress = Math.min(1, Math.max(0,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / segmentLengthSquared,
    ))
    const projected = { x: start.x + dx * progress, y: start.y + dy * progress }
    const distanceSquared = (point.x - projected.x) ** 2 + (point.y - projected.y) ** 2
    if (distanceSquared >= closestDistanceSquared) continue

    closestDistanceSquared = distanceSquared
    closest = {
      point: projected,
      distanceAlong: track.distances[index] + Math.sqrt(segmentLengthSquared) * progress,
      distanceFromTrack: Math.sqrt(distanceSquared),
    }
  }
  return closest
}

/** Fraction along the line of the point's projection, or undefined when the point is off the line. */
export function fractionOnLine(point: Point, line: Polyline, latitude: number): number | undefined {
  if (line.points.length < 2 || line.length === 0) return undefined
  const projection = projectOntoTrack(point, line)
  if (!projection || mercatorDistanceMeters(point, projection.point, latitude) > MAX_TRACK_OFFSET_METERS) {
    return undefined
  }
  return projection.distanceAlong / line.length
}

/**
 * Path from `from` to `to` that follows the track between their snapped positions.
 * Falls back to a straight segment when either end is too far from the track.
 */
export function travelPath(from: Point, to: Point, track: Polyline | undefined, latitude: number): Point[] {
  if (!track || track.length === 0) return [from, to]
  const start = projectOntoTrack(from, track)
  const end = projectOntoTrack(to, track)
  const maxSnapDistance = MAX_TRACK_OFFSET_METERS / metersPerMercatorUnit(latitude)
  if (
    !start ||
    !end ||
    start.distanceFromTrack > maxSnapDistance ||
    end.distanceFromTrack > maxSnapDistance ||
    Math.abs(start.distanceAlong - end.distanceAlong) < 1e-10
  ) {
    return [from, to]
  }

  const forward = end.distanceAlong > start.distanceAlong
  const low = Math.min(start.distanceAlong, end.distanceAlong)
  const high = Math.max(start.distanceAlong, end.distanceAlong)
  const between = track.points.filter((_, index) =>
    track.distances[index] > low + 1e-10 && track.distances[index] < high - 1e-10,
  )
  if (!forward) between.reverse()

  // Raw telemetry endpoints are replaced by their track projections so the car sits on the rail.
  const points = [start.point, ...between, end.point]
  return points.filter((point, index) =>
    index === 0 || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 1e-12,
  )
}
