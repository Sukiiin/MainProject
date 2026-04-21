import { X, TrendingUp, Clock, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Legend } from 'recharts';
import { TrafficHotspot, getCurrentCongestionLevel, getDelayEstimate } from '@/data/bangaloreTraffic';
import { getHistoricalData } from '@/data/trafficHistory';

interface TrafficHistoryModalProps {
  hotspot: TrafficHotspot;
  onClose: () => void;
}

const TrafficHistoryModal = ({ hotspot, onClose }: TrafficHistoryModalProps) => {
  const historicalData = getHistoricalData(hotspot.id);
  const currentCongestion = getCurrentCongestionLevel(hotspot);
  const currentDelay = getDelayEstimate(hotspot);

  if (!historicalData) return null;

  const congestionColor = currentCongestion === 'high' ? '#ef4444' : currentCongestion === 'medium' ? '#eab308' : '#22c55e';

  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div className="flex items-center gap-4">
            <div 
              className="w-12 h-12 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: `${congestionColor}20` }}
            >
              <TrendingUp className="w-6 h-6" style={{ color: congestionColor }} />
            </div>
            <div>
              <h2 className="text-xl font-bold">{hotspot.name}</h2>
              <p className="text-sm text-muted-foreground">Traffic History & Patterns</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Current Status */}
        <div className="p-6 border-b border-border">
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-secondary rounded-xl p-4">
              <p className="text-xs text-muted-foreground mb-1">Current Status</p>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: congestionColor }} />
                <span className="font-semibold capitalize">{currentCongestion}</span>
              </div>
            </div>
            <div className="bg-secondary rounded-xl p-4">
              <p className="text-xs text-muted-foreground mb-1">Current Delay</p>
              <p className="font-semibold">{currentDelay} min</p>
            </div>
            <div className="bg-secondary rounded-xl p-4">
              <p className="text-xs text-muted-foreground mb-1">Peak Hours</p>
              <p className="font-semibold text-sm">{hotspot.peakHours.slice(0, 3).join(':00, ')}:00</p>
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="p-6 overflow-y-auto max-h-[400px]">
          <Tabs defaultValue="hourly" className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="hourly" className="flex items-center gap-2">
                <Clock className="w-4 h-4" />
                Today's Pattern
              </TabsTrigger>
              <TabsTrigger value="weekly" className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Weekly Pattern
              </TabsTrigger>
            </TabsList>

            <TabsContent value="hourly" className="mt-0">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={historicalData.todayHourly}>
                    <defs>
                      <linearGradient id="congestionGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(222 30% 18%)" />
                    <XAxis 
                      dataKey="hour" 
                      stroke="hsl(215 20% 65%)" 
                      fontSize={10}
                      tickFormatter={(value) => value.split(':')[0]}
                    />
                    <YAxis 
                      stroke="hsl(215 20% 65%)" 
                      fontSize={10}
                      domain={[0, 100]}
                      tickFormatter={(value) => `${value}%`}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'hsl(222 47% 10%)', 
                        border: '1px solid hsl(222 30% 18%)',
                        borderRadius: '8px',
                      }}
                      labelStyle={{ color: 'hsl(210 40% 98%)' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="congestion"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      fill="url(#congestionGradient)"
                      name="Congestion %"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-muted-foreground text-center mt-4">
                Congestion levels throughout the day (0% = free flow, 100% = severe congestion)
              </p>
            </TabsContent>

            <TabsContent value="weekly" className="mt-0">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={historicalData.weeklyPattern}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(222 30% 18%)" />
                    <XAxis dataKey="day" stroke="hsl(215 20% 65%)" fontSize={12} />
                    <YAxis 
                      stroke="hsl(215 20% 65%)" 
                      fontSize={10}
                      domain={[0, 100]}
                      tickFormatter={(value) => `${value}%`}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'hsl(222 47% 10%)', 
                        border: '1px solid hsl(222 30% 18%)',
                        borderRadius: '8px',
                      }}
                      labelStyle={{ color: 'hsl(210 40% 98%)' }}
                    />
                    <Legend />
                    <Bar 
                      dataKey="avgCongestion" 
                      fill="#06b6d4" 
                      name="Avg Congestion %"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar 
                      dataKey="peakCongestion" 
                      fill="#ef4444" 
                      name="Peak Congestion %"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-muted-foreground text-center mt-4">
                Average and peak congestion levels for each day of the week
              </p>
            </TabsContent>
          </Tabs>
        </div>

        {/* Known Issues */}
        <div className="p-6 border-t border-border">
          <h3 className="text-sm font-semibold mb-3">Known Traffic Issues</h3>
          <div className="flex flex-wrap gap-2">
            {hotspot.knownIssues.map((issue, i) => (
              <span key={i} className="px-3 py-1 bg-secondary rounded-full text-xs">
                {issue}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TrafficHistoryModal;
