import type { FeatureCollection, LineString, Point } from 'geojson'
import type { Stop } from '../api/transit'
import type { TrainFrame } from './motion/trainMotion'
import { toLngLat } from './motion/trackSnapping'

export const EMPTY_COLLECTION: FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
}

export function buildTrainCollection(frames: TrainFrame[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: frames.map((frame) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [frame.longitude, frame.latitude],
      },
      properties: {
        entity_id: frame.entity_id,
        color: frame.color,
        stale: frame.stale,
        selected: frame.selected,
      },
    })),
  }
}

export function buildStopCollection(stops: Stop[], colors: Map<string, string>): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: stops.map((stop) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [stop.longitude, stop.latitude],
      },
      properties: {
        id: stop.id,
        label: stop.name.replace(/\s+GO$/, ''),
        color: colors.get(stop.route_id) ?? '33414f',
      },
    })),
  }
}

export function buildTrailCollection(frames: TrainFrame[]): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: frames
      .filter((frame) => frame.trail.length > 1)
      .map((frame) => ({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: frame.trail.map((point) => toLngLat(point)),
        },
        properties: { color: frame.color },
      })),
  }
}
