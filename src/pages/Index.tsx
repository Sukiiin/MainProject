import { useCallback, useRef, useState } from 'react';
import { Helmet, HelmetProvider } from 'react-helmet-async';
import Header from '@/components/Header';
import MapView, { MapViewRef } from '@/components/MapView';
import ChatAssistant from '@/components/ChatAssistant';
import RouteInfoPanel from '@/components/RouteInfoPanel';
import RouteComparison from '@/components/RouteComparison';
import CompareRoutesModal from '@/components/CompareRoutesModal';
import TrafficHistoryModal from '@/components/TrafficHistoryModal';
import LocationSearch from '@/components/LocationSearch';
import TravelModeSelector from '@/components/TravelModeSelector';
import SavedLocations from '@/components/SavedLocations';
import NearbyPlaces from '@/components/NearbyPlaces';
import VoiceButton from '@/components/VoiceButton';
import { TrafficHotspot, getDelayEstimate } from '@/data/bangaloreTraffic';
import { RouteContext, ChatAction } from '@/data/chatbotResponses';
import { AlternateRoute } from '@/data/trafficHistory';
import { TravelMode, RouteInfo } from '@/types/navigation';
import { useVoiceCommands } from '@/hooks/useVoiceCommands';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { SearchHistoryItem } from '@/types/navigation';
import { geocodeSearch } from '@/lib/geocoding';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MessageSquare, MapPin, Bookmark, PanelLeftClose, PanelLeft, ChevronLeft, ChevronRight } from 'lucide-react';

const Index = () => {
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [destination, setDestination] = useState<[number, number] | null>(null);
  const [sourceName, setSourceName] = useState<string>('Current Location');
  const [destinationName, setDestinationName] = useState<string>('');
  const [affectedHotspots, setAffectedHotspots] = useState<TrafficHotspot[]>([]);
  const [routeContext, setRouteContext] = useState<RouteContext | null>(null);
  const [alternateRoutes, setAlternateRoutes] = useState<AlternateRoute[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [historyHotspot, setHistoryHotspot] = useState<TrafficHotspot | null>(null);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [etaByMode, setEtaByMode] = useState<Record<TravelMode, { duration: number; distance: number }> | undefined>();
  const [isRouteLocked, setIsRouteLocked] = useState(false);
  const [searchHistory, setSearchHistory] = useLocalStorage<SearchHistoryItem[]>('searchHistory', []);
  const [activeTab, setActiveTab] = useState('chat');
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  /** Controls visibility of the left panel (location search + route options) */
  const [isLeftPanelVisible, setIsLeftPanelVisible] = useState(true);
  /** Controls collapse state of the AI Traffic Assistant right panel */
  const [isAIPanelCollapsed, setIsAIPanelCollapsed] = useState(false);

  const mapRef = useRef<MapViewRef>(null);

  // Handle voice command destination resolution
  const handleVoiceDestination = useCallback(async (destName: string) => {
    try {
      const results = await geocodeSearch(destName, { limit: 1 });
      if (results.length > 0) {
        handleDestinationChange(results[0].location, results[0].name);
      } else {
        toast.error(`Could not find "${destName}" in Bangalore`);
      }
    } catch (e) {
      console.error('Voice geocode error:', e);
      toast.error('Could not look up that location');
    }
  }, []);

  // Voice commands hook
  const { isListening, transcript, isSupported, startListening, stopListening } = useVoiceCommands({
    onCommand: (result) => {
      if (result.action === 'navigate' && result.payload) {
        const action = result.payload;
        if (action.destination) {
          handleVoiceDestination(action.destination);
        }
      } else if (result.action === 'set_mode' && result.payload?.mode) {
        setTravelMode(result.payload.mode);
      } else if (result.action === 'search' && result.payload?.query) {
        handleVoiceDestination(result.payload.query);
      }
    },
    onError: (error) => {
      console.error('Voice error:', error);
      toast.error('Voice recognition failed. Please try again.');
    },
  });

  const handleRouteSelect = useCallback(
    (source: [number, number], dest: [number, number], hotspots: TrafficHotspot[]) => {
      // Detect whether this callback corresponds to a *new* route request (new endpoints)
      // vs a *route switch* among existing alternatives (same endpoints).
      // We only clear alternates on new endpoints; otherwise Route Options selection would
      // immediately disappear and feel like it didn't update the map.
      const coordKey = (c: [number, number] | null | undefined) =>
        c ? `${c[0].toFixed(5)},${c[1].toFixed(5)}` : '';
      const isSameEndpoints =
        coordKey(userLocation) === coordKey(source) && coordKey(destination) === coordKey(dest);

      setUserLocation(source);
      setDestination(dest);
      setAffectedHotspots(hotspots);

      const totalDelay = hotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0);

      const context: RouteContext = {
        source: sourceName || 'Current Location',
        destination: destinationName || `${dest[0].toFixed(4)}, ${dest[1].toFixed(4)}`,
        affectedHotspots: hotspots,
        totalDistance: routeContext?.totalDistance ?? 0,
        estimatedTime: routeContext?.estimatedTime ?? 0,
        travelMode: travelMode,
        selectedRouteId: selectedRouteId || '',
        alternateRouteCount: alternateRoutes.length,
        trafficDelay: routeContext?.trafficDelay ?? 0,
      };
      setRouteContext(context);

      if (!isSameEndpoints) {
        setAlternateRoutes([]);
        setSelectedRouteId('');
      }

      if (totalDelay > 0) {
        // keep for UI; actual duration/distance come from routing API
      }
    },
    [destination, destinationName, routeContext?.estimatedTime, routeContext?.totalDistance, sourceName, userLocation]
  );

  const handleAlternativesCalculated = useCallback((routes: AlternateRoute[], selectedId: string) => {
    setAlternateRoutes(routes);
    setSelectedRouteId(selectedId);
    // Update route context with alternative count
    setRouteContext((prev) =>
      prev ? { ...prev, alternateRouteCount: routes.length, selectedRouteId: selectedId } : prev
    );
  }, []);

  /**
   * SYNCHRONIZATION: Handler for route selection from Route Options menu.
   * 
   * SINGLE SOURCE OF TRUTH: selectedRouteId state in Index.tsx is the single source
   * of truth for which route is currently selected. Both the map and menu read from
   * and update this same state.
   * 
   * FLOW: Menu click → setSelectedRouteId → MapView.selectRoute → redraws polylines
   * This ensures the map visually highlights the correct route and updates RouteInfo.
   */
  const handleRouteSwitch = useCallback((routeId: string) => {
    // Update the single source of truth
    setSelectedRouteId(routeId);
    // Update route context with new selected route
    const selectedAlt = alternateRoutes.find(r => r.id === routeId);
    if (selectedAlt) {
      setRouteContext((prev) =>
        prev ? {
          ...prev,
          selectedRouteId: routeId,
          selectedRouteName: selectedAlt.name,
          totalDistance: selectedAlt.distance,
          estimatedTime: selectedAlt.baseTime + selectedAlt.currentDelay,
          trafficDelay: selectedAlt.currentDelay,
        } : prev
      );
    }
    // Notify MapView to redraw routes with the new selection highlighted
    mapRef.current?.selectRoute(routeId);
  }, [alternateRoutes]);

  /**
   * SYNCHRONIZATION: Handler for route selection from map polyline clicks.
   * 
   * FLOW: Map polyline click → MapView.onRouteSelectedFromMap → setSelectedRouteId
   * The Route Options menu automatically reflects the change because it reads from
   * selectedRouteId state (single source of truth).
   * 
   * This enables TWO-WAY SYNC:
   * - Map click → Menu update (via this handler)
   * - Menu click → Map update (via handleRouteSwitch)
   * 
   * Only one route is selected at any time. No refetching occurs since we're
   * just switching between already-fetched alternatives.
   */
  const handleRouteSelectedFromMap = useCallback((routeId: string) => {
    // ROUTE LOCK: If locked, ignore map clicks to prevent accidental route changes
    if (isRouteLocked) {
      return;
    }
    // Update the single source of truth - menu will auto-update via React state
    setSelectedRouteId(routeId);
  }, [isRouteLocked]);

  const handleRouteCalculated = useCallback((info: RouteInfo) => {
    setRouteInfo(info);
    setRouteContext((prev) =>
      prev
        ? {
          ...prev,
          totalDistance: info.distance,
          estimatedTime: info.duration + info.trafficDelay,
          trafficDelay: info.trafficDelay,
          travelMode: travelMode,
          selectedRouteName: info.name,
        }
        : prev
    );
  }, [travelMode]);

  const handleLocationUpdate = (location: [number, number]) => {
    setUserLocation(location);
  };

  const handleViewHistory = (hotspot: TrafficHotspot) => {
    setHistoryHotspot(hotspot);
  };

  const handleSourceChange = (location: [number, number], name: string) => {
    setUserLocation(location);
    setSourceName(name);
    if (mapRef.current) {
      if (destination) {
        mapRef.current.setRoute(location, destination);
      } else {
        mapRef.current.setSource(location);
      }
    }
  };

  const handleDestinationChange = (location: [number, number], name: string) => {
    setDestination(location);
    setDestinationName(name);

    const historyItem: SearchHistoryItem = {
      id: Date.now().toString(),
      query: name,
      location,
      name,
      timestamp: new Date(),
    };
    setSearchHistory((prev) => [historyItem, ...prev.slice(0, 9)]);

    if (mapRef.current) {
      mapRef.current.setDestination(location);
    }
  };

  const handleClearSource = () => {
    setSourceName('Current Location');
    setUserLocation(null);
  };

  const handleClearDestination = () => {
    setDestinationName('');
    setDestination(null);
    setAffectedHotspots([]);
    setRouteContext(null);
    setAlternateRoutes([]);
    setSelectedRouteId('');
    setRouteInfo(null);
    setEtaByMode(undefined);
    // Clear map polylines, destination marker, and reset Leaflet state
    mapRef.current?.clearRoute();
  };

  const handleNavigationAction = (action: ChatAction) => {
    if (action.type === 'navigate' && action.sourceLocation && action.destinationLocation) {
      setSourceName(action.sourceName || 'Unknown');
      setDestinationName(action.destinationName || 'Unknown');
      if (mapRef.current) {
        mapRef.current.setRoute(action.sourceLocation, action.destinationLocation);
      }
    } else if (action.type === 'set_destination' && action.destinationLocation) {
      setDestinationName(action.destinationName || 'Unknown');
      if (mapRef.current) {
        mapRef.current.setDestination(action.destinationLocation);
      }
    } else if (action.type === 'set_source' && action.sourceLocation) {
      setSourceName(action.sourceName || 'Unknown');
      if (mapRef.current) {
        mapRef.current.setSource(action.sourceLocation);
      }
    }
  };

  const handleSelectSavedLocation = (location: [number, number], name: string) => {
    handleDestinationChange(location, name);
  };

  const handleJumpToStep = useCallback((stepIndex: number, location: [number, number]) => {
    if (mapRef.current) {
      mapRef.current.panTo(location, 16);
    }
  }, []);

  return (
    <HelmetProvider>
      <Helmet>
        <title>CityFlow Intelligence | Real-time Route Analysis</title>
        <meta
          name="description"
          content="Smart traffic analysis. Get real-time congestion updates, route recommendations, and AI-powered traffic insights."
        />
        <meta
          name="keywords"
          content="traffic analysis, route planning, congestion, smart city, AI traffic"
        />
      </Helmet>

      <div className="h-screen bg-background flex flex-col overflow-hidden">
        <Header />

        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Map Section */}
          <div className="flex-1 relative min-h-[300px] lg:min-h-0">
            <MapView
              ref={mapRef}
              onRouteSelect={handleRouteSelect}
              onLocationUpdate={handleLocationUpdate}
              onHotspotClick={handleViewHistory}
              onRouteCalculated={handleRouteCalculated}
              onAlternativesCalculated={handleAlternativesCalculated}
              onEtaByModeCalculated={setEtaByMode}
              onRouteSelectedFromMap={handleRouteSelectedFromMap}
              travelMode={travelMode}
              isRouteLocked={isRouteLocked}
            />

            {/* Toggle Button for Left Panel */}
            <button
              onClick={() => setIsLeftPanelVisible(!isLeftPanelVisible)}
              className="absolute top-4 left-4 z-[1001] hidden lg:flex items-center justify-center w-10 h-10 rounded-full glass-panel border border-border shadow-lg hover:bg-secondary/80 transition-colors"
              aria-label={isLeftPanelVisible ? 'Hide panel' : 'Show panel'}
              title={isLeftPanelVisible ? 'Hide panel for clear map view' : 'Show route planning panel'}
            >
              {isLeftPanelVisible ? (
                <PanelLeftClose className="w-5 h-5 text-foreground" />
              ) : (
                <PanelLeft className="w-5 h-5 text-foreground" />
              )}
            </button>

            {/* Left Panel Overlay */}
            <div
              className={`absolute top-4 left-16 w-80 z-[1000] hidden lg:flex flex-col gap-2 max-h-[calc(100vh-120px)] overflow-y-auto overscroll-contain scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent pr-1 transition-all duration-300 ${isLeftPanelVisible ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-4 pointer-events-none'
                }`}
              onWheel={(e) => e.stopPropagation()}
            >
              {/* Location Search */}
              <LocationSearch
                sourceLocation={userLocation}
                sourceName={sourceName}
                destinationLocation={destination}
                destinationName={destinationName}
                onSourceChange={handleSourceChange}
                onDestinationChange={handleDestinationChange}
                onClearSource={handleClearSource}
                onClearDestination={handleClearDestination}
              />

              {/* Route Info (replaces NavigationPanel) */}
              {routeInfo && destination && (
                <RouteInfoPanel
                  source={userLocation}
                  destination={destination}
                  affectedHotspots={affectedHotspots}
                  onViewHistory={handleViewHistory}
                  onExitRoute={handleClearDestination}
                />
              )}

              {/* Alternate Routes */}
              {alternateRoutes.length > 0 && destination && (
                <RouteComparison
                  routes={alternateRoutes}
                  selectedRouteId={selectedRouteId}
                  onSelectRoute={handleRouteSwitch}
                  onCompareRoutes={() => setIsCompareModalOpen(true)}
                  isRouteLocked={isRouteLocked}
                  onToggleRouteLock={setIsRouteLocked}
                  travelMode={travelMode}
                  travelModeSelector={<TravelModeSelector selectedMode={travelMode} onModeChange={setTravelMode} etaByMode={etaByMode} />}
                />

              )}
            </div>

            {/* Voice Button */}
            {isSupported && (
              <div className="absolute bottom-6 right-4 z-[1000]">
                <VoiceButton
                  isListening={isListening}
                  isSupported={isSupported}
                  onStart={startListening}
                  onStop={stopListening}
                  transcript={transcript}
                  size="lg"
                />
              </div>
            )}
          </div>

          {/* Right Panel - Chat/Saved/Nearby */}
          <div
            className="w-full border-t lg:border-t-0 lg:border-l border-border flex flex-col min-h-0 overflow-hidden transition-all duration-300 ease-in-out"
            style={{ width: isAIPanelCollapsed ? '60px' : '420px', minWidth: isAIPanelCollapsed ? '60px' : '420px', maxWidth: isAIPanelCollapsed ? '60px' : '420px' }}
          >
            <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <TabsList className="w-full rounded-none border-b border-border bg-card justify-start px-2 h-12 flex-shrink-0">
                {/* Tab triggers — hidden when collapsed */}
                {!isAIPanelCollapsed && (
                  <>
                    <TabsTrigger value="chat" className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4" />
                      <span className="hidden sm:inline">Chat</span>
                    </TabsTrigger>
                    <TabsTrigger value="saved" className="flex items-center gap-2">
                      <Bookmark className="w-4 h-4" />
                      <span className="hidden sm:inline">Saved</span>
                    </TabsTrigger>
                    <TabsTrigger value="nearby" className="flex items-center gap-2">
                      <MapPin className="w-4 h-4" />
                      <span className="hidden sm:inline">Nearby</span>
                    </TabsTrigger>
                  </>
                )}
                {/* Collapsed icon strip */}
                {isAIPanelCollapsed && (
                  <div className="flex flex-col items-center justify-center w-full gap-3 py-1">
                    <MessageSquare className="w-4 h-4 text-muted-foreground" />
                  </div>
                )}
                {/* Collapse / Expand toggle button — always visible */}
                <button
                  onClick={() => setIsAIPanelCollapsed(!isAIPanelCollapsed)}
                  className="ml-auto flex items-center justify-center w-7 h-7 rounded-md hover:bg-secondary/80 transition-colors flex-shrink-0"
                  aria-label={isAIPanelCollapsed ? 'Expand AI panel' : 'Collapse AI panel'}
                  title={isAIPanelCollapsed ? 'Expand AI panel' : 'Collapse AI panel'}
                >
                  {isAIPanelCollapsed ? (
                    <ChevronLeft className="w-4 h-4 text-foreground" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-foreground" />
                  )}
                </button>
              </TabsList>

              {/* Tab contents — hidden when panel is collapsed */}
              {!isAIPanelCollapsed && (
                <>
                  <TabsContent value="chat" className="flex-1 m-0 min-h-0 overflow-hidden">
                    <ChatAssistant
                      routeContext={routeContext}
                      onNavigationAction={handleNavigationAction}
                      onHighlightHotspot={(name) => mapRef.current?.highlightHotspot(name)}
                    />
                  </TabsContent>

                  <TabsContent
                    value="saved"
                    className="flex-1 m-0 p-4 overflow-y-auto overscroll-contain"
                    onWheel={(e) => e.stopPropagation()}
                  >
                    <SavedLocations onSelectLocation={handleSelectSavedLocation} currentLocation={userLocation} />
                  </TabsContent>

                  <TabsContent
                    value="nearby"
                    className="flex-1 m-0 p-4 overflow-y-auto overscroll-contain"
                    onWheel={(e) => e.stopPropagation()}
                  >
                    <NearbyPlaces userLocation={userLocation} onSelectPlace={handleSelectSavedLocation} />
                  </TabsContent>
                </>
              )}
            </Tabs>
          </div>
        </main>

        {/* Mobile Bottom Panel */}
        <div
          className="lg:hidden p-4 border-t border-border space-y-3 max-h-[40vh] overflow-y-auto overscroll-contain"
          onWheel={(e) => e.stopPropagation()}
        >
          <LocationSearch
            sourceLocation={userLocation}
            sourceName={sourceName}
            destinationLocation={destination}
            destinationName={destinationName}
            onSourceChange={handleSourceChange}
            onDestinationChange={handleDestinationChange}
            onClearSource={handleClearSource}
            onClearDestination={handleClearDestination}
          />

          {destination && (
            <>
              <RouteInfoPanel source={userLocation} destination={destination} affectedHotspots={affectedHotspots} onViewHistory={handleViewHistory} onExitRoute={handleClearDestination} />
            </>
          )}

          {alternateRoutes.length > 0 && destination && (
            <RouteComparison
              routes={alternateRoutes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={handleRouteSwitch}
              onCompareRoutes={() => setIsCompareModalOpen(true)}
              travelMode={travelMode}
              travelModeSelector={<TravelModeSelector selectedMode={travelMode} onModeChange={setTravelMode} etaByMode={etaByMode} />}
            />
          )}
        </div>
      </div>

      {/* Traffic History Modal */}
      {historyHotspot && <TrafficHistoryModal hotspot={historyHotspot} onClose={() => setHistoryHotspot(null)} />}

      {/* Compare Routes Modal */}
      <CompareRoutesModal
        open={isCompareModalOpen}
        onOpenChange={setIsCompareModalOpen}
        routes={alternateRoutes}
        selectedRouteId={selectedRouteId}
        onSelectRoute={handleRouteSwitch}
      />
    </HelmetProvider>
  );
};

export default Index;
