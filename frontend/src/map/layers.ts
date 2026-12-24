import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Train } from '../api/transit'
import { EMPTY_COLLECTION } from './collections'
import { STOP_PIN_IMAGE } from './stopPin'

export function installTrainLayers(
  map: MapLibreMap,
  getTrains: () => Train[],
  onSelect: (entityID: string | undefined) => void,
  onStopSelect: (stopID: string) => void,
) {
  // Layers go on top of the basemap so its roads and labels never cut through routes or trains.
  if (!map.getSource('gotrace-routes')) {
    map.addSource('gotrace-routes', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    map.addLayer({
      id: 'gotrace-route-casing',
      type: 'line',
      source: 'gotrace-routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#0b1a2a',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.6, 14, 7],
        'line-opacity': 0.35,
      },
    })
    map.addLayer({
      id: 'gotrace-route-lines',
      type: 'line',
      source: 'gotrace-routes',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['concat', '#', ['get', 'color']],
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.6, 14, 4.5],
        'line-opacity': 1,
      },
    })
    map.addLayer({
      id: 'gotrace-selected-route',
      type: 'line',
      source: 'gotrace-routes',
      filter: ['==', ['get', 'route_id'], ''],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.4, 14, 6],
        'line-opacity': 0.9,
      },
    })
    map.addSource('gotrace-stops', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    map.addLayer({
      id: 'gotrace-stop-markers',
      type: 'symbol',
      source: 'gotrace-stops',
      minzoom: 11,
      layout: {
        'icon-image': STOP_PIN_IMAGE,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 15, 0.95],
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    })
    map.addLayer({
      id: 'gotrace-stop-labels',
      type: 'symbol',
      source: 'gotrace-stops',
      minzoom: 12.5,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Regular'],
        'text-size': 11,
        'text-anchor': 'top',
        'text-offset': [0, 0.8],
        'text-padding': 4,
        'text-max-width': 8,
      },
      paint: {
        'text-color': '#2b333b',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.5,
      },
    })
  }

  if (!map.getSource('gotrace-trails')) {
    map.addSource('gotrace-trails', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    map.addLayer({
      id: 'gotrace-train-trails',
      type: 'line',
      source: 'gotrace-trails',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['concat', '#', ['get', 'color']],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 5],
        'line-opacity': 0.95,
      },
    })
  }

  if (!map.getSource('gotrace-trains')) {
    map.addSource('gotrace-trains', {
      type: 'geojson',
      data: EMPTY_COLLECTION,
    })
    map.addLayer({
      id: 'gotrace-train-hit-target',
      type: 'circle',
      source: 'gotrace-trains',
      paint: {
        'circle-radius': 22,
        'circle-opacity': 0.01,
        'circle-stroke-opacity': 0,
      },
    })
    map.addLayer({
      id: 'gotrace-train-bullets',
      type: 'circle',
      source: 'gotrace-trains',
      paint: {
        'circle-radius': ['case', ['get', 'selected'], 13, 10],
        'circle-color': ['case', ['get', 'stale'], '#7d8790', ['concat', '#', ['get', 'color']]],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['case', ['get', 'selected'], 4, 2.5],
      },
    })
  }

  map.on('click', 'gotrace-stop-markers', (event) => {
    const feature = event.features?.[0]
    if (!feature || feature.geometry.type !== 'Point') return
    const stopID = feature.properties?.id
    if (typeof stopID !== 'string') return
    const [lng, lat] = feature.geometry.coordinates
    onStopSelect(stopID)
    map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 13), duration: 600 })
  })
  map.on('mouseenter', 'gotrace-stop-markers', () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', 'gotrace-stop-markers', () => {
    map.getCanvas().style.cursor = ''
  })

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
