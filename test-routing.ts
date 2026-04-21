import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

const SUPABASE_URL = "https://azmvaepuqtrudaxyeayd.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF6bXZhZXB1cXRydWRheHllYXlkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDQxNTI4MjIsInVzZXIiOnsiYWxnIjoiSFMyNTYiLCJ0eXAiOiJKV1QifX0.dummy_signature";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function test() {
  const origin = [12.9716, 77.5946];
  const destination = [12.9352, 77.6101];
  
  const { data, error } = await supabase.functions.invoke('tomtom-routing', {
    body: {
      origin,
      destination,
      travelMode: 'car',
      traffic: true,
      alternatives: 3,
    },
  });
  
  console.log("Data:", data);
  console.log("Error:", error);
}

test();
