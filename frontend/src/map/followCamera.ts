import type { Map as MapLibreMap } from 'maplibre-gl'
import type { TrainFrame } from './motion/trainMotion'

export const FOLLOW_ZOOM = 16.4
export const FOLLOW_PITCH = 62
const FOLLOW_DAMPING_PER_SECOND = 8
const FOLLOW_BEARING_DAMPING_PER_SECOND = 3

export interface FollowState {
  center?: { lng: number; lat: number }
  bearing?: number
  dragging: boolean
}

// Keeps the followed train at the map centre using the rendered frame, so the camera moves with what is drawn.
// Pauses while the user drags; on release it glides back to the train instead of snapping.
// The map rotates so the direction of travel points up-screen, taking the shortest turn to the heading.
export function updateFollowCamera(
  map: MapLibreMap,
  frame: TrainFrame | undefined,
  state: FollowState,
  deltaMs: number,
) {
  if (!frame || state.dragging || map.isMoving()) {
    state.center = undefined
    state.bearing = undefined
    return
  }
  const seconds = Math.min(deltaMs, 100) / 1000
  const current = state.center ?? map.getCenter()
  const blend = 1 - Math.exp(-FOLLOW_DAMPING_PER_SECOND * seconds)
  state.center = {
    lng: current.lng + (frame.longitude - current.lng) * blend,
    lat: current.lat + (frame.latitude - current.lat) * blend,
  }

  const targetBearing = (frame.heading * 180) / Math.PI
  const currentBearing = state.bearing ?? map.getBearing()
  const turn = ((targetBearing - currentBearing + 540) % 360) - 180
  const bearingBlend = 1 - Math.exp(-FOLLOW_BEARING_DAMPING_PER_SECOND * seconds)
  state.bearing = currentBearing + turn * bearingBlend

  map.jumpTo({ center: [state.center.lng, state.center.lat], bearing: state.bearing })
}
