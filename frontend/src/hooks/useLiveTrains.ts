import { useEffect, useState } from 'react'
import { fetchTrains, type TrainSnapshot } from '../api/transit'

const POLL_INTERVAL_MS = 1_000

// Polls the live train feed and reports failures through `setApiError`.
export function useLiveTrains(setApiError: (message?: string) => void): TrainSnapshot | undefined {
  const [snapshot, setSnapshot] = useState<TrainSnapshot>()

  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    let request: AbortController | undefined

    async function poll() {
      request = new AbortController()
      try {
        const nextSnapshot = await fetchTrains(request.signal)
        if (stopped) return
        setSnapshot(nextSnapshot)
        setApiError(undefined)
      } catch (error) {
        if (!stopped && !(error instanceof DOMException && error.name === 'AbortError')) {
          setApiError(error instanceof Error ? error.message : 'Unable to load live trains')
        }
      } finally {
        if (!stopped) timer = window.setTimeout(poll, POLL_INTERVAL_MS)
      }
    }

    void poll()
    return () => {
      stopped = true
      request?.abort()
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [setApiError])

  return snapshot
}
