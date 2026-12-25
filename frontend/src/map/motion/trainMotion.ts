import type { ShapeFeature, Train } from '../../api/transit'
import {
  buildPolyline,
  buildTrackPaths,
  fractionOnLine,
  mercatorDistanceMeters,
  samplePolyline,
  toLngLat,
  toMercator,
  travelPath,
  type Point,
  type Polyline,
} from './trackSnapping'

const STALE_AFTER_MS = 30_000
const MAX_INTERPOLATION_MS = 20 * 60_000
const DAMPING_PER_SECOND = 4
const MAX_FRAME_DELTA_MS = 100
const TELEPORT_METERS = 2_000
const TRAIL_LENGTH_METERS = 700
const TRAIL_STEP_METERS = 10
const DEFAULT_COLOR = '1684a8'

export interface TrainFrame {
  entity_id: string
  route_id: string
  route_name?: string
  color: string
  longitude: number
  latitude: number
  stale: boolean
  selected: boolean
  /** Stop text for the label pill, such as "At Union" or "To Oakville". Empty when unknown. */
  stop_label: string
  /** Direction of travel in radians, clockwise from north. */
  heading: number
  /** Recent display positions, oldest first, ending at the train. */
  trail: Point[]
}

function stopLabelFor(train: Train): string {
  if (train.current_status === 'STOPPED_AT' && train.stop_name) {
    return `At ${train.stop_name}`
  }
  const next = train.upcoming_stops?.[0]?.stop_name
  return next ? `To ${next}` : ''
}

interface Plan {
  line: Polyline
  fixTime: number
  duration: number
  latitude: number
  /** Progress the train already shows on this line, so a late fix never pulls it backward. */
  minFraction: number
}

interface TrainState {
  train: Train
  plan: Plan
  display?: Point
  velocity: Point
  heading?: number
  /** Past display positions, excluding the current head. */
  trail: Point[]
}

const HEADING_SAMPLE_SPAN = 0.01
/** Time for the display position to catch up with a new plan without visibly changing speed on each feed update. */
const POSITION_SMOOTH_TIME_SECONDS = 1.5

function shortestAngle(delta: number): number {
  return Math.atan2(Math.sin(delta), Math.cos(delta))
}

/** Critically damped spring step (Unity SmoothDamp), frame-rate independent. Velocity is per second. */
function smoothDamp(
  current: Point,
  target: Point,
  velocity: Point,
  smoothTime: number,
  seconds: number,
): { position: Point; velocity: Point } {
  const omega = 2 / smoothTime
  const x = omega * seconds
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const step = (position: number, goal: number, speed: number) => {
    const change = position - goal
    const temp = (speed + omega * change) * seconds
    const nextSpeed = (speed - omega * temp) * decay
    return { value: goal + (change + temp) * decay, speed: nextSpeed }
  }
  const x1 = step(current.x, target.x, velocity.x)
  const y1 = step(current.y, target.y, velocity.y)
  return {
    position: { x: x1.value, y: y1.value },
    velocity: { x: x1.speed, y: y1.speed },
  }
}

function trailLengthMeters(points: Point[], head: Point, latitude: number): number {
  let total = 0
  for (let index = 0; index < points.length; index++) {
    const next = index + 1 < points.length ? points[index + 1] : head
    total += mercatorDistanceMeters(points[index], next, latitude)
  }
  return total
}

/** Keeps a short history of where the train has been, capped by length. */
function updateTrail(state: TrainState, head: Point, reset: boolean): void {
  if (reset) {
    state.trail = []
    return
  }
  const last = state.trail[state.trail.length - 1]
  if (!last || mercatorDistanceMeters(last, head, state.plan.latitude) >= TRAIL_STEP_METERS) {
    state.trail.push(head)
  }
  while (
    state.trail.length > 1 &&
    trailLengthMeters(state.trail, head, state.plan.latitude) > TRAIL_LENGTH_METERS
  ) {
    state.trail.shift()
  }
}

/**
 * Builds the path from the last fix to the next stop. Positions are only
 * interpolated toward a known next stop, never extrapolated past it.
 */
function makePlan(train: Train, track: Polyline | undefined): Plan {
  const fix = toMercator(train.longitude, train.latitude)
  const fixTime = Date.parse(train.position_timestamp ?? '')
  const hold: Plan = {
    line: buildPolyline([fix]),
    fixTime,
    duration: 1,
    latitude: train.latitude,
    minFraction: 0,
  }
  if (!Number.isFinite(fixTime) || train.current_status === 'STOPPED_AT') return hold

  const next = train.upcoming_stops?.[0]
  if (next?.latitude === undefined || next.longitude === undefined) return hold
  const arrival = Date.parse(next.arrival_time ?? next.departure_time ?? '')
  const duration = arrival - fixTime
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_INTERPOLATION_MS) return hold

  const stop = toMercator(next.longitude, next.latitude)
  return {
    line: buildPolyline(travelPath(fix, stop, track, train.latitude)),
    fixTime,
    duration,
    latitude: train.latitude,
    minFraction: 0,
  }
}

/**
 * Keeps a display position per train and eases it toward the planned position
 * each frame. Updates from telemetry only replace the plan, so markers never
 * jump and React does not re-render per frame.
 */
export class TrainMotion {
  private readonly states = new Map<string, TrainState>()
  private tracks = new Map<string, Polyline>()
  private shapes?: ShapeFeature[]
  private routeColors = new Map<string, string>()

  sync(trains: Train[], shapes: ShapeFeature[]): void {
    if (shapes !== this.shapes) {
      this.shapes = shapes
      this.tracks = buildTrackPaths(shapes)
      this.routeColors = new Map()
      for (const shape of shapes) {
        if (shape.properties.color && !this.routeColors.has(shape.properties.route_id)) {
          this.routeColors.set(shape.properties.route_id, shape.properties.color)
        }
      }
    }

    const seen = new Set<string>()
    for (const train of trains) {
      seen.add(train.entity_id)
      const track = train.shape_id ? this.tracks.get(train.shape_id) : undefined
      const plan = makePlan(train, track)
      const existing = this.states.get(train.entity_id)
      if (existing) {
        if (existing.display) {
          plan.minFraction = fractionOnLine(existing.display, plan.line, plan.latitude) ?? 0
        }
        existing.train = train
        existing.plan = plan
      } else {
        this.states.set(train.entity_id, { train, plan, trail: [], velocity: { x: 0, y: 0 } })
      }
    }
    for (const entityID of this.states.keys()) {
      if (!seen.has(entityID)) this.states.delete(entityID)
    }
  }

  frame(now: number, deltaMs: number, selectedID?: string): TrainFrame[] {
    const seconds = Math.min(deltaMs, MAX_FRAME_DELTA_MS) / 1000
    const alpha = 1 - Math.exp(-DAMPING_PER_SECOND * seconds)
    const frames: TrainFrame[] = []

    for (const [entityID, state] of this.states) {
      const { plan, train } = state
      const stale = now - plan.fixTime > STALE_AFTER_MS || !Number.isFinite(now - plan.fixTime)
      const timed = stale ? 0 : (now - plan.fixTime) / plan.duration
      const fraction = Math.max(timed, plan.minFraction)
      const target = samplePolyline(plan.line, fraction)

      let teleported = false
      if (!state.display) {
        state.display = target
        state.velocity = { x: 0, y: 0 }
        teleported = true
      } else if (mercatorDistanceMeters(state.display, target, plan.latitude) > TELEPORT_METERS) {
        state.display = target
        state.velocity = { x: 0, y: 0 }
        teleported = true
      } else {
        const next = smoothDamp(
          state.display,
          target,
          state.velocity,
          POSITION_SMOOTH_TIME_SECONDS,
          seconds,
        )
        state.display = next.position
        state.velocity = next.velocity
      }
      updateTrail(state, state.display, teleported)

      const ahead = samplePolyline(plan.line, Math.min(1, fraction + HEADING_SAMPLE_SPAN))
      const behind = samplePolyline(plan.line, Math.max(0, fraction - HEADING_SAMPLE_SPAN))
      const dx = ahead.x - behind.x
      const dy = ahead.y - behind.y
      if (dx !== 0 || dy !== 0) {
        const targetHeading = Math.atan2(dx, -dy)
        state.heading = state.heading === undefined
          ? targetHeading
          : state.heading + shortestAngle(targetHeading - state.heading) * alpha
      }

      const [longitude, latitude] = toLngLat(state.display)
      const routeID = train.route_id ?? ''
      frames.push({
        entity_id: entityID,
        route_id: routeID,
        route_name: train.route_name,
        color: this.routeColors.get(routeID) ?? DEFAULT_COLOR,
        longitude,
        latitude,
        stale,
        selected: entityID === selectedID,
        heading: state.heading ?? 0,
        stop_label: stopLabelFor(train),
        trail: state.trail.length > 0 && state.trail[state.trail.length - 1] !== state.display
          ? [...state.trail, state.display]
          : state.trail,
      })
    }
    return frames
  }
}
