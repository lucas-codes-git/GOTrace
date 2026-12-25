import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibre,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type ErrorEvent,
} from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import { fetchRouteShapes, type ShapeFeature, type Stop, type Train } from '../api/transit'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { TrainMotion } from './motion/trainMotion'
import { buildStopCollection, buildTrailCollection, buildTrainCollection } from './collections'
import { FOLLOW_PITCH, FOLLOW_ZOOM, updateFollowCamera, type FollowState } from './followCamera'
import { installTrainLayers } from './layers'
import { syncPills, type PillElements } from './pills'
import MapControls from './MapControls'
import { loadStopPinImage } from './stopPin'
import { smoothShape } from './motion/shapeCurve'

const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json'
const TRAIN_FRAME_INTERVAL_MS = 16
const TRAIN_FOCUS_ZOOM = 14
setWorkerUrl(mapWorkerUrl)

interface TrainMapProps {
  trains: Train[]
  selectedID?: string
  followedID?: string
  /** Changing `nonce` fits the map to the whole shape of `routeID`. */
  wholeLineRequest?: { routeID: string; nonce: number }
  /** Changing `nonce` eases the map to the stop with `stopID`. */
  stopFocusRequest?: { stopID: string; nonce: number }
  /** Changing `nonce` flies the map to the train with `entityID`, without following it. */
  trainFocusRequest?: { entityID: string; nonce: number }
  nearMeSignal: number
  /** Changing `signal` flies the map to Union Station. */
  unionStationSignal: number
  /** Route ID to the name shown on each train label. */
  routeLabels: Record<string, string>
  onSelect: (entityID: string | undefined) => void
  stops: Stop[]
  /** Route ID to its hex colour without the leading `#`. */
  routeColors: Map<string, string>
  onStopSelect: (stopID: string) => void
}

// Space left for the selected-train panel at the top left.
const WHOLE_LINE_PADDING = { top: 70, bottom: 120, left: 380, right: 70 }
const WHOLE_LINE_MOBILE_PADDING = { top: 280, bottom: 110, left: 20, right: 20 }
// Union Station GO stop_id in the GTFS feed.
const UNION_STATION_STOP_ID = 'UN'
const UNION_STATION_ZOOM = 15
// Zoom buttons step by half a level, and the wheel/trackpad rates are slowed so the view stays close to the city.
const ZOOM_BUTTON_STEP = 0.5
const ZOOM_BUTTON_DURATION_MS = 400
const MIN_ZOOM = 10.5
const WHEEL_ZOOM_RATE = 1 / 1200
const TRACKPAD_ZOOM_RATE = 1 / 100

function stepZoom(map: MapLibreMap, delta: number) {
  map.easeTo({ zoom: map.getZoom() + delta, duration: ZOOM_BUTTON_DURATION_MS })
}

function TrainMap({
  trains,
  selectedID,
  followedID,
  wholeLineRequest,
  nearMeSignal,
  unionStationSignal,
  routeLabels,
  onSelect,
  stops,
  routeColors,
  onStopSelect,
  stopFocusRequest,
  trainFocusRequest,
}: TrainMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | undefined>(undefined)
  const flyToMyLocation = useCallback(() => {
    const map = mapRef.current
    if (!map || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (position) => {
        map.flyTo({
          center: [position.coords.longitude, position.coords.latitude],
          zoom: Math.max(map.getZoom(), 13.5),
          duration: 1100,
        })
      },
      () => {},
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [])
  const flyToUnionStation = useCallback(() => {
    const map = mapRef.current
    const station = stops.find((stop) => stop.id === UNION_STATION_STOP_ID)
    if (!map || !station) return
    map.flyTo({
      center: [station.longitude, station.latitude],
      zoom: Math.max(map.getZoom(), UNION_STATION_ZOOM),
      duration: 1100,
      essential: true,
    })
  }, [stops])

  useEffect(() => {
    if (unionStationSignal) flyToUnionStation()
  }, [unionStationSignal, flyToUnionStation])

  useEffect(() => {
    if (nearMeSignal) flyToMyLocation()
  }, [nearMeSignal, flyToMyLocation])
  const overlayRef = useRef<HTMLDivElement>(null)
  const pillsRef = useRef(new Map<string, PillElements>())
  const [motion] = useState(() => new TrainMotion())
  const trainsRef = useRef(trains)
  const onSelectRef = useRef(onSelect)
  const selectedIDRef = useRef(selectedID)
  const followedIDRef = useRef(followedID)
  const followRef = useRef<FollowState>({ dragging: false })
  const [mapError, setMapError] = useState<string>()
  const [routesError, setRoutesError] = useState<string>()
  const [mapReady, setMapReady] = useState(false)
  const [routeShapes, setRouteShapes] = useState<ShapeFeature[]>([])
  trainsRef.current = trains
  const onStopSelectRef = useRef(onStopSelect)
  onStopSelectRef.current = onStopSelect
  const routeLabelsRef = useRef(routeLabels)
  routeLabelsRef.current = routeLabels
  onSelectRef.current = onSelect
  selectedIDRef.current = selectedID
  followedIDRef.current = followedID

  const activeRouteIDs = useMemo(
    () => [...new Set(trains.map((train) => train.route_id).filter((id): id is string => Boolean(id)))].sort(),
    [trains],
  )
  const activeRouteKey = activeRouteIDs.join('|')
  const routeCollection = useMemo<FeatureCollection>(
    () => ({ type: 'FeatureCollection', features: routeShapes }),
    [routeShapes],
  )

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibre({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [-79.383, 43.647],
      zoom: 12.2,
      pitch: 57,
      bearing: -12,
      maxPitch: 68,
      minZoom: MIN_ZOOM,
      attributionControl: false,
    })
    map.scrollZoom.setWheelZoomRate(WHEEL_ZOOM_RATE)
    map.scrollZoom.setZoomRate(TRACKPAD_ZOOM_RATE)
    mapRef.current = map
    map.addControl(
      new AttributionControl({ compact: true }),
      'bottom-left',
    )
    const handleDragStart = () => {
      followRef.current.dragging = true
    }
    const handleDragEnd = () => {
      followRef.current.dragging = false
    }
    map.on('dragstart', handleDragStart)
    map.on('dragend', handleDragEnd)

    const handleLoad = async () => {
      try {
        await loadStopPinImage(map)
        installTrainLayers(
          map,
          () => trainsRef.current,
          (entityID) => onSelectRef.current(entityID),
          (stopID) => onStopSelectRef.current(stopID),
        )
        setMapReady(true)
        setMapError(undefined)
      } catch (error) {
        setMapError(error instanceof Error ? error.message : 'Unable to initialize map layers')
      }
    }
    const handleError = (event: ErrorEvent) => {
      if (!map.isStyleLoaded()) {
        setMapError(event.error.message)
      }
    }
    map.on('load', handleLoad)
    map.on('error', handleError)

    return () => {
      map.off('load', handleLoad)
      map.off('error', handleError)
      map.off('dragstart', handleDragStart)
      map.off('dragend', handleDragEnd)
      map.remove()
      mapRef.current = undefined
    }
  }, [])

  useEffect(() => {
    if (!mapReady || activeRouteIDs.length === 0) {
      setRouteShapes([])
      return
    }
    const controller = new AbortController()
    setRoutesError(undefined)
    void Promise.all(activeRouteIDs.map((routeID) => fetchRouteShapes(routeID, controller.signal)))
      .then((collections) => {
        if (!controller.signal.aborted) {
          setRouteShapes(
            collections.flatMap((collection) =>
              collection.features.map((feature) => ({
                ...feature,
                geometry: {
                  ...feature.geometry,
                  coordinates: smoothShape(feature.geometry.coordinates),
                },
                properties: {
                  ...feature.properties,
                  color: feature.properties.color || '1684a8',
                },
              })),
            ),
          )
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setRoutesError(error instanceof Error ? error.message : 'Unable to load route shapes')
        }
      })
    return () => controller.abort()
  }, [activeRouteKey, mapReady])

  useEffect(() => {
    if (!mapReady) return
    motion.sync(trains, routeShapes)
  }, [trains, routeShapes, mapReady, motion])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    let frameID = 0
    let lastTime: number | undefined
    let lastSourceWrite = Number.NEGATIVE_INFINITY
    const tick = (time: number) => {
      frameID = requestAnimationFrame(tick)
      const deltaMs = lastTime === undefined ? 0 : time - lastTime
      lastTime = time
      const frames = motion.frame(Date.now(), deltaMs, selectedIDRef.current)
      map.triggerRepaint()
      const overlay = overlayRef.current
      if (overlay) {
        syncPills(map, overlay, pillsRef.current, frames, routeLabelsRef.current)
      }
      const followedID = followedIDRef.current
      updateFollowCamera(
        map,
        followedID ? frames.find((frame) => frame.entity_id === followedID) : undefined,
        followRef.current,
        deltaMs,
      )
      if (time - lastSourceWrite >= TRAIN_FRAME_INTERVAL_MS) {
        lastSourceWrite = time
        const source = map.getSource('gotrace-trains') as GeoJSONSource | undefined
        source?.setData(buildTrainCollection(frames))
        const trails = map.getSource('gotrace-trails') as GeoJSONSource | undefined
        trails?.setData(buildTrailCollection(frames))
      }
    }
    frameID = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameID)
  }, [mapReady, motion])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const source = map.getSource('gotrace-routes') as GeoJSONSource | undefined
    source?.setData(routeCollection)
  }, [routeCollection, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const source = map.getSource('gotrace-stops') as GeoJSONSource | undefined
    source?.setData(buildStopCollection(stops, routeColors))
  }, [stops, routeColors, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !map.getLayer('gotrace-selected-route')) return
    const routeID = trains.find((train) => train.entity_id === selectedID)?.route_id ?? ''
    map.setFilter('gotrace-selected-route', ['==', ['get', 'route_id'], routeID])
  }, [mapReady, selectedID, trains])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    followRef.current.center = undefined
    followRef.current.bearing = undefined
    if (!followedID) return
    const train = trainsRef.current.find((item) => item.entity_id === followedID)
    if (!train) return
    map.flyTo({
      center: [train.longitude, train.latitude],
      zoom: Math.max(map.getZoom(), FOLLOW_ZOOM),
      pitch: FOLLOW_PITCH,
      duration: 1200,
      essential: true,
    })
  }, [followedID, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !wholeLineRequest) return
    const bounds = new LngLatBounds()
    let count = 0
    for (const feature of routeShapes) {
      if (feature.properties.route_id !== wholeLineRequest.routeID) continue
      if (feature.geometry.type !== 'LineString') continue
      for (const [lng, lat] of feature.geometry.coordinates as [number, number][]) {
        bounds.extend([lng, lat])
        count++
      }
    }
    if (count === 0) return
    const padding = map.getContainer().clientWidth <= 640
      ? WHOLE_LINE_MOBILE_PADDING
      : WHOLE_LINE_PADDING
    map.fitBounds(bounds, { padding, duration: 1200, essential: true })
  }, [wholeLineRequest, routeShapes, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !stopFocusRequest) return
    const stop = stops.find((candidate) => candidate.id === stopFocusRequest.stopID)
    if (!stop) return
    map.easeTo({ center: [stop.longitude, stop.latitude], zoom: Math.max(map.getZoom(), 13), duration: 900, essential: true })
  }, [stopFocusRequest, stops, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !trainFocusRequest) return
    const train = trainsRef.current.find((item) => item.entity_id === trainFocusRequest.entityID)
    if (!train) return
    map.flyTo({
      center: [train.longitude, train.latitude],
      zoom: Math.max(map.getZoom(), TRAIN_FOCUS_ZOOM),
      duration: 1200,
      essential: true,
    })
  }, [trainFocusRequest, mapReady])

  useEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    const handleClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-entity-id]')
      const entityID = target?.dataset.entityId
      if (!entityID) return
      onSelectRef.current(entityID)
      const train = trainsRef.current.find((item) => item.entity_id === entityID)
      const map = mapRef.current
      if (train && map) {
        map.flyTo({
          center: [train.longitude, train.latitude],
          zoom: Math.max(map.getZoom(), 15.2),
          duration: 900,
          essential: true,
        })
      }
    }
    overlay.addEventListener('click', handleClick)
    return () => overlay.removeEventListener('click', handleClick)
  }, [mapReady])

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="train-map" aria-label="Live GO Transit train map" />
      <div ref={overlayRef} className="train-pills" />
      <MapControls
        onZoomIn={() => {
          const map = mapRef.current
          if (map) stepZoom(map, ZOOM_BUTTON_STEP)
        }}
        onZoomOut={() => {
          const map = mapRef.current
          if (map) stepZoom(map, -ZOOM_BUTTON_STEP)
        }}
        onLocate={flyToMyLocation}
      />
      {(mapError || routesError) && (
        <div className="map-warning" role="status">
          <span>{mapError ? `Map: ${mapError}` : `Route shapes: ${routesError}`}</span>
          <button
            onClick={() => {
              setMapError(undefined)
              setRoutesError(undefined)
            }}
            aria-label="Dismiss map warning"
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}

export default TrainMap
