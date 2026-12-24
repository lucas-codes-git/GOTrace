interface BottomBarProps {
  feedIsFresh: boolean
  timeLabel: string
  onNearMe: () => void
  onUnionStation: () => void
}

function BottomBar({ feedIsFresh, timeLabel, onNearMe, onUnionStation }: BottomBarProps) {
  return (
    <nav className="bottom-bar" aria-label="Map controls">
      <button type="button" className="bar-button is-primary" onClick={onNearMe}>
        Near me
      </button>
      <span className="bar-time">
        <span className={`live-dot ${feedIsFresh ? 'is-live' : ''}`} />
        {timeLabel}
      </span>
      <button type="button" className="bar-button" onClick={onUnionStation}>
        Union
      </button>
    </nav>
  )
}

export default BottomBar
