import { useMemo } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Clock,
  Route,
  MapPin,
  ArrowUp,
  ArrowLeft,
  ArrowRight,
  CornerUpLeft,
  CornerUpRight,
  RotateCcw,
  ChevronRight,
  AlertTriangle,
  Zap,
  Navigation2,
} from 'lucide-react';
import { RouteInfo, NavigationStep } from '@/types/navigation';
import { TrafficHotspot, getCurrentCongestionLevel, getDelayEstimate } from '@/data/bangaloreTraffic';
import { formatDistanceKm, formatDurationMinutes, formatDistanceMeters } from '@/lib/routing';

interface RouteDetailsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: RouteInfo | null;
  affectedHotspots: TrafficHotspot[];
  onJumpToStep?: (stepIndex: number, location: [number, number]) => void;
}

const directionIcons: Record<string, React.ElementType> = {
  straight: ArrowUp,
  left: ArrowLeft,
  right: ArrowRight,
  'slight-left': CornerUpLeft,
  'slight-right': CornerUpRight,
  'u-turn': RotateCcw,
  merge: ChevronRight,
  arrive: MapPin,
};

const RouteDetailsDrawer = ({
  open,
  onOpenChange,
  route,
  affectedHotspots,
  onJumpToStep,
}: RouteDetailsDrawerProps) => {
  // Calculate hotspots per step (approximate based on step distance along route)
  const stepsWithHotspots = useMemo(() => {
    if (!route) return [];
    
    // Distribute hotspots across steps proportionally
    const totalDistance = route.steps.reduce((sum, s) => sum + s.distance, 0);
    let accumulatedDistance = 0;
    
    return route.steps.map((step, index) => {
      const stepStart = accumulatedDistance / totalDistance;
      accumulatedDistance += step.distance;
      const stepEnd = accumulatedDistance / totalDistance;
      
      // Find hotspots that fall within this step's portion of the route
      const stepHotspots = affectedHotspots.filter((_, hIndex) => {
        const hotspotPosition = (hIndex + 0.5) / affectedHotspots.length;
        return hotspotPosition >= stepStart && hotspotPosition < stepEnd;
      });
      
      return {
        step,
        index,
        hotspots: stepHotspots,
        estimatedDelay: stepHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0),
      };
    });
  }, [route, affectedHotspots]);

  const totalDelay = affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0);

  if (!route) return null;

  const getCongestionBadge = (level: 'low' | 'medium' | 'high') => {
    const styles = {
      low: 'bg-traffic-low/20 text-traffic-low border-traffic-low/30',
      medium: 'bg-traffic-medium/20 text-traffic-medium border-traffic-medium/30',
      high: 'bg-traffic-high/20 text-traffic-high border-traffic-high/30',
    };
    const labels = { low: 'Light', medium: 'Moderate', high: 'Heavy' };
    return (
      <Badge variant="outline" className={styles[level]}>
        {labels[level]} Traffic
      </Badge>
    );
  };

  const handleJumpToStep = (stepIndex: number) => {
    if (!onJumpToStep || !route.polyline) return;
    
    // Calculate approximate location along polyline for this step
    const totalSteps = route.steps.length;
    const polylineIndex = Math.floor((stepIndex / totalSteps) * (route.polyline.length - 1));
    const location = route.polyline[polylineIndex];
    
    if (location) {
      onJumpToStep(stepIndex, location);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-0 flex flex-col">
        <SheetHeader className="p-6 pb-4 border-b border-border bg-gradient-to-b from-primary/5 to-transparent">
          <SheetTitle className="flex items-center gap-2">
            <Route className="w-5 h-5 text-primary" />
            Route Details
          </SheetTitle>
          <SheetDescription>
            Step-by-step directions with traffic information
          </SheetDescription>
        </SheetHeader>

        {/* Summary Stats */}
        <div className="p-4 border-b border-border bg-card">
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="text-center p-3 bg-secondary/50 rounded-lg">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Clock className="w-4 h-4 text-muted-foreground" />
              </div>
              <p className="text-xl font-bold">
                {formatDurationMinutes(route.duration + route.trafficDelay)}
              </p>
              <p className="text-[10px] text-muted-foreground">Total Time</p>
            </div>
            <div className="text-center p-3 bg-secondary/50 rounded-lg">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Navigation2 className="w-4 h-4 text-muted-foreground" />
              </div>
              <p className="text-xl font-bold">{formatDistanceKm(route.distance)}</p>
              <p className="text-[10px] text-muted-foreground">Distance</p>
            </div>
            <div className="text-center p-3 bg-secondary/50 rounded-lg">
              <div className="flex items-center justify-center gap-1 mb-1">
                <AlertTriangle className="w-4 h-4 text-muted-foreground" />
              </div>
              <p className="text-xl font-bold">{affectedHotspots.length}</p>
              <p className="text-[10px] text-muted-foreground">Hotspots</p>
            </div>
          </div>

          {/* Traffic Delay Summary */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-traffic-high/10 border border-traffic-high/20">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-traffic-high" />
              <span className="text-sm font-medium">Traffic Delay</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-traffic-high">
                +{route.trafficDelay > 0 ? route.trafficDelay : totalDelay} mins
              </span>
              {getCongestionBadge(route.congestionLevel)}
            </div>
          </div>
        </div>

        {/* Affected Hotspots */}
        {affectedHotspots.length > 0 && (
          <div className="p-4 border-b border-border">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
              <AlertTriangle className="w-3 h-3" />
              Traffic Hotspots on Route
            </h4>
            <div className="flex flex-wrap gap-2">
              {affectedHotspots.map((hotspot) => {
                const congestion = getCurrentCongestionLevel(hotspot);
                const delay = getDelayEstimate(hotspot);
                const colorClass = 
                  congestion === 'high' ? 'bg-traffic-high/20 text-traffic-high border-traffic-high/30' :
                  congestion === 'medium' ? 'bg-traffic-medium/20 text-traffic-medium border-traffic-medium/30' :
                  'bg-traffic-low/20 text-traffic-low border-traffic-low/30';

                return (
                  <Badge
                    key={hotspot.id}
                    variant="outline"
                    className={`${colorClass} flex items-center gap-1`}
                  >
                    <MapPin className="w-3 h-3" />
                    {hotspot.name}
                    <span className="ml-1 opacity-75">+{delay}m</span>
                  </Badge>
                );
              })}
            </div>
          </div>
        )}

        {/* Step-by-Step Instructions */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-3 border-b border-border">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <Route className="w-4 h-4 text-primary" />
              Turn-by-Turn Directions ({route.steps.length} steps)
            </h4>
          </div>

          <ScrollArea className="flex-1">
            <div className="p-4 space-y-2">
              {stepsWithHotspots.map(({ step, index, hotspots, estimatedDelay }) => {
                const IconComponent = directionIcons[step.direction] || ArrowUp;
                const hasHotspots = hotspots.length > 0;

                return (
                  <div
                    key={step.id}
                    className={`group relative rounded-xl p-4 transition-all border ${
                      hasHotspots
                        ? 'bg-traffic-medium/5 border-traffic-medium/30 hover:bg-traffic-medium/10'
                        : 'bg-secondary/30 border-transparent hover:bg-secondary/50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Step Number & Icon */}
                      <div className="flex flex-col items-center gap-1">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          step.direction === 'arrive' 
                            ? 'bg-traffic-low text-white' 
                            : 'bg-primary/10'
                        }`}>
                          <IconComponent className={`w-5 h-5 ${
                            step.direction === 'arrive' ? 'text-white' : 'text-primary'
                          }`} />
                        </div>
                        <span className="text-[10px] text-muted-foreground font-medium">
                          Step {index + 1}
                        </span>
                      </div>

                      {/* Instruction Details */}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm">{step.instruction}</p>
                        
                        {step.streetName && (
                          <p className="text-xs text-muted-foreground mt-1 truncate">
                            on {step.streetName}
                          </p>
                        )}

                        <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                          <span>{formatDistanceMeters(step.distance)}</span>
                          <span>•</span>
                          <span>{formatDurationMinutes(Math.ceil(step.duration / 60))}</span>
                          
                          {step.speedLimit && (
                            <>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <span className="w-4 h-4 rounded border border-current flex items-center justify-center text-[8px] font-bold">
                                  {step.speedLimit}
                                </span>
                                km/h
                              </span>
                            </>
                          )}
                        </div>

                        {/* Hotspots on this step */}
                        {hasHotspots && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {hotspots.map((h) => (
                              <Badge
                                key={h.id}
                                variant="outline"
                                className="text-[10px] bg-traffic-medium/20 text-traffic-medium border-traffic-medium/30"
                              >
                                <AlertTriangle className="w-2.5 h-2.5 mr-1" />
                                {h.name} +{getDelayEstimate(h)}m
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Jump to Step Button */}
                      {onJumpToStep && route.polyline && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => handleJumpToStep(index)}
                          title="Jump to this step on map"
                        >
                          <MapPin className="w-4 h-4" />
                        </Button>
                      )}
                    </div>

                    {/* Connector line to next step */}
                    {index < route.steps.length - 1 && (
                      <div className="absolute left-[30px] top-[72px] w-0.5 h-4 bg-border -mb-2" />
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-muted/30">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Tap a step to view on map</span>
            <span>ETA: {route.eta.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default RouteDetailsDrawer;
