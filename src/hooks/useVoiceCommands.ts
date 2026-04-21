import { useState, useCallback, useRef, useEffect } from 'react';
import { VoiceCommandResult } from '@/types/navigation';
import { parseNavigationCommand, findLocationByName } from '@/components/LocationInput';

interface UseVoiceCommandsOptions {
  onCommand?: (result: VoiceCommandResult) => void;
  onTranscript?: (transcript: string) => void;
  onError?: (error: string) => void;
}

export function useVoiceCommands(options: UseVoiceCommandsOptions = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [isSupported, setIsSupported] = useState(false);
  const recognitionRef = useRef<any>(null);
  const optionsRef = useRef(options);

  // Keep options ref updated
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    // Check for browser support
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    setIsSupported(!!SpeechRecognition);

    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-IN'; // English (India)

      recognition.onresult = (event: any) => {
        const current = event.resultIndex;
        const result = event.results[current];
        const transcriptText = result[0].transcript;
        
        setTranscript(transcriptText);
        optionsRef.current.onTranscript?.(transcriptText);

        if (result.isFinal) {
          const commandResult = parseVoiceCommand(transcriptText, result[0].confidence);
          optionsRef.current.onCommand?.(commandResult);
          setIsListening(false);
        }
      };

      recognition.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        optionsRef.current.onError?.(event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {
          // Ignore abort errors
        }
      }
    };
  }, []);

  const startListening = useCallback(() => {
    if (recognitionRef.current && !isListening) {
      setTranscript('');
      recognitionRef.current.start();
      setIsListening(true);
    }
  }, [isListening]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current && isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
  }, [isListening]);

  return {
    isListening,
    transcript,
    isSupported,
    startListening,
    stopListening,
  };
}

function parseVoiceCommand(transcript: string, confidence: number): VoiceCommandResult {
  const lower = transcript.toLowerCase();

  // Navigation commands
  const navPatterns = [
    /(?:take me to|navigate to|go to|directions to|route to)\s+(.+)/i,
    /(?:navigate|go)\s+from\s+(.+?)\s+to\s+(.+)/i,
    /(?:set|change)\s+(?:my\s+)?(?:destination|destination to)\s+(.+)/i,
  ];

  for (const pattern of navPatterns) {
    const match = lower.match(pattern);
    if (match) {
      const command = parseNavigationCommand(transcript);
      if (command.type !== 'none') {
        return {
          transcript,
          confidence,
          action: 'navigate',
          payload: command,
        };
      }
    }
  }

  // Travel mode commands
  const modePatterns = {
    driving: /(?:switch to|use|by)\s*(?:car|drive|driving)/i,
    walking: /(?:switch to|use|by)\s*(?:walk|walking|foot)/i,
    cycling: /(?:switch to|use|by)\s*(?:bike|bicycle|cycling)/i,
    transit: /(?:switch to|use|by)\s*(?:bus|metro|transit|public\s*transport)/i,
  };

  for (const [mode, pattern] of Object.entries(modePatterns)) {
    if (pattern.test(lower)) {
      return {
        transcript,
        confidence,
        action: 'set_mode',
        payload: { mode },
      };
    }
  }

  // Search commands
  const searchPatterns = [
    /(?:find|search|show|locate)\s+(?:nearby\s+)?(.+)/i,
    /(?:where\s+is|where's)\s+(?:the\s+)?(.+)/i,
  ];

  for (const pattern of searchPatterns) {
    const match = lower.match(pattern);
    if (match) {
      return {
        transcript,
        confidence,
        action: 'search',
        payload: { query: match[1] },
      };
    }
  }

  return {
    transcript,
    confidence,
    action: 'none',
  };
}

// Text-to-speech for navigation instructions
export function speakInstruction(text: string) {
  if ('speechSynthesis' in window) {
    // Cancel any ongoing speech
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    window.speechSynthesis.speak(utterance);
  }
}

// Extend Window interface for TypeScript
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}
