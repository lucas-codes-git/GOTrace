import type { Train } from '../api/transit'

// Keep a train visible for a minute after its scheduled time in case the feed is a little late.
export const PASSED_GRACE_MS = 60_000

// Returns when a train is due at a stop, or undefined if it has no upcoming call there.
export function arrivalTimeAt(train: Train, stopID: string, now: number): number | undefined {
  const upcoming = train.upcoming_stops?.find((item) => item.stop_id === stopID)
  const raw = upcoming?.arrival_time || upcoming?.departure_time
  if (!raw) return undefined
  const timeMs = Date.parse(raw)
  if (!Number.isFinite(timeMs) || timeMs < now - PASSED_GRACE_MS) return undefined
  return timeMs
}

export function trainsStoppingAt(trains: Train[], stopID: string, now: number): Train[] {
  return trains.filter((train) => arrivalTimeAt(train, stopID, now) !== undefined)
}
