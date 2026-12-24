interface MapControlsProps {
  onZoomIn: () => void
  onZoomOut: () => void
  onLocate: () => void
}

function MapControls({ onZoomIn, onZoomOut, onLocate }: MapControlsProps) {
  return (
    <div className="map-controls" aria-label="Map controls">
      <button type="button" onClick={onZoomIn} aria-label="Zoom in">
        <img src="/plus-circle.svg" alt="" />
      </button>
      <button type="button" onClick={onZoomOut} aria-label="Zoom out">
        <img src="/minus-circle.svg" alt="" />
      </button>
      <button type="button" onClick={onLocate} aria-label="Locate me">
        <img src="/locate.svg" alt="" />
      </button>
    </div>
  )
}

export default MapControls
