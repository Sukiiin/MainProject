-- Create traffic_logs table for storing route traffic data
-- Used by the prediction pipeline: Stage 1 (Data Acquisition)
CREATE TABLE public.traffic_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  timestamp TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  distance_meters REAL,
  duration_seconds REAL,
  traffic_delay_seconds REAL,
  no_traffic_duration_seconds REAL,
  congestion_ratio REAL,
  origin_lat REAL,
  origin_lng REAL,
  destination_lat REAL,
  destination_lng REAL
);

-- Index on timestamp for chronological queries (dataset construction)
CREATE INDEX idx_traffic_logs_timestamp ON public.traffic_logs (timestamp DESC);

-- Enable Row Level Security
ALTER TABLE public.traffic_logs ENABLE ROW LEVEL SECURITY;

-- Allow the service role (edge functions) to insert
CREATE POLICY "Service role can insert traffic logs"
ON public.traffic_logs
FOR INSERT
WITH CHECK (true);

-- Allow authenticated and anon users to read (for dataset export)
CREATE POLICY "Anyone can read traffic logs"
ON public.traffic_logs
FOR SELECT
USING (true);
