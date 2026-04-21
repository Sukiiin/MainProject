import { useState } from 'react';
import { MapPin, Route, BarChart3, Lock, Unlock, Zap, ChevronDown, Settings2, Sparkles } from 'lucide-react';
import { AlternateRoute } from '@/data/trafficHistory';
import { formatDurationMinutes } from '@/lib/routing';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useCountUp } from '@/hooks/useCountUp';

interface RouteComparisonProps {
  routes: AlternateRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  onCompareRoutes?: () => void;
  isRouteLocked?: boolean;
  onToggleRouteLock?: (locked: boolean) => void;
  /** Optional inline travel-mode selector */
  travelModeSelector?: React.ReactNode;
  /** Current travel mode — used to show optimizer badge */
  travelMode?: string;
}

const AnimatedTime = ({ minutes }: { minutes: number }) => {
  const animated = useCountUp(minutes);
  return <>{formatDurationMinutes(animated)}</>;
};

const RouteComparison = ({
  routes,
  selectedRouteId,
  onSelectRoute,
  onCompareRoutes,
  isRouteLocked = false,
  onToggleRouteLock,
  travelModeSelector,
  travelMode = 'driving',
}: RouteComparisonProps) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const congestionLabel = (level: 'low' | 'medium' | 'high') =>
    level === 'high' ? 'Heavy' : level === 'medium' ? 'Moderate' : 'Clear';

  const congestionColor = (level: 'low' | 'medium' | 'high') =>
    level === 'high' ? 'text-traffic-high' : level === 'medium' ? 'text-traffic-medium' : 'text-traffic-low';

  const selectedRoute = routes.find((r) => r.id === selectedRouteId);

  return (
    <div className="panel-floating p-3 space-y-0 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-1.5 group"
        >
          <Route className="w-3.5 h-3.5 text-primary" />
          <h3 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Route Options</h3>
          <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
        <div className="flex items-center gap-1">
          {onToggleRouteLock && (
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="p-1 rounded hover:bg-secondary/60 transition-colors"
              title="Advanced settings"
            >
              <Settings2 className="w-3 h-3 text-muted-foreground" />
            </button>
          )}
          {onCompareRoutes && routes.length > 1 && (
            <Button variant="ghost" size="sm" onClick={onCompareRoutes} className="h-6 text-[11px] gap-1 text-primary hover:text-primary px-1.5">
              <BarChart3 className="w-3 h-3" /> Compare
            </Button>
          )}
        </div>
      </div>

      {/* Collapsed summary */}
      {!isExpanded && selectedRoute && (
        <p className="text-[11px] text-foreground/80 mt-1 pl-0.5">
          {selectedRoute.name} · {formatDurationMinutes(selectedRoute.baseTime + selectedRoute.currentDelay)} · {selectedRoute.distance.toFixed(1)} km
        </p>
      )}

      {/* Expanded content */}
      <div className={`overflow-hidden transition-all duration-250 ease-in-out ${isExpanded ? 'max-h-[800px] opacity-100 mt-2' : 'max-h-0 opacity-0'}`}>
        {/* Travel Mode Selector (passed in) */}
        {travelModeSelector && (
          <div className="mb-2">{travelModeSelector}</div>
        )}

        {/* Advanced: Route Lock (hidden behind gear icon) */}
        {showAdvanced && onToggleRouteLock && (
          <div className="flex items-center justify-between py-1.5 px-2 rounded-lg bg-secondary/40 mb-2 animate-fade-in">
            <div className="flex items-center gap-1.5">
              {isRouteLocked ? <Lock className="w-3 h-3 text-primary" /> : <Unlock className="w-3 h-3 text-muted-foreground" />}
              <Label htmlFor="route-lock" className="text-[10px] cursor-pointer">Lock route</Label>
            </div>
            <Switch id="route-lock" checked={isRouteLocked} onCheckedChange={onToggleRouteLock} aria-label="Lock route selection" />
          </div>
        )}

        {/* Route Cards */}
        <div className="space-y-1">
          {routes.map((route) => {
            const isSelected = route.id === selectedRouteId;
            const totalTime = route.baseTime + route.currentDelay;

            return (
              <button
                key={route.id}
                onClick={() => onSelectRoute(route.id)}
                className={`w-full text-left rounded-lg transition-all duration-200 ${isSelected
                  ? 'bg-secondary/80 border-l-[3px] border-l-accent-primary pl-2.5 pr-3 py-2'
                  : 'bg-transparent hover:bg-secondary/40 px-3 py-1.5 opacity-55 hover:opacity-100'
                  }`}
              >
                {/* Top row: Time + Name + Badge */}
                <div className="flex items-baseline gap-2">
                  <span className={`font-bold tabular-nums leading-none ${isSelected ? 'text-xl text-foreground' : 'text-base text-muted-foreground'}`}>
                    <AnimatedTime minutes={totalTime} />
                  </span>

                  <span className={`font-medium truncate ${isSelected ? 'text-xs text-foreground' : 'text-[11px] text-muted-foreground'}`}>
                    {route.name}
                  </span>

                  {route.recommended && isSelected && (
                    <span className="ml-auto text-accent-primary text-[9px] font-bold uppercase flex items-center gap-0.5 flex-shrink-0">
                      <Zap className="w-2.5 h-2.5" /> Fastest
                    </span>
                  )}

                  {/* Smart Optimized badge — shown on first route in driving mode */}
                  {routes.indexOf(route) === 0 && travelMode === 'driving' && (
                    <span className="ml-auto flex items-center gap-0.5 bg-green-500/15 text-green-600 dark:text-green-400 text-[9px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0">
                      <Sparkles className="w-2.5 h-2.5" />
                      Smart Optimized
                    </span>
                  )}

                  {isSelected && !route.recommended && travelMode !== 'driving' && (
                    <span className="relative flex h-1.5 w-1.5 ml-auto flex-shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-primary opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-accent-primary" />
                    </span>
                  )}

                </div>

                {/* Bottom row: Compact inline stats */}
                <div className={`flex items-center gap-1 mt-0.5 ${isSelected ? 'text-[10px] text-muted-foreground' : 'text-[10px] text-muted-foreground/70'}`}>
                  <span>{route.distance.toFixed(1)} km</span>
                  <span className="opacity-30">·</span>
                  <span>{route.signals} sig</span>
                  <span className="opacity-30">·</span>
                  <span className={congestionColor(route.congestionLevel)}>{congestionLabel(route.congestionLevel)}</span>

                  {route.currentDelay > 0 && (
                    <>
                      <span className="opacity-30">·</span>
                      <span className="text-traffic-high font-medium">+{route.currentDelay}m</span>
                    </>
                  )}

                  {isSelected && (
                    <>
                      <span className="opacity-30">·</span>
                      <span>{route.confidence}%</span>
                    </>
                  )}
                </div>

                {/* Hotspots (selected only) */}
                {isSelected && route.hotspots.length > 0 && (
                  <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground/50">
                    <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
                    <span className="truncate">
                      {route.hotspots.slice(0, 3).join(', ')}
                      {route.hotspots.length > 3 && ` +${route.hotspots.length - 3}`}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <p className="text-[9px] text-muted-foreground/40 text-center pt-1.5">
          Estimates based on current conditions
        </p>
      </div>
    </div>
  );
};

export default RouteComparison;
