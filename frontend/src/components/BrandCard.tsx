import type { Stop, TransitRoute } from '../api/transit'
import { routeDisplayName } from '../lib/format'
import LineFilters from './LineFilters'
import SearchBox from './SearchBox'

interface BrandCardProps {
  hidden: boolean
  mobileMinimized: boolean
  onToggleMobileMinimized: () => void
  feedIsFresh: boolean
  liveTrainCount: number
  routes: TransitRoute[]
  stops: Stop[]
  selectedRouteID: string
  onRouteFilter: (routeID: string) => void
  directionOptions: [string, string][]
  selectedDirection: string
  onDirectionFilter: (key: string) => void
  onSearchRoute: (routeID: string) => void
  /** Selects a live train on the line and flies to it. */
  onFocusLine: (routeID: string) => void
  onSearchStop: (stopID: string) => void
  aboutOpen: boolean
  onToggleAbout: () => void
}

function BrandCard({
  hidden,
  mobileMinimized,
  onToggleMobileMinimized,
  feedIsFresh,
  liveTrainCount,
  routes,
  stops,
  selectedRouteID,
  onRouteFilter,
  directionOptions,
  selectedDirection,
  onDirectionFilter,
  onSearchRoute,
  onFocusLine,
  onSearchStop,
  aboutOpen,
  onToggleAbout,
}: BrandCardProps) {
  return (
    <aside
      className={`brand-card ${hidden ? 'is-hidden' : ''} ${mobileMinimized ? 'mobile-minimized' : ''}`}
      aria-label="GoTrace controls"
    >
      <div className="brand-card-header">
        <div className="brand-wordmark" aria-label="GoTrace">
          <span className="brand-go">Go</span>Trace
        </div>
        <button
          type="button"
          className="brand-mobile-toggle"
          aria-label={mobileMinimized ? 'Open map controls' : 'Minimize map controls'}
          aria-controls="brand-card-content"
          aria-expanded={!mobileMinimized}
          onClick={onToggleMobileMinimized}
        >
          {mobileMinimized ? '+' : '−'}
        </button>
      </div>
      <div className="brand-card-content" id="brand-card-content">
        <div className="brand-status">
          <span className={`live-dot ${feedIsFresh ? 'is-live' : ''}`} />
          <span>{liveTrainCount} trains reporting now</span>
        </div>
        <SearchBox
          routes={routes}
          stops={stops}
          onRouteSelect={onSearchRoute}
          onStopSelect={onSearchStop}
        />
        <div className="brand-lines">
          <span className="brand-section-label">Lines</span>
          <div className="route-chips">
            {routes.slice(0, 6).map((route) => (
              <button
                key={route.id}
                type="button"
                className="route-chip"
                title={`Go to a ${routeDisplayName(route)} train`}
                aria-label={`Go to a ${routeDisplayName(route)} train`}
                onClick={() => onFocusLine(route.id)}
                style={{
                  backgroundColor: `#${route.color || '1479a8'}`,
                  color: `#${route.text_color || 'ffffff'}`,
                }}
              >
                {routeDisplayName(route)}
              </button>
            ))}
            {routes.length > 6 && (
              <span className="route-chip-more">+{routes.length - 6}</span>
            )}
          </div>
        </div>
        <LineFilters
          routes={routes}
          selectedRouteID={selectedRouteID}
          onRouteChange={onRouteFilter}
          directionOptions={directionOptions}
          selectedDirection={selectedDirection}
          onDirectionChange={onDirectionFilter}
        />
        <button
          type="button"
          className="about-toggle"
          aria-expanded={aboutOpen}
          onClick={onToggleAbout}
        >
          About & data use
        </button>
        {aboutOpen && (
          <div className="about-text">
            <p>
              Trains interpolate along their trip shape between feed fixes; positions are never extrapolated.
            </p>
            <p>
              Data used in this product or service is provided with the permission of Metrolinx.
              Metrolinx makes no representations or warranties of any kind, express or implied,
              with respect to the Data and assumes no responsibility for the accuracy or currency
              of the data used in this product or service.
            </p>
            <p>
              Data: Metrolinx GO Transit GTFS and GTFS-realtime feeds, © OpenStreetMap contributors,
              © CARTO. Not affiliated with Metrolinx.
            </p>
            <p>
              See the{' '}
              <a
                href="https://www.gotransit.com/en/partner-with-us/software-developers"
                target="_blank"
                rel="noreferrer"
              >
                Metrolinx Access and Use Agreement
              </a>
              .
            </p>
          </div>
        )}
      </div>
    </aside>
  )
}

export default BrandCard
