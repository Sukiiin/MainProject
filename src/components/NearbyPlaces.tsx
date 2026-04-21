import { useState } from 'react';
import {
  Fuel,
  UtensilsCrossed,
  Hospital,
  Landmark,
  ParkingCircle,
  ChevronRight,
  Loader2,
  MapPinOff,
} from 'lucide-react';
import { NearbyPlace } from '@/types/navigation';
import { BANGALORE_CENTER } from '@/data/bangaloreTraffic';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';

interface NearbyPlacesProps {
  userLocation: [number, number] | null;
  onSelectPlace: (location: [number, number], name: string) => void;
}

const placeTypes = [
  { type: 'fuel', icon: Fuel, label: 'Fuel', color: 'text-amber-400 bg-amber-500/20' },
  { type: 'restaurant', icon: UtensilsCrossed, label: 'Food', color: 'text-orange-400 bg-orange-500/20' },
  { type: 'hospital', icon: Hospital, label: 'Hospital', color: 'text-red-400 bg-red-500/20' },
  { type: 'atm', icon: Landmark, label: 'ATM', color: 'text-green-400 bg-green-500/20' },
  { type: 'parking', icon: ParkingCircle, label: 'Parking', color: 'text-blue-400 bg-blue-500/20' },
] as const;

interface RealPlace {
  id: string;
  name: string;
  type: string;
  location: [number, number];
  distance: number | null;
  address: string | null;
}

const NearbyPlaces = ({ userLocation, onSelectPlace }: NearbyPlacesProps) => {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNearbyPlaces = async (type: string, location: [number, number]) => {
    setLoading(true);
    setError(null);
    
    try {
      const { data, error: fnError } = await supabase.functions.invoke('nearby-places', {
        body: {
          lat: location[0],
          lon: location[1],
          type,
          limit: 5,
          radius: 3000, // 3km radius
        },
      });

      if (fnError) throw fnError;

      if (data?.places) {
        const transformedPlaces: NearbyPlace[] = data.places.map((p: RealPlace) => ({
          id: p.id,
          name: p.name,
          type: type as NearbyPlace['type'],
          location: p.location,
          distance: p.distance ?? 0,
        }));
        setPlaces(transformedPlaces);
      } else {
        setPlaces([]);
      }
    } catch (err: any) {
      console.error('Error fetching nearby places:', err);
      setError('Could not fetch nearby places');
      setPlaces([]);
    } finally {
      setLoading(false);
    }
  };

  const handleTypeSelect = (type: string) => {
    if (selectedType === type) {
      setSelectedType(null);
      setPlaces([]);
      setError(null);
    } else {
      setSelectedType(type);
      const loc = userLocation || BANGALORE_CENTER;
      fetchNearbyPlaces(type, loc);
    }
  };

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        Nearby Places
      </h4>

      {/* Type selector */}
      <div className="flex gap-2">
        {placeTypes.map(({ type, icon: Icon, label, color }) => (
          <button
            key={type}
            onClick={() => handleTypeSelect(type)}
            className={cn(
              'flex flex-col items-center gap-1 p-2 rounded-lg transition-all duration-200',
              selectedType === type
                ? 'bg-primary/20 ring-1 ring-primary'
                : 'bg-secondary hover:bg-secondary/80'
            )}
          >
            <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', color)}>
              <Icon className="w-4 h-4" />
            </div>
            <span className="text-[10px]">{label}</span>
          </button>
        ))}
      </div>

      {/* Loading state */}
      {selectedType && loading && (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          <span className="ml-2 text-sm text-muted-foreground">Finding nearby places...</span>
        </div>
      )}

      {/* Error state */}
      {selectedType && error && !loading && (
        <div className="flex items-center gap-2 py-3 px-2 text-sm text-muted-foreground">
          <MapPinOff className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty state */}
      {selectedType && !loading && !error && places.length === 0 && (
        <div className="flex items-center gap-2 py-3 px-2 text-sm text-muted-foreground">
          <MapPinOff className="w-4 h-4" />
          <span>No places found nearby</span>
        </div>
      )}

      {/* Places list */}
      {selectedType && !loading && places.length > 0 && (
        <div className="space-y-1 animate-fade-in">
          {places.map((place) => {
            const typeData = placeTypes.find((t) => t.type === place.type);
            const Icon = typeData?.icon || Fuel;

            return (
              <button
                key={place.id}
                onClick={() => onSelectPlace(place.location, place.name)}
                className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-secondary transition-colors text-left group"
              >
                <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', typeData?.color)}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{place.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {place.distance !== null ? `${place.distance.toFixed(1)} km away` : 'Distance unknown'}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default NearbyPlaces;
