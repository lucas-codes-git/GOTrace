import type { Map as MapLibreMap } from 'maplibre-gl'
import type { TrainFrame } from './motion/trainMotion'

export const PILL_MIN_ZOOM = 11

export interface PillElements {
  anchor: HTMLDivElement
  body: HTMLButtonElement
  badge: HTMLSpanElement
  stop: HTMLSpanElement
  routeText: string
  color: string
  stopText: string
}

function createPill(entityID: string): PillElements {
  const anchor = document.createElement('div')
  anchor.className = 'train-pill-anchor'
  anchor.dataset.entityId = entityID
  const body = document.createElement('button')
  body.type = 'button'
  body.className = 'train-pill'
  const badge = document.createElement('span')
  badge.className = 'train-badge'
  const stop = document.createElement('span')
  stop.className = 'train-stop'
  body.append(badge, stop)
  anchor.append(body)
  return { anchor, body, badge, stop, routeText: '', color: '', stopText: '' }
}

function pillLabel(routeText: string, stopText: string): string {
  return stopText ? `Train ${routeText}, ${stopText}` : `Train ${routeText}`
}

// Updates the DOM pills in place. Text and colour are only written when they change.
export function syncPills(
  map: MapLibreMap,
  overlay: HTMLDivElement,
  pills: Map<string, PillElements>,
  frames: TrainFrame[],
  routeLabels: Record<string, string>,
) {
  const showPills = map.getZoom() >= PILL_MIN_ZOOM
  const present = new Set<string>()
  for (const frame of frames) {
    present.add(frame.entity_id)
    let pill = pills.get(frame.entity_id)
    if (!pill) {
      pill = createPill(frame.entity_id)
      pills.set(frame.entity_id, pill)
      overlay.append(pill.anchor)
    }
    const routeText = routeLabels[frame.route_id] || frame.route_name || frame.route_id || 'GO'
    if (pill.routeText !== routeText || pill.stopText !== frame.stop_label) {
      pill.body.setAttribute('aria-label', pillLabel(routeText, frame.stop_label))
    }
    if (pill.routeText !== routeText) {
      pill.routeText = routeText
      pill.badge.textContent = routeText
    }
    if (pill.color !== frame.color) {
      pill.color = frame.color
      pill.badge.style.backgroundColor = `#${frame.color}`
    }
    if (pill.stopText !== frame.stop_label) {
      pill.stopText = frame.stop_label
      pill.stop.textContent = frame.stop_label
      pill.stop.hidden = frame.stop_label === ''
    }
    const point = map.project([frame.longitude, frame.latitude])
    pill.anchor.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
    pill.anchor.hidden = !showPills
  }
  for (const [entityID, pill] of pills) {
    if (!present.has(entityID)) {
      pill.anchor.remove()
      pills.delete(entityID)
    }
  }
}
