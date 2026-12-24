import { useEffect, useState } from 'react'
import {
  fetchAlerts,
  fetchRoutes,
  fetchStops,
  type ServiceAlert,
  type Stop,
  type TransitRoute,
} from '../api/transit'

const ALERTS_POLL_INTERVAL_MS = 60_000

export interface ReferenceData {
  routes: TransitRoute[]
  stops: Stop[]
  alerts: ServiceAlert[]
}

// Routes, stops and alerts change rarely, so they load once (alerts refresh every minute).
export function useReferenceData(setApiError: (message?: string) => void): ReferenceData {
  const [routes, setRoutes] = useState<TransitRoute[]>([])
  const [stops, setStops] = useState<Stop[]>([])
  const [alerts, setAlerts] = useState<ServiceAlert[]>([])

  useEffect(() => {
    const controller = new AbortController()
    void fetchRoutes(controller.signal)
      .then((response) => setRoutes(response.routes))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setApiError(error instanceof Error ? error.message : 'Unable to load routes')
        }
      })
    return () => controller.abort()
  }, [setApiError])

  useEffect(() => {
    const controller = new AbortController()
    void fetchStops(controller.signal)
      .then((response) => setStops(response.stops))
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          console.error('Unable to load stops', error)
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    let controller = new AbortController()
    const load = () => {
      controller = new AbortController()
      void fetchAlerts(controller.signal)
        .then((response) => setAlerts(response.alerts))
        .catch(() => undefined)
    }
    load()
    const timer = window.setInterval(load, ALERTS_POLL_INTERVAL_MS)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [])

  return { routes, stops, alerts }
}
