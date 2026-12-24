interface EmptyTrainCardProps {
  hasSnapshot: boolean
  totalTrains: number
}

function EmptyTrainCard({ hasSnapshot, totalTrains }: EmptyTrainCardProps) {
  const hasTrains = totalTrains > 0
  return (
    <section className="empty-card">
      <div className="empty-indicator" />
      <div>
        <strong>
          {!hasSnapshot
            ? 'Connecting to GO Transit'
            : hasTrains
              ? 'No trains match these filters'
              : 'No trains in the feed'}
        </strong>
        <span>
          {!hasSnapshot
            ? 'Train markers appear only when reported by the live API.'
            : hasTrains
              ? 'Try another line or direction.'
              : 'The latest API response contains no vehicle positions.'}
        </span>
      </div>
    </section>
  )
}

export default EmptyTrainCard
