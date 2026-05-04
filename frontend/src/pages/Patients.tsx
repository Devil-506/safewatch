import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Heart, Trash2, Copy, Activity, AlertTriangle, Clock, ChevronDown, ChevronUp, Phone, User, Edit2, ExternalLink } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";

const Patients = () => {
  const { user } = useAuth();
  const [patients, setPatients] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", age: "", condition_notes: "", device_id: "", emergency_contact_name: "", emergency_contact_phone: "" });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [patientStats, setPatientStats] = useState<Record<string, any>>({});

  const fetchPatients = async () => {
    const { data } = await supabase.from("patients").select("*").order("created_at", { ascending: false });
    setPatients(data || []);
  };

  useEffect(() => { fetchPatients(); }, []);

  // Fetch stats for expanded patient
  useEffect(() => {
    if (!expandedId || patientStats[expandedId]) return;
    const fetchStats = async () => {
      const [sensorRes, alertRes] = await Promise.all([
        supabase.from("sensor_data").select("magnitude, timestamp").eq("patient_id", expandedId).order("timestamp", { ascending: false }).limit(50),
        supabase.from("alerts").select("id, severity, created_at").eq("patient_id", expandedId).order("created_at", { ascending: false }).limit(10),
      ]);
      const magnitudes = (sensorRes.data || []).map(s => s.magnitude);
      const avgMag = magnitudes.length > 0 ? magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length : 0;
      const lastReading = sensorRes.data?.[0]?.timestamp;
      setPatientStats(prev => ({
        ...prev,
        [expandedId]: {
          totalReadings: magnitudes.length,
          avgMagnitude: avgMag.toFixed(2),
          lastReading,
          alertCount: alertRes.data?.length || 0,
          criticalAlerts: alertRes.data?.filter(a => a.severity === "critical" || a.severity === "high").length || 0,
        },
      }));
    };
    fetchStats();
  }, [expandedId]);

  const resetForm = () => setForm({ name: "", age: "", condition_notes: "", device_id: "", emergency_contact_name: "", emergency_contact_phone: "" });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const payload = {
      name: form.name,
      age: form.age ? parseInt(form.age) : null,
      condition_notes: form.condition_notes || null,
      device_id: form.device_id || null,
      emergency_contact_name: form.emergency_contact_name || null,
      emergency_contact_phone: form.emergency_contact_phone || null,
    };

    if (editingId) {
      const { error } = await supabase.from("patients").update(payload).eq("id", editingId);
      if (error) { toast.error(error.message); return; }
      toast.success("Patient updated!");
    } else {
      const { error } = await supabase.from("patients").insert({ ...payload, caregiver_id: user.id });
      if (error) { toast.error(error.message); return; }
      toast.success("Person added! 🎉");
    }

    resetForm();
    setEditingId(null);
    setOpen(false);
    fetchPatients();
  };

  const handleEdit = (p: any) => {
    setForm({
      name: p.name,
      age: p.age?.toString() || "",
      condition_notes: p.condition_notes || "",
      device_id: p.device_id || "",
      emergency_contact_name: p.emergency_contact_name || "",
      emergency_contact_phone: p.emergency_contact_phone || "",
    });
    setEditingId(p.id);
    setOpen(true);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("patients").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Person removed");
    fetchPatients();
  };

  const copyDeviceId = (id: string) => {
    navigator.clipboard.writeText(id);
    toast.success("Patient ID copied to clipboard");
  };

  const ageGroupLabel = (age: number | null) => {
    if (!age) return null;
    if (age < 65) return "< 65";
    if (age <= 74) return "65-74";
    if (age <= 84) return "75-84";
    return "85+";
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-2xl font-bold">My People</h1>
          <p className="text-muted-foreground text-xs md:text-sm">Manage the people you're monitoring</p>
        </div>
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { resetForm(); setEditingId(null); } }}>
          <DialogTrigger asChild>
            <Button className="rounded-xl gap-2"><Plus className="h-4 w-4" /> Add Person</Button>
          </DialogTrigger>
          <DialogContent className="rounded-2xl max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Person" : "Add Someone to Monitor"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="space-y-2">
                <Label>Full Name *</Label>
                <Input className="rounded-xl" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Fatma Benali" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Age</Label>
                  <Input className="rounded-xl" type="number" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} placeholder="75" min={1} max={120} />
                  <p className="text-[10px] text-muted-foreground">Used for age-adapted AI analysis thresholds</p>
                </div>
                <div className="space-y-2">
                  <Label>Device ID</Label>
                  <Input className="rounded-xl" value={form.device_id} onChange={(e) => setForm({ ...form, device_id: e.target.value })} placeholder="esp32-001" />
                </div>
              </div>

              {/* Emergency Contact */}
              <div className="border-t border-border/30 pt-4">
                <p className="text-xs font-semibold text-muted-foreground mb-3 flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" /> Emergency Contact
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Contact Name</Label>
                    <Input className="rounded-xl" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} placeholder="Son/Daughter name" />
                  </div>
                  <div className="space-y-2">
                    <Label>Phone Number</Label>
                    <Input className="rounded-xl" type="tel" value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })} placeholder="+216 XX XXX XXX" />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Health Notes</Label>
                <Textarea className="rounded-xl" value={form.condition_notes} onChange={(e) => setForm({ ...form, condition_notes: e.target.value })} placeholder="Alzheimer's stage, medications, mobility notes..." rows={3} />
              </div>
              <Button type="submit" className="w-full rounded-xl">{editingId ? "Update Person" : "Add Person"}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {patients.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-16 text-center text-muted-foreground">
            <Heart className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No people added yet</p>
            <p className="text-xs mt-1">Add someone you want to keep safe and monitor.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {patients.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="glass rounded-2xl hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                    <div className="flex items-start sm:items-center gap-2 sm:gap-3">
                     <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                       <Heart className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
                     </div>
                     <div className="flex-1 min-w-0">
                       <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                         <Link to={`/patients/${p.id}`} className="font-semibold text-xs sm:text-sm hover:text-primary transition-colors">{p.name}</Link>
                        {p.age && (
                          <Badge variant="outline" className="text-[10px] rounded-full">
                            Age {p.age} ({ageGroupLabel(p.age)})
                          </Badge>
                        )}
                        {p.device_id && <Badge variant="secondary" className="text-[10px] rounded-full font-mono">{p.device_id}</Badge>}
                      </div>
                      {p.condition_notes && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{p.condition_notes}</p>}
                      {p.emergency_contact_name && (
                        <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-1">
                          <Phone className="h-2.5 w-2.5" /> {p.emergency_contact_name}
                          {p.emergency_contact_phone && ` · ${p.emergency_contact_phone}`}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                       <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg" onClick={() => handleEdit(p)} title="Edit">
                         <Edit2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                       </Button>
                       <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg hidden sm:flex" onClick={() => copyDeviceId(p.id)} title="Copy Patient ID">
                         <Copy className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                       </Button>
                       <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg" onClick={() => setExpandedId(expandedId === p.id ? null : p.id)}>
                         {expandedId === p.id ? <ChevronUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                       </Button>
                       <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg text-destructive" onClick={() => handleDelete(p.id)}>
                         <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                       </Button>
                     </div>
                  </div>

                  {/* Expanded detail */}
                  <AnimatePresence>
                    {expandedId === p.id && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 pt-3 border-t border-border/30 grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {patientStats[p.id] ? (
                            <>
                              <div className="text-center p-3 rounded-xl bg-primary/5">
                                <Activity className="h-4 w-4 text-primary mx-auto mb-1" />
                                <p className="text-lg font-bold">{patientStats[p.id].totalReadings}</p>
                                <p className="text-[10px] text-muted-foreground">Recent Readings</p>
                              </div>
                              <div className="text-center p-3 rounded-xl bg-accent/5">
                                <p className="text-lg font-bold text-accent">{patientStats[p.id].avgMagnitude}</p>
                                <p className="text-[10px] text-muted-foreground">Avg Magnitude (m/s²)</p>
                              </div>
                              <div className="text-center p-3 rounded-xl bg-warning/5">
                                <AlertTriangle className="h-4 w-4 text-warning mx-auto mb-1" />
                                <p className="text-lg font-bold">{patientStats[p.id].alertCount}</p>
                                <p className="text-[10px] text-muted-foreground">Alerts ({patientStats[p.id].criticalAlerts} critical)</p>
                              </div>
                              <div className="text-center p-3 rounded-xl bg-muted/50">
                                <Clock className="h-4 w-4 text-muted-foreground mx-auto mb-1" />
                                <p className="text-xs font-medium">
                                  {patientStats[p.id].lastReading ? new Date(patientStats[p.id].lastReading).toLocaleString() : "No data"}
                                </p>
                                <p className="text-[10px] text-muted-foreground">Last Reading</p>
                              </div>
                            </>
                          ) : (
                            <div className="col-span-4 text-center py-4 text-xs text-muted-foreground">Loading stats...</div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Patients;
