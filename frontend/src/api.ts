export interface Train {
  entity_id: string
  trip_id?: string
  route_id?: string
  route_name?: string
  direction_id?: number
  direction_name?: string
  shape_id?: string
  latitude: number
  longitude: number
  bearing?: number
  position_timestamp?: string
  speed_mps?: number
  current_status?: string
  stop_id?: string
  stop_name?: string
  current_stop_sequence?: number
  upcoming_stops?: UpcomingStop[]
}

export interface UpcomingStop {
  stop_id?: string
  stop_name?: string
  stop_sequence?: number
  arrival_time?: string
  departure_time?: string
  schedule_relationship?: string
}

export interface TrainSnapshot {
  observed_at: string
  feed_timestamp?: string
  trip_updates_timestamp?: string
  matched_trips: number
  matched_shapes: number
  trains: Train[]
}

export interface TransitRoute {
  id: string
  short_name?: string
  long_name?: string
  color?: string
  text_color?: string
}

export interface RouteList {
  routes: TransitRoute[]
}

export interface ShapeFeature {
  type: 'Feature'
  properties: {
    route_id: string
    shape_id: string
    short_name?: string
    long_name?: string
    color?: string
  }
  geometry: {
    type: 'LineString'
    coordinates: [number, number][]
  }
}

export interface ShapeCollection {
  type: 'FeatureCollection'
  features: ShapeFeature[]
}

async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`)
  }
  return response.json() as Promise<T>
}

export function fetchTrains(signal?: AbortSignal): Promise<TrainSnapshot> {
  return getJSON<TrainSnapshot>('/api/trains', signal)
}

export function fetchRoutes(signal?: AbortSignal): Promise<RouteList> {
  return getJSON<RouteList>('/api/routes', signal)
}

export function fetchRouteShapes(
  routeID: string,
  signal?: AbortSignal,
): Promise<ShapeCollection> {
  return getJSON<ShapeCollection>(
    `/api/routes/${encodeURIComponent(routeID)}/shapes`,
    signal,
  )
}
