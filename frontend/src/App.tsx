import { useEffect, useMemo, useState } from 'react'
import type { TransitRoute } from './api/transit'
import BottomBar from './components/BottomBar'
import BrandCard from './components/BrandCard'
import EmptyTrainCard from './components/EmptyTrainCard'
import StopCard from './components/StopCard'
import TrainCard from './components/TrainCard'
import { useLiveTrains } from './hooks/useLiveTrains'
import { useReferenceData } from './hooks/useReferenceData'
import { directionKey, directionLabel, formatBarTime, routeDisplayName } from './lib/format'
import { trainsStoppingAt } from './lib/stopArrivals'
import TrainMap from './map/TrainMap'

const STALE_AFTER_MS = 30_000

function App() {
  const [apiError, setApiError] = useState<string>()
  const snapshot = useLiveTrains(setApiError)
  const { routes, stops, alerts } = useReferenceData(setApiError)

  const [selectedID, setSelectedID] = useState<string>()
  const [selectedStopID, setSelectedStopID] = useState<string>()
  const [followedID, setFollowedID] = useState<string>()
  const [mobileControlsMinimized, setMobileControlsMinimized] = useState(true)
  const [trainCardMinimized, setTrainCardMinimized] = useState(false)
  const [selectedRouteID, setSelectedRouteID] = useState('')
  const [selectedDirection, setSelectedDirection] = useState('')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [nearMeSignal, setNearMeSignal] = useState(0)
  const [unionStationSignal, setUnionStationSignal] = useState(0)
  const [wholeLineRequest, setWholeLineRequest] = useState<{ routeID: string; nonce: number }>()
  const [stopFocusRequest, setStopFocusRequest] = useState<{ stopID: string; nonce: number }>()
  const [trainFocusRequest, setTrainFocusRequest] = useState<{ entityID: string; nonce: number }>()
  // Set by a stop search: limits the map to trains still due at that stop.
  const [stopScopeID, setStopScopeID] = useState<string>()

  const routeLabels = useMemo(
    () => Object.fromEntries(routes.map((route) => [route.id, routeDisplayName(route)])),
    [routes],
  )

  function selectTrain(entityID: string | undefined) {
    setSelectedID(entityID)
    setTrainCardMinimized(false)
    if (entityID) setSelectedStopID(undefined)
    setFollowedID((current) =>
      current && current !== entityID ? undefined : current,
    )
  }

  function selectStop(stopID: string) {
    setSelectedStopID(stopID)
    setTrainCardMinimized(false)
    setStopScopeID(undefined)
    setSelectedID(undefined)
    setFollowedID(undefined)
  }

  function searchSelectStop(stopID: string) {
    selectStop(stopID)
    setStopScopeID(stopID)
    setStopFocusRequest({ stopID, nonce: Date.now() })
  }

  function selectRoute(routeID: string) {
    setMobileControlsMinimized(true)
    setSelectedRouteID(routeID)
    setSelectedDirection('')
    selectTrain(undefined)
    setSelectedStopID(undefined)
    setStopScopeID(undefined)
    if (routeID) setWholeLineRequest({ routeID, nonce: Date.now() })
  }

  function selectDirection(key: string) {
    setSelectedDirection(key)
    if (!key) {
      selectTrain(undefined)
      if (selectedRouteID) {
        setWholeLineRequest({ routeID: selectedRouteID, nonce: Date.now() })
      }
      return
    }
    const train = trainsOnLine.find((item) => directionKey(item) === key)
    if (!train) {
      selectTrain(undefined)
      return
    }
    selectTrain(train.entity_id)
    setTrainFocusRequest({ entityID: train.entity_id, nonce: Date.now() })
  }

  // Selects a live train on the line and flies to it. Falls back to fitting the line if none is reporting.
  function focusLine(routeID: string) {
    const train = snapshot?.trains.find((item) => item.route_id === routeID)
    if (!train) {
      selectRoute(routeID)
      return
    }
    setSelectedRouteID(routeID)
    setSelectedDirection('')
    setSelectedStopID(undefined)
    setStopScopeID(undefined)
    selectTrain(train.entity_id)
    setTrainFocusRequest({ entityID: train.entity_id, nonce: Date.now() })
  }

  useEffect(() => {
    if (!snapshot) return
    setSelectedID((current) =>
      current && snapshot.trains.some((train) => train.entity_id === current) ? current : undefined,
    )
  }, [snapshot])

  useEffect(() => {
    if (
      followedID &&
      snapshot &&
      !snapshot.trains.some((train) => train.entity_id === followedID)
    ) {
      setFollowedID(undefined)
    }
  }, [followedID, snapshot])

  const routeByID = useMemo(
    () => new Map(routes.map((route) => [route.id, route])),
    [routes],
  )
  const routeColors = useMemo(
    () =>
      new Map(
        routes.filter((route) => route.color).map((route) => [route.id, route.color ?? '']),
      ),
    [routes],
  )
  const selectedStop = stops.find((stop) => stop.id === selectedStopID)
  const routeOptions = useMemo(() => {
    const activeRouteIDs = new Set(
      (snapshot?.trains ?? [])
        .map((train) => train.route_id)
        .filter((routeID): routeID is string => Boolean(routeID)),
    )
    return [...activeRouteIDs]
      .map((routeID) => routeByID.get(routeID))
      .filter((route): route is TransitRoute => Boolean(route))
      .sort((left, right) =>
        routeDisplayName(left).localeCompare(routeDisplayName(right)),
      )
  }, [routeByID, snapshot?.trains])
  const scopedTrains = stopScopeID
    ? trainsStoppingAt(snapshot?.trains ?? [], stopScopeID, Date.now())
    : (snapshot?.trains ?? [])
  const trainsOnLine = scopedTrains.filter(
    (train) => !selectedRouteID || train.route_id === selectedRouteID,
  )
  const directionOptions = useMemo(() => {
    const labels = new Map<string, string>()
    for (const train of trainsOnLine) {
      if (!train.direction_name && train.direction_id === undefined) continue
      labels.set(directionKey(train), directionLabel(train))
    }
    return [...labels.entries()].sort((left, right) => left[1].localeCompare(right[1]))
  }, [trainsOnLine])
  const visibleTrains = trainsOnLine.filter(
    (train) => !selectedDirection || directionKey(train) === selectedDirection,
  )
  const selectedTrain = visibleTrains.find((train) => train.entity_id === selectedID)
  const selectedUpcomingStops = selectedTrain?.upcoming_stops ?? []
  const selectedRoute = selectedTrain?.route_id
    ? routeByID.get(selectedTrain.route_id)
    : undefined
  const selectedAlerts = useMemo(
    () =>
      selectedTrain?.route_id
        ? alerts.filter((alert) => alert.route_ids?.includes(selectedTrain.route_id ?? ''))
        : [],
    [alerts, selectedTrain?.route_id],
  )
  const feedIsFresh =
    snapshot?.feed_timestamp !== undefined &&
    Date.now() - new Date(snapshot.feed_timestamp).getTime() <= STALE_AFTER_MS
  const liveTrainCount =
    visibleTrains.filter(
      (train) =>
        train.position_timestamp &&
        Date.now() - new Date(train.position_timestamp).getTime() <= STALE_AFTER_MS,
    ).length

  return (
    <main className="app-shell">
      <TrainMap
        trains={visibleTrains}
        selectedID={selectedID}
        followedID={followedID}
        wholeLineRequest={wholeLineRequest}
        stopFocusRequest={stopFocusRequest}
        trainFocusRequest={trainFocusRequest}
        nearMeSignal={nearMeSignal}
        unionStationSignal={unionStationSignal}
        routeLabels={routeLabels}
        onSelect={selectTrain}
        stops={stops}
        routeColors={routeColors}
        onStopSelect={selectStop}
      />

      <BrandCard
        hidden={Boolean(selectedTrain || selectedStop)}
        mobileMinimized={mobileControlsMinimized}
        onToggleMobileMinimized={() =>
          setMobileControlsMinimized((minimized) => !minimized)
        }
        feedIsFresh={feedIsFresh}
        liveTrainCount={liveTrainCount}
        routes={routeOptions}
        stops={stops}
        selectedRouteID={selectedRouteID}
        onRouteFilter={(routeID) => {
          selectRoute(routeID)
        }}
        directionOptions={directionOptions}
        selectedDirection={selectedDirection}
        onDirectionFilter={selectDirection}
        onSearchRoute={selectRoute}
        onFocusLine={focusLine}
        onSearchStop={searchSelectStop}
        aboutOpen={aboutOpen}
        onToggleAbout={() => setAboutOpen((open) => !open)}
      />

      {apiError && (
        <div className="api-warning" role="status">
          <span className="warning-icon">!</span>
          <span>Live data unavailable — {apiError}</span>
        </div>
      )}

      {selectedStop && !selectedTrain && (
        <StopCard
          stop={selectedStop}
          routes={routes}
          trains={snapshot?.trains ?? []}
          onClose={() => {
            setSelectedStopID(undefined)
            setStopScopeID(undefined)
          }}
        />
      )}

      {selectedTrain ? (
        <TrainCard
          train={selectedTrain}
          route={selectedRoute}
          upcomingStops={selectedUpcomingStops}
          alerts={selectedAlerts}
          following={followedID === selectedTrain.entity_id}
          minimized={trainCardMinimized}
          onBack={() => selectTrain(undefined)}
          onToggleMinimized={() => {
            if (!trainCardMinimized) setFollowedID(selectedTrain.entity_id)
            setTrainCardMinimized((minimized) => !minimized)
          }}
          onToggleFollow={() =>
            setFollowedID((current) =>
              current === selectedTrain.entity_id ? undefined : selectedTrain.entity_id,
            )
          }
          onWholeLine={() => {
            setFollowedID(undefined)
            setWholeLineRequest({ routeID: selectedTrain.route_id ?? '', nonce: Date.now() })
          }}
        />
      ) : snapshot && visibleTrains.length > 0 ? null : (
        <EmptyTrainCard hasSnapshot={Boolean(snapshot)} totalTrains={snapshot?.trains.length ?? 0} />
      )}

      <BottomBar
        feedIsFresh={feedIsFresh}
        timeLabel={formatBarTime(snapshot?.feed_timestamp)}
        onNearMe={() => setNearMeSignal((signal) => signal + 1)}
        onUnionStation={() => {
          setFollowedID(undefined)
          setUnionStationSignal((signal) => signal + 1)
        }}
      />
    </main>
  )
}

export default App
