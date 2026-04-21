import { useState } from 'react';
import {
  Home,
  Briefcase,
  Star,
  Plus,
  MoreVertical,
  Trash2,
  Edit2,
  MapPin,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { SavedLocation, SearchHistoryItem } from '@/types/navigation';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { cn } from '@/lib/utils';

interface SavedLocationsProps {
  onSelectLocation: (location: [number, number], name: string) => void;
  currentLocation?: [number, number] | null;
}

const typeIcons: Record<string, React.ElementType> = {
  home: Home,
  work: Briefcase,
  favorite: Star,
};

const SavedLocations = ({
  onSelectLocation,
  currentLocation,
}: SavedLocationsProps) => {
  const [savedLocations, setSavedLocations] = useLocalStorage<SavedLocation[]>(
    'savedLocations',
    []
  );
  const [searchHistory, setSearchHistory] = useLocalStorage<SearchHistoryItem[]>(
    'searchHistory',
    []
  );
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingLocation, setEditingLocation] = useState<SavedLocation | null>(null);
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationType, setNewLocationType] = useState<'home' | 'work' | 'favorite'>('favorite');

  const handleAddLocation = () => {
    if (!currentLocation || !newLocationName.trim()) return;

    const newLocation: SavedLocation = {
      id: Date.now().toString(),
      name: newLocationName,
      address: '',
      location: currentLocation,
      type: newLocationType,
      icon: newLocationType,
      createdAt: new Date(),
    };

    setSavedLocations([...savedLocations, newLocation]);
    setShowAddDialog(false);
    setNewLocationName('');
  };

  const handleDeleteLocation = (id: string) => {
    setSavedLocations(savedLocations.filter((loc) => loc.id !== id));
  };

  const handleClearHistory = () => {
    setSearchHistory([]);
  };

  const formatTimeAgo = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'Just now';
  };

  return (
    <div className="space-y-4">
      {/* Saved Locations */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Saved Places
          </h4>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-xs gap-1"
            onClick={() => setShowAddDialog(true)}
            disabled={!currentLocation}
          >
            <Plus className="w-3 h-3" />
            Add
          </Button>
        </div>

        <div className="space-y-1">
          {savedLocations.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">
              No saved places yet. Set a location and click Add.
            </p>
          ) : (
            savedLocations.map((location) => {
              const Icon = typeIcons[location.type] || Star;
              return (
                <div
                  key={location.id}
                  className="flex items-center gap-2 group"
                >
                  <button
                    onClick={() =>
                      onSelectLocation(location.location, location.name)
                    }
                    className="flex-1 flex items-center gap-3 p-2 rounded-lg hover:bg-secondary transition-colors text-left"
                  >
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center',
                        location.type === 'home' && 'bg-blue-500/20 text-blue-400',
                        location.type === 'work' && 'bg-amber-500/20 text-amber-400',
                        location.type === 'favorite' && 'bg-primary/20 text-primary'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {location.name}
                      </p>
                      {location.address && (
                        <p className="text-xs text-muted-foreground truncate">
                          {location.address}
                        </p>
                      )}
                    </div>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => handleDeleteLocation(location.id)}
                        className="text-destructive"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Recent Searches */}
      {searchHistory.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Recent
            </h4>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-xs text-muted-foreground"
              onClick={handleClearHistory}
            >
              Clear
            </Button>
          </div>

          <div className="space-y-1">
            {searchHistory.slice(0, 5).map((item) => (
              <button
                key={item.id}
                onClick={() => onSelectLocation(item.location, item.name)}
                className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-secondary transition-colors text-left"
              >
                <MapPin className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{item.name}</p>
                </div>
                <span className="text-[10px] text-muted-foreground">
                  {formatTimeAgo(item.timestamp)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Add Location Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save Location</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Input
              placeholder="Location name"
              value={newLocationName}
              onChange={(e) => setNewLocationName(e.target.value)}
            />
            <div className="flex gap-2">
              {(['home', 'work', 'favorite'] as const).map((type) => {
                const Icon = typeIcons[type];
                return (
                  <button
                    key={type}
                    onClick={() => setNewLocationType(type)}
                    className={cn(
                      'flex-1 flex flex-col items-center gap-2 p-3 rounded-lg border transition-colors',
                      newLocationType === type
                        ? 'border-primary bg-primary/10'
                        : 'border-border hover:bg-secondary'
                    )}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-xs capitalize">{type}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddLocation} disabled={!newLocationName.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SavedLocations;
