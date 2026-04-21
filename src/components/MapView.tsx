/**
 * MapView Component
 * 
 * ROUTING MIGRATION NOTE (2026-01):
 * Migrated from OSRM (leaflet-routing-machine) to TomTom Routing API for improved ETA accuracy.
 * 
 * Why TomTom over OSRM?
 * - Single source of truth: distance, duration, ETA, and polyline all come from TomTom
 * - Live traffic: TomTom provides real-time traffic data for driving mode
 * - Consistency: Eliminates discrepancies between routing (OSRM) and ETA (TomTom)
 * - Accuracy: TomTom's traffic-aware routing produces ETAs comparable to Google Maps
 * 
 * Leaflet is still used for map rendering (OpenStreetMap tiles) and polyline display.
 * 
 * TRAFFIC VISUALIZATION (2026-02):
 * Added Google Maps-style traffic coloring on the selected route.
 * - Route is rendered as colored segments (green/orange/red) based on congestion
 * - Interactive tooltips explain why congestion exists at each segment
 * - Data-driven: Uses TomTom traffic delay ratios and known hotspot metadata
 */
import { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, Loader2, Zap, Activity, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  BANGALORE_CENTER,
  TRAFFIC_HOTSPOTS,
  getCurrentCongestionLevel,
  getDelayEstimate,
  TrafficHotspot,
} from '@/data/bangaloreTraffic';
import { AlternateRoute } from '@/data/trafficHistory';
import { TravelMode, RouteInfo, NavigationStep } from '@/types/navigation';
import {
  metersToKm,
  secondsToMinutes,
  roundKm,
  roundMinutes,
  etaFromNowSeconds,
  minDistanceToPolylineMeters,
} from '@/lib/routing';
import { useTomTomRouting, TomTomRoute } from '@/hooks/useTomTomRouting';
import { useTrafficFlow, FlowSegmentData } from '@/hooks/useTrafficFlow';
import { segmentRouteByTraffic, TrafficSegment, getTrafficColor } from '@/lib/trafficSegmentation';

interface MapViewProps {
  onRouteSelect: (source: [number, number], destination: [number, number], affectedHotspots: TrafficHotspot[]) => void;
  onLocationUpdate: (location: [number, number]) => void;
  onHotspotClick?: (hotspot: TrafficHotspot) => void;
  onRouteCalculated?: (routeInfo: RouteInfo) => void;
  onAlternativesCalculated?: (routes: AlternateRoute[], selectedRouteId: string) => void;
  onEtaByModeCalculated?: (etaByMode: Record<TravelMode, { duration: number; distance: number }>) => void;
  /**
   * SYNCHRONIZATION CALLBACK: Called when user clicks a route polyline on the map.
   * This enables two-way sync between map polylines and Route Options menu.
   * Parent component should update selectedRouteId state when this fires.
   */
  onRouteSelectedFromMap?: (routeId: string) => void;
  travelMode?: TravelMode;
  isRouteLocked?: boolean;
}

export interface MapViewRef {
  setRoute: (source: [number, number], destination: [number, number]) => void;
  setSource: (source: [number, number]) => void;
  setDestination: (destination: [number, number]) => void;
  selectRoute: (routeId: string) => void;
  recenterOnUser: () => void;
  panTo: (location: [number, number], zoom?: number) => void;
  highlightHotspot: (hotspotName: string) => void;
  /** Clears all route polylines, destination marker, and resets map to browse state */
  clearRoute: () => void;
}

type RouteMeta = {
  affectedHotspots: TrafficHotspot[];
  trafficDelayMinutes: number;
};

function routeIdForIndex(index: number) {
  return `tomtom-${index}`;
}

/**
 * Convert TomTom polyline to Leaflet polyline and detect affected traffic hotspots
 */
function getAffectedHotspotsForPolyline(polyline: [number, number][]): TrafficHotspot[] {
  if (!polyline.length) return [];

  const sampleEvery = Math.max(1, Math.floor(polyline.length / 150));
  const nearKmThreshold = 0.35;

  return TRAFFIC_HOTSPOTS.filter((hotspot) => {
    const dMeters = minDistanceToPolylineMeters(hotspot.location, polyline, sampleEvery);
    return dMeters / 1000 < nearKmThreshold;
  });
}

/**
 * Convert direction string to navigation step direction type
 */
function parseDirection(instruction: string): NavigationStep['direction'] {
  const lower = instruction.toLowerCase();
  if (lower.includes('arrive') || lower.includes('destination')) return 'arrive';
  if (lower.includes('u-turn') || lower.includes('uturn')) return 'u-turn';
  if (lower.includes('sharp left')) return 'left';
  if (lower.includes('sharp right')) return 'right';
  if (lower.includes('slight left') || lower.includes('bear left')) return 'slight-left';
  if (lower.includes('slight right') || lower.includes('bear right')) return 'slight-right';
  if (lower.includes('merge')) return 'merge';
  if (lower.includes('left')) return 'left';
  if (lower.includes('right')) return 'right';
  return 'straight';
}

/**
 * Generate synthetic navigation steps from polyline
 * TomTom returns polyline points; we create basic navigation steps
 */
function generateStepsFromPolyline(polyline: [number, number][], totalMeters: number, totalSeconds: number): NavigationStep[] {
  if (polyline.length < 2) {
    return [{
      id: 'step-0',
      instruction: 'Proceed to destination',
      distance: totalMeters,
      duration: totalSeconds,
      direction: 'straight',
      icon: 'straight',
    }];
  }

  // Create simple steps: start, midpoint, arrival
  const steps: NavigationStep[] = [
    {
      id: 'step-0',
      instruction: 'Start your journey',
      distance: Math.round(totalMeters * 0.1),
      duration: Math.round(totalSeconds * 0.1),
      direction: 'straight',
      icon: 'straight',
    },
    {
      id: 'step-1',
      instruction: 'Continue on route',
      distance: Math.round(totalMeters * 0.8),
      duration: Math.round(totalSeconds * 0.8),
      direction: 'straight',
      icon: 'straight',
    },
    {
      id: 'step-2',
      instruction: 'Arrive at destination',
      distance: Math.round(totalMeters * 0.1),
      duration: Math.round(totalSeconds * 0.1),
      direction: 'arrive',
      icon: 'arrive',
    },
  ];

  return steps;
}

/**
 * Estimated transit duration based on driving duration
 * TomTom doesn't support transit routing, so we estimate based on driving time
 * Transit typically takes 1.5-2x driving time due to stops, transfers, and fixed routes
 */
function estimateTransitDurationSeconds(drivingDurationSeconds: number, distanceMeters: number): number {
  // Base multiplier for transit vs driving (transit is typically slower)
  const transitMultiplier = 1.6;

  // Add wait time for bus/metro (average 5-10 mins)
  const avgWaitSeconds = 7 * 60;

  // Add transfer time if distance > 5km (likely needs transfer)
  const transferSeconds = distanceMeters > 5000 ? 5 * 60 : 0;

  return Math.round(drivingDurationSeconds * transitMultiplier + avgWaitSeconds + transferSeconds);
}

const MapView = forwardRef<MapViewRef, MapViewProps>(
  (
    {
      onRouteSelect,
      onLocationUpdate,
      onHotspotClick,
      onRouteCalculated,
      onAlternativesCalculated,
      onEtaByModeCalculated,
      onRouteSelectedFromMap,
      travelMode = 'driving',
      isRouteLocked = false,
    },
    ref
  ) => {
    const isRouteLockedRef = useRef(isRouteLocked);
    isRouteLockedRef.current = isRouteLocked;
    const mapInitialized = useRef(false);
    const mapContainer = useRef<HTMLDivElement>(null);
    const map = useRef<L.Map | null>(null);
    const userMarker = useRef<L.Marker | null>(null);
    const destinationMarker = useRef<L.Marker | null>(null);
    const tileLayer = useRef<L.TileLayer | null>(null);
    const routePolylines = useRef<L.Polyline[]>([]);
    /**
     * TRAFFIC VISUALIZATION: Colored polyline segments showing traffic conditions.
     * These segments are rendered on top of the selected route to display
     * Google Maps-style traffic coloring (green/orange/red).
     */
    const trafficSegmentPolylines = useRef<L.Polyline[]>([]);

    const routeRequestIdRef = useRef(0);
    const scheduledRouteTimer = useRef<number | null>(null);

    // Store TomTom routes for selection
    const tomtomRoutesRef = useRef<TomTomRoute[]>([]);
    const selectedRouteIndexRef = useRef(0);

    const lastSourceRef = useRef<[number, number]>(BANGALORE_CENTER);
    const lastDestinationRef = useRef<[number, number] | null>(null);

    const selectedPolylineRef = useRef<Array<[number, number]>>([]);
    const lastNavRerouteAtRef = useRef(0);

    const [userLocation, setUserLocation] = useState<[number, number]>(BANGALORE_CENTER);
    const [isLocating, setIsLocating] = useState(true);
    const [isRelocating, setIsRelocating] = useState(false);
    const [isDarkMode, setIsDarkMode] = useState(true);
    const [hasLiveTraffic, setHasLiveTraffic] = useState(false);
    const [showTrafficOverlay, setShowTrafficOverlay] = useState(true);
    const [showHotspots, setShowHotspots] = useState(true);
    // Keep refs to hotspot Leaflet markers so we can show/hide them on toggle
    const hotspotMarkersRef = useRef<L.Marker[]>([]);

    // TomTom routing hook
    const { fetchTrafficRoute, clearCache } = useTomTomRouting();

    // Real-time traffic flow hook for segment-level traffic data
    const { fetchTrafficFlow } = useTrafficFlow();

    // Cache for real-time traffic flow data
    const trafficFlowDataRef = useRef<FlowSegmentData[]>([]);

    // Watch for theme changes
    useEffect(() => {
      const checkTheme = () => {
        const isDark = document.documentElement.classList.contains('dark');
        setIsDarkMode(isDark);
      };

      checkTheme();

      const observer = new MutationObserver(checkTheme);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });

      return () => observer.disconnect();
    }, []);

    // Update tile layer when theme changes
    useEffect(() => {
      if (map.current && tileLayer.current) {
        map.current.removeLayer(tileLayer.current);

        const tileUrl = isDarkMode
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

        tileLayer.current = L.tileLayer(tileUrl, {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
          subdomains: 'abcd',
          maxZoom: 20,
          className: isDarkMode ? '' : 'map-tiles-desaturated',
        }).addTo(map.current);
      }
    }, [isDarkMode]);

    // Create custom icons
    const createUserIcon = () => {
      return L.divIcon({
        className: 'custom-marker',
        html: `
        <div class="relative flex items-center justify-center">
          <div class="absolute w-8 h-8 rounded-full bg-cyan-500/30 animate-ping"></div>
          <div class="absolute w-6 h-6 rounded-full bg-cyan-500/40"></div>
          <div class="w-4 h-4 rounded-full bg-cyan-500 border-2 border-white shadow-lg"></div>
        </div>
      `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
    };

    const createDestinationIcon = () => {
      return L.divIcon({
        className: 'custom-marker',
        html: `
        <div class="flex flex-col items-center">
          <div class="w-6 h-6 rounded-full bg-red-500 border-2 border-white shadow-lg flex items-center justify-center">
            <div class="w-2 h-2 rounded-full bg-white"></div>
          </div>
          <div class="w-0.5 h-4 bg-red-500"></div>
        </div>
      `,
        iconSize: [24, 40],
        iconAnchor: [12, 40],
      });
    };

    const getTrafficColor = (level: 'low' | 'medium' | 'high') => {
      switch (level) {
        case 'low':
          return '#1DB954';
        case 'medium':
          return '#FFB800';
        case 'high':
          return '#FF3B30';
      }
    };

    // Get route line color based on travel mode
    const getRouteColor = (mode: TravelMode) => {
      switch (mode) {
        case 'driving':
          return '#06b6d4';
        case 'walking':
          return '#22c55e';
        case 'cycling':
          return '#f59e0b';
        case 'transit':
          return '#8b5cf6';
      }
    };

    /**
     * Clear all route polylines from the map
     */
    const clearRoutePolylines = useCallback(() => {
      routePolylines.current.forEach((polyline) => {
        if (map.current) {
          map.current.removeLayer(polyline);
        }
      });
      routePolylines.current = [];
      selectedPolylineRef.current = [];
    }, []);

    /**
     * TRAFFIC VISUALIZATION: Clear all traffic segment polylines from the map
     * Called when route changes, travel mode changes, or new route is calculated
     */
    const clearTrafficSegments = useCallback(() => {
      trafficSegmentPolylines.current.forEach((polyline) => {
        if (map.current) {
          map.current.removeLayer(polyline);
        }
      });
      trafficSegmentPolylines.current = [];
    }, []);

    /**
     * TRAFFIC VISUALIZATION: Draw Google Maps-style colored segments on selected route
     * 
     * RENDERING APPROACH (Google Maps style):
     * 1. Segment route polyline into smaller sections
     * 2. Color each segment based on traffic conditions:
     *    - Green: Free-flow traffic (speed ratio > 0.8)
     *    - Orange: Moderate congestion (speed ratio 0.5-0.8)
     *    - Red: Heavy congestion (speed ratio < 0.5)
     * 3. Add hover tooltips explaining congestion cause
     * 
     * DATA SOURCES (Priority):
     * 1. Real-time TomTom Traffic Flow API data (currentSpeed vs freeFlowSpeed)
     * 2. Fallback: Known traffic hotspot metadata with time-of-day patterns
     */
    const drawTrafficSegments = useCallback((route: TomTomRoute, flowData?: FlowSegmentData[]) => {
      if (!map.current) return;

      // Clear existing traffic segments before drawing new ones
      clearTrafficSegments();

      // Check if traffic overlay is enabled
      if (!showTrafficOverlay) return;

      // Only show traffic coloring for driving mode (walking/cycling don't have traffic data)
      if (travelMode !== 'driving') return;

      // Segment route by traffic conditions using real-time flow data if available
      const segments = segmentRouteByTraffic(route, flowData);

      if (!segments.length) {
        console.log('[Traffic] No segments generated for route');
        return;
      }

      const realtimeCount = segments.filter(s => s.dataSource === 'realtime').length;
      console.log(`[Traffic] Drawing ${segments.length} segments (${realtimeCount} with real-time data)`);

      // Draw each segment as a colored polyline
      segments.forEach((segment) => {
        // Graduated thickness: heavier congestion = thicker line for visual dominance
        const weight =
          segment.congestionLevel === 'heavy' ? 10 :
            segment.congestionLevel === 'moderate' ? 7 : 5;

        const polyline = L.polyline(segment.coordinates, {
          color: segment.color,
          weight: weight,
          opacity: 1.0,
          className: `traffic-segment traffic-${segment.congestionLevel}`,
          bubblingMouseEvents: false,
        }).addTo(map.current!);

        // Build tooltip content with congestion explanation
        const delayText = segment.delaySeconds > 0
          ? segment.delaySeconds < 60
            ? `~${Math.round(segment.delaySeconds)} sec delay`
            : `~${Math.round(segment.delaySeconds / 60)} min delay`
          : 'No delay';

        // Show real-time speed data if available
        const speedInfo = segment.currentSpeed !== undefined && segment.freeFlowSpeed !== undefined
          ? `<div class="text-[10px] text-muted-foreground mt-1">
              <span class="inline-block w-1.5 h-1.5 rounded-full bg-green-500 mr-1"></span>
              Live: ${segment.currentSpeed} km/h (normal: ${segment.freeFlowSpeed} km/h)
            </div>`
          : '';

        const dataSourceBadge = segment.dataSource === 'realtime'
          ? '<span class="inline-block text-[9px] px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 ml-auto">LIVE</span>'
          : '';

        const hotspotInfo = segment.nearbyHotspot && segment.dataSource !== 'realtime'
          ? `<div class="text-[10px] text-muted-foreground mt-1">Near: ${segment.nearbyHotspot}</div>`
          : '';

        const congestionLabel = segment.congestionLevel === 'free'
          ? 'Free flow'
          : segment.congestionLevel === 'moderate'
            ? 'Moderate traffic'
            : 'Heavy traffic';

        // Bind popup for click interaction
        polyline.bindPopup(`
          <div class="min-w-[180px] max-w-[250px] traffic-segment-popup">
            <div class="flex items-center gap-2 mb-2">
              <span class="inline-block w-3 h-3 rounded-full" style="background: ${segment.color};"></span>
              <span class="text-sm font-medium">${congestionLabel}</span>
              ${dataSourceBadge}
            </div>
            <p class="text-xs leading-relaxed">${segment.explanation}</p>
            <div class="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
              <span class="text-xs text-muted-foreground">${delayText}</span>
              <span class="text-[10px] text-muted-foreground">Speed: ${Math.round(segment.speedRatio * 100)}%</span>
            </div>
            ${speedInfo}
            ${hotspotInfo}
          </div>
        `, {
          className: 'traffic-popup',
          maxWidth: 280,
        });

        // Bind tooltip for hover interaction - show LIVE badge if real-time data
        const liveBadge = segment.dataSource === 'realtime' ? '<span class="text-[9px] text-green-400 ml-1">●</span>' : '';
        polyline.bindTooltip(`
          <div class="flex items-center gap-2">
            <span class="inline-block w-2 h-2 rounded-full" style="background: ${segment.color};"></span>
            <span class="text-xs">${congestionLabel}${liveBadge}</span>
          </div>
        `, {
          permanent: false,
          direction: 'top',
          className: 'traffic-tooltip',
          offset: [0, -8],
        });

        // Highlight segment on hover relative to its base weight
        polyline.on('mouseover', function () {
          this.setStyle({ weight: weight + 3, opacity: 1 });
          this.openTooltip();
        });

        polyline.on('mouseout', function () {
          this.setStyle({ weight: weight, opacity: 1.0 });
          this.closeTooltip();
        });

        trafficSegmentPolylines.current.push(polyline);
      });
    }, [clearTrafficSegments, travelMode, showTrafficOverlay]);

    /**
     * Draw routes on the map using Leaflet polylines
     * @param flowData - Optional real-time traffic flow data for segment coloring
     */
    const drawRoutes = useCallback((routes: TomTomRoute[], selectedIndex: number, mode: TravelMode, flowData?: FlowSegmentData[]) => {
      if (!map.current) return;

      clearRoutePolylines();

      const routeColor = getRouteColor(mode);

      // Draw alternative routes first (underneath)
      routes.forEach((route, index) => {
        if (index === selectedIndex) return; // Skip selected, draw last

        const polyline = L.polyline(route.polyline, {
          color: routeColor,
          weight: 4,
          opacity: 0.35,
          className: 'route-alternative',
          // CRITICAL: Prevent layer click from bubbling to the map.
          // Without this, map's `click` handler treats a route click as "set new destination".
          bubblingMouseEvents: false,
        }).addTo(map.current!);

        /**
         * ROUTE SELECTION FROM MAP CLICK
         * 
         * When user clicks an alternative route polyline on the map:
         * 1. Stop event propagation to prevent map's click handler from triggering
         * 2. Call selectRouteByIndex with fromMapClick=true
         * 3. This triggers onRouteSelectedFromMap callback to parent
         * 4. Parent updates selectedRouteId state (single source of truth)
         * 5. Route Options menu automatically reflects the selection via React state
         * 6. Map redraws with clicked route highlighted
         */
        polyline.on('click', (e: L.LeafletMouseEvent) => {
          // CRITICAL: Prevent map-level click from treating this as "set new destination"
          if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
          // Select this route and notify parent to update state
          selectRouteByIndex(index, true);
        });

        /**
         * VISUAL HOVER FEEDBACK
         * Indicates routes are clickable by temporarily enlarging on hover
         */
        polyline.on('mouseover', () => {
          polyline.setStyle({ weight: 6, opacity: 0.5 });
        });
        polyline.on('mouseout', () => {
          polyline.setStyle({ weight: 4, opacity: 0.35 });
        });

        routePolylines.current.push(polyline);
      });

      // Draw selected route on top
      if (routes[selectedIndex]) {
        const selectedRoute = routes[selectedIndex];

        /**
         * SYNCHRONIZATION (selected route click):
         * The "active" route is drawn as two polylines (outer glow + inner line).
         * When the user clicks this highlighted route on the map, we still need to
         * update the single source of truth in the parent (selectedRouteId) so the
         * Route Options list highlights the same route.
         */
        const notifySelectedRouteClick = (e: L.LeafletMouseEvent) => {
          // Prevent map-level click handler (used for picking destinations) from firing.
          if (e.originalEvent) L.DomEvent.stop(e.originalEvent);
          onRouteSelectedFromMap?.(selectedRoute.id);
        };

        // Outer glow
        const outerPolyline = L.polyline(selectedRoute.polyline, {
          color: routeColor,
          weight: 8,
          opacity: 0.4,
          className: 'route-selected-outer',
          bubblingMouseEvents: false,
        }).addTo(map.current);

        // Make the selected route clickable as well (two-way sync: map → menu)
        outerPolyline.on('click', notifySelectedRouteClick);
        routePolylines.current.push(outerPolyline);

        // Inner line
        const innerPolyline = L.polyline(selectedRoute.polyline, {
          color: routeColor,
          weight: 5,
          opacity: 1,
          className: 'route-selected-inner',
          bubblingMouseEvents: false,
        }).addTo(map.current);

        // Same click handling for the inner line (users may click either stroke)
        innerPolyline.on('click', notifySelectedRouteClick);
        routePolylines.current.push(innerPolyline);

        selectedPolylineRef.current = selectedRoute.polyline;

        /**
         * TRAFFIC VISUALIZATION: Draw colored segments on selected route
         * Uses real-time flow data if available, falls back to hotspot data
         */
        drawTrafficSegments(selectedRoute, flowData);
      }
    }, [clearRoutePolylines, onRouteSelectedFromMap, drawTrafficSegments]);

    /**
     * Build RouteInfo from TomTom route data
     * Uses TomTom's durationSeconds directly - no manual ETA calculation
     */
    const buildRouteInfo = useCallback(
      (route: TomTomRoute, index: number, affectedHotspots: TrafficHotspot[]): RouteInfo => {
        // CRITICAL: Use TomTom's values directly for accuracy
        const distanceMeters = route.distanceMeters;
        const durationSeconds = route.durationSeconds; // Already includes traffic for driving
        const trafficDelaySeconds = route.trafficDelaySeconds || 0;

        const steps = generateStepsFromPolyline(route.polyline, distanceMeters, durationSeconds);

        // Congestion level based on traffic delay
        const trafficDelayMinutes = Math.round(trafficDelaySeconds / 60);
        const congestionLevel: 'low' | 'medium' | 'high' =
          trafficDelayMinutes > 20 ? 'high' : trafficDelayMinutes > 10 ? 'medium' : 'low';

        return {
          id: route.id,
          name: index === 0 ? 'Fastest Route' : `Alternative ${index}`,
          distance: roundKm(metersToKm(distanceMeters)),
          duration: roundMinutes(secondsToMinutes(durationSeconds)),
          distanceMeters,
          durationSeconds,
          travelMode,
          eta: etaFromNowSeconds(durationSeconds),
          congestionLevel,
          polyline: route.polyline,
          steps,
          trafficDelay: trafficDelayMinutes,
          isEstimated: travelMode === 'transit', // Only transit is estimated (TomTom doesn't support it)
        };
      },
      [travelMode]
    );

    /**
     * ROUTE SELECTION SYNCHRONIZATION
     * 
     * This function is the core of two-way sync between map and Route Options menu.
     * It handles route selection regardless of trigger source (map click or menu click).
     * 
     * SINGLE SOURCE OF TRUTH: The parent component (Index.tsx) maintains selectedRouteId
     * as the single source of truth. This function either:
     * 1. Updates the map to match menu selection (fromMapClick=false)
     * 2. Notifies parent to update state after map selection (fromMapClick=true)
     * 
     * FLOW:
     * - Menu click: Parent calls selectRoute(routeId) → finds index → selectRouteByIndex(index, false)
     * - Map click: Polyline onClick → selectRouteByIndex(index, true) → onRouteSelectedFromMap → parent updates state
     * 
     * NO REFETCH: Switching routes only redraws polylines and updates RouteInfo.
     * All route data is already fetched and stored in tomtomRoutesRef.
     * Traffic flow data is cached in trafficFlowDataRef for reuse.
     * 
     * IMMEDIATE UI UPDATE: drawRoutes() immediately redraws with the new selection
     * highlighted, providing instant visual feedback.
     */
    const selectRouteByIndex = useCallback((index: number, fromMapClick: boolean = false) => {
      const routes = tomtomRoutesRef.current;
      // Guard: ensure valid route data exists and index is in bounds
      if (!routes.length || index >= routes.length) return;

      // Track selected index for internal reference
      selectedRouteIndexRef.current = index;
      const selectedRoute = routes[index];

      // Compute affected traffic hotspots for the newly selected route
      const affectedHotspots = getAffectedHotspotsForPolyline(selectedRoute.polyline);

      // VISUAL UPDATE: Redraw all route polylines with new selection highlighted
      // Uses cached traffic flow data for consistent segment coloring
      drawRoutes(routes, index, travelMode, trafficFlowDataRef.current);

      // UPDATE ROUTE INFO: Build and publish updated RouteInfo for UI panels
      // This updates ETA, distance, traffic delay displayed in NavigationPanel
      const routeInfo = buildRouteInfo(selectedRoute, index, affectedHotspots);
      onRouteCalculated?.(routeInfo);
      onRouteSelect(lastSourceRef.current, lastDestinationRef.current!, affectedHotspots);

      // SYNCHRONIZATION: When route is selected via map click, notify parent
      // Parent updates selectedRouteId state → Route Options menu auto-updates via React
      if (fromMapClick && onRouteSelectedFromMap) {
        onRouteSelectedFromMap(selectedRoute.id);
      }
    }, [buildRouteInfo, drawRoutes, onRouteCalculated, onRouteSelect, onRouteSelectedFromMap, travelMode]);

    /**
     * Compute ETA for all travel modes using TomTom
     * Each mode gets its own TomTom request for accurate, independent ETAs
     * 
     * IMPORTANT: All ETAs come directly from TomTom API - no manual calculation
     * - Driving: TomTom with live traffic
     * - Walking: TomTom pedestrian routing
     * - Cycling: TomTom bicycle routing  
     * - Transit: Estimated from driving data (TomTom doesn't support transit)
     */
    const computeEtaByMode = useCallback(
      async (source: [number, number], destination: [number, number]) => {
        try {
          console.log('[TomTom] Fetching ETA for all travel modes...');

          // Fetch all travel modes in parallel from TomTom
          const [drivingResult, walkingResult, cyclingResult] = await Promise.all([
            fetchTrafficRoute(source, destination, 'driving'),
            fetchTrafficRoute(source, destination, 'walking'),
            fetchTrafficRoute(source, destination, 'cycling'),
          ]);

          // Extract first (fastest) route from each mode
          const getFirstRoute = (result: any) => result?.routes?.[0];

          const driving = getFirstRoute(drivingResult);
          const walking = getFirstRoute(walkingResult);
          const cycling = getFirstRoute(cyclingResult);

          // Log raw TomTom responses for debugging
          if (driving) {
            console.log(`[TomTom] Driving: ${driving.distanceMeters}m, ${driving.durationSeconds}s (traffic delay: ${driving.trafficDelaySeconds || 0}s)`);
          }
          if (walking) {
            console.log(`[TomTom] Walking: ${walking.distanceMeters}m, ${walking.durationSeconds}s`);
          }
          if (cycling) {
            console.log(`[TomTom] Cycling: ${cycling.distanceMeters}m, ${cycling.durationSeconds}s`);
          }

          // All values come directly from TomTom - no manual calculation except transit
          const etaByMode: Record<TravelMode, { duration: number; distance: number }> = {
            driving: {
              distance: driving ? roundKm(metersToKm(driving.distanceMeters)) : 0,
              duration: driving ? roundMinutes(secondsToMinutes(driving.durationSeconds)) : 0,
            },
            walking: {
              distance: walking ? roundKm(metersToKm(walking.distanceMeters)) : 0,
              duration: walking ? roundMinutes(secondsToMinutes(walking.durationSeconds)) : 0,
            },
            cycling: {
              distance: cycling ? roundKm(metersToKm(cycling.distanceMeters)) : 0,
              duration: cycling ? roundMinutes(secondsToMinutes(cycling.durationSeconds)) : 0,
            },
            transit: {
              // Transit is estimated from driving data (TomTom doesn't support transit routing)
              // Uses driving distance but with transit-adjusted duration
              distance: driving ? roundKm(metersToKm(driving.distanceMeters)) : 0,
              duration: driving
                ? roundMinutes(secondsToMinutes(estimateTransitDurationSeconds(driving.durationSeconds, driving.distanceMeters)))
                : 0,
            },
          };

          // Check if we have live traffic (driving mode with traffic enabled)
          const hasLive = driving?.isLive === true;
          setHasLiveTraffic(hasLive);

          console.log(`[TomTom] ETA Summary - Drive: ${etaByMode.driving.duration}m, Walk: ${etaByMode.walking.duration}m, Cycle: ${etaByMode.cycling.duration}m, Transit: ${etaByMode.transit.duration}m (estimated)`);

          onEtaByModeCalculated?.(etaByMode);
        } catch (e) {
          console.warn('[TomTom] ETA-by-mode computation failed:', e);
          setHasLiveTraffic(false);
        }
      },
      [fetchTrafficRoute, onEtaByModeCalculated]
    );

    /**
     * Main routing function - fetches route from TomTom and updates map
     */
    const createRouteNow = useCallback(
      async (source: [number, number], destination: [number, number], opts?: { fitBounds?: boolean }) => {
        if (!map.current) return;

        const requestId = ++routeRequestIdRef.current;

        lastSourceRef.current = source;
        lastDestinationRef.current = destination;

        // Update markers
        if (userMarker.current) {
          userMarker.current.setLatLng(source);
        } else {
          userMarker.current = L.marker(source, { icon: createUserIcon() })
            .addTo(map.current)
            .bindPopup('Starting Point');
        }

        if (destinationMarker.current) {
          destinationMarker.current.setLatLng(destination);
        } else {
          destinationMarker.current = L.marker(destination, { icon: createDestinationIcon() })
            .addTo(map.current)
            .bindPopup('Destination');
        }

        try {
          // Fetch route from TomTom for current travel mode
          const result = await fetchTrafficRoute(source, destination, travelMode);

          // Ignore stale responses
          if (requestId !== routeRequestIdRef.current) {
            console.log('[TomTom] Ignoring stale route response');
            return;
          }

          if (!result?.routes?.length) {
            toast.error('Could not find a route. Please try a different destination.');
            return;
          }

          const routes = result.routes;
          tomtomRoutesRef.current = routes;

          // Sort by duration for non-driving modes (walking/cycling get a single route from TomTom).
          // Driving mode relies on the Hybrid Route Optimizer ordering set in useTomTomRouting.ts
          // — do NOT sort here, as it would override the optimizer's route[0] selection.
          if (travelMode !== 'driving') {
            routes.sort((a, b) => a.durationSeconds - b.durationSeconds);
          }

          // Select fastest route
          const recommendedIndex = 0;
          selectedRouteIndexRef.current = recommendedIndex;
          const selectedRoute = routes[recommendedIndex];

          // Get affected hotspots for display
          const affectedHotspots = getAffectedHotspotsForPolyline(selectedRoute.polyline);

          /**
           * REAL-TIME TRAFFIC FLOW DATA
           * Fetch per-segment traffic flow data for accurate coloring.
           * This runs in parallel with rendering - we'll redraw when data arrives.
           */
          let flowData: FlowSegmentData[] = [];
          if (travelMode === 'driving') {
            // Fetch traffic flow data for the selected route's polyline
            const flowResult = await fetchTrafficFlow(selectedRoute.polyline);
            if (flowResult?.segments) {
              flowData = flowResult.segments;
              trafficFlowDataRef.current = flowData;
              setHasLiveTraffic(flowData.length > 0);
              console.log(`[TrafficFlow] Received ${flowData.length} real-time segments`);
            }
          } else {
            // Clear flow data for non-driving modes
            trafficFlowDataRef.current = [];
            setHasLiveTraffic(false);
          }

          // Draw routes on map with traffic flow data
          drawRoutes(routes, recommendedIndex, travelMode, flowData);

          // Build route info with traffic-aware data from TomTom
          const routeInfo = buildRouteInfo(selectedRoute, recommendedIndex, affectedHotspots);
          onRouteCalculated?.(routeInfo);
          onRouteSelect(source, destination, affectedHotspots);

          // Build alternatives list for UI
          const alternates: AlternateRoute[] = routes.map((route, idx) => {
            const distanceKm = roundKm(metersToKm(route.distanceMeters));
            const durationMins = roundMinutes(secondsToMinutes(route.durationSeconds));
            const trafficDelayMins = Math.round((route.trafficDelaySeconds || 0) / 60);
            const hotspots = getAffectedHotspotsForPolyline(route.polyline);

            const congestionLevel: 'low' | 'medium' | 'high' =
              trafficDelayMins > 20 ? 'high' : trafficDelayMins > 10 ? 'medium' : 'low';

            return {
              id: route.id,
              name: idx === 0 ? 'Fastest Route' : `Alternative ${idx}`,
              distance: distanceKm,
              baseTime: durationMins - trafficDelayMins, // Base time without traffic
              currentDelay: travelMode === 'driving' ? trafficDelayMins : 0,
              congestionLevel,
              hotspots: hotspots.map((h) => h.name),
              recommended: idx === 0,
              signals: Math.round(distanceKm * 1.2) + Math.floor(Math.random() * 4),
              confidence: Math.min(99, 75 + Math.floor(Math.random() * 25)),
            };
          });

          onAlternativesCalculated?.(alternates, routes[recommendedIndex].id);

          // Compute ETA for all travel modes
          computeEtaByMode(source, destination);

          // Fit bounds to show route
          if (opts?.fitBounds !== false) {
            const bounds = L.latLngBounds([source, destination]);
            map.current?.fitBounds(bounds, { padding: [50, 50] });
          }

          // Log for debugging
          const trafficDelay = Math.round((selectedRoute.trafficDelaySeconds || 0) / 60);
          console.log(`[TomTom] Route calculated: ${routeInfo.distance} km, ${routeInfo.duration} mins (traffic delay: ${trafficDelay} mins)`);

        } catch (error) {
          console.error('[TomTom] Route calculation failed:', error);
          toast.error('Route calculation failed. Please try again.');
        }
      },
      [
        buildRouteInfo,
        computeEtaByMode,
        drawRoutes,
        fetchTrafficFlow,
        fetchTrafficRoute,
        onAlternativesCalculated,
        onRouteCalculated,
        onRouteSelect,
        travelMode,
      ]
    );

    const scheduleRoute = useCallback(
      (source: [number, number], destination: [number, number], opts?: { fitBounds?: boolean }) => {
        if (scheduledRouteTimer.current) {
          window.clearTimeout(scheduledRouteTimer.current);
        }

        scheduledRouteTimer.current = window.setTimeout(() => {
          createRouteNow(source, destination, opts);
        }, 200);
      },
      [createRouteNow]
    );

    const refreshCurrentLocation = useCallback(
      async (opts?: { recenter?: boolean; rerouteIfPossible?: boolean }) => {
        if (!navigator.geolocation) {
          toast.error('Geolocation not supported in this browser');
          return;
        }

        setIsRelocating(true);
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 0,
            });
          });

          const loc: [number, number] = [position.coords.latitude, position.coords.longitude];

          setUserLocation(loc);
          lastSourceRef.current = loc;
          onLocationUpdate(loc);

          if (map.current) {
            map.current.setView(loc, Math.max(map.current.getZoom(), 14));
            if (userMarker.current) userMarker.current.setLatLng(loc);
          }

          if (opts?.rerouteIfPossible && lastDestinationRef.current) {
            scheduleRoute(loc, lastDestinationRef.current, { fitBounds: false });
          }
        } catch (e: any) {
          const code = e?.code;
          if (code === 1) toast.error('Location permission denied');
          else toast.error('Could not fetch your current location');
        } finally {
          setIsRelocating(false);
        }
      },
      [onLocationUpdate, scheduleRoute]
    );

    // Expose methods via ref
    useImperativeHandle(ref, () => ({
      setRoute: (source: [number, number], destination: [number, number]) => {
        setUserLocation(source);
        lastSourceRef.current = source;
        lastDestinationRef.current = destination;
        scheduleRoute(source, destination, { fitBounds: true });
      },
      setSource: (source: [number, number]) => {
        setUserLocation(source);
        lastSourceRef.current = source;

        if (map.current) {
          if (userMarker.current) {
            userMarker.current.setLatLng(source);
          } else {
            userMarker.current = L.marker(source, {
              icon: L.divIcon({
                className: 'source-marker',
                html: '<div class="w-4 h-4 bg-primary rounded-full border-2 border-white shadow-lg"></div>',
                iconSize: [16, 16],
                iconAnchor: [8, 8],
              }),
            })
              .addTo(map.current)
              .bindPopup('Starting Point');
          }
          map.current.setView(source, 13);
        }
        onLocationUpdate(source);

        if (lastDestinationRef.current) {
          scheduleRoute(source, lastDestinationRef.current, { fitBounds: true });
        }
      },
      setDestination: (destination: [number, number]) => {
        lastDestinationRef.current = destination;
        scheduleRoute(lastSourceRef.current, destination, { fitBounds: true });
      },
      selectRoute: (routeId: string) => {
        const routes = tomtomRoutesRef.current;
        if (!routes.length) return;

        const index = routes.findIndex((r) => r.id === routeId);
        if (index >= 0) {
          selectRouteByIndex(index, false);
        }
      },
      recenterOnUser: () => {
        if (map.current) {
          map.current.setView(userLocation, Math.max(map.current.getZoom(), 14));
        }
      },
      panTo: (location: [number, number], zoom?: number) => {
        if (map.current) {
          const targetZoom = zoom ?? Math.max(map.current.getZoom(), 15);
          map.current.setView(location, targetZoom, { animate: true });
        }
      },
      highlightHotspot: (hotspotName: string) => {
        const hotspot = TRAFFIC_HOTSPOTS.find(
          (h) => h.name.toLowerCase() === hotspotName.toLowerCase()
        );
        if (!hotspot || !map.current) return;

        // Pan to the hotspot
        map.current.setView(hotspot.location, Math.max(map.current.getZoom(), 15), { animate: true });

        // Add a temporary pulse ring at the hotspot location
        const pulseIcon = L.divIcon({
          className: 'hotspot-highlight-pulse',
          html: `<div class="hotspot-highlight-ring"></div>`,
          iconSize: [60, 60],
          iconAnchor: [30, 30],
        });
        const pulseMarker = L.marker(hotspot.location, { icon: pulseIcon, interactive: false }).addTo(map.current);

        // Remove the pulse after 3 seconds
        setTimeout(() => {
          pulseMarker.remove();
        }, 3000);
      },
      clearRoute: () => {
        // Remove all route polylines from the map
        clearRoutePolylines();
        clearTrafficSegments();

        // Remove the destination pin from the map
        if (destinationMarker.current && map.current) {
          map.current.removeLayer(destinationMarker.current);
          destinationMarker.current = null;
        }

        // Clear the cached destination so the travelMode useEffect won't
        // immediately re-route back to the old destination
        lastDestinationRef.current = null;

        // Reset stored TomTom route data
        tomtomRoutesRef.current = [];

        // Return to default city overview
        if (map.current) {
          map.current.setView(BANGALORE_CENTER, 12, { animate: true });
        }
      },
    }), [selectRouteByIndex, scheduleRoute, onLocationUpdate, userLocation, clearRoutePolylines, clearTrafficSegments]);

    // Re-route when travel mode changes (same endpoints)
    // Clear cache to get fresh data for new mode
    useEffect(() => {
      if (!lastDestinationRef.current) return;
      clearCache(); // Clear cache when mode changes to ensure fresh TomTom request
      scheduleRoute(lastSourceRef.current, lastDestinationRef.current, { fitBounds: true });
    }, [travelMode, clearCache]);

    // Show or hide hotspot markers when the toggle changes
    useEffect(() => {
      if (!map.current) return;
      hotspotMarkersRef.current.forEach((marker) => {
        if (showHotspots) {
          marker.addTo(map.current!);
        } else {
          marker.remove();
        }
      });
    }, [showHotspots]);

    // Initialize map once
    useEffect(() => {
      if (!mapContainer.current || mapInitialized.current) return;
      mapInitialized.current = true;

      map.current = L.map(mapContainer.current, {
        center: BANGALORE_CENTER,
        zoom: 12,
        zoomControl: false,
      });

      L.control.zoom({ position: 'topright' }).addTo(map.current);

      const tileUrl = isDarkMode
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

      tileLayer.current = L.tileLayer(tileUrl, {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20,
      }).addTo(map.current);

      // Resize stability: keep map from going blank on layout changes.
      const ro = new ResizeObserver(() => {
        map.current?.invalidateSize();
      });
      ro.observe(mapContainer.current);

      // Add traffic hotspot markers (stored in ref so toggle can show/hide them)
      hotspotMarkersRef.current = [];
      TRAFFIC_HOTSPOTS.forEach((hotspot) => {
        const congestionLevel = getCurrentCongestionLevel(hotspot);
        const delay = getDelayEstimate(hotspot);
        const color = getTrafficColor(congestionLevel);
        const peakStr = hotspot.peakHours
          .slice(0, 4)
          .map((h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`)
          .join(', ');

        const marker = L.marker(hotspot.location, {
          icon: L.divIcon({
            className: 'traffic-hotspot-marker',
            html: `
            <div class="relative group cursor-pointer">
              <div class="absolute inset-0 rounded-full hotspot-ping-ring" style="background: ${color}; opacity: 0.4; transform: scale(1.5);"></div>
              <div class="w-5 h-5 rounded-full border-2 border-white/80 shadow-lg flex items-center justify-center text-[8px] font-bold text-white" style="background: ${color};">
                ${delay > 0 ? delay : ''}
              </div>
            </div>
          `,
            iconSize: [20, 20],
            iconAnchor: [10, 10],
          }),
        }).addTo(map.current!);

        marker.bindPopup(`
        <div class="min-w-[200px]">
          <h3 class="font-semibold text-sm mb-1">${hotspot.name}</h3>
          <div class="flex items-center gap-2 mb-2">
            <span class="inline-block w-2 h-2 rounded-full" style="background: ${color};"></span>
            <span class="text-xs capitalize">${congestionLevel} congestion</span>
          </div>
          <p class="text-xs text-text-secondary mb-1">${hotspot.description}</p>
          <p class="text-xs"><strong>Est. delay:</strong> ${delay} min</p>
          <p class="text-xs text-text-secondary mt-1"><strong>Peak hours:</strong> ${peakStr}</p>
          <button class="mt-2 px-2 py-1 bg-cyan-500 text-white text-xs rounded hover:bg-cyan-400 view-history-btn">
            View Traffic History
          </button>
        </div>
      `);

        marker.on('popupopen', () => {
          const btn = document.querySelector('.view-history-btn');
          if (btn && onHotspotClick) {
            btn.addEventListener('click', () => onHotspotClick(hotspot));
          }
        });

        hotspotMarkersRef.current.push(marker);
      });

      // Initial location
      refreshCurrentLocation({ recenter: true, rerouteIfPossible: false }).finally(() => {
        setIsLocating(false);
      });

      // Click to set destination
      map.current.on('click', (e: L.LeafletMouseEvent) => {
        // ROUTE LOCK: If locked, ignore map clicks to prevent changing destination
        if (isRouteLockedRef.current) return;

        // SAFETY: If a layer (like a route polyline) handled this click, it may have
        // prevented the underlying DOM event. In that case, do NOT treat it as a
        // new destination.
        if ((e.originalEvent as unknown as { defaultPrevented?: boolean } | undefined)?.defaultPrevented) return;

        const destination: [number, number] = [e.latlng.lat, e.latlng.lng];
        lastDestinationRef.current = destination;
        scheduleRoute(lastSourceRef.current, destination, { fitBounds: true });
      });

      return () => {
        ro.disconnect();
        if (map.current) {
          map.current.remove();
          map.current = null;
        }
      };
    }, []);

    // Keep marker synced with state
    useEffect(() => {
      if (userMarker.current && map.current) {
        userMarker.current.setLatLng(userLocation);
      }
    }, [userLocation]);


    return (
      <div className="relative w-full h-full min-h-[400px]" style={{ contain: 'strict' }}>
        <div ref={mapContainer} className="absolute inset-0 z-0" style={{ width: '100%', height: '100%' }} />

        {(isLocating || isRelocating) && (
          <div className="absolute top-4 left-4 glass-panel rounded-lg px-4 py-2 z-[1000]">
            <div className="flex items-center gap-2 text-sm">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span>{isRelocating ? 'Fetching your location…' : 'Detecting your location…'}</span>
            </div>
          </div>
        )}

        {/* My Location button */}
        <div className="absolute bottom-24 right-4 z-[1000] flex flex-col gap-2">
          {/* Live Traffic Toggle */}
          <Button
            variant={showTrafficOverlay ? "default" : "secondary"}
            size="icon"
            className={`h-10 w-10 shadow-lg transition-colors ${showTrafficOverlay
              ? 'bg-green-600 hover:bg-green-700 text-white'
              : ''
              }`}
            onClick={() => {
              setShowTrafficOverlay(!showTrafficOverlay);
              if (showTrafficOverlay) {
                // Turning off - clear segments
                clearTrafficSegments();
                toast.info('Live traffic overlay disabled');
              } else {
                // Turning on - redraw if we have a selected route
                const selectedRoute = tomtomRoutesRef.current[selectedRouteIndexRef.current];
                if (selectedRoute && travelMode === 'driving') {
                  drawTrafficSegments(selectedRoute, trafficFlowDataRef.current);
                  toast.success('Live traffic overlay enabled');
                }
              }
            }}
            aria-label={showTrafficOverlay ? "Disable live traffic" : "Enable live traffic"}
            title={showTrafficOverlay ? "Hide traffic overlay" : "Show traffic overlay"}
          >
            <Activity className="h-4 w-4" />
          </Button>

          {/* Hotspot Markers Toggle */}
          <Button
            variant={showHotspots ? "default" : "secondary"}
            size="icon"
            className={`h-10 w-10 shadow-lg transition-colors ${showHotspots
              ? 'bg-orange-500 hover:bg-orange-600 text-white'
              : ''
              }`}
            onClick={() => {
              const next = !showHotspots;
              setShowHotspots(next);
              toast.info(next ? 'Hotspot markers shown' : 'Hotspot markers hidden');
            }}
            aria-label={showHotspots ? 'Hide traffic hotspots' : 'Show traffic hotspots'}
            title={showHotspots ? 'Hide traffic hotspots' : 'Show traffic hotspots'}
          >
            <MapPin className="h-4 w-4" />
          </Button>

          <Button
            variant="secondary"
            size="icon"
            className="h-10 w-10 shadow-lg"
            onClick={() => refreshCurrentLocation({ recenter: true, rerouteIfPossible: true })}
            disabled={isRelocating}
            aria-label="Re-center to my current location"
          >
            {isRelocating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
          </Button>
        </div>

        {/* Traffic Legend - visible when traffic overlay is on */}
        {showTrafficOverlay && (
          <div className="absolute bottom-6 left-4 glass-panel rounded-lg p-4 z-[1000]">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Traffic Congestion</h4>
              {hasLiveTraffic && (
                <div className="flex items-center gap-1 text-[10px] text-emerald-500">
                  <Zap className="w-2.5 h-2.5" />
                  <span>LIVE</span>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-traffic-low" />
                <span className="text-sm">Low</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-traffic-medium" />
                <span className="text-sm">Medium</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-traffic-high" />
                <span className="text-sm">High</span>
              </div>
            </div>
          </div>
        )}

        {/* How to navigate instructions */}
        {(
          <div className="absolute top-4 right-4 glass-panel rounded-lg p-4 z-[1000] max-w-[200px]">
            <h4 className="text-xs font-semibold mb-2 text-muted-foreground uppercase tracking-wider">How to Navigate</h4>
            <p className="text-xs text-muted-foreground">
              Use search fields, click the map, or use voice commands like "Take me to MG Road" to set your route.
            </p>
          </div>
        )}
      </div>
    );
  }
);

MapView.displayName = 'MapView';

export default MapView;
