import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  Cpu, Smartphone, Wifi, WifiOff, Plus, Trash2, Edit2,
  Battery, Signal, Clock, CheckCircle2, XCircle, PlugZap
} from "lucide-react";

const DEVICE_TYPES = [
  { value: "esp32", label: "ESP32", icon: Cpu },
  { value: "phone", label: "Phone", icon: Smartphone },
  { value: "arduino", label: "Arduino", icon: Cpu },
  { value: "other", label: "Other", icon: PlugZap },
];

const Devices = () => {
  const [patients, setPatients] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    patient_id: "",
    device_name: "",
    device_type: "esp32",
    device_identifier: "",
    firmware_version: "",
  });

  const fetchDevices = async () => {
    const { data } = await supabase
      .from("devices")
      .select("*, patients(name)")
      .order("created_at", { ascending: false });
    setDevices(data || []);
  };

  useEffect(() => {
    const fetchPatients = async () => {
      const { data } = await supabase.from("patients").select("id, name").order("name");
      setPatients(data || []);
      if (data && data.length > 0 && !form.patient_id) {
        setForm(f => ({ ...f, patient_id: data[0].id }));
      }
    };
    fetchPatients();
    fetchDevices();
  }, []);

  const resetForm = () => setForm({ patient_id: patients[0]?.id || "", device_name: "", device_type: "esp32", device_identifier: "", firmware_version: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      patient_id: form.patient_id,
      device_name: form.device_name,
      device_type: form.device_type,
      device_identifier: form.device_identifier || null,
      firmware_version: form.firmware_version || null,
    };

    if (editingId) {
      const { error } = await supabase.from("devices").update(payload).eq("id", editingId);
      if (error) { toast.error(error.message); return; }
      toast.success("Device updated!");
    } else {
      const { error } = await supabase.from("devices").insert(payload);
      if (error) { toast.error(error.message); return; }
      toast.success("Device added! 🎉");
    }

    resetForm();
    setEditingId(null);
    setOpen(false);
    fetchDevices();
  };

  const handleEdit = (d: any) => {
    setForm({
      patient_id: d.patient_id,
      device_name: d.device_name,
      device_type: d.device_type,
      device_identifier: d.device_identifier || "",
      firmware_version: d.firmware_version || "",
    });
    setEditingId(d.id);
    setOpen(true);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("devices").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Device removed");
    fetchDevices();
  };

  const toggleActive = async (id: string, current: boolean) => {
    const { error } = await supabase.from("devices").update({ is_active: !current }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    fetchDevices();
  };

  const getStatusInfo = (device: any) => {
    if (!device.last_seen_at) return { label: "Never seen", color: "text-muted-foreground", dot: "bg-muted-foreground" };
    const diff = Date.now() - new Date(device.last_seen_at).getTime();
    if (diff < 5 * 60 * 1000) return { label: "Online", color: "text-success", dot: "bg-success" };
    if (diff < 30 * 60 * 1000) return { label: "Recent", color: "text-warning", dot: "bg-warning" };
    return { label: "Offline", color: "text-muted-foreground", dot: "bg-muted-foreground" };
  };

  const DeviceIcon = ({ type }: { type: string }) => {
    const t = DEVICE_TYPES.find(d => d.value === type);
    const Icon = t?.icon || Cpu;
    return <Icon className="h-5 w-5" />;
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-2xl font-bold flex items-center gap-2">
            <PlugZap className="h-5 w-5 md:h-6 md:w-6 text-primary" /> Devices
          </h1>
          <p className="text-muted-foreground text-xs md:text-sm">Manage hardware connected to your patients</p>
        </div>
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { resetForm(); setEditingId(null); } }}>
          <DialogTrigger asChild>
            <Button className="rounded-xl gap-2 text-xs sm:text-sm"><Plus className="h-4 w-4" /> Add Device</Button>
          </DialogTrigger>
          <DialogContent className="rounded-2xl max-w-md">
            <DialogHeader>
              <DialogTitle>{editingId ? "Edit Device" : "Register New Device"}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Assign to Patient *</Label>
                <Select value={form.patient_id} onValueChange={v => setForm({ ...form, patient_id: v })}>
                  <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Device Name *</Label>
                  <Input className="rounded-xl" value={form.device_name} onChange={e => setForm({ ...form, device_name: e.target.value })} placeholder="Living Room ESP32" required />
                </div>
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={form.device_type} onValueChange={v => setForm({ ...form, device_type: v })}>
                    <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DEVICE_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Identifier</Label>
                  <Input className="rounded-xl" value={form.device_identifier} onChange={e => setForm({ ...form, device_identifier: e.target.value })} placeholder="MAC / Serial" />
                </div>
                <div className="space-y-2">
                  <Label>Firmware</Label>
                  <Input className="rounded-xl" value={form.firmware_version} onChange={e => setForm({ ...form, firmware_version: e.target.value })} placeholder="v1.2.3" />
                </div>
              </div>
              <Button type="submit" className="w-full rounded-xl">{editingId ? "Update Device" : "Register Device"}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {devices.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-12 md:py-16 text-center text-muted-foreground">
            <Cpu className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No devices registered</p>
            <p className="text-xs mt-1">Add ESP32, phone, or Arduino devices to start monitoring.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <AnimatePresence>
            {devices.map((d, i) => {
              const status = getStatusInfo(d);
              return (
                <motion.div
                  key={d.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Card className={`glass rounded-2xl transition-all ${!d.is_active ? "opacity-50" : ""}`}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${d.is_active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                            <DeviceIcon type={d.device_type} />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold">{d.device_name || d.device_type}</h3>
                            <p className="text-[10px] text-muted-foreground">{(d as any).patients?.name}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <div className={`h-2 w-2 rounded-full ${status.dot}`} />
                          <span className={`text-[10px] font-medium ${status.color}`}>{status.label}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {d.battery_level !== null && (
                          <div className="rounded-lg bg-muted/40 p-2 text-center">
                            <Battery className="h-3 w-3 mx-auto text-muted-foreground mb-0.5" />
                            <p className="text-xs font-bold">{d.battery_level}%</p>
                          </div>
                        )}
                        {d.signal_strength !== null && (
                          <div className="rounded-lg bg-muted/40 p-2 text-center">
                            <Signal className="h-3 w-3 mx-auto text-muted-foreground mb-0.5" />
                            <p className="text-xs font-bold">{d.signal_strength} dBm</p>
                          </div>
                        )}
                        {d.firmware_version && (
                          <div className="rounded-lg bg-muted/40 p-2 text-center">
                            <Cpu className="h-3 w-3 mx-auto text-muted-foreground mb-0.5" />
                            <p className="text-[10px] font-medium">{d.firmware_version}</p>
                          </div>
                        )}
                      </div>

                      {d.device_identifier && (
                        <p className="text-[10px] font-mono text-muted-foreground truncate">ID: {d.device_identifier}</p>
                      )}

                      {d.last_seen_at && (
                        <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" /> Last seen: {new Date(d.last_seen_at).toLocaleString()}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 pt-1 border-t border-border/30">
                        <Button variant="ghost" size="sm" className="rounded-lg text-[10px] h-7 px-2" onClick={() => toggleActive(d.id, d.is_active)}>
                          {d.is_active ? <XCircle className="h-3 w-3 mr-1" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                          {d.is_active ? "Disable" : "Enable"}
                        </Button>
                        <Button variant="ghost" size="sm" className="rounded-lg text-[10px] h-7 px-2" onClick={() => handleEdit(d)}>
                          <Edit2 className="h-3 w-3 mr-1" /> Edit
                        </Button>
                        <Button variant="ghost" size="sm" className="rounded-lg text-[10px] h-7 px-2 text-destructive" onClick={() => handleDelete(d.id)}>
                          <Trash2 className="h-3 w-3 mr-1" /> Remove
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};

export default Devices;
