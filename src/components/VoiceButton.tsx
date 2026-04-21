import { Mic, MicOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface VoiceButtonProps {
  isListening: boolean;
  isSupported: boolean;
  onStart: () => void;
  onStop: () => void;
  transcript?: string;
  className?: string;
  size?: 'sm' | 'default' | 'lg';
}

const VoiceButton = ({
  isListening,
  isSupported,
  onStart,
  onStop,
  transcript,
  className,
  size = 'default',
}: VoiceButtonProps) => {
  if (!isSupported) return null;

  return (
    <div className={cn('relative', className)}>
      <Button
        variant={isListening ? 'default' : 'outline'}
        size={size === 'lg' ? 'lg' : 'icon'}
        onClick={isListening ? onStop : onStart}
        className={cn(
          'relative transition-all duration-300',
          isListening && 'bg-destructive hover:bg-destructive/90 animate-pulse',
          size === 'lg' && 'gap-2 px-4'
        )}
      >
        {isListening ? (
          <>
            <div className="absolute inset-0 rounded-md bg-destructive/50 animate-ping" />
            <MicOff className={cn('w-4 h-4 relative z-10', size === 'lg' && 'w-5 h-5')} />
            {size === 'lg' && <span className="relative z-10">Listening...</span>}
          </>
        ) : (
          <>
            <Mic className={cn('w-4 h-4', size === 'lg' && 'w-5 h-5')} />
            {size === 'lg' && <span>Voice Command</span>}
          </>
        )}
      </Button>

      {/* Transcript overlay */}
      {isListening && transcript && (
        <div className="absolute left-0 right-0 top-full mt-2 p-2 bg-card border border-border rounded-lg shadow-lg z-50 animate-fade-in">
          <p className="text-sm text-muted-foreground">{transcript}</p>
        </div>
      )}
    </div>
  );
};

export default VoiceButton;
