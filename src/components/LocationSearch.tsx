import { useEffect, useRef, useState, useCallback } from 'react';
import { MapPin, Navigation, X, Loader2, Locate, ChevronDown } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { KNOWN_LOCATIONS, findLocationByName, KnownLocation } from './LocationInput';
import { geocodeSearch, parseCoordinateQuery, reverseGeocode, type GeocodeResult } from '@/lib/geocoding';
import { toast } from 'sonner';

interface LocationSearchProps {
  sourceLocation: [number, number] | null;
  sourceName: string;
  destinationLocation: [number, number] | null;
  destinationName: string;
  onSourceChange: (location: [number, number], name: string) => void;
  onDestinationChange: (location: [number, number], name: string) => void;
  onClearSource: () => void;
  onClearDestination: () => void;
}

type Suggestion = {
  id: string;
  label: string;
  sublabel?: string;
  location: [number, number];
  source: 'local' | 'geocode';
};

function toSuggestionFromKnown(loc: KnownLocation): Suggestion {
  return {
    id: `local-${loc.id}`,
    label: loc.name,
    sublabel: 'Known place',
    location: loc.location,
    source: 'local',
  };
}

function toSuggestionFromGeocode(r: GeocodeResult): Suggestion {
  return {
    id: `geo-${r.id}`,
    label: r.name,
    sublabel: r.displayName,
    location: r.location,
    source: 'geocode',
  };
}

function mergeSuggestions(local: Suggestion[], remote: Suggestion[]) {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const s of [...local, ...remote]) {
    const key = `${s.location[0].toFixed(5)},${s.location[1].toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out.slice(0, 8);
}

const LocationSearch = ({
  sourceName,
  destinationName,
  destinationLocation,
  onSourceChange,
  onDestinationChange,
  onClearSource,
  onClearDestination,
}: LocationSearchProps) => {
  const [fromInput, setFromInput] = useState(sourceName);
  const [toInput, setToInput] = useState(destinationName);

  const [showFromSuggestions, setShowFromSuggestions] = useState(false);
  const [showToSuggestions, setShowToSuggestions] = useState(false);

  const [fromSuggestions, setFromSuggestions] = useState<Suggestion[]>([]);
  const [toSuggestions, setToSuggestions] = useState<Suggestion[]>([]);

  const [fromLoading, setFromLoading] = useState(false);
  const [toLoading, setToLoading] = useState(false);

  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);

  const [isLocating, setIsLocating] = useState(false);

  // Collapsible: auto-collapse when destination is set
  const [isExpanded, setIsExpanded] = useState(true);

  // Auto-collapse when a destination is selected
  useEffect(() => {
    if (destinationLocation) {
      setIsExpanded(false);
    } else {
      setIsExpanded(true);
    }
  }, [destinationLocation]);

  // Sync inputs when props change externally
  useEffect(() => { setFromInput(sourceName); }, [sourceName]);
  useEffect(() => { setToInput(destinationName); }, [destinationName]);

  // Close suggestions on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (fromRef.current && !fromRef.current.contains(event.target as Node)) {
        setShowFromSuggestions(false);
      }
      if (toRef.current && !toRef.current.contains(event.target as Node)) {
        setShowToSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced geocoding
  const geocodeTimeout = useRef<NodeJS.Timeout>();

  const fetchSuggestions = useCallback(
    async (query: string, setLoading: (v: boolean) => void, setSuggestions: (v: Suggestion[]) => void) => {
      if (!query || query.length < 2) {
        setSuggestions([]);
        return;
      }

      // Check for coordinate queries first
      const coordResult = parseCoordinateQuery(query);
      if (coordResult) {
        setSuggestions([{
          id: 'coord-input',
          label: query,
          sublabel: `Coordinates: ${coordResult[0].toFixed(4)}, ${coordResult[1].toFixed(4)}`,
          location: coordResult,
          source: 'local',
        }]);
        return;
      }

      // Local matches
      const local = KNOWN_LOCATIONS
        .filter((loc) => loc.name.toLowerCase().includes(query.toLowerCase()))
        .map(toSuggestionFromKnown);

      setSuggestions(local);

      // Debounced geocode
      if (geocodeTimeout.current) clearTimeout(geocodeTimeout.current);
      geocodeTimeout.current = setTimeout(async () => {
        setLoading(true);
        try {
          const results = await geocodeSearch(query, { limit: 5 });
          const remote = results.map(toSuggestionFromGeocode);
          setSuggestions(mergeSuggestions(local, remote));
        } catch {
          // fall back to local only
        } finally {
          setLoading(false);
        }
      }, 300);
    },
    []
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchSuggestions(fromInput, setFromLoading, setFromSuggestions); }, [fromInput]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchSuggestions(toInput, setToLoading, setToSuggestions); }, [toInput]);

  // Auto-show suggestions on input change
  useEffect(() => {
    if (fromSuggestions.length > 0 && fromInput.length >= 2) setShowFromSuggestions(true);
  }, [fromSuggestions, fromInput]);
  useEffect(() => {
    if (toSuggestions.length > 0 && toInput.length >= 2) setShowToSuggestions(true);
  }, [toSuggestions, toInput]);

  const requestLiveLocation = (): Promise<[number, number]> =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Geolocation not supported'));
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve([pos.coords.latitude, pos.coords.longitude]),
        reject,
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

  const handleFromSelect = (s: Suggestion) => {
    setFromInput(s.label);
    onSourceChange(s.location, s.label);
    setShowFromSuggestions(false);
  };
  const handleToSelect = (s: Suggestion) => {
    setToInput(s.label);
    onDestinationChange(s.location, s.label);
    setShowToSuggestions(false);
  };

  const resolveFreeText = async (text: string): Promise<Suggestion | null> => {
    const results = await geocodeSearch(text, { limit: 1 });
    if (results.length === 0) return null;
    return toSuggestionFromGeocode(results[0]);
  };

  const handleFromKeyDown = async (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !fromInput.trim()) return;
    e.preventDefault();
    if (fromSuggestions[0]) { handleFromSelect(fromSuggestions[0]); return; }
    const resolved = await resolveFreeText(fromInput);
    if (resolved) { handleFromSelect(resolved); } else { toast.error('Location not found. Try adding a landmark or pincode.'); }
    setShowFromSuggestions(false);
  };

  const handleToKeyDown = async (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !toInput.trim()) return;
    e.preventDefault();
    if (toSuggestions[0]) { handleToSelect(toSuggestions[0]); return; }
    const resolved = await resolveFreeText(toInput);
    if (resolved) { handleToSelect(resolved); } else { toast.error('Destination not found. Try adding a landmark or pincode.'); }
    setShowToSuggestions(false);
  };

  // Collapsed summary
  const hasDest = !!destinationLocation;
  const collapsedSummary = hasDest ? `${sourceName || 'Current Location'} → ${destinationName}` : null;

  return (
    <div className="panel-floating p-3 space-y-0">
      {/* Section header — clickable to collapse/expand */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between py-0.5 group"
      >
        <h3 className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Plan Your Route</h3>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
      </button>

      {/* Collapsed state: show route summary */}
      {!isExpanded && collapsedSummary && (
        <p className="text-[11px] text-foreground/80 truncate mt-1 pl-0.5">{collapsedSummary}</p>
      )}

      {/* Expanded content */}
      <div
        className={`overflow-hidden transition-all duration-250 ease-in-out ${isExpanded ? 'max-h-[600px] opacity-100 mt-2' : 'max-h-0 opacity-0'}`}
      >
        <div className="space-y-1.5">
          {/* From Input */}
          <div ref={fromRef} className="relative">
            <div className="flex items-center gap-1.5">
              <button
                onClick={async () => {
                  setIsLocating(true);
                  setFromInput('Current Location');
                  try {
                    const loc = await requestLiveLocation();
                    onSourceChange(loc, 'Current Location');
                    toast.success('Live location acquired');
                  } catch {
                    toast.error('Could not get your location. Check browser permissions.');
                  } finally {
                    setIsLocating(false);
                  }
                }}
                className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0 hover:bg-primary/30 transition-colors"
                aria-label="Use my current location"
                title="Use my current location"
              >
                {isLocating ? (
                  <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
                ) : (
                  <Locate className="w-3.5 h-3.5 text-primary" />
                )}
              </button>
              <div className="flex-1 relative">
                <Input
                  value={fromInput}
                  onChange={(e) => setFromInput(e.target.value)}
                  onFocus={() => { fromSuggestions.length > 0 && setShowFromSuggestions(true); setIsExpanded(true); }}
                  onKeyDown={handleFromKeyDown}
                  placeholder="From: Tap 📍 or search..."
                  className="bg-secondary border-0 focus-visible:ring-1 focus-visible:ring-primary pr-8 text-xs h-8"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {fromLoading && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                  {fromInput && (
                    <button onClick={() => { setFromInput(''); onClearSource(); }} className="p-0.5 hover:bg-muted rounded" aria-label="Clear start location">
                      <X className="w-3 h-3 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {showFromSuggestions && (
              <div className="absolute left-9 right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
                {fromSuggestions.map((s) => (
                  <button key={s.id} onClick={() => handleFromSelect(s)} className="w-full px-3 py-1.5 text-left text-xs hover:bg-secondary flex items-start gap-2 transition-colors">
                    <MapPin className="w-3 h-3 text-muted-foreground flex-shrink-0 mt-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate">{s.label}</span>
                      {s.sublabel && <span className="block text-[10px] text-muted-foreground truncate">{s.sublabel}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Connector line */}
          <div className="flex items-center justify-center">
            <div className="w-px h-3 bg-border ml-3.5" />
          </div>

          {/* To Input */}
          <div ref={toRef} className="relative">
            <div className="flex items-center gap-1.5">
              <div className="w-7 h-7 rounded-full bg-destructive/20 flex items-center justify-center flex-shrink-0">
                <MapPin className="w-3.5 h-3.5 text-destructive" />
              </div>
              <div className="flex-1 relative">
                <Input
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  onFocus={() => { toSuggestions.length > 0 && setShowToSuggestions(true); setIsExpanded(true); }}
                  onKeyDown={handleToKeyDown}
                  placeholder="To: Search destination…"
                  className="bg-secondary border-0 focus-visible:ring-1 focus-visible:ring-primary pr-8 text-xs h-8"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {toLoading && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                  {toInput && (
                    <button onClick={() => { setToInput(''); onClearDestination(); }} className="p-0.5 hover:bg-muted rounded" aria-label="Clear destination">
                      <X className="w-3 h-3 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {showToSuggestions && (
              <div className="absolute left-9 right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
                {toSuggestions.map((s) => (
                  <button key={s.id} onClick={() => handleToSelect(s)} className="w-full px-3 py-1.5 text-left text-xs hover:bg-secondary flex items-start gap-2 transition-colors">
                    <MapPin className="w-3 h-3 text-muted-foreground flex-shrink-0 mt-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate">{s.label}</span>
                      {s.sublabel && <span className="block text-[10px] text-muted-foreground truncate">{s.sublabel}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick destinations — only show before destination is set */}
          {!hasDest && (
            <div className="pt-1">
              <div className="flex flex-wrap gap-1">
                {['MG Road', 'Silk Board', 'Electronic City', 'Whitefield', 'Hebbal', 'Koramangala'].map((name) => (
                  <button
                    key={name}
                    onClick={() => {
                      const loc = findLocationByName(name);
                      if (loc) handleToSelect(toSuggestionFromKnown(loc));
                    }}
                    className="text-[10px] px-2 py-0.5 rounded-full bg-secondary hover:bg-secondary/80 transition-colors text-muted-foreground"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LocationSearch;
