import * as THREE from 'three'
import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MapLibreMap,
} from 'maplibre-gl'
import { disposeTrainModel, loadTrainModel } from '../models/trainModel'
import type { ShapeFeature, Train } from '../api'

interface TrackPath {
  points: THREE.Vector2[]
  distances: number[]
  length: number
}

interface TrackProjection {
  point: THREE.Vector2
  distanceAlong: number
  distanceFromTrack: number
  bearing: number
  segmentIndex: number
}

interface TravelAnimation {
  points: THREE.Vector2[]
  distances: number[]
  length: number
  startTime: number
  duration: number
}

interface ReportedPosition {
  point: THREE.Vector2
  timestamp?: number
  receivedAt: number
}

interface TrainModelInstance {
  transform: THREE.Object3D
  index: number
  colorIndex: number
  colorIsStale: boolean
  isStale: boolean
  lastFix?: ReportedPosition
  currentPosition?: THREE.Vector2
  animation?: TravelAnimation
  bearing: number
}

const STALE_AFTER_MS = 30_000
const MAX_INTERPOLATION_GAP_MS = 120_000
const EARTH_CIRCUMFERENCE_METERS = 40_075_016.68557849
const DEGREES_TO_RADIANS = Math.PI / 180
const MAX_TRACK_OFFSET_METERS = 150
const MAX_TRAIN_INSTANCES = 512
const FRESH_INSTANCE_COLOR = new THREE.Color(0xffffff)
const STALE_INSTANCE_COLOR = new THREE.Color(0x9ca7aa)

function normalizeBearing(bearing: number): number {
  return (bearing % 360 + 360) % 360
}

function bearingFromDelta(dx: number, dy: number): number {
  return normalizeBearing((Math.atan2(dx, -dy) / DEGREES_TO_RADIANS))
}

function toMercatorPoint(longitude: number, latitude: number): THREE.Vector2 {
  const point = MercatorCoordinate.fromLngLat([longitude, latitude], 0)
  return new THREE.Vector2(point.x, point.y)
}

function isTrainStale(train: Train): boolean {
  if (!train.position_timestamp) return true
  const timestamp = new Date(train.position_timestamp).getTime()
  return !Number.isFinite(timestamp) || Date.now() - timestamp > STALE_AFTER_MS
}

function buildTrackPaths(shapes: ShapeFeature[]): Map<string, TrackPath> {
  const paths = new Map<string, TrackPath>()
  for (const shape of shapes) {
    if (shape.geometry.coordinates.length < 2) continue
    const points = shape.geometry.coordinates.map(([longitude, latitude]) =>
      toMercatorPoint(longitude, latitude),
    )
    const distances = [0]
    for (let index = 1; index < points.length; index++) {
      distances.push(distances[index - 1] + points[index].distanceTo(points[index - 1]))
    }
    paths.set(shape.properties.shape_id, {
      points,
      distances,
      length: distances[distances.length - 1],
    })
  }
  return paths
}

function projectOntoTrack(point: THREE.Vector2, track: TrackPath): TrackProjection | undefined {
  let closest: TrackProjection | undefined
  let closestDistanceSquared = Number.POSITIVE_INFINITY

  for (let index = 0; index < track.points.length - 1; index++) {
    const start = track.points[index]
    const end = track.points[index + 1]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const segmentLengthSquared = dx * dx + dy * dy
    if (segmentLengthSquared === 0) continue

    const progress = THREE.MathUtils.clamp(
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / segmentLengthSquared,
      0,
      1,
    )
    const projected = new THREE.Vector2(start.x + dx * progress, start.y + dy * progress)
    const distanceSquared = point.distanceToSquared(projected)
    if (distanceSquared >= closestDistanceSquared) continue

    closestDistanceSquared = distanceSquared
    closest = {
      point: projected,
      distanceAlong: track.distances[index] + Math.sqrt(segmentLengthSquared) * progress,
      distanceFromTrack: Math.sqrt(distanceSquared),
      bearing: bearingFromDelta(dx, dy),
      segmentIndex: index,
    }
  }
  return closest
}

function createTravelPoints(
  from: THREE.Vector2,
  to: THREE.Vector2,
  track: TrackPath | undefined,
  latitude: number,
): THREE.Vector2[] {
  if (!track || track.length === 0) return [from.clone(), to.clone()]
  const start = projectOntoTrack(from, track)
  const end = projectOntoTrack(to, track)
  const metersPerMercatorUnit =
    EARTH_CIRCUMFERENCE_METERS * Math.max(0.1, Math.cos(latitude * DEGREES_TO_RADIANS))
  const maxSnapDistance = MAX_TRACK_OFFSET_METERS / metersPerMercatorUnit
  if (
    !start ||
    !end ||
    start.distanceFromTrack > maxSnapDistance ||
    end.distanceFromTrack > maxSnapDistance ||
    Math.abs(start.distanceAlong - end.distanceAlong) < 1e-10
  ) {
    return [from.clone(), to.clone()]
  }

  const direction = end.distanceAlong > start.distanceAlong ? 1 : -1
  const minimumDistance = Math.min(start.distanceAlong, end.distanceAlong)
  const maximumDistance = Math.max(start.distanceAlong, end.distanceAlong)
  const points = [from.clone(), start.point]

  if (direction > 0) {
    for (let index = 0; index < track.points.length; index++) {
      if (
        track.distances[index] > minimumDistance + 1e-10 &&
        track.distances[index] < maximumDistance - 1e-10
      ) {
        points.push(track.points[index])
      }
    }
  } else {
    for (let index = track.points.length - 1; index >= 0; index--) {
      if (
        track.distances[index] < maximumDistance - 1e-10 &&
        track.distances[index] > minimumDistance + 1e-10
      ) {
        points.push(track.points[index])
      }
    }
  }

  points.push(end.point, to.clone())
  return points.filter(
    (point, index) => index === 0 || point.distanceTo(points[index - 1]) > 1e-10,
  )
}

function createAnimation(points: THREE.Vector2[], startTime: number, duration: number): TravelAnimation {
  const distances = [0]
  for (let index = 1; index < points.length; index++) {
    distances.push(distances[index - 1] + points[index].distanceTo(points[index - 1]))
  }
  return {
    points,
    distances,
    length: distances[distances.length - 1],
    startTime,
    duration,
  }
}

function sampleAnimation(
  animation: TravelAnimation,
  now: number,
): { point: THREE.Vector2; bearing: number; complete: boolean } {
  const progress = THREE.MathUtils.clamp((now - animation.startTime) / animation.duration, 0, 1)
  const distance = animation.length * progress
  let segmentIndex = 0
  while (
    segmentIndex < animation.distances.length - 2 &&
    animation.distances[segmentIndex + 1] < distance
  ) {
    segmentIndex++
  }

  const start = animation.points[segmentIndex]
  const end = animation.points[segmentIndex + 1]
  const segmentDistance = animation.distances[segmentIndex + 1] - animation.distances[segmentIndex]
  const segmentProgress =
    segmentDistance === 0 ? 1 : (distance - animation.distances[segmentIndex]) / segmentDistance
  return {
    point: start.clone().lerp(end, segmentProgress),
    bearing: bearingFromDelta(end.x - start.x, end.y - start.y),
    complete: progress >= 1,
  }
}

function desiredLengthPixels(zoom: number): number {
  return Math.max(42, Math.min(150, 64 * 2 ** ((zoom - 12.2) * 0.42)))
}

export class TrainModelLayer implements CustomLayerInterface {
  readonly id = 'gotrace-train-models'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.Camera()
  private template?: THREE.Group
  private readonly instances = new Map<string, TrainModelInstance>()
  private readonly instancedMeshes: THREE.InstancedMesh[] = []
  private routeShapes: ShapeFeature[] = []
  private latestTrains: Train[] = []
  private latestSelectedID?: string
  private trackPaths = new Map<string, TrackPath>()
  private map?: MapLibreMap
  private renderer?: THREE.WebGLRenderer

  constructor(private readonly onModelError: (message: string) => void) {}

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true,
      alpha: true,
    })
    this.renderer.autoClear = false
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.55))
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.05)
    keyLight.position.set(12, -16, 24)
    this.scene.add(keyLight)

    void loadTrainModel()
      .then((template) => {
        if (!this.map) {
          disposeTrainModel(template)
          return
        }
        this.template = template
        this.addInstancedMeshes(template)
        this.update(this.latestTrains, this.latestSelectedID)
        this.map.triggerRepaint()
      })
      .catch((error: unknown) => {
        if (!this.map) return
        const message =
          error instanceof Error ? error.message : 'Unknown error while loading the train model'
        this.onModelError(`Unable to load train model: ${message}`)
      })
  }

  render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput) {
    if (!this.renderer || !this.map) return

    this.camera.projectionMatrix.fromArray(options.modelViewProjectionMatrix)
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert()
    const worldSize = 512 * 2 ** this.map.getZoom()
    const now = performance.now()
    let hasActiveAnimation = false

    for (const instance of this.instances.values()) {
      let position = instance.currentPosition
      if (instance.animation) {
        const sample = sampleAnimation(instance.animation, now)
        position = sample.point
        instance.bearing = sample.bearing
        if (sample.complete) {
          instance.animation = undefined
        } else {
          hasActiveAnimation = true
        }
      }
      if (!position) continue

      instance.currentPosition = position
      instance.transform.position.set(position.x * worldSize, position.y * worldSize, 0)
      instance.transform.rotation.z = instance.bearing * DEGREES_TO_RADIANS - Math.PI / 2
      instance.transform.updateMatrix()
      for (const mesh of this.instancedMeshes) {
        mesh.setMatrixAt(instance.index, instance.transform.matrix)
      }
    }

    for (const mesh of this.instancedMeshes) mesh.instanceMatrix.needsUpdate = true
    this.renderer.resetState()
    this.renderer.setViewport(0, 0, _gl.drawingBufferWidth, _gl.drawingBufferHeight)
    this.renderer.render(this.scene, this.camera)
    if (hasActiveAnimation) this.map.triggerRepaint()
  }

  onRemove(_map: MapLibreMap, _gl: WebGL2RenderingContext) {
    for (const mesh of this.instancedMeshes) this.scene.remove(mesh)
    this.instancedMeshes.length = 0
    this.instances.clear()
    this.renderer?.dispose()
    this.renderer = undefined
    this.map = undefined
    if (this.template) disposeTrainModel(this.template)
    this.template = undefined
    this.routeShapes = []
    this.latestTrains = []
    this.latestSelectedID = undefined
    this.trackPaths.clear()
  }

  setRouteShapes(shapes: ShapeFeature[]) {
    if (shapes === this.routeShapes) return
    this.routeShapes = shapes
    this.trackPaths = buildTrackPaths(shapes)
  }

  update(trains: Train[], selectedID?: string) {
    this.latestTrains = trains
    this.latestSelectedID = selectedID
    if (!this.map || !this.template) return

    const zoom = this.map.getZoom()
    const worldSize = 512 * 2 ** zoom
    const modelLength = this.template.userData.length as number
    const scale = desiredLengthPixels(zoom) / modelLength
    const now = performance.now()
    const activeIDs = new Set<string>()

    for (const train of trains) {
      if (!Number.isFinite(train.longitude) || !Number.isFinite(train.latitude)) continue

      activeIDs.add(train.entity_id)
      let instance = this.instances.get(train.entity_id)
      if (!instance) {
        instance = this.createInstance()
        this.instances.set(train.entity_id, instance)
      }

      const nextPoint = toMercatorPoint(train.longitude, train.latitude)
      const nextTimestamp = train.position_timestamp
        ? new Date(train.position_timestamp).getTime()
        : undefined
      const previousFix = instance.lastFix
      const moved =
        previousFix !== undefined && nextPoint.distanceTo(previousFix.point) > 1e-10
      const newReport =
        previousFix === undefined ||
        moved ||
        (nextTimestamp !== undefined && nextTimestamp !== previousFix.timestamp)
      const isStale = isTrainStale(train)
      const track = train.shape_id ? this.trackPaths.get(train.shape_id) : undefined
      const trackProjection = track ? projectOntoTrack(nextPoint, track) : undefined

      if (
        train.current_status === 'STOPPED_AT' ||
        (isStale && newReport)
      ) {
        instance.currentPosition = nextPoint
        instance.animation = undefined
      } else if (previousFix && moved && newReport) {
        const currentPosition = instance.animation
          ? sampleAnimation(instance.animation, now).point
          : instance.currentPosition ?? previousFix.point
        const timestampInterval =
          nextTimestamp !== undefined && previousFix.timestamp !== undefined
            ? nextTimestamp - previousFix.timestamp
            : 0
        const reportInterval =
          timestampInterval > 0 ? timestampInterval : now - previousFix.receivedAt
        const timestampRegressed =
          nextTimestamp !== undefined &&
          previousFix.timestamp !== undefined &&
          nextTimestamp < previousFix.timestamp
        const canInterpolate =
          !isStale &&
          !timestampRegressed &&
          reportInterval > 0 &&
          reportInterval <= MAX_INTERPOLATION_GAP_MS
        const duration = THREE.MathUtils.clamp(
          reportInterval * 1.04,
          1_000,
          MAX_INTERPOLATION_GAP_MS * 1.04,
        )
        const travelPoints = createTravelPoints(
          currentPosition,
          nextPoint,
          track,
          train.latitude,
        )
        const animation = createAnimation(travelPoints, now, duration)
        if (canInterpolate && animation.length > 1e-10) {
          instance.animation = animation
          instance.currentPosition = currentPosition
        } else {
          instance.currentPosition = nextPoint
          instance.animation = undefined
        }
      } else if (!instance.animation) {
        instance.currentPosition = nextPoint
      }

      const metersPerMercatorUnit =
        EARTH_CIRCUMFERENCE_METERS *
        Math.max(0.1, Math.cos(train.latitude * DEGREES_TO_RADIANS))
      if (
        trackProjection &&
        trackProjection.distanceFromTrack <= MAX_TRACK_OFFSET_METERS / metersPerMercatorUnit
      ) {
        instance.bearing = trackProjection.bearing
      } else if (moved && previousFix) {
        instance.bearing = bearingFromDelta(
          nextPoint.x - previousFix.point.x,
          nextPoint.y - previousFix.point.y,
        )
      } else if (train.bearing !== undefined && Number.isFinite(train.bearing)) {
        instance.bearing = normalizeBearing(train.bearing)
      }

      if (newReport) {
        instance.lastFix = {
          point: nextPoint,
          timestamp: nextTimestamp,
          receivedAt: now,
        }
      }

      const mercator = MercatorCoordinate.fromLngLat([train.longitude, train.latitude], 0)
      const pixelsPerMeter = mercator.meterInMercatorCoordinateUnits() * worldSize
      const selectionScale = train.entity_id === selectedID ? 1.1 : 1
      instance.transform.scale.set(
        scale * selectionScale,
        scale * 1.65 * selectionScale,
        (scale / pixelsPerMeter) * selectionScale,
      )
      instance.transform.rotation.z = instance.bearing * DEGREES_TO_RADIANS - Math.PI / 2
      instance.isStale = isStale
    }

    for (const [entityID] of this.instances) {
      if (activeIDs.has(entityID)) continue
      this.instances.delete(entityID)
    }

    let index = 0
    for (const instance of this.instances.values()) instance.index = index++
    for (const mesh of this.instancedMeshes) mesh.count = index
    for (const instance of this.instances.values()) this.syncInstanceColor(instance)
    this.map.triggerRepaint()
  }

  private addInstancedMeshes(template: THREE.Group) {
    template.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const mesh = new THREE.InstancedMesh(object.geometry, object.material, MAX_TRAIN_INSTANCES)
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.instancedMeshes.push(mesh)
      this.scene.add(mesh)
    })
  }

  private createInstance(): TrainModelInstance {
    return {
      transform: new THREE.Object3D(),
      index: -1,
      colorIndex: -1,
      colorIsStale: false,
      isStale: false,
      bearing: 0,
    }
  }

  private syncInstanceColor(instance: TrainModelInstance) {
    if (instance.colorIndex === instance.index && instance.colorIsStale === instance.isStale) return
    const color = instance.isStale ? STALE_INSTANCE_COLOR : FRESH_INSTANCE_COLOR
    for (const mesh of this.instancedMeshes) {
      mesh.setColorAt(instance.index, color)
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    instance.colorIndex = instance.index
    instance.colorIsStale = instance.isStale
  }
}
