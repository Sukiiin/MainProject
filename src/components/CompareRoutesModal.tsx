import { Clock, MapPin, Route, TrendingDown, TrendingUp, Minus, AlertTriangle, CheckCircle, Info } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AlternateRoute } from '@/data/trafficHistory';
import { formatDurationMinutes } from '@/lib/routing';
import { ScrollArea } from '@/components/ui/scroll-area';

interface CompareRoutesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routes: AlternateRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

const CompareRoutesModal = ({
  open,
  onOpenChange,
  routes,
  selectedRouteId,
  onSelectRoute,
}: CompareRoutesModalProps) => {
  if (routes.length === 0) return null;

  const fastestRoute = routes.reduce((min, r) => 
    (r.baseTime + r.currentDelay) < (min.baseTime + min.currentDelay) ? r : min
  , routes[0]);

  const getCongestionBadge = (level: 'low' | 'medium' | 'high') => {
    const styles = {
      low: 'bg-traffic-low/20 text-traffic-low border-traffic-low/30',
      medium: 'bg-traffic-medium/20 text-traffic-medium border-traffic-medium/30',
      high: 'bg-traffic-high/20 text-traffic-high border-traffic-high/30',
    };
    const labels = { low: 'Light Traffic', medium: 'Moderate Traffic', high: 'Heavy Traffic' };
    return (
      <span className={`px-2 py-0.5 text-xs font-medium rounded-full border ${styles[level]}`}>
        {labels[level]}
      </span>
    );
  };

  const getRouteSummary = (route: AlternateRoute): { text: string; icon: React.ReactNode; type: 'positive' | 'negative' | 'neutral' } => {
    const totalTime = route.baseTime + route.currentDelay;
    const fastestTime = fastestRoute.baseTime + fastestRoute.currentDelay;
    const timeDiff = totalTime - fastestTime;

    if (route.id === fastestRoute.id) {
      if (route.congestionLevel === 'low') {
        return {
          text: 'Fastest route with clear roads ahead',
          icon: <CheckCircle className="w-4 h-4 text-traffic-low" />,
          type: 'positive',
        };
      }
      return {
        text: `Fastest despite ${route.hotspots.length > 0 ? 'passing through busy areas' : 'current conditions'}`,
        icon: <CheckCircle className="w-4 h-4 text-traffic-low" />,
        type: 'positive',
      };
    }

    const reasons: string[] = [];
    
    if (route.currentDelay > fastestRoute.currentDelay) {
      reasons.push(`+${route.currentDelay - fastestRoute.currentDelay} min delay from traffic`);
    }
    
    if (route.distance > fastestRoute.distance) {
      reasons.push(`${(route.distance - fastestRoute.distance).toFixed(1)} km longer`);
    }

    if (route.hotspots.length > fastestRoute.hotspots.length) {
      reasons.push(`passes ${route.hotspots.length} congestion points`);
    }

    if (reasons.length === 0) {
      if (route.baseTime > fastestRoute.baseTime) {
        reasons.push('base travel time is longer');
      }
    }

    return {
      text: `${timeDiff} min slower: ${reasons.join(', ')}`,
      icon: route.congestionLevel === 'high' 
        ? <AlertTriangle className="w-4 h-4 text-traffic-high" />
        : <Info className="w-4 h-4 text-muted-foreground" />,
      type: route.congestionLevel === 'high' ? 'negative' : 'neutral',
    };
  };

  const handleSelectRoute = (routeId: string) => {
    onSelectRoute(routeId);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] p-0">
        <DialogHeader className="p-6 pb-4 border-b border-border">
          <DialogTitle className="flex items-center gap-2">
            <Route className="w-5 h-5 text-primary" />
            Compare Routes
          </DialogTitle>
          <DialogDescription>
            Detailed comparison of all available routes with traffic hotspots and delays
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh]">
          <div className="p-6 pt-4 space-y-4">
            {routes.map((route, index) => {
              const isSelected = route.id === selectedRouteId;
              const isFastest = route.id === fastestRoute.id;
              const totalTime = route.baseTime + route.currentDelay;
              const summary = getRouteSummary(route);

              return (
                <button
                  key={route.id}
                  onClick={() => handleSelectRoute(route.id)}
                  className={`w-full text-left rounded-xl p-4 transition-all border ${
                    isSelected
                      ? 'bg-primary/10 border-primary/50 ring-2 ring-primary/20'
                      : 'bg-secondary/30 border-border hover:bg-secondary/50 hover:border-primary/30'
                  }`}
                >
                  {/* Header Row */}
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{route.name}</span>
                        {isFastest && (
                          <span className="px-2 py-0.5 bg-traffic-low/20 text-traffic-low text-xs font-medium rounded-full flex items-center gap-1">
                            <TrendingDown className="w-3 h-3" />
                            Fastest
                          </span>
                        )}
                        {route.recommended && !isFastest && (
                          <span className="px-2 py-0.5 bg-primary/20 text-primary text-xs font-medium rounded-full">
                            Recommended
                          </span>
                        )}
                        {isSelected && (
                          <span className="px-2 py-0.5 bg-primary text-primary-foreground text-xs font-medium rounded-full">
                            Selected
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-sm text-muted-foreground">
                        <span>{route.distance.toFixed(1)} km</span>
                        <span>•</span>
                        {getCongestionBadge(route.congestionLevel)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-muted-foreground" />
                        <span className="text-xl font-bold">{formatDurationMinutes(totalTime)}</span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {route.baseTime} min + {route.currentDelay} min delay
                      </div>
                    </div>
                  </div>

                  {/* Summary Row */}
                  <div className={`flex items-start gap-2 p-2 rounded-lg mb-3 ${
                    summary.type === 'positive' ? 'bg-traffic-low/10' :
                    summary.type === 'negative' ? 'bg-traffic-high/10' :
                    'bg-muted/50'
                  }`}>
                    {summary.icon}
                    <span className="text-sm">{summary.text}</span>
                  </div>

                  {/* Hotspots Section */}
                  {route.hotspots.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        <MapPin className="w-3 h-3" />
                        Traffic Hotspots ({route.hotspots.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {route.hotspots.map((hotspot, hIndex) => (
                          <span
                            key={hIndex}
                            className="px-2 py-1 bg-muted text-muted-foreground text-xs rounded-md flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3 h-3 text-traffic-medium" />
                            {hotspot}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {route.hotspots.length === 0 && (
                    <div className="flex items-center gap-1.5 text-xs text-traffic-low">
                      <CheckCircle className="w-3 h-3" />
                      No major congestion points on this route
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-muted/30">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Click a route to select it</span>
            <span>Data based on current traffic conditions</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CompareRoutesModal;
