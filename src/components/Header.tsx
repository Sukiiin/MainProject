import { useState, useEffect } from 'react';
import { Clock, Gauge, AlertTriangle, Timer, LogIn } from 'lucide-react';
import { TRAFFIC_HOTSPOTS, getCurrentCongestionLevel, HOURLY_PATTERNS } from '@/data/bangaloreTraffic';
import ThemeToggle from './ThemeToggle';
import { Button } from './ui/button';
import { AuthModal } from './AuthModal';
import { UserMenu } from './UserMenu';
import { useAuth } from '@/hooks/useAuth';

/** Compute minutes until the next peak congestion window (multiplier >= 0.85) */
function getMinutesToPeak(): { minutes: number; peakHour: number } | null {
  const now = new Date();
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();

  for (let offset = 1; offset <= 24; offset++) {
    const checkHour = (currentHour + offset) % 24;
    if (HOURLY_PATTERNS[checkHour].congestionMultiplier >= 0.85) {
      const minutesUntil = (offset * 60) - currentMinute;
      return { minutes: minutesUntil, peakHour: checkHour };
    }
  }
  return null;
}

/** Derive an "average network speed" from the current congestion multiplier.
 *  Baseline free-flow: 45 km/h in Bangalore. At peak (multiplier=1.0) → ~12 km/h. */
function getAverageSpeed(): number {
  const currentHour = new Date().getHours();
  const multiplier = HOURLY_PATTERNS[currentHour].congestionMultiplier;
  // Inverse relationship: higher congestion = lower speed
  const freeFlowSpeed = 45;
  const minSpeed = 12;
  return Math.round(freeFlowSpeed - (freeFlowSpeed - minSpeed) * multiplier);
}

const Header = () => {
  const [now, setNow] = useState(new Date());
  const { user, profile, loading, signIn, signUp, signOut, isAuthenticated } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Live clock tick every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const currentHour = now.getHours();
  const pattern = HOURLY_PATTERNS[currentHour];
  const activeHotspots = TRAFFIC_HOTSPOTS.filter(h => getCurrentCongestionLevel(h) === 'high').length;
  const totalHotspots = TRAFFIC_HOTSPOTS.length;
  const avgSpeed = getAverageSpeed();
  const peakInfo = getMinutesToPeak();

  // Severity color for hotspot count
  const hotspotSeverity =
    activeHotspots >= 4 ? 'text-traffic-high bg-traffic-high/15' :
      activeHotspots >= 2 ? 'text-traffic-medium bg-traffic-medium/15' :
        'text-traffic-low bg-traffic-low/15';

  // Speed indicator color
  const speedColor =
    avgSpeed <= 18 ? 'text-traffic-high bg-traffic-high/15' :
      avgSpeed <= 30 ? 'text-traffic-medium bg-traffic-medium/15' :
        'text-accent-primary bg-accent-primary/10';

  // Peak countdown color
  const peakColor = peakInfo && peakInfo.minutes <= 30
    ? 'text-traffic-high bg-traffic-high/15'
    : 'text-accent-primary bg-accent-primary/10';

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <header className="bg-card/80 backdrop-blur-md border-b border-border/40 px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          {/* Logo — compact */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-primary to-accent-primary/60 flex items-center justify-center">
              <Gauge className="w-4 h-4 text-white" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold tracking-tight leading-none">
                <span className="text-gradient">CityFlow</span> Intelligence
              </h1>
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest leading-none mt-0.5">Real-time Analysis</p>
            </div>
          </div>

          {/* Analytics Stat Cards */}
          <div className="hidden md:flex items-center gap-1.5">
            {/* Card 1: Current Time */}
            <div className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-1.5">
              <div className="w-7 h-7 rounded-md bg-accent-primary/10 flex items-center justify-center">
                <Clock className="w-3.5 h-3.5 text-accent-primary" />
              </div>
              <div>
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider leading-none">Local Time</p>
                <p className="text-sm font-bold leading-tight tabular-nums">{timeStr}</p>
              </div>
            </div>

            {/* Card 2: Avg Speed */}
            <div className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-1.5">
              <div className={`w-7 h-7 rounded-md flex items-center justify-center ${speedColor}`}>
                <Gauge className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider leading-none">Avg Speed</p>
                <p className="text-sm font-bold leading-tight tabular-nums">{avgSpeed} <span className="text-[10px] font-normal text-muted-foreground">km/h</span></p>
              </div>
            </div>

            {/* Card 3: Active Hotspots */}
            <div className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-1.5">
              <div className={`w-7 h-7 rounded-md flex items-center justify-center ${hotspotSeverity}`}>
                <AlertTriangle className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider leading-none">Hotspots</p>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-bold leading-tight tabular-nums">{activeHotspots}</p>
                  <span className="text-[10px] text-muted-foreground">/ {totalHotspots}</span>
                  {activeHotspots > 0 && (
                    <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${activeHotspots >= 4 ? 'bg-traffic-high' : activeHotspots >= 2 ? 'bg-traffic-medium' : 'bg-traffic-low'
                      }`} />
                  )}
                </div>
              </div>
            </div>

            {/* Card 4: Peak Countdown */}
            <div className="flex items-center gap-2 rounded-lg bg-secondary/60 px-3 py-1.5">
              <div className={`w-7 h-7 rounded-md flex items-center justify-center ${peakColor}`}>
                <Timer className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider leading-none">Next Peak</p>
                {peakInfo ? (
                  <p className="text-sm font-bold leading-tight tabular-nums">
                    {peakInfo.minutes >= 60
                      ? `${Math.floor(peakInfo.minutes / 60)}h ${peakInfo.minutes % 60}m`
                      : `${peakInfo.minutes}m`
                    }
                  </p>
                ) : (
                  <p className="text-sm font-bold leading-tight text-traffic-low">Clear</p>
                )}
              </div>
            </div>

            {/* Network Congestion Level Badge */}
            <div className={`ml-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${pattern.congestionMultiplier >= 0.85
              ? 'bg-traffic-high/15 text-traffic-high'
              : pattern.congestionMultiplier >= 0.5
                ? 'bg-traffic-medium/15 text-traffic-medium'
                : 'bg-traffic-low/15 text-traffic-low'
              }`}>
              {pattern.congestionMultiplier >= 0.85 ? '● Peak' : pattern.congestionMultiplier >= 0.5 ? '● Busy' : '● Clear'}
            </div>
          </div>

          {/* Right side: Theme + Auth */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Mobile compact stats */}
            <div className="md:hidden flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full animate-pulse ${activeHotspots >= 4 ? 'bg-traffic-high' : activeHotspots >= 2 ? 'bg-traffic-medium' : 'bg-traffic-low'
                }`} />
              <span className="text-[10px] text-muted-foreground tabular-nums">{avgSpeed} km/h</span>
              <span className="text-[10px] text-muted-foreground">•</span>
              <span className="text-[10px] text-muted-foreground tabular-nums">{activeHotspots} busy</span>
            </div>

            <ThemeToggle />

            {loading ? (
              <div className="w-8 h-8 rounded-full bg-muted animate-pulse" />
            ) : isAuthenticated ? (
              <UserMenu profile={profile} email={user?.email} onSignOut={signOut} />
            ) : (
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setAuthModalOpen(true)}>
                <LogIn className="w-3.5 h-3.5 mr-1.5" />
                Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        signIn={signIn}
        signUp={signUp}
      />
    </>
  );
};

export default Header;
