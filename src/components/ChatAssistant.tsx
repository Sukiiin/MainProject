import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Send, Bot, User, Sparkles, Loader2, LogIn, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  ChatMessage,
  RouteContext,
  generateResponse,
  parseNavigationIntent,
  generateNavigationResponse,
  ChatAction,
} from '@/data/chatbotResponses';
import { getCurrentCongestionLevel, getDelayEstimate } from '@/data/bangaloreTraffic';
import { geocodeSearch } from '@/lib/geocoding';
import { useAuth } from '@/hooks/useAuth';
import { AuthModal } from './AuthModal';

interface ChatAssistantProps {
  routeContext: RouteContext | null;
  onNavigationAction?: (action: ChatAction) => void;
  onHighlightHotspot?: (hotspotName: string) => void;
}

const ChatAssistant = ({ routeContext, onNavigationAction, onHighlightHotspot }: ChatAssistantProps) => {
  const { isAuthenticated, signIn, signUp } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      role: 'assistant',
      content: `Hello! I'm your AI-powered CityFlow Assistant. I can help you with:

🧭 **Navigation Commands:**
• "Take me to MG Road"
• "Navigate from Whitefield to Electronic City"
• "Set destination as Hebbal"

📊 **Traffic Intelligence:**
• Congestion analysis
• Best time to travel recommendations
• Alternate route suggestions

🎙️ **Voice Commands:**
• Click the microphone button to speak

Select a route and ask me anything about traffic conditions!`,
      timestamp: new Date(),
    },
  ]);

  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [useAI, setUseAI] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Dynamic context-aware suggested questions
  const suggestedQuestions = useMemo(() => {
    if (routeContext && routeContext.affectedHotspots.length > 0) {
      const topHotspot = routeContext.affectedHotspots[0];
      const congestion = getCurrentCongestionLevel(topHotspot);
      const questions = [
        `Why is ${topHotspot.name} congested?`,
        'Best time to travel this route?',
      ];
      if (congestion === 'high') {
        questions.push('Should I wait or leave now?');
      } else {
        questions.push('Is this normal for now?');
      }
      if (routeContext.alternateRouteCount && routeContext.alternateRouteCount > 1) {
        questions.push('Compare alternate routes');
      }
      return questions;
    }
    return [
      'Take me to Silk Board',
      'Navigate to MG Road',
      'Why is there congestion?',
      'Best time to travel?',
    ];
  }, [routeContext]);

  const streamingIdRef = useRef<string | null>(null);
  const flushStreamRef = useRef<(() => void) | null>(null);

  /**
   * Stream text into a new assistant message using a typewriter effect.
   * Characters are revealed ~25 at a time every 30ms for a smooth,
   * professional appearance.
   */
  const streamAssistant = useCallback((fullText: string) => {
    // Clean up any previous stream in progress
    if (flushStreamRef.current) flushStreamRef.current();

    const msgId = (Date.now() + 1).toString();
    streamingIdRef.current = msgId;

    // Create message with empty content first
    const msg: ChatMessage = {
      id: msgId,
      role: 'assistant',
      content: '',
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, msg]);

    let charIndex = 0;
    const chunkSize = 25; // chars per tick

    const interval = window.setInterval(() => {
      charIndex = Math.min(charIndex + chunkSize, fullText.length);
      const partial = fullText.slice(0, charIndex);

      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: partial } : m))
      );

      if (charIndex >= fullText.length) {
        window.clearInterval(interval);
        streamingIdRef.current = null;
        flushStreamRef.current = null;
      }
    }, 30);

    // Expose a way to immediately finish the stream (cleanup)
    flushStreamRef.current = () => {
      window.clearInterval(interval);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: fullText } : m))
      );
      streamingIdRef.current = null;
      flushStreamRef.current = null;
    };
  }, []);

  const resolveNavAction = async (action: ChatAction): Promise<ChatAction> => {
    // Fill missing coordinates using backend geocoding (Bangalore-bounded).
    if (action.type === 'set_destination' && action.destinationName && !action.destinationLocation) {
      const results = await geocodeSearch(action.destinationName, { limit: 1 }).catch(() => []);
      if (results[0]) {
        return {
          ...action,
          destinationName: results[0].name,
          destinationLocation: results[0].location,
        };
      }
    }

    if (action.type === 'set_source' && action.sourceName && !action.sourceLocation) {
      const results = await geocodeSearch(action.sourceName, { limit: 1 }).catch(() => []);
      if (results[0]) {
        return {
          ...action,
          sourceName: results[0].name,
          sourceLocation: results[0].location,
        };
      }
    }

    if (action.type === 'navigate') {
      let sourceLocation = action.sourceLocation;
      let destinationLocation = action.destinationLocation;
      let sourceName = action.sourceName;
      let destinationName = action.destinationName;

      if (!sourceLocation && sourceName) {
        const r = await geocodeSearch(sourceName, { limit: 1 }).catch(() => []);
        if (r[0]) {
          sourceLocation = r[0].location;
          sourceName = r[0].name;
        }
      }

      if (!destinationLocation && destinationName) {
        const r = await geocodeSearch(destinationName, { limit: 1 }).catch(() => []);
        if (r[0]) {
          destinationLocation = r[0].location;
          destinationName = r[0].name;
        }
      }

      // If we couldn't resolve source, degrade gracefully to "set destination".
      if (!sourceLocation && destinationLocation) {
        return {
          type: 'set_destination',
          destinationLocation,
          destinationName: destinationName,
        };
      }

      return {
        ...action,
        sourceLocation,
        destinationLocation,
        sourceName,
        destinationName,
      };
    }

    return action;
  };

  const handleSend = async (messageText: string = input) => {
    if (!messageText.trim() || isTyping) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: messageText,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsTyping(true);

    // 1) Navigation commands are handled deterministically (no hallucinated routing).
    const navAction = parseNavigationIntent(messageText);
    if (navAction.type !== 'none') {
      try {
        const resolved = await resolveNavAction(navAction);
        const navResponse = generateNavigationResponse(resolved, messageText);
        if (navResponse) streamAssistant(navResponse);

        const canExecute =
          (resolved.type === 'navigate' && resolved.sourceLocation && resolved.destinationLocation) ||
          (resolved.type === 'set_destination' && resolved.destinationLocation) ||
          (resolved.type === 'set_source' && resolved.sourceLocation);

        if (canExecute && onNavigationAction) onNavigationAction(resolved);
        if (!canExecute) {
          streamAssistant(
            `I couldn't find that place in Bangalore. Try adding a landmark or pincode, or tap the map to drop a pin.`
          );
        }
      } catch (e) {
        console.error('Navigation resolve error:', e);
        toast.error('Could not look up that place right now');
        streamAssistant('I had trouble looking that up. Please try again or tap the map to drop a pin.');
      } finally {
        setIsTyping(false);
      }
      return;
    }

    // 2) Traffic Q&A uses AI (with route context), with rule-based fallback.
    if (useAI) {
      try {
        const aiContext =
          routeContext
            ? {
              source: routeContext.source,
              destination: routeContext.destination,
              affectedHotspots: routeContext.affectedHotspots.map((h) => ({
                name: h.name,
                congestionLevel: getCurrentCongestionLevel(h),
                delay: getDelayEstimate(h),
                description: h.description,
                knownIssues: h.knownIssues,
              })),
              totalDelay: routeContext.trafficDelay ?? routeContext.affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0),
              travelMode: routeContext.travelMode || 'driving',
              distance: routeContext.totalDistance || 0,
              duration: routeContext.estimatedTime || 0,
              selectedRouteName: routeContext.selectedRouteName,
              alternateRouteCount: routeContext.alternateRouteCount,
            }
            : undefined;

        const conversationHistory = messages.slice(-10).map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
        }));

        const { data, error } = await supabase.functions.invoke('traffic-chat', {
          body: {
            messages: [...conversationHistory, { role: 'user', content: messageText }],
            routeContext: aiContext,
          },
        });

        if (error) throw error;

        streamAssistant(data.message);
      } catch (error: any) {
        console.error('Failed to get AI response:', error);

        // Check if it's an auth error
        if (error?.message?.includes('401') || error?.message?.includes('Unauthorized')) {
          streamAssistant('🔐 Your session has expired. Please sign in again to use AI features.');
          setAuthModalOpen(true);
        } else {
          const fallbackResponse = generateResponse(messageText, routeContext);
          streamAssistant(fallbackResponse);
          toast.error('AI temporarily unavailable, using local responses');
        }
      } finally {
        setIsTyping(false);
      }
    } else {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const response = generateResponse(messageText, routeContext);
      streamAssistant(response);
      setIsTyping(false);
    }
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  // Track last route key to detect actual route changes (new destination or route switch)
  const lastRouteKeyRef = useRef<string>('');

  useEffect(() => {
    if (routeContext && routeContext.destination) {
      const routeKey = `${routeContext.destination}-${routeContext.selectedRouteId || ''}-${routeContext.totalDistance}`;
      if (routeKey === lastRouteKeyRef.current) return;
      lastRouteKeyRef.current = routeKey;

      const distanceText = routeContext.totalDistance > 0 ? `${routeContext.totalDistance.toFixed(1)} km` : '';
      const timeText = routeContext.estimatedTime > 0 ? `~${Math.round(routeContext.estimatedTime)} min` : '';
      const delayText = routeContext.trafficDelay && routeContext.trafficDelay > 0 ? ` (+${Math.round(routeContext.trafficDelay)} min delay)` : '';
      const routeNameText = routeContext.selectedRouteName ? ` via **${routeContext.selectedRouteName}**` : '';

      // Per-hotspot status lines with congestion indicators
      const hotspotLines = routeContext.affectedHotspots.map((h) => {
        const level = getCurrentCongestionLevel(h);
        const delay = getDelayEstimate(h);
        const icon = level === 'high' ? '🔴' : level === 'medium' ? '�' : '🟢';
        const label = level === 'high' ? 'Heavy' : level === 'medium' ? 'Moderate' : 'Free flow';
        return `${icon} **${h.name}** — ${label}${delay > 0 ? `, +${delay} min` : ''}`;
      }).join('\n');

      streamAssistant(`📍 **Route updated!** ${routeContext.source} → ${routeContext.destination}${routeNameText}
${distanceText}${timeText ? ` | ${timeText}` : ''}${delayText}

${hotspotLines || 'No known traffic hotspots on this route.'}

Ask me about any hotspot for a detailed breakdown!`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeContext?.destination, routeContext?.selectedRouteId, routeContext?.totalDistance]);

  // Known hotspot names for detection in messages
  const hotspotNames = useMemo(() => {
    if (!routeContext) return [];
    return routeContext.affectedHotspots.map((h) => h.name);
  }, [routeContext]);

  const formatMessageContent = (content: string) => {
    return content.split('\n').map((line, i) => {
      // First handle bold (**...**), then detect hotspot names within each part
      const parts = line.split(/(\*\*[^*]+\*\*)/g);
      return (
        <p key={i} className={i > 0 ? 'mt-2' : ''}>
          {parts.map((part, j) => {
            if (part.startsWith('**') && part.endsWith('**')) {
              const inner = part.slice(2, -2);
              // Check if this bold text is a hotspot name
              const matchedHotspot = hotspotNames.find(
                (name) => name.toLowerCase() === inner.toLowerCase()
              );
              if (matchedHotspot && onHighlightHotspot) {
                return (
                  <button
                    key={j}
                    className="hotspot-chip"
                    onClick={() => onHighlightHotspot(matchedHotspot)}
                    title={`Show ${matchedHotspot} on map`}
                  >
                    <MapPin className="w-3 h-3" />
                    {inner}
                  </button>
                );
              }
              return <strong key={j}>{inner}</strong>;
            }
            return part;
          })}
        </p>
      );
    });
  };

  return (
    <>
      <div className="flex flex-col h-full min-h-0 bg-card">
        {/* Header */}
        <div className="flex items-center gap-3 p-4 border-b border-border">
          <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
            <Bot className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold text-sm">AI Traffic Assistant</h2>
            <p className="text-xs text-muted-foreground">Powered by Gemini</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setUseAI(!useAI)}
              className={`px-2 py-1 rounded-full text-[10px] font-medium transition-colors ${useAI ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground'
                }`}
              type="button"
            >
              {useAI ? '✨ AI Mode' : '📋 Basic'}
            </button>
            {useAI && !isAuthenticated && (
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[10px]"
                onClick={() => setAuthModalOpen(true)}
              >
                <LogIn className="w-3 h-3 mr-1" />
                Sign in
              </Button>
            )}
            <Sparkles className="w-3 h-3 text-primary" />
          </div>
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto p-4 overscroll-contain"
          onWheel={(e) => e.stopPropagation()}
        >
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === 'user' ? 'flex-row-reverse' : ''} animate-fade-in`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${message.role === 'user' ? 'bg-primary/20' : 'bg-secondary'
                    }`}
                >
                  {message.role === 'user' ? (
                    <User className="w-4 h-4 text-primary" />
                  ) : (
                    <Bot className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
                <div
                  className={`flex-1 rounded-2xl px-4 py-3 max-w-[85%] ${message.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-tr-md'
                    : 'bg-secondary rounded-tl-md'
                    }`}
                >
                  <div className={`text-sm whitespace-pre-wrap leading-relaxed ${streamingIdRef.current === message.id ? 'streaming-cursor' : ''}`}>{formatMessageContent(message.content)}</div>
                  <p className="text-[10px] mt-2 opacity-50">
                    {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            ))}

            {isTyping && (
              <div className="flex gap-3 animate-fade-in">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
                  <Bot className="w-4 h-4 text-muted-foreground" />
                </div>
                <div className="bg-secondary rounded-2xl rounded-tl-md px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span className="text-sm text-muted-foreground">Thinking...</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Suggested Questions */}
        {messages.length < 4 && (
          <div className="px-4 pb-2">
            <p className="text-xs text-muted-foreground mb-2">Try asking:</p>
            <div className="flex flex-wrap gap-2">
              {suggestedQuestions.map((question) => (
                <button
                  key={question}
                  onClick={() => handleSend(question)}
                  disabled={isTyping}
                  className="text-xs px-3 py-1.5 rounded-full bg-secondary hover:bg-secondary/80 transition-colors disabled:opacity-50"
                  type="button"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div className="p-4 border-t border-border">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex gap-2"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about traffic or say 'Take me to...'"
              className="flex-1 bg-secondary border-0 focus-visible:ring-1 focus-visible:ring-primary"
              disabled={isTyping}
            />
            <Button type="submit" size="icon" disabled={!input.trim() || isTyping} className="bg-primary hover:bg-primary/90">
              {isTyping ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </form>
        </div>
      </div>

      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        signIn={signIn}
        signUp={signUp}
      />
    </>
  );
};

export default ChatAssistant;
