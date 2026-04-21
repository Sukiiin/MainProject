import { MapPin, Navigation, Clock, AlertTriangle, BarChart3, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TrafficHotspot, getCurrentCongestionLevel, getDelayEstimate } from '@/data/bangaloreTraffic';

interface RouteInfoPanelProps {
  source: [number, number] | null;
  destination: [number, number] | null;
  affectedHotspots: TrafficHotspot[];
  onViewHistory: (hotspot: TrafficHotspot) => void;
  /** Called when the user clicks Exit Route — should clear destination + routes */
  onExitRoute?: () => void;
}

const RouteInfoPanel = ({ source, destination, affectedHotspots, onViewHistory, onExitRoute }: RouteInfoPanelProps) => {
  if (!destination) {
    return (
      <div className="panel-floating p-4 animate-fade-in">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Navigation className="w-5 h-5" />
          <div>
            <p className="text-sm font-medium">No Route Selected</p>
            <p className="text-xs">Click on the map to set your destination</p>
          </div>
        </div>
      </div>
    );
  }

  const totalDelay = affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0);
  const highCongestionCount = affectedHotspots.filter(h => getCurrentCongestionLevel(h) === 'high').length;

  const getOverallStatus = () => {
    if (highCongestionCount >= 2) return { label: 'Heavy Traffic', color: 'text-traffic-high', bg: 'bg-traffic-high/20' };
    if (highCongestionCount === 1 || totalDelay > 15) return { label: 'Moderate Traffic', color: 'text-traffic-medium', bg: 'bg-traffic-medium/20' };
    return { label: 'Light Traffic', color: 'text-traffic-low', bg: 'bg-traffic-low/20' };
  };

  const status = getOverallStatus();

  return (
    <div className="panel-floating p-4 space-y-4 animate-fade-in">
      {/* Status Badge */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Route Overview</h3>
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${status.bg} ${status.color}`}>
          {status.label}
        </span>
      </div>

      {/* Route Points */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-primary" />
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">From</p>
            <p className="text-sm">Current Location</p>
          </div>
        </div>
        <div className="ml-1 w-px h-4 bg-border" />
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-destructive" />
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">To</p>
            <p className="text-sm">Selected Destination</p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-secondary rounded-lg p-3">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <Clock className="w-3 h-3" />
            <span className="text-xs">Est. Delay</span>
          </div>
          <p className="text-lg font-semibold">{totalDelay === 1 ? '1 min' : `${totalDelay} mins`}</p>
        </div>
        <div className="bg-secondary rounded-lg p-3">
          <div className="flex items-center gap-2 text-muted-foreground mb-1">
            <AlertTriangle className="w-3 h-3" />
            <span className="text-xs">Hotspots</span>
          </div>
          <p className="text-lg font-semibold">{affectedHotspots.length}</p>
        </div>
      </div>

      {/* Affected Areas */}
      {affectedHotspots.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Traffic Areas</h4>
          <div className="space-y-2">
            {affectedHotspots.slice(0, 4).map((hotspot) => {
              const congestion = getCurrentCongestionLevel(hotspot);
              const delay = getDelayEstimate(hotspot);
              const colorClass = congestion === 'high' ? 'bg-traffic-high' : congestion === 'medium' ? 'bg-traffic-medium' : 'bg-traffic-low';

              return (
                <div key={hotspot.id} className="flex items-center gap-3 bg-secondary/50 rounded-lg p-2 group">
                  <div className={`w-2 h-2 rounded-full ${colorClass}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{hotspot.name}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{delay}m</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => onViewHistory(hotspot)}
                  >
                    <BarChart3 className="w-3 h-3" />
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {affectedHotspots.length > 0 && (
        <p className="text-[10px] text-muted-foreground text-center">
          Hover over an area and click <BarChart3 className="w-3 h-3 inline" /> to view traffic history
        </p>
      )}

      {/* Exit Route button — only shown when a destination is active */}
      {onExitRoute && (
        <Button
          variant="destructive"
          size="sm"
          className="w-full gap-2 mt-1"
          onClick={onExitRoute}
        >
          <X className="w-3.5 h-3.5" />
          Exit Route
        </Button>
      )}
    </div>
  );
};

export default RouteInfoPanel;
