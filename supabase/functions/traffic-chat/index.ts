import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}

interface ChatRequest {
  messages: Message[];
  routeContext?: {
    source: string;
    destination: string;
    affectedHotspots: Array<{
      name: string;
      congestionLevel: string;
      delay: number;
      description: string;
      knownIssues: string[];
    }>;
    totalDelay: number;
    travelMode: string;
    distance: number;
    duration: number;
  };
}

// Input validation constants
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CONTENT_LENGTH = 2000;
const MAX_HOTSPOTS = 50;
const MAX_STRING_LENGTH = 200;

function validateMessages(messages: unknown): { valid: boolean; error?: string } {
  if (!Array.isArray(messages)) {
    return { valid: false, error: "Messages must be an array" };
  }
  
  if (messages.length === 0 || messages.length > MAX_MESSAGES) {
    return { valid: false, error: `Messages array must contain 1-${MAX_MESSAGES} messages` };
  }

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg || typeof msg !== 'object') {
      return { valid: false, error: `Invalid message at index ${i}` };
    }

    if (typeof msg.content !== 'string') {
      return { valid: false, error: `Message content must be a string at index ${i}` };
    }

    if (msg.content.length > MAX_MESSAGE_CONTENT_LENGTH) {
      return { valid: false, error: `Message content exceeds ${MAX_MESSAGE_CONTENT_LENGTH} characters at index ${i}` };
    }

    if (!['user', 'assistant', 'system'].includes(msg.role)) {
      return { valid: false, error: `Invalid message role at index ${i}` };
    }
  }

  return { valid: true };
}

function validateRouteContext(routeContext: unknown): { valid: boolean; error?: string } {
  if (routeContext === undefined || routeContext === null) {
    return { valid: true };
  }

  if (typeof routeContext !== 'object') {
    return { valid: false, error: "Route context must be an object" };
  }

  const rc = routeContext as Record<string, unknown>;

  if (typeof rc.source !== 'string' || rc.source.length > MAX_STRING_LENGTH) {
    return { valid: false, error: "Invalid source in route context" };
  }

  if (typeof rc.destination !== 'string' || rc.destination.length > MAX_STRING_LENGTH) {
    return { valid: false, error: "Invalid destination in route context" };
  }

  if (!Array.isArray(rc.affectedHotspots) || rc.affectedHotspots.length > MAX_HOTSPOTS) {
    return { valid: false, error: `Affected hotspots must be an array with max ${MAX_HOTSPOTS} items` };
  }

  if (typeof rc.totalDelay !== 'number' || !Number.isFinite(rc.totalDelay)) {
    return { valid: false, error: "Invalid totalDelay in route context" };
  }

  if (typeof rc.travelMode !== 'string' || rc.travelMode.length > 50) {
    return { valid: false, error: "Invalid travelMode in route context" };
  }

  if (typeof rc.distance !== 'number' || !Number.isFinite(rc.distance)) {
    return { valid: false, error: "Invalid distance in route context" };
  }

  if (typeof rc.duration !== 'number' || !Number.isFinite(rc.duration)) {
    return { valid: false, error: "Invalid duration in route context" };
  }

  return { valid: true };
}

async function verifyAuth(req: Request): Promise<{ userId: string | null; error?: string }> {
  const authHeader = req.headers.get("Authorization");

  if (!authHeader?.startsWith("Bearer ")) {
    return { userId: null, error: "Missing or invalid authorization header" };
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );

  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    console.error("Auth verification failed:", error?.message || "no user");
    return { userId: null, error: "Invalid or expired token" };
  }

  return { userId: user.id };
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Verify authentication (optional — log user but don't block)
    const auth = await verifyAuth(req).catch(() => ({ userId: null }));
    if (auth.userId) {
      console.log("Authenticated user:", auth.userId);
    } else {
      console.log("Unauthenticated request — proceeding anyway");
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid JSON request body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const requestBody = body as Record<string, unknown>;

    // Validate messages
    const messagesValidation = validateMessages(requestBody.messages);
    if (!messagesValidation.valid) {
      return new Response(
        JSON.stringify({ error: messagesValidation.error }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate route context
    const routeContextValidation = validateRouteContext(requestBody.routeContext);
    if (!routeContextValidation.valid) {
      return new Response(
        JSON.stringify({ error: routeContextValidation.error }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const messages = requestBody.messages as Message[];
    const routeContext = requestBody.routeContext as ChatRequest['routeContext'];
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");

    if (!GEMINI_API_KEY) {
      console.error("GEMINI_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "Service configuration error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Processing chat request for user:", auth.userId, "with", messages.length, "messages");
    console.log("Route context:", routeContext ? "present" : "not present");

    // Build system prompt with route context
    let systemPrompt = `You are an intelligent Bangalore Traffic Assistant. You help users navigate the city, understand traffic conditions, and make smart routing decisions.

Your capabilities:
1. **Navigation**: Help users set routes, understand directions, and navigate Bangalore
2. **Traffic Analysis**: Explain why congestion occurs, whether it's normal, and how long it might last
3. **Route Recommendations**: Suggest the best times to travel and alternate routes when needed
4. **Local Knowledge**: Provide insights about Bangalore's traffic hotspots like Silk Board, Outer Ring Road, MG Road, Hebbal, Electronic City, Whitefield, Koramangala, KR Puram, Indiranagar, and Jayanagar

Current time: ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}
Current date: ${new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}

Important traffic patterns in Bangalore:
- Morning rush: 8:00 AM - 10:30 AM (peak at 9:00 AM)
- Evening rush: 5:00 PM - 8:30 PM (peak at 6:00 PM)
- Lunch lull: 12:00 PM - 2:00 PM
- Late night: 10:00 PM - 6:00 AM (minimal traffic)

Major congestion areas:
- Silk Board Junction: Notorious bottleneck connecting Hosur Road with ORR
- Outer Ring Road (ORR): IT corridor, extremely congested during office hours
- KR Puram: Railway junction with Whitefield traffic convergence
- Hebbal Flyover: Airport road interchange with multiple merging points
- Whitefield: Single-road bottleneck to major IT parks`;

    // Add route context if available
    if (routeContext) {
      const routeName = (routeContext as any).selectedRouteName ? ` (${(routeContext as any).selectedRouteName})` : '';
      const altCount = (routeContext as any).alternateRouteCount || 0;
      systemPrompt += `

**Current Route Information${routeName}:**
- From: ${routeContext.source}
- To: ${routeContext.destination}
- Travel mode: ${routeContext.travelMode}
- Distance: ${routeContext.distance.toFixed(1)} km
- Estimated total time: ${routeContext.duration} minutes
- Total traffic delay: ${routeContext.totalDelay} minutes
${altCount > 1 ? `- Alternative routes available: ${altCount}` : ''}

**Affected Traffic Hotspots (${routeContext.affectedHotspots.length}):**
${routeContext.affectedHotspots.map(h => `
• ${h.name}:
  - Congestion: ${h.congestionLevel}
  - Estimated delay: ${h.delay} minutes
  - ${h.description}
  - Issues: ${h.knownIssues.join(', ')}
`).join('')}

Use this route information to provide personalized, context-aware responses about the user's specific journey. When discussing distance, time, and delays, use the exact values provided above.`;
    }

    systemPrompt += `

Response guidelines:
- Be concise but informative
- Use emojis sparingly to highlight key points (🚗, 🚦, ⏱️, 📍, ✅, ⚠️)
- When discussing times, use 12-hour format with AM/PM
- Provide actionable advice
- If asked about navigation, confirm the action and explain what was done
- For traffic questions, always relate answers to the current time and the user's specific route`;

    console.log("Calling Google Gemini API...");

    // Convert messages to Gemini format (user/model roles, merge consecutive same-role)
    const geminiContents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
    for (const msg of messages) {
      if (msg.role === "system") continue;
      const role = msg.role === "assistant" ? "model" : "user";
      const last = geminiContents[geminiContents.length - 1];
      if (last && last.role === role) {
        last.parts[0].text += "\n" + msg.content;
      } else {
        geminiContents.push({ role, parts: [{ text: msg.content }] });
      }
    }
    // Gemini requires first message to be from user
    while (geminiContents.length > 0 && geminiContents[0].role !== "user") {
      geminiContents.shift();
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: geminiContents,
          generationConfig: {
            maxOutputTokens: 1024,
            temperature: 0.7,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini API error:", response.status, errorText);

      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }),
          {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      return new Response(
        JSON.stringify({ error: "AI service temporarily unavailable" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const assistantMessage = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!assistantMessage) {
      console.error("No response from AI:", data);
      return new Response(
        JSON.stringify({ error: "Failed to generate response" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("AI response received successfully");

    return new Response(
      JSON.stringify({ message: assistantMessage }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in traffic-chat function:", error);
    return new Response(
      JSON.stringify({ error: "Service temporarily unavailable. Please try again." }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
