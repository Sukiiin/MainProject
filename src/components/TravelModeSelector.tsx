import { Car, Footprints, Bike, Train } from 'lucide-react';
import { TravelMode } from '@/types/navigation';
import { cn } from '@/lib/utils';
import { formatDurationMinutes } from '@/lib/routing';

interface TravelModeSelectorProps {
  selectedMode: TravelMode;
  onModeChange: (mode: TravelMode) => void;
  etaByMode?: Record<TravelMode, { duration: number; distance: number }>;
}

const modes: { mode: TravelMode; icon: React.ElementType; label: string }[] = [
  { mode: 'driving', icon: Car, label: 'Drive' },
  { mode: 'walking', icon: Footprints, label: 'Walk' },
  { mode: 'cycling', icon: Bike, label: 'Cycle' },
  { mode: 'transit', icon: Train, label: 'Transit' },
];

const TravelModeSelector = ({
  selectedMode,
  onModeChange,
  etaByMode,
}: TravelModeSelectorProps) => {
  const formatDuration = (minutes: number) => formatDurationMinutes(minutes);

  return (
    <div className="flex gap-1 p-1 bg-secondary/50 rounded-xl">
      {modes.map(({ mode, icon: Icon, label }) => {
        const isSelected = selectedMode === mode;
        const eta = etaByMode?.[mode];

        return (
          <button
            key={mode}
            onClick={() => onModeChange(mode)}
            className={cn(
              'flex-1 flex flex-col items-center gap-1 py-2 px-3 rounded-lg transition-all duration-200',
              isSelected
                ? 'bg-primary text-primary-foreground shadow-lg'
                : 'hover:bg-secondary text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium">{label}</span>
            {eta && eta.duration > 0 && (
              <span className="text-[9px] opacity-80">
                {mode === 'transit' ? '~' : ''}{formatDuration(eta.duration)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default TravelModeSelector;
