import type { TransitRoute } from '../api/transit'
import { routeDisplayName } from '../lib/format'

interface LineFiltersProps {
  routes: TransitRoute[]
  selectedRouteID: string
  onRouteChange: (routeID: string) => void
  directionOptions: [string, string][]
  selectedDirection: string
  onDirectionChange: (key: string) => void
}

function LineFilters({
  routes,
  selectedRouteID,
  onRouteChange,
  directionOptions,
  selectedDirection,
  onDirectionChange,
}: LineFiltersProps) {
  return (
    <div className="brand-filters" aria-label="Filter trains">
      <label>
        <span>LINE</span>
        <select value={selectedRouteID} onChange={(event) => onRouteChange(event.target.value)}>
          <option value="">All lines</option>
          {routes.map((route) => (
            <option key={route.id} value={route.id}>
              {routeDisplayName(route)}
              {route.short_name && route.long_name ? ` · ${route.long_name}` : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>DIRECTION</span>
        <select value={selectedDirection} onChange={(event) => onDirectionChange(event.target.value)}>
          <option value="">All directions</option>
          {directionOptions.map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
          {!directionOptions.length && (
            <option value="unavailable" disabled>Direction data unavailable</option>
          )}
        </select>
      </label>
    </div>
  )
}

export default LineFilters
