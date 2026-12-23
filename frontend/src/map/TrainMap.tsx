import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AttributionControl,
  Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMap,
  type ErrorEvent,
} from 'maplibre-gl'
import type { FeatureCollection, Point } from 'geojson'
import {
  fetchRouteShapes,
  type ShapeFeature,
  type Train,
} from '../api'
import { TrainModelLayer } from './TrainModelLayer'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
setWorkerUrl(mapWorkerUrl)
const EMPTY_COLLECTION: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
}

interface TrainMapProps {
  trains: Train[]
  selectedID?: string
  followedID?: string
  onSelect: (entityID: string | undefined) => void
}

function buildTrainCollection(trains: Train[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: trains.map((train) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [train.longitude, train.latitude],
      },
      properties: {
        entity_id: train.entity_id,
        route_id: train.route_id ?? '',
      },
    })),
  }
}

function addBuildings(map: MapLibreMap) {
  const style = map.getStyle()
  if (!style.sources.openmaptiles || map.getLayer('gotrace-3d-buildings')) return
  const firstLabel = style.layers.find((layer) => layer.type === 'symbol')?.id
  map.addLayer(
    {
      id: 'gotrace-3d-buildings',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12,
      paint: {
        'fill-extrusion-color': '#cbc8c0',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 7],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.72,
      },
    },
    firstLabel,
  )
}

function installTrainLayers(
  map: MapLibreMap,
  getTrains: () => Train[],
  onSelect: (entityID: string | undefined) => void,
) {
  if (!map.getSource('gotrace-routes')) {
    map.addSource('gotrace-routes', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
    map.addLayer({
      id: 'gotrace-route-halo',
      type: 'line',
      source: 'gotrace-routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['concat', '#', ['get', 'color']],
        'line-width': 8,
        'line-opacity': 0.12,
      },
    }, firstLabel)
    map.addLayer({
      id: 'gotrace-route-lines',
      type: 'line',
      source: 'gotrace-routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['concat', '#', ['get', 'color']],
        'line-width': 2.5,
        'line-opacity': 0.68,
      },
    }, firstLabel)
    map.addLayer({
      id: 'gotrace-selected-route',
      type: 'line',
      source: 'gotrace-routes',
      filter: ['==', ['get', 'route_id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 4,
        'line-opacity': 0.88,
      },
    }, firstLabel)
  }

  if (!map.getSource('gotrace-trains')) {
    map.addSource('gotrace-trains', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
    map.addLayer({
      id: 'gotrace-train-hit-target',
      type: 'circle',
      source: 'gotrace-trains',
      paint: {
        'circle-radius': 22,
        'circle-opacity': 0.01,
        'circle-stroke-opacity': 0,
      },
    }, firstLabel)
  }

  map.on('click', 'gotrace-train-hit-target', (event) => {
    const feature = event.features?.[0]
    const entityID = feature?.properties?.entity_id
    if (typeof entityID !== 'string') return
    onSelect(entityID)
    const train = getTrains().find((item) => item.entity_id === entityID)
    if (train) {
      map.flyTo({
        center: [train.longitude, train.latitude],
        zoom: Math.max(map.getZoom(), 15.2),
        pitch: 62,
        duration: 1100,
      })
    }
  })
  map.on('mouseenter', 'gotrace-train-hit-target', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'gotrace-train-hit-target', () => {
    map.getCanvas().style.cursor = ''
  })
}

function TrainMap({ trains, selectedID, followedID, onSelect }: TrainMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | undefined>(undefined)
  const trainModelLayerRef = useRef<TrainModelLayer | undefined>(undefined)
  const trainsRef = useRef(trains)
  const onSelectRef = useRef(onSelect)
  const selectedIDRef = useRef(selectedID)
  const followedIDRef = useRef(followedID)
  const followedLocationRef = useRef<
    { entityID: string; latitude: number; longitude: number } | undefined
  >(undefined)
  const [mapError, setMapError] = useState<string>()
  const [routesError, setRoutesError] = useState<string>()
  const [mapReady, setMapReady] = useState(false)
  const [routeShapes, setRouteShapes] = useState<ShapeFeature[]>([])
  const routeShapesRef = useRef(routeShapes)

  trainsRef.current = trains
  onSelectRef.current = onSelect
  selectedIDRef.current = selectedID
  followedIDRef.current = followedID
  routeShapesRef.current = routeShapes

  const activeRouteIDs = useMemo(
    () => [...new Set(trains.map((train) => train.route_id).filter((id): id is string => Boolean(id)))].sort(),
    [trains],
  )
  const activeRouteKey = activeRouteIDs.join('|')
  const trainCollection = useMemo(
    () => buildTrainCollection(trains),
    [trains],
  )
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
      attributionControl: false,
    })
    mapRef.current = map
    map.addControl(
      new NavigationControl({
        showCompass: true,
        showZoom: true,
        visualizePitch: true,
      }),
      'top-right',
    )
    map.addControl(
      new AttributionControl({ compact: true }),
      'bottom-left',
    )
    const handleZoom = () =>
      trainModelLayerRef.current?.update(trainsRef.current, selectedIDRef.current)
    const handleDragEnd = () => {
      const entityID = followedIDRef.current
      if (!entityID) return
      const train = trainsRef.current.find((item) => item.entity_id === entityID)
      if (!train) return
      map.easeTo({
        center: [train.longitude, train.latitude],
        duration: 500,
        essential: true,
      })
    }
    map.on('zoom', handleZoom)
    map.on('dragend', handleDragEnd)

    const handleLoad = () => {
      try {
        addBuildings(map)
        installTrainLayers(
          map,
          () => trainsRef.current,
          (entityID) => onSelectRef.current(entityID),
        )
        const trainModelLayer = new TrainModelLayer(setMapError)
        const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
        map.addLayer(trainModelLayer, firstLabel)
        trainModelLayerRef.current = trainModelLayer
        trainModelLayer.setRouteShapes(routeShapesRef.current)
        trainModelLayer.update(trainsRef.current, selectedIDRef.current)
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
      map.off('zoom', handleZoom)
      map.off('dragend', handleDragEnd)
      map.remove()
      mapRef.current = undefined
      trainModelLayerRef.current = undefined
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
    const map = mapRef.current
    if (!map || !mapReady) return
    const source = map.getSource('gotrace-trains') as GeoJSONSource | undefined
    source?.setData(trainCollection)
    map.triggerRepaint()
  }, [trainCollection, mapReady])

  useEffect(() => {
    if (!mapReady) return
    trainModelLayerRef.current?.setRouteShapes(routeShapes)
    trainModelLayerRef.current?.update(trains, selectedID)
  }, [trains, selectedID, routeShapes, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const source = map.getSource('gotrace-routes') as GeoJSONSource | undefined
    source?.setData(routeCollection)
  }, [routeCollection, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !map.getLayer('gotrace-selected-route')) return
    const routeID = trains.find((train) => train.entity_id === selectedID)?.route_id ?? ''
    map.setFilter('gotrace-selected-route', ['==', ['get', 'route_id'], routeID])
  }, [mapReady, selectedID, trains])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    if (!followedID) {
      followedLocationRef.current = undefined
      return
    }

    const train = trains.find((item) => item.entity_id === followedID)
    if (!train) {
      followedLocationRef.current = undefined
      return
    }

    const previous = followedLocationRef.current
    const hasMoved =
      previous?.entityID !== followedID ||
      previous.latitude !== train.latitude ||
      previous.longitude !== train.longitude
    if (hasMoved) {
      const camera = {
        center: [train.longitude, train.latitude] as [number, number],
        essential: true,
      }
      if (previous?.entityID !== followedID) {
        map.flyTo({
          ...camera,
          zoom: Math.max(map.getZoom(), 15.2),
          pitch: 62,
          duration: 1100,
        })
      } else {
        map.easeTo({ ...camera, duration: 700 })
      }
      followedLocationRef.current = {
        entityID: followedID,
        latitude: train.latitude,
        longitude: train.longitude,
      }
    }
  }, [followedID, trains, mapReady])

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="train-map" aria-label="Live GO Transit train map" />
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
