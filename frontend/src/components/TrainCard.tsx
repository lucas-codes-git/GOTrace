import type { ServiceAlert, Train, TransitRoute, UpcomingStop } from '../api/transit'
import { stopETA, trainStatus } from '../lib/format'

interface TrainCardProps {
  train: Train
  route?: TransitRoute
  upcomingStops: UpcomingStop[]
  alerts: ServiceAlert[]
  following: boolean
  minimized: boolean
  onBack: () => void
  onToggleMinimized: () => void
  onToggleFollow: () => void
  onWholeLine: () => void
}

function TrainCard({
  train,
  route,
  upcomingStops,
  alerts,
  following,
  minimized,
  onBack,
  onToggleMinimized,
  onToggleFollow,
  onWholeLine,
}: TrainCardProps) {
  return (
    <section
      className={`train-card ${minimized ? 'is-minimized' : ''}`}
      aria-label="Selected train details"
    >
      <div className="train-card-top">
        <button
          type="button"
          className="card-back"
          onClick={onBack}
          aria-label="Back to all trains"
        >
          ‹
        </button>
        <span
          className="route-badge"
          style={{
            backgroundColor: `#${route?.color || '1479a8'}`,
            color: `#${route?.text_color || 'ffffff'}`,
          }}
        >
          {route?.short_name || train.route_name || 'GO'}
        </span>
        <div className="route-title">
          {train.direction_name
            ? `to ${train.direction_name}`
            : route?.long_name || train.route_name || 'GO Transit train'}
        </div>
        <button
          type="button"
          className="train-card-minimize"
          onClick={onToggleMinimized}
          aria-label={minimized ? 'Show train details' : 'Minimize details and follow train'}
          aria-expanded={!minimized}
        >
          {minimized ? '+' : '−'}
        </button>
      </div>

      <div className="train-card-minimized-status">
        <span className="state-indicator" />
        <span>{following ? 'Following train' : 'Train selected'} · {trainStatus(train)}</span>
      </div>

      <div className="train-state">
        <span className="state-indicator" />
        <span>
          {trainStatus(train)}
          {upcomingStops[0] &&
            ` · next stop ${upcomingStops[0].stop_name || upcomingStops[0].stop_id} · ${stopETA(upcomingStops[0])}`}
        </span>
      </div>

      {train.stop_name && (
        <div className="train-location">At {train.stop_name}</div>
      )}

      {train.stop_count !== undefined && train.stop_count > 0 && (
        <div className="line-progress">
          <div className="line-progress-track">
            <span
              className="line-progress-fill"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    0,
                    ((train.stop_count - (train.remaining_stop_count ?? 0)) / train.stop_count) * 100,
                  ),
                )}%`,
              }}
            />
          </div>
          <div className="line-progress-labels">
            <span>{train.origin_stop_name || ''}</span>
            <span>{train.terminal_stop_name || ''}</span>
          </div>
        </div>
      )}

      <div className="card-actions">
        <button
          className={`follow-toggle ${following ? 'is-following' : ''}`}
          onClick={onToggleFollow}
          aria-pressed={following}
        >
          {following ? 'Stop following' : 'Follow train'}
        </button>
        <button className="whole-line-button" onClick={onWholeLine}>
          Whole line
        </button>
      </div>

      {alerts.length > 0 && (
        <div className="alerts-section">
          <div className="stop-section-header">
            <span className="readout-label">ALERTS</span>
          </div>
          {alerts.slice(0, 2).map((alert) => (
            <div className="alert-item" key={alert.id}>
              <strong>{alert.header || 'Service alert'}</strong>
              {alert.description && <p>{alert.description}</p>}
            </div>
          ))}
        </div>
      )}

      <div className="stop-section">
        <div className="stop-section-header">
          <span className="readout-label">NEXT STOPS</span>
        </div>
        {upcomingStops.length ? (
          <div className="stop-timeline">
            {upcomingStops.map((stop, index) => (
              <div
                className="stop-timeline-item"
                key={`${stop.stop_id || stop.stop_sequence || 'stop'}-${index}`}
              >
                <div className="stop-timeline-track">
                  <span className="stop-timeline-dot" />
                  {index < upcomingStops.length - 1 && (
                    <span className="stop-timeline-connector" />
                  )}
                </div>
                <strong>{stop.stop_name || stop.stop_id || 'Upcoming stop'}</strong>
                <span className="stop-eta">{stopETA(stop)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="stop-empty">
            Live arrival times are not reported for this train.
          </p>
        )}
        {train.terminal_stop_name && train.remaining_stop_count !== undefined && (
          <p className="stop-footer">
            {Math.max(0, train.remaining_stop_count - upcomingStops.length)} more
            stops to {train.terminal_stop_name}
          </p>
        )}
      </div>
    </section>
  )
}

export default TrainCard
