import { useMemo } from 'react'
import type { Stop, Train, TransitRoute } from '../api/transit'
import { arrivalTimeAt } from '../lib/stopArrivals'

interface StopCardProps {
  stop: Stop
  routes: TransitRoute[]
  trains: Train[]
  onClose: () => void
}

interface Arrival {
  entityID: string
  routeID?: string
  destination: string
  timeMs: number
}

const ARRIVALS_PER_DIRECTION = 4

function shortStopName(name: string): string {
  return name.replace(/\s+GO$/, '')
}

// A line can appear under several route IDs, so badges are unique by label.
function uniqueRouteBadges(routeIDs: string[], routeByID: Map<string, TransitRoute>) {
  const badges = new Map<string, { key: string; route: TransitRoute | undefined; label: string }>()
  for (const routeID of routeIDs) {
    const route = routeByID.get(routeID)
    const label = route?.short_name || routeID
    if (!badges.has(label)) badges.set(label, { key: routeID, route, label })
  }
  return [...badges.values()]
}

function minutesLabel(timeMs: number, now: number): string {
  const minutes = (timeMs - now) / 60_000
  return minutes < 0.5 ? 'Due' : String(Math.ceil(minutes))
}

function groupArrivals(stopID: string, trains: Train[], now: number): Map<string, Arrival[]> {
  const groups = new Map<string, Arrival[]>()
  for (const train of trains) {
    const timeMs = arrivalTimeAt(train, stopID, now)
    if (timeMs === undefined) continue
    const arrival: Arrival = {
      entityID: train.entity_id,
      routeID: train.route_id,
      destination: shortStopName(train.terminal_stop_name || train.direction_name || 'Trains'),
      timeMs,
    }
    groups.set(arrival.destination, [...(groups.get(arrival.destination) ?? []), arrival])
  }
  for (const [direction, arrivals] of groups) {
    groups.set(
      direction,
      arrivals.sort((left, right) => left.timeMs - right.timeMs).slice(0, ARRIVALS_PER_DIRECTION),
    )
  }
  return groups
}

function StopCard({ stop, routes, trains, onClose }: StopCardProps) {
  const routeByID = useMemo(() => new Map(routes.map((route) => [route.id, route])), [routes])
  const now = Date.now()
  const arrivalGroups = groupArrivals(stop.id, trains, now)
  const title = shortStopName(stop.name)

  return (
    <section className="train-card stop-card" aria-label="Selected stop details">
      <div className="train-card-top">
        <button type="button" className="card-back" onClick={onClose} aria-label="Close stop details">
          ‹
        </button>
        <div className="route-title">{title}</div>
      </div>

      <div className="stop-route-badges">
        {uniqueRouteBadges(stop.route_ids, routeByID).map(({ key, route, label }) => (
          <span
            key={key}
            className="route-badge"
            style={{
              backgroundColor: `#${route?.color || '33414f'}`,
              color: `#${route?.text_color || 'ffffff'}`,
            }}
            title={route?.long_name || label}
          >
            {label}
          </span>
        ))}
      </div>

      <div className="stop-section-header">
        <span className="readout-label">ARRIVALS</span>
        <span className="readout-label">live</span>
      </div>

      {arrivalGroups.size === 0 && (
        <div className="stop-empty">No live arrivals reported for this stop.</div>
      )}

      {[...arrivalGroups.entries()].map(([destination, arrivals]) => (
        <div className="arrival-group" key={destination}>
          <div className="arrival-direction">To {destination}</div>
          {arrivals.map((arrival) => {
            const route = arrival.routeID ? routeByID.get(arrival.routeID) : undefined
            const label = minutesLabel(arrival.timeMs, now)
            return (
              <div className="arrival-row" key={arrival.entityID}>
                <span
                  className="arrival-badge"
                  style={{
                    backgroundColor: `#${route?.color || '33414f'}`,
                    color: `#${route?.text_color || 'ffffff'}`,
                  }}
                >
                  {route?.short_name || '•'}
                </span>
                <span className="arrival-destination">
                  {route?.long_name || route?.short_name || 'GO Transit'}
                </span>
                <span className="arrival-time">
                  {label}
                  {label !== 'Due' && <small> min</small>}
                </span>
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

export default StopCard
