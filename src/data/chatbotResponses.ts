import { TrafficHotspot, HOURLY_PATTERNS, getCurrentCongestionLevel, getDelayEstimate } from './bangaloreTraffic';
import { parseNavigationCommand, findLocationByName, KNOWN_LOCATIONS } from '@/components/LocationInput';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export interface RouteContext {
  source: string;
  destination: string;
  affectedHotspots: TrafficHotspot[];
  totalDistance: number;
  estimatedTime: number;
  travelMode?: string;
  selectedRouteId?: string;
  selectedRouteName?: string;
  trafficDelay?: number;
  alternateRouteCount?: number;
}

export interface ChatAction {
  type: 'set_source' | 'set_destination' | 'navigate' | 'none';
  sourceLocation?: [number, number];
  sourceName?: string;
  destinationLocation?: [number, number];
  destinationName?: string;
}

const GREETING_PATTERNS = [
  /^(hi|hello|hey|good\s*(morning|afternoon|evening))/i,
];

const CONGESTION_PATTERNS = [
  /why\s*(is\s*there\s*)?(congestion|traffic|jam|stuck|slow)/i,
  /what('s|\s*is)\s*(causing|the\s*reason)/i,
  /reason\s*(for|behind)\s*(the\s*)?(traffic|congestion|delay)/i,
];

const NORMAL_TRAFFIC_PATTERNS = [
  /(is\s*this|this)\s*(normal|usual|typical)/i,
  /normal\s*(for\s*this\s*time|traffic)/i,
  /always\s*(this\s*)?busy/i,
  /expect(ed)?\s*(traffic|congestion)/i,
];

const DELAY_DURATION_PATTERNS = [
  /how\s*long\s*(will|would|might)\s*(the\s*)?(delay|traffic|congestion|it)/i,
  /(delay|traffic|congestion)\s*(last|continue|persist)/i,
  /when\s*will\s*(traffic|it)\s*(clear|improve|reduce)/i,
];

const WAIT_OR_ALTERNATE_PATTERNS = [
  /should\s*i\s*(wait|leave\s*now|go\s*now)/i,
  /(wait\s*or|or\s*wait|alternate|alternative)\s*(route)?/i,
  /(better|best)\s*(time|option|route|way)/i,
  /what\s*should\s*i\s*do/i,
];

const ROUTE_INFO_PATTERNS = [
  /tell\s*me\s*(about|more)/i,
  /(route|journey|trip)\s*(info|information|details)/i,
  /what\s*(is|are)\s*(the\s*)?(hotspot|busy\s*area|problem\s*area)/i,
];

const SPECIFIC_AREA_PATTERNS = [
  /(silk\s*board|silkboard)/i,
  /(outer\s*ring|orr)/i,
  /(mg\s*road)/i,
  /(hebbal)/i,
  /(electronic\s*city|e-city|ecity)/i,
  /(koramangala)/i,
  /(whitefield)/i,
  /(kr\s*puram|k\.?r\.?\s*puram)/i,
  /(indiranagar)/i,
  /(jayanagar)/i,
];

// Parse navigation intent and return action
export function parseNavigationIntent(message: string): ChatAction {
  const command = parseNavigationCommand(message);

  if (command.type === 'none') {
    return { type: 'none' };
  }

  if (command.type === 'navigate' && command.source && command.destination) {
    const sourceLoc = findLocationByName(command.source);
    const destLoc = findLocationByName(command.destination);

    return {
      type: 'navigate',
      sourceLocation: sourceLoc?.location,
      sourceName: sourceLoc?.name ?? command.source,
      destinationLocation: destLoc?.location,
      destinationName: destLoc?.name ?? command.destination,
    };
  }

  if (command.type === 'set_destination' && command.destination) {
    const destLoc = findLocationByName(command.destination);
    return {
      type: 'set_destination',
      destinationLocation: destLoc?.location,
      destinationName: destLoc?.name ?? command.destination,
    };
  }

  if (command.type === 'set_source' && command.source) {
    const sourceLoc = findLocationByName(command.source);
    return {
      type: 'set_source',
      sourceLocation: sourceLoc?.location,
      sourceName: sourceLoc?.name ?? command.source,
    };
  }

  return { type: 'none' };
}

// Generate response for navigation commands
export function generateNavigationResponse(action: ChatAction, originalMessage: string): string | null {
  if (action.type === 'none') {
    const command = parseNavigationCommand(originalMessage);
    if (command.type !== 'none') {
      const unknownLoc = command.destination || command.source;
      const knownLocNames = KNOWN_LOCATIONS.slice(0, 6).map(l => l.name).join(', ');
      return `I couldn't resolve "${unknownLoc}" yet.

**Tips:**
• Try adding a nearby landmark or pincode (e.g., "BTM 2nd Stage 560076")
• Or tap the map to drop a pin

**Quick examples:** ${knownLocNames}`;
    }
    return null;
  }

  if (action.type === 'navigate') {
    const needsLookup = !action.sourceLocation || !action.destinationLocation;
    return `🧭 **Navigating from ${action.sourceName} to ${action.destinationName}!**

${needsLookup ? 'Looking up the best matching places in Bangalore and updating your route now…' : 'Updating your route now…'}`;
  }

  if (action.type === 'set_destination') {
    const needsLookup = !action.destinationLocation;
    return `📍 **Destination set to ${action.destinationName}!**

${needsLookup ? 'Looking up the best match in Bangalore and calculating your route…' : 'Calculating your route now…'}`;
  }

  if (action.type === 'set_source') {
    const needsLookup = !action.sourceLocation;
    return `🚗 **Starting point set to ${action.sourceName}!**

${needsLookup ? 'Looking up the best match in Bangalore…' : ''}
Now set a destination by typing, tapping the map, or saying "Take me to [place]".`;
  }

  return null;
}

function getCurrentTimeContext(): string {
  const hour = new Date().getHours();
  const pattern = HOURLY_PATTERNS[hour];

  if (hour >= 8 && hour <= 10) {
    return "morning rush hour";
  } else if (hour >= 17 && hour <= 20) {
    return "evening rush hour";
  } else if (hour >= 22 || hour <= 5) {
    return "late night/early morning (low traffic period)";
  } else {
    return "off-peak hours";
  }
}

function findMatchingHotspot(message: string, hotspots: TrafficHotspot[]): TrafficHotspot | null {
  const normalizedMessage = message.toLowerCase();

  for (const hotspot of hotspots) {
    const nameVariants = hotspot.name.toLowerCase().split(' ');
    if (nameVariants.some(variant => normalizedMessage.includes(variant))) {
      return hotspot;
    }
    if (normalizedMessage.includes(hotspot.id.replace('-', ' '))) {
      return hotspot;
    }
  }

  return null;
}

export function generateResponse(
  message: string,
  routeContext: RouteContext | null
): string {
  const lowerMessage = message.toLowerCase();
  const currentHour = new Date().getHours();
  const timeContext = getCurrentTimeContext();

  // Greeting
  if (GREETING_PATTERNS.some(p => p.test(lowerMessage))) {
    const greeting = currentHour < 12 ? "Good morning" : currentHour < 17 ? "Good afternoon" : "Good evening";
    if (routeContext) {
      return `${greeting}! I see you're planning a journey from ${routeContext.source} to ${routeContext.destination}. The route passes through ${routeContext.affectedHotspots.length} known traffic hotspot(s). How can I help you with your route planning today?`;
    }
    return `${greeting}! I'm your CityFlow Assistant. Select a route on the map and I can help you understand traffic conditions, suggest the best times to travel, and provide insights about congestion along your route. How can I assist you today?`;
  }

  // No route selected
  if (!routeContext) {
    return "Please select a destination on the map first so I can analyze the traffic conditions along your specific route. Click anywhere on the map to set your destination, and I'll provide personalized traffic insights.";
  }

  // Check for specific area questions
  const mentionedHotspot = findMatchingHotspot(message, routeContext.affectedHotspots);

  // Why congestion
  if (CONGESTION_PATTERNS.some(p => p.test(lowerMessage))) {
    if (mentionedHotspot) {
      const congestion = getCurrentCongestionLevel(mentionedHotspot);
      const delay = getDelayEstimate(mentionedHotspot);
      return `**${mentionedHotspot.name}** is currently experiencing **${congestion}** congestion with an estimated delay of **${delay} minutes**.

**Key reasons:**
${mentionedHotspot.knownIssues.map(issue => `• ${issue}`).join('\n')}

${mentionedHotspot.description}`;
    }

    const highCongestionAreas = routeContext.affectedHotspots
      .filter(h => getCurrentCongestionLevel(h) === 'high');

    if (highCongestionAreas.length > 0) {
      return `Your route has **${highCongestionAreas.length} heavily congested area(s)**:

${highCongestionAreas.map(h => `**${h.name}:**\n${h.knownIssues.slice(0, 2).map(i => `• ${i}`).join('\n')}`).join('\n\n')}

It's currently ${timeContext}, which ${currentHour >= 8 && currentHour <= 10 || currentHour >= 17 && currentHour <= 20 ? 'contributes to the heavy traffic' : 'typically has lower traffic, but these areas remain busy'}.`;
    }

    return `Your route is relatively clear right now. It's ${timeContext}, and none of the major hotspots along your route are showing severe congestion.`;
  }

  // Is this normal
  if (NORMAL_TRAFFIC_PATTERNS.some(p => p.test(lowerMessage))) {
    const isPeakTime = (currentHour >= 8 && currentHour <= 10) || (currentHour >= 17 && currentHour <= 20);
    const localTimeContext = isPeakTime ? 'peak hours' : 'off-peak hours';
    const areaContext = mentionedHotspot || routeContext.affectedHotspots[0] || {
      id: 'unknown',
      name: 'this area',
      location: [0, 0] as [number, number],
      baseCongetion: 'medium',
      description: 'General traffic',
      knownIssues: [],
      peakHours: [],
      averageDelayMinutes: 0
    } as TrafficHotspot;
    const congestion = getCurrentCongestionLevel(areaContext);
    const isPeakForArea = areaContext.peakHours?.includes(currentHour) || false;

    if (isPeakForArea) {
      return `Yes, this level of congestion is **normal** for ${areaContext.name} at this time. 

📊 **Traffic Pattern Analysis:**
• Current time: ${currentHour}:00 (${localTimeContext})
• Peak hours for this area: ${areaContext.peakHours?.slice(0, 4).join(':00, ') || 'N/A'}:00
• Current congestion: ${congestion}
• Average delay: ${getDelayEstimate(areaContext)} minutes

This is typical for major IT corridors during ${isPeakTime ? 'rush hours' : 'this time period'}.`;
    }

    return `The current traffic level is ${congestion === 'high' ? '**higher than usual**' : '**typical**'} for this time of day.

${areaContext.name} usually sees peak traffic at ${areaContext.peakHours?.slice(0, 3).join(':00, ') || 'N/A'}:00. ${isPeakForArea ? 'You are currently in peak hours.' : 'You are outside the typical peak hours.'}`;
  }

  // How long will delay last
  if (DELAY_DURATION_PATTERNS.some(p => p.test(lowerMessage))) {
    const nextLowTrafficHour = HOURLY_PATTERNS.findIndex((p, i) => i > currentHour && p.congestionMultiplier < 0.5);
    const totalDelay = routeContext.affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0);

    if (currentHour >= 17 && currentHour <= 20) {
      return `⏱️ **Evening Rush Analysis:**

Current cumulative delay: **~${totalDelay} minutes** across your route.

**When will it improve?**
• Slight improvement by **${currentHour + 1}:30** (15-20% reduction)
• Noticeable improvement after **21:00** (40-50% reduction)
• Near-normal traffic by **22:00**

The evening rush typically takes 2-3 hours to fully clear.`;
    }

    if (currentHour >= 8 && currentHour <= 10) {
      return `⏱️ **Morning Rush Analysis:**

Current cumulative delay: **~${totalDelay} minutes** across your route.

**When will it improve?**
• Traffic starts easing by **10:30**
• Significantly better by **11:00**
• Normal flow by **11:30-12:00**

Morning rush typically clears faster than evening rush.`;
    }

    return `Current estimated delay is **~${totalDelay} minutes**. Since it's ${timeContext}, traffic should remain relatively stable. ${nextLowTrafficHour !== -1 ? `Conditions may change around ${nextLowTrafficHour}:00.` : ''}`;
  }

  // Should I wait or take alternate
  if (WAIT_OR_ALTERNATE_PATTERNS.some(p => p.test(lowerMessage))) {
    const totalDelay = routeContext.affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0);
    const highCongestionCount = routeContext.affectedHotspots.filter(h => getCurrentCongestionLevel(h) === 'high').length;

    if (highCongestionCount >= 2 || totalDelay > 30) {
      const betterTime = currentHour < 12 ? "after 11:00" : currentHour < 17 ? "now (before evening rush)" : "after 21:00";
      return `🚦 **Recommendation: Consider waiting or alternate route**

**Current situation:**
• ${highCongestionCount} major congestion points
• Estimated delay: ${totalDelay} minutes
• Congestion level: High

**Options:**
1. **Wait**: Traffic typically improves ${betterTime}
2. **Alternate**: Consider metro if available, or check parallel routes
3. **Leave now**: If urgent, add ${Math.round(totalDelay * 1.3)} mins buffer time

💡 **Pro tip**: For Silk Board/ORR, the elevated corridor can save 10-15 minutes during peak hours.`;
    }

    return `✅ **Recommendation: Good to go now**

Current conditions are manageable with only **${totalDelay} minutes** of expected delay. Traffic is at ${HOURLY_PATTERNS[currentHour].description.toLowerCase()}.

This is actually a good window to travel. ${currentHour < 17 && currentHour > 10 ? 'Leaving now means you avoid the evening rush.' : ''}`;
  }

  // Route info
  if (ROUTE_INFO_PATTERNS.some(p => p.test(lowerMessage))) {
    return `📍 **Route Analysis: ${routeContext.source} → ${routeContext.destination}**

**Hotspots on your route (${routeContext.affectedHotspots.length}):**
${routeContext.affectedHotspots.map(h => {
      const congestion = getCurrentCongestionLevel(h);
      const delay = getDelayEstimate(h);
      const icon = congestion === 'high' ? '🔴' : congestion === 'medium' ? '🟡' : '🟢';
      return `${icon} **${h.name}** - ${congestion} (${delay} min delay)`;
    }).join('\n')}

**Total estimated delay:** ${routeContext.affectedHotspots.reduce((sum, h) => sum + getDelayEstimate(h), 0)} minutes

Ask me about specific areas for detailed insights!`;
  }

  // Specific area mentioned
  if (mentionedHotspot) {
    const congestion = getCurrentCongestionLevel(mentionedHotspot);
    const delay = getDelayEstimate(mentionedHotspot);
    const icon = congestion === 'high' ? '🔴' : congestion === 'medium' ? '🟡' : '🟢';

    return `${icon} **${mentionedHotspot.name}**

**Current Status:** ${congestion.toUpperCase()} congestion
**Estimated Delay:** ${delay} minutes
**Peak Hours:** ${mentionedHotspot.peakHours.join(':00, ')}:00

**About this area:**
${mentionedHotspot.description}

**Known issues:**
${mentionedHotspot.knownIssues.map(i => `• ${i}`).join('\n')}`;
  }

  // Default helpful response
  return `I can help you with:
• **"Why is there congestion?"** - Understand traffic causes
• **"Is this normal for this time?"** - Historical pattern analysis  
• **"How long will the delay last?"** - Traffic forecast
• **"Should I wait or take alternate route?"** - Route recommendations
• **"Tell me about [area name]"** - Specific hotspot details

Your current route passes through **${routeContext.affectedHotspots.length}** known traffic hotspots. What would you like to know?`;
}
