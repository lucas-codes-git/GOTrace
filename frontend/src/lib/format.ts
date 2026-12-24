import type { Train, TransitRoute, UpcomingStop } from '../api/transit'

export function routeDisplayName(route: TransitRoute): string {
  return route.short_name || route.long_name || route.id
}

export function formatBarTime(timestamp?: string): string {
  if (!timestamp) return '--:-- · --'
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return '--:-- · --'
  const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date)
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(date)
  return `${time} · ${day}`
}

export function directionKey(train: Train): string {
  if (train.direction_id !== undefined) {
    return `${train.direction_id}:${train.direction_name || ''}`
  }
  return train.direction_name || 'unknown'
}

export function directionLabel(train: Train): string {
  if (train.direction_name) return train.direction_name
  if (train.direction_id !== undefined) return `Direction ${train.direction_id + 1}`
  return 'Direction unavailable'
}

export function trainStatus(train: Train): string {
  if (train.current_status === 'STOPPED_AT') return 'Stopped'
  if (train.current_status === 'INCOMING_AT' || train.current_status === 'IN_TRANSIT_TO') {
    return 'Moving'
  }
  if (train.speed_mps !== undefined) return train.speed_mps > 0 ? 'Moving' : 'Stopped'
  return 'Status unavailable'
}

export function stopETA(stop: UpcomingStop): string {
  const timestamp = stop.arrival_time || stop.departure_time
  if (!timestamp) return 'ETA not reported'
  const millisecondsRemaining = new Date(timestamp).getTime() - Date.now()
  if (!Number.isFinite(millisecondsRemaining)) return 'ETA not reported'
  if (millisecondsRemaining <= 30_000 && millisecondsRemaining >= -60_000) return 'Due now'
  if (millisecondsRemaining < -60_000) return 'Time passed'
  return `In ${Math.ceil(millisecondsRemaining / 60_000)} min`
}
