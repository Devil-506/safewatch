import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MapPin, Clock, Navigation, AlertTriangle, Shield, Radio } from "lucide-react";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";

interface LocationEntry {
  id: string;
  patient_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  zone_status: string;
  recorded_at: string;
}

const LocationTracking = () => {
  const [patients, setPatients] = useState<{ id: string; name: string }[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [locations, setLocations] = useState<LocationEntry[]>([]);
  const [latestLocation, setLatestLocation] = useState<LocationEntry | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    supabase.from("patients").select("id, name").order("name")
      .then(({ data }) => {
        setPatients(data || []);
        if (data?.length) setSelectedPatient(data[0].id);
      });
  }, []);

  useEffect(() => {
    if (!selectedPatient) return;

    const fetchLocations = async () => {
      const { data, error } = await supabase
        .from("patient_locations" as any)
        .select("*")
        .eq("patient_id", selectedPatient)
        .order("recorded_at", { ascending: false })
        .limit(50);

      if (error) {
        console.error("Location fetch error:", error);
        return;
      }

      const typed = (data || []) as unknown as LocationEntry[];
      setLocations(typed);
      if (typed.length > 0) setLatestLocation(typed[0]);
    };

    fetchLocations();
    const interval = setInterval(fetchLocations, 10000);

    // Realtime subscription
    const channel = supabase
      .channel(`location-${selectedPatient}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "patient_locations",
        filter: `patient_id=eq.${selectedPatient}`,
      }, (payload) => {
        const loc = payload.new as unknown as LocationEntry;
        setLatestLocation(loc);
        setLocations(prev => [loc, ...prev].slice(0, 50));

        if (loc.zone_status === "outside") {
          toast({
            title: "⚠️ Zone Alert",
            description: "Patient has left the safe zone!",
            variant: "destructive",
          });
        }
      })
      .subscribe();

    return () => { clearInterval(interval); supabase.removeChannel(channel); };
  }, [selectedPatient, toast]);

  const selectedName = patients.find(p => p.id === selectedPatient)?.name || "—";

  const getZoneBadge = (status: string) => {
    switch (status) {
      case "inside": return <Badge className="bg-success/10 text-success border-success/30">Safe Zone</Badge>;
      case "outside": return <Badge className="bg-destructive/10 text-destructive border-destructive/30">Outside Zone</Badge>;
      case "boundary": return <Badge className="bg-warning/10 text-warning border-warning/30">Near Boundary</Badge>;
      default: return <Badge variant="secondary">Unknown</Badge>;
    }
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            <h1 className="text-lg md:text-2xl font-bold">Location Tracking</h1>
          </div>
          <p className="text-muted-foreground text-xs">GPS-based wandering detection for {selectedName}</p>
        </motion.div>
        {patients.length > 0 && (
          <Select value={selectedPatient} onValueChange={setSelectedPatient}>
            <SelectTrigger className="w-full sm:w-[180px] rounded-xl h-9 text-xs">
              <SelectValue placeholder="Choose patient" />
            </SelectTrigger>
            <SelectContent>
              {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Current Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="glass rounded-2xl border-primary/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Navigation className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Current Position</span>
              </div>
              {latestLocation ? (
                <>
                  <p className="text-sm font-mono font-semibold">
                    {latestLocation.latitude.toFixed(6)}, {latestLocation.longitude.toFixed(6)}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Accuracy: ±{latestLocation.accuracy?.toFixed(0) || "?"} m
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No location data</p>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass rounded-2xl border-primary/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Shield className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Zone Status</span>
              </div>
              {latestLocation ? getZoneBadge(latestLocation.zone_status) : <Badge variant="secondary">No data</Badge>}
              {latestLocation?.speed != null && (
                <p className="text-[10px] text-muted-foreground mt-2">
                  Speed: {(latestLocation.speed * 3.6).toFixed(1)} km/h
                </p>
              )}
            </CardContent>
          </Card>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Card className="glass rounded-2xl border-primary/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Radio className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Tracking Status</span>
              </div>
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${locations.length > 0 ? "bg-success animate-pulse" : "bg-muted-foreground"}`} />
                <span className="text-sm font-medium">{locations.length > 0 ? "Active" : "Inactive"}</span>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                {locations.length} location points recorded
              </p>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Location History */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Location History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {locations.length === 0 ? (
            <div className="text-center py-8">
              <MapPin className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
              <p className="text-sm text-muted-foreground">No location data yet.</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Location data will appear when the tracking device sends GPS coordinates.</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {locations.map((loc, i) => (
                <motion.div
                  key={loc.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                    loc.zone_status === "outside" ? "border-destructive/30 bg-destructive/5" : "border-border/50 bg-background/50"
                  }`}
                >
                  <MapPin className={`h-3.5 w-3.5 shrink-0 ${loc.zone_status === "outside" ? "text-destructive" : "text-primary"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-mono">
                      {loc.latitude.toFixed(6)}, {loc.longitude.toFixed(6)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(loc.recorded_at).toLocaleString()} • Accuracy: ±{loc.accuracy?.toFixed(0) || "?"}m
                    </p>
                  </div>
                  {getZoneBadge(loc.zone_status)}
                  {loc.zone_status === "outside" && <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />}
                </motion.div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default LocationTracking;
