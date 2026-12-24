import type { Map as MapLibreMap } from 'maplibre-gl'

export const STOP_PIN_IMAGE = 'gotrace-stop-pin'
const PIN_SIZE_PX = 28
// Rasterised at 2x so the pin stays sharp on high-DPI screens; MapLibre scales it back down.
const PIN_PIXEL_RATIO = 2

// Solid green pin with a thick black outline. The hole is cut out with evenodd so the basemap shows through.
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" fill="#2fbf5b" stroke="#000000" stroke-width="2.2" stroke-linejoin="round" d="M12 2a7.5 7.5 0 0 0-7.5 7.5c0 5.5 7.5 12.5 7.5 12.5s7.5-7 7.5-12.5A7.5 7.5 0 0 0 12 2zm0 5.25a2.25 2.25 0 1 1 0 4.5 2.25 2.25 0 0 1 0-4.5z"/></svg>`

export async function loadStopPinImage(map: MapLibreMap): Promise<void> {
  if (map.hasImage(STOP_PIN_IMAGE)) return
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PIN_SVG)}`
  await image.decode()
  const size = PIN_SIZE_PX * PIN_PIXEL_RATIO
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Unable to draw stop pin')
  context.drawImage(image, 0, 0, size, size)
  map.addImage(STOP_PIN_IMAGE, context.getImageData(0, 0, size, size), {
    pixelRatio: PIN_PIXEL_RATIO,
  })
}
