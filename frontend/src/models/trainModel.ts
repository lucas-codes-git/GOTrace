import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const MODEL_LENGTH = 95
const MODEL_URL = `${import.meta.env.BASE_URL}models/go-train.glb`
const TO_MAP_AXES = new THREE.Matrix4().makeRotationX(Math.PI / 2)

export async function loadTrainModel(): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL)
  const source = gltf.scene
  source.updateMatrixWorld(true)

  const bounds = new THREE.Box3().setFromObject(source).applyMatrix4(TO_MAP_AXES)
  const size = bounds.getSize(new THREE.Vector3())
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) {
    throw new Error('The train model has invalid dimensions')
  }

  const scale = MODEL_LENGTH / size.x
  const center = bounds.getCenter(new THREE.Vector3())
  const model = new THREE.Group()
  model.name = 'GoTransitTrainModel'
  model.userData.length = MODEL_LENGTH

  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return

    const geometry = object.geometry.clone()
    geometry.applyMatrix4(object.matrixWorld)
    geometry.applyMatrix4(TO_MAP_AXES)
    geometry.translate(-center.x, -center.y, -bounds.min.z)
    geometry.scale(scale, scale, scale)
    geometry.computeBoundingSphere()

    const mesh = new THREE.Mesh(geometry, object.material)
    mesh.name = object.name || 'GoTransitTrainMesh'
    mesh.castShadow = true
    mesh.receiveShadow = true
    model.add(mesh)
    object.geometry.dispose()
  })

  if (model.children.length === 0) {
    disposeTrainModel(model)
    throw new Error('The train model contains no meshes')
  }

  return model
}

export function disposeTrainModel(model: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    geometries.add(object.geometry)
    const meshMaterials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of meshMaterials) {
      materials.add(material)
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value)
      }
    }
  })

  for (const texture of textures) texture.dispose()
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
}
