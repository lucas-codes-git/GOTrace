import { useMemo, useState } from 'react'
import type { Stop, TransitRoute } from '../api/transit'

const MAX_RESULTS = 8

type SearchResult =
  | { kind: 'route'; key: string; route: TransitRoute; label: string; detail: string }
  | { kind: 'stop'; key: string; stop: Stop; label: string; detail: string }

type SearchBoxProps = {
  routes: TransitRoute[]
  stops: Stop[]
  onRouteSelect: (routeID: string) => void
  onStopSelect: (stopID: string) => void
}

function SearchBox({ routes, stops, onRouteSelect, onStopSelect }: SearchBoxProps) {
  const [query, setQuery] = useState('')

  const results = useMemo<SearchResult[]>(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    const routeResults: SearchResult[] = routes
      .filter((route) =>
        `${route.short_name} ${route.long_name}`.toLowerCase().includes(needle),
      )
      .map((route) => ({
        kind: 'route',
        key: `route-${route.id}`,
        route,
        label: route.short_name || route.long_name || route.id,
        detail: route.long_name ?? '',
      }))
    const stopResults: SearchResult[] = stops
      .filter((stop) => stop.name.toLowerCase().includes(needle))
      .map((stop) => ({
        kind: 'stop',
        key: `stop-${stop.id}`,
        stop,
        label: stop.name.replace(/\s+GO$/, ''),
        detail: 'Station',
      }))
    return [...routeResults, ...stopResults].slice(0, MAX_RESULTS)
  }, [query, routes, stops])

  function choose(result: SearchResult) {
    if (result.kind === 'route') onRouteSelect(result.route.id)
    else onStopSelect(result.stop.id)
    setQuery('')
  }

  return (
    <div className="brand-search">
      <label className="brand-search-field">
        <img className="brand-search-icon" src="/magnifying-glass.svg" alt="" width="16" height="16" />
        <span className="sr-only">Search lines and stations</span>
        <input
          type="search"
          value={query}
          placeholder="Line, Station"
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setQuery('')
            if (event.key === 'Enter' && results[0]) choose(results[0])
          }}
        />
      </label>
      {results.length > 0 && (
        <ul className="brand-search-results" role="listbox">
          {results.map((result) => (
            <li key={result.key}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                // Keeps focus in the input so the list does not close before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(result)}
              >
                <span className={`brand-search-kind ${result.kind}`}>
                  {result.kind === 'route' ? result.label : 'Stop'}
                </span>
                <span className="brand-search-text">
                  {result.kind === 'route' ? result.detail : result.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default SearchBox
