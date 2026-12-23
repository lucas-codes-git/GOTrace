import { useEffect, useMemo, useState } from 'react'
import {
  fetchRoutes,
  fetchTrains,
  type Train,
  type TrainSnapshot,
  type TransitRoute,
  type UpcomingStop,
} from './api'
import TrainMap from './map/TrainMap'

const POLL_INTERVAL_MS = 5_000
const STALE_AFTER_MS = 30_000

function ageLabel(timestamp?: string): string {
  if (!timestamp) return 'Timestamp unavailable'
  const timestampMs = new Date(timestamp).getTime()
  if (!Number.isFinite(timestampMs)) return 'Timestamp unavailable'
  const ageSeconds = Math.max(
    0,
    Math.floor((Date.now() - timestampMs) / 1_000),
  )
  if (ageSeconds < 5) return 'just now'
  if (ageSeconds < 60) return `${ageSeconds}s ago`
  return `${Math.floor(ageSeconds / 60)}m ago`
}

function formatClock(timestamp?: string): string {
  if (!timestamp) return '--:--:--'
  return new Intl.DateTimeFormat('en-CA', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'America/Toronto',
  }).format(new Date(timestamp))
}

function directionKey(train: Train): string {
  if (train.direction_id !== undefined) {
    return `${train.direction_id}:${train.direction_name || ''}`
  }
  return train.direction_name || 'unknown'
}

function directionLabel(train: Train): string {
  if (train.direction_name) return train.direction_name
  if (train.direction_id !== undefined) return `Direction ${train.direction_id + 1}`
  return 'Direction unavailable'
}

function trainStatus(train: Train): string {
  if (train.current_status === 'STOPPED_AT') return 'Stopped'
  if (train.current_status === 'INCOMING_AT' || train.current_status === 'IN_TRANSIT_TO') {
    return 'Moving'
  }
  if (train.speed_mps !== undefined) return train.speed_mps > 0 ? 'Moving' : 'Stopped'
  return 'Status unavailable'
}

function stopETA(stop: UpcomingStop): string {
  const timestamp = stop.arrival_time || stop.departure_time
  if (!timestamp) return 'ETA not reported'
  const millisecondsRemaining = new Date(timestamp).getTime() - Date.now()
  if (!Number.isFinite(millisecondsRemaining)) return 'ETA not reported'
  if (millisecondsRemaining <= 30_000 && millisecondsRemaining >= -60_000) return 'Due now'
  if (millisecondsRemaining < -60_000) return 'Time passed'
  return `In ${Math.ceil(millisecondsRemaining / 60_000)} min`
}

function stopEventLabel(stop: UpcomingStop): string {
  if (stop.arrival_time) return 'Arrive'
  if (stop.departure_time) return 'Depart'
  return 'Time'
}

function App() {
  const [snapshot, setSnapshot] = useState<TrainSnapshot>()
  const [routes, setRoutes] = useState<TransitRoute[]>([])
  const [selectedID, setSelectedID] = useState<string>()
  const [followedID, setFollowedID] = useState<string>()
  const [selectedRouteID, setSelectedRouteID] = useState('')
  const [selectedDirection, setSelectedDirection] = useState('')
  const [apiError, setApiError] = useState<string>()

  function selectTrain(entityID: string | undefined) {
    setSelectedID(entityID)
    setFollowedID((current) =>
      current && current !== entityID ? undefined : current,
    )
  }

  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    let request: AbortController | undefined

    async function poll() {
      request = new AbortController()
      try {
        const nextSnapshot = await fetchTrains(request.signal)
        if (stopped) return
        setSnapshot(nextSnapshot)
        setApiError(undefined)
        setSelectedID((current) =>
          current && nextSnapshot.trains.some((train) => train.entity_id === current)
            ? current
            : undefined,
        )
      } catch (error) {
        if (!stopped && !(error instanceof DOMException && error.name === 'AbortError')) {
          setApiError(error instanceof Error ? error.message : 'Unable to load live trains')
        }
      } finally {
        if (!stopped) timer = window.setTimeout(poll, POLL_INTERVAL_MS)
      }
    }

    void poll()
    return () => {
      stopped = true
      request?.abort()
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (
      followedID &&
      snapshot &&
      !snapshot.trains.some((train) => train.entity_id === followedID)
    ) {
      setFollowedID(undefined)
    }
  }, [followedID, snapshot])

  useEffect(() => {
    const controller = new AbortController()
    void fetchRoutes(controller.signal)
      .then((response) => setRoutes(response.routes))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setApiError(error instanceof Error ? error.message : 'Unable to load routes')
        }
      })
    return () => controller.abort()
  }, [])

  const routeByID = useMemo(
    () => new Map(routes.map((route) => [route.id, route])),
    [routes],
  )
  const routeOptions = useMemo(() => {
    const activeRouteIDs = new Set(
      (snapshot?.trains ?? [])
        .map((train) => train.route_id)
        .filter((routeID): routeID is string => Boolean(routeID)),
    )
    return [...activeRouteIDs]
      .map((routeID) => routeByID.get(routeID))
      .filter((route): route is TransitRoute => Boolean(route))
      .sort((left, right) =>
        (left.short_name || left.long_name || left.id).localeCompare(
          right.short_name || right.long_name || right.id,
        ),
      )
  }, [routeByID, snapshot?.trains])
  const trainsOnLine = (snapshot?.trains ?? []).filter(
    (train) => !selectedRouteID || train.route_id === selectedRouteID,
  )
  const directionOptions = useMemo(() => {
    const labels = new Map<string, string>()
    for (const train of trainsOnLine) {
      if (!train.direction_name && train.direction_id === undefined) continue
      labels.set(directionKey(train), directionLabel(train))
    }
    return [...labels.entries()].sort((left, right) => left[1].localeCompare(right[1]))
  }, [trainsOnLine])
  const visibleTrains = trainsOnLine.filter(
    (train) => !selectedDirection || directionKey(train) === selectedDirection,
  )
  const selectedTrain = visibleTrains.find((train) => train.entity_id === selectedID)
  const selectedUpcomingStops = selectedTrain?.upcoming_stops ?? []
  const selectedRoute = selectedTrain?.route_id
    ? routeByID.get(selectedTrain.route_id)
    : undefined
  const feedIsFresh =
    snapshot?.feed_timestamp !== undefined &&
    Date.now() - new Date(snapshot.feed_timestamp).getTime() <= STALE_AFTER_MS
  const liveTrainCount =
    visibleTrains.filter(
      (train) =>
        train.position_timestamp &&
        Date.now() - new Date(train.position_timestamp).getTime() <= STALE_AFTER_MS,
    ).length

  return (
    <main className="app-shell">
      <TrainMap
        trains={visibleTrains}
        selectedID={selectedID}
        followedID={followedID}
        onSelect={selectTrain}
      />

      <header className="topbar">
        <a className="brand" href="/" aria-label="GOTrace home">
          <span className="brand-mark">G</span>
          <span className="brand-name">GO<span>TRACE</span></span>
        </a>
        <div className="topbar-network">
          <span className="caption-kicker">GREATER TORONTO</span>
          <span className="caption-title">Live network</span>
          <span className="caption-note">GO Transit vehicle reports</span>
        </div>
        <div className="topbar-filters" aria-label="Filter trains">
          <label>
            <span>LINE</span>
            <select
              value={selectedRouteID}
              onChange={(event) => {
                setSelectedRouteID(event.target.value)
                setSelectedDirection('')
                selectTrain(undefined)
              }}
            >
              <option value="">All lines</option>
              {routeOptions.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.short_name || route.long_name || route.id}
                  {route.short_name && route.long_name ? ` · ${route.long_name}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>DIRECTION</span>
            <select
              value={selectedDirection}
              onChange={(event) => {
                setSelectedDirection(event.target.value)
                selectTrain(undefined)
              }}
            >
              <option value="">All directions</option>
              {directionOptions.map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
              {!directionOptions.length && (
                <option value="unavailable" disabled>Direction data unavailable</option>
              )}
            </select>
          </label>
          <span className="topbar-filter-count">{visibleTrains.length} trains</span>
        </div>
        <div className="topbar-location">
          <span className="topbar-location-label">
            <span className="legend-pulse" />
            Reported location
          </span>
          <span className="topbar-update">
            {snapshot ? `Updated ${ageLabel(snapshot.observed_at)}` : 'Connecting to feed'}
          </span>
        </div>
        <div className="feed-status">
          <span className={`live-dot ${feedIsFresh ? 'is-live' : ''}`} />
          <span>{feedIsFresh ? 'LIVE FEED' : 'WAITING FOR FEED'}</span>
          <span className="status-divider" />
          <span className="feed-clock">{formatClock(snapshot?.feed_timestamp)}</span>
        </div>
        <div className="topbar-count">
          <span className="count-number">{liveTrainCount}</span>
          <span>fresh fixes</span>
        </div>
      </header>

      {apiError && (
        <div className="api-warning" role="status">
          <span className="warning-icon">!</span>
          <span>Live data unavailable — {apiError}</span>
        </div>
      )}

      {selectedTrain ? (
        <section className="train-card" aria-label="Selected train details">
          <div className="card-handle" />
          <div className="train-card-header">
            <div className="route-ident">
              <span
                className="route-badge"
                style={{
                  backgroundColor: `#${selectedRoute?.color || '1479a8'}`,
                  color: `#${selectedRoute?.text_color || 'ffffff'}`,
                }}
              >
                {selectedRoute?.short_name || selectedTrain.route_name || 'GO'}
              </span>
              <div>
                <div className="route-title">
                  {selectedTrain.direction_name
                    ? `To ${selectedTrain.direction_name}`
                    : selectedRoute?.long_name || selectedTrain.route_name || 'GO Transit train'}
                </div>
                <div className="route-subtitle">
                  {[selectedRoute?.long_name, selectedTrain.trip_id && `Trip ${selectedTrain.trip_id}`]
                    .filter(Boolean)
                    .join(' · ') || 'Trip details unavailable'}
                </div>
              </div>
            </div>
            <div className="card-actions">
              <button
                className={`follow-toggle ${followedID === selectedTrain.entity_id ? 'is-following' : ''}`}
                onClick={() =>
                  setFollowedID((current) =>
                    current === selectedTrain.entity_id ? undefined : selectedTrain.entity_id,
                  )
                }
                aria-pressed={followedID === selectedTrain.entity_id}
                aria-label={
                  followedID === selectedTrain.entity_id
                    ? 'Stop following this train'
                    : 'Follow this train'
                }
              >
                {followedID === selectedTrain.entity_id ? 'Following' : 'Follow'}
              </button>
              <button
                className="close-card"
                onClick={() => selectTrain(undefined)}
                aria-label="Close train details"
              >
                ×
              </button>
            </div>
          </div>

          <div className="train-state">
            <span className="state-indicator" />
            <span>{trainStatus(selectedTrain)}</span>
            <span className="state-age">
              {selectedTrain.position_timestamp
                ? `Reported ${ageLabel(selectedTrain.position_timestamp)}`
                : 'Position report time unavailable'}
            </span>
          </div>

          <div className="position-readout">
            <div>
              <span className="readout-label">REPORTED POSITION</span>
              <strong>{selectedTrain.latitude.toFixed(5)}° N</strong>
            </div>
            <div>
              <span className="readout-label">LONGITUDE</span>
              <strong>{Math.abs(selectedTrain.longitude).toFixed(5)}° W</strong>
            </div>
          </div>

          {(selectedTrain.stop_name || selectedTrain.stop_id) && (
            <div className="reported-stop">
              <span className="readout-label">REPORTED STOP</span>
              <strong>{selectedTrain.stop_name || selectedTrain.stop_id}</strong>
              {selectedTrain.current_stop_sequence !== undefined && (
                <span>Stop sequence {selectedTrain.current_stop_sequence}</span>
              )}
            </div>
          )}

          <div className="stop-section">
            <div className="stop-section-header">
              <span className="readout-label">UPCOMING STOPS</span>
              <span className="stop-update-age">
                {snapshot?.trip_updates_timestamp
                  ? `Reported ${ageLabel(snapshot.trip_updates_timestamp)}`
                  : 'Live estimates unavailable'}
              </span>
            </div>
            {selectedUpcomingStops.length ? (
              <div className="stop-timeline">
                {selectedUpcomingStops.map((stop, index) => (
                  <div
                    className="stop-timeline-item"
                    key={`${stop.stop_id || stop.stop_sequence || 'stop'}-${index}`}
                  >
                    <div className="stop-timeline-track">
                      <span className="stop-timeline-dot" />
                      {index < selectedUpcomingStops.length - 1 && (
                        <span className="stop-timeline-connector" />
                      )}
                    </div>
                    <strong>{stop.stop_name || stop.stop_id || 'Upcoming stop'}</strong>
                    <span className="stop-eta">
                      {stopEventLabel(stop)} · {stopETA(stop)}
                    </span>
                    {(stop.arrival_time || stop.departure_time) && (
                      <time>{formatClock(stop.arrival_time || stop.departure_time)}</time>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="stop-empty">
                Live arrival times are not reported for this train.
              </p>
            )}
          </div>

          <div className="card-footer">
            <span>Position timestamp</span>
            <time>{formatClock(selectedTrain.position_timestamp)}</time>
          </div>
        </section>
      ) : (
        <section className="empty-card">
          <div className="empty-indicator" />
          <div>
            <strong>
              {!snapshot
                ? 'Connecting to GO Transit'
                : snapshot.trains.length
                  ? visibleTrains.length
                    ? 'Choose a train'
                    : 'No trains match these filters'
                  : 'No trains in the feed'}
            </strong>
            <span>
              {!snapshot
                ? 'Train markers appear only when reported by the live API.'
                : snapshot.trains.length
                  ? visibleTrains.length
                    ? 'Select a train marker to inspect its reported position and status.'
                    : 'Try another line or direction.'
                  : 'The latest API response contains no vehicle positions.'}
            </span>
          </div>
        </section>
      )}

      <footer className="disclaimer">
        <span className="disclaimer-mark">i</span>
        Trains interpolate along their trip shape between feed fixes; positions are never extrapolated.
      </footer>
    </main>
  )
}

export default App
