import { useState, useEffect, useRef } from 'react';
import { MapPin, Navigation, X, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { TRAFFIC_HOTSPOTS, BANGALORE_CENTER, TrafficHotspot } from '@/data/bangaloreTraffic';

// Known locations for search/autocomplete
export interface KnownLocation {
  id: string;
  name: string;
  location: [number, number];
  aliases: string[];
}

export const KNOWN_LOCATIONS: KnownLocation[] = [
  { id: 'silk-board', name: 'Silk Board Junction', location: [12.9172, 77.6227], aliases: ['silkboard', 'silk board'] },
  { id: 'outer-ring-road', name: 'Outer Ring Road (Marathahalli)', location: [12.9591, 77.6971], aliases: ['orr', 'marathahalli', 'outer ring'] },
  { id: 'mg-road', name: 'MG Road', location: [12.9758, 77.6068], aliases: ['mg road', 'mahatma gandhi road', 'brigade road'] },
  { id: 'hebbal', name: 'Hebbal', location: [13.0358, 77.5970], aliases: ['hebbal flyover', 'hebbal junction'] },
  { id: 'electronic-city', name: 'Electronic City', location: [12.8399, 77.6770], aliases: ['e-city', 'ecity', 'electronic city phase 1'] },
  { id: 'koramangala', name: 'Koramangala', location: [12.9352, 77.6245], aliases: ['koramangala 4th block', 'koramangala 5th block'] },
  { id: 'whitefield', name: 'Whitefield', location: [12.9698, 77.7499], aliases: ['itpl', 'whitefield road'] },
  { id: 'kr-puram', name: 'KR Puram', location: [13.0012, 77.6969], aliases: ['kr puram junction', 'krishnarajapuram'] },
  { id: 'jayanagar', name: 'Jayanagar', location: [12.9259, 77.5833], aliases: ['jayanagar 4th block', 'jayanagar shopping complex'] },
  { id: 'indiranagar', name: 'Indiranagar', location: [12.9784, 77.6408], aliases: ['indiranagar 100ft road', '100 feet road'] },
  { id: 'majestic', name: 'Majestic', location: [12.9767, 77.5713], aliases: ['kempegowda bus station', 'majestic bus stand'] },
  { id: 'hsr-layout', name: 'HSR Layout', location: [12.9116, 77.6389], aliases: ['hsr', 'hsr layout sector'] },
  { id: 'btm-layout', name: 'BTM Layout', location: [12.9165, 77.6101], aliases: ['btm', 'btm 2nd stage'] },
  { id: 'jp-nagar', name: 'JP Nagar', location: [12.9063, 77.5857], aliases: ['jp nagar 6th phase', 'jpnagar'] },
  { id: 'bannerghatta', name: 'Bannerghatta Road', location: [12.8882, 77.5969], aliases: ['bannerghatta', 'gottigere'] },
  { id: 'yelahanka', name: 'Yelahanka', location: [13.1004, 77.5963], aliases: ['yelahanka new town'] },
  { id: 'airport', name: 'Kempegowda International Airport', location: [13.1979, 77.7063], aliases: ['bangalore airport', 'kia', 'devanahalli airport'] },
  { id: 'current-location', name: 'Current Location', location: BANGALORE_CENTER, aliases: ['my location', 'here', 'current'] },
];

interface LocationInputProps {
  label: string;
  value: string;
  placeholder: string;
  icon: 'from' | 'to';
  onLocationSelect: (location: [number, number], name: string) => void;
  onClear: () => void;
}

const LocationInput = ({ label, value, placeholder, icon, onLocationSelect, onClear }: LocationInputProps) => {
  const [inputValue, setInputValue] = useState(value);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<KnownLocation[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (val: string) => {
    setInputValue(val);
    
    if (val.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    const lowerVal = val.toLowerCase();
    const matched = KNOWN_LOCATIONS.filter(loc => 
      loc.name.toLowerCase().includes(lowerVal) ||
      loc.aliases.some(alias => alias.includes(lowerVal))
    ).slice(0, 5);

    setSuggestions(matched);
    setShowSuggestions(matched.length > 0);
  };

  const handleSelectSuggestion = (loc: KnownLocation) => {
    setInputValue(loc.name);
    setShowSuggestions(false);
    onLocationSelect(loc.location, loc.name);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && inputValue.trim()) {
      // Try to find a matching location
      const matched = findLocationByName(inputValue);
      if (matched) {
        handleSelectSuggestion(matched);
      }
      setShowSuggestions(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center gap-2">
        <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
          icon === 'from' ? 'bg-primary/20' : 'bg-destructive/20'
        }`}>
          {icon === 'from' ? (
            <Navigation className="w-4 h-4 text-primary" />
          ) : (
            <MapPin className="w-4 h-4 text-destructive" />
          )}
        </div>
        <div className="flex-1 relative">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={() => inputValue.length >= 2 && suggestions.length > 0 && setShowSuggestions(true)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="bg-secondary border-0 focus-visible:ring-1 focus-visible:ring-primary pr-8"
          />
          {inputValue && (
            <button
              onClick={() => {
                setInputValue('');
                onClear();
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded"
            >
              <X className="w-3 h-3 text-muted-foreground" />
            </button>
          )}
        </div>
      </div>

      {/* Suggestions Dropdown */}
      {showSuggestions && (
        <div className="absolute left-10 right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
          {suggestions.map((loc) => (
            <button
              key={loc.id}
              onClick={() => handleSelectSuggestion(loc)}
              className="w-full px-3 py-2 text-left text-sm hover:bg-secondary flex items-center gap-2 transition-colors"
            >
              <MapPin className="w-3 h-3 text-muted-foreground flex-shrink-0" />
              <span>{loc.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// Helper function to find location by name
export function findLocationByName(query: string): KnownLocation | null {
  const lowerQuery = query.toLowerCase().trim();
  
  for (const loc of KNOWN_LOCATIONS) {
    if (loc.name.toLowerCase() === lowerQuery) return loc;
    if (loc.aliases.some(alias => alias === lowerQuery)) return loc;
  }

  // Partial match
  for (const loc of KNOWN_LOCATIONS) {
    if (loc.name.toLowerCase().includes(lowerQuery)) return loc;
    if (loc.aliases.some(alias => alias.includes(lowerQuery))) return loc;
  }

  return null;
}

// Parse navigation command to extract source and destination
export interface NavigationCommand {
  type: 'set_destination' | 'set_source' | 'navigate' | 'none';
  destination?: string;
  source?: string;
}

export function parseNavigationCommand(message: string): NavigationCommand {
  const lowerMessage = message.toLowerCase().trim();

  // Patterns for navigation commands
  const navigateFromToPatterns = [
    /(?:navigate|go|take me|drive|route)\s+from\s+(.+?)\s+to\s+(.+)/i,
    /from\s+(.+?)\s+to\s+(.+)/i,
  ];

  const destinationPatterns = [
    /(?:take me to|go to|navigate to|set destination (?:to|as)?|head to|drive to)\s+(.+)/i,
    /(?:destination|going to|want to go to)\s*[:=]?\s*(.+)/i,
    /(?:i want to go to|i need to reach|get me to)\s+(.+)/i,
  ];

  const sourcePatterns = [
    /(?:start from|starting from|from|set source (?:to|as)?|set my location (?:to|as)?|i am at|i'm at)\s+(.+?)(?:\s+to\s+|$)/i,
  ];

  // Check for "from X to Y" pattern
  for (const pattern of navigateFromToPatterns) {
    const match = message.match(pattern);
    if (match) {
      return {
        type: 'navigate',
        source: match[1].trim(),
        destination: match[2].trim(),
      };
    }
  }

  // Check for destination-only patterns
  for (const pattern of destinationPatterns) {
    const match = message.match(pattern);
    if (match) {
      return {
        type: 'set_destination',
        destination: match[1].trim(),
      };
    }
  }

  // Check for source-only patterns
  for (const pattern of sourcePatterns) {
    const match = message.match(pattern);
    if (match && !message.toLowerCase().includes(' to ')) {
      return {
        type: 'set_source',
        source: match[1].trim(),
      };
    }
  }

  return { type: 'none' };
}

export default LocationInput;
