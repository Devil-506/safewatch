// src/pages/Patients.tsx
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Users, Plus, Search, Edit2, Trash2, Phone, Heart,
  UserCheck, Cpu, ChevronRight, Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { patientsApi } from '@/lib/api';
import { Link } from 'react-router-dom';

const AGE_GROUPS = [
  { value: 'under_65', label: 'Under 65' },
  { value: '65_74',    label: '65 – 74'  },
  { value: '75_84',    label: '75 – 84'  },
  { value: '85_plus',  label: '85+'       },
];

const emptyForm = {
  name: '', age: '', age_group: '', condition_notes: '',
  device_id: '', emergency_contact_name: '', emergency_contact_phone: '',
};

export default function Patients() {
  const [patients, setPatients] = useState<any[]>([]);
  const [search,   setSearch]   = useState('');
  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);
  const [open,     setOpen]     = useState(false);
  const [editing,  setEditing]  = useState<any>(null);
  const [form,     setForm]     = useState({ ...emptyForm });

  const load = async () => {
    try {
      const { patients } = await patientsApi.list();
      setPatients(patients || []);
    } catch (err: any) {
      toast.error('Failed to load patients: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => { setEditing(null); setForm({ ...emptyForm }); setOpen(true); };
  const openEdit   = (p: any) => {
    setEditing(p);
    setForm({
      name: p.name || '', age: p.age || '', age_group: p.age_group || '',
      condition_notes: p.condition_notes || '', device_id: p.device_id || '',
      emergency_contact_name: p.emergency_contact_name || '',
      emergency_contact_phone: p.emergency_contact_phone || '',
    });
    setOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error('Patient name is required');
    setSaving(true);
    try {
      const data = {
        ...form,
        age: form.age ? parseInt(form.age) : undefined,
      };
      if (editing) {
        await patientsApi.update(editing.id, data);
        toast.success('Patient updated');
      } else {
        await patientsApi.create(data);
        toast.success('Patient added');
      }
      setOpen(false);
      load();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete patient "${name}"? This cannot be undone.`)) return;
    try {
      await patientsApi.delete(id);
      toast.success('Patient removed');
      setPatients(prev => prev.filter(p => p.id !== id));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const filtered = patients.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.device_id || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Users className="h-5 w-5 text-primary" />
            <h1 className="text-lg md:text-2xl font-bold">Patients</h1>
          </div>
          <p className="text-xs text-muted-foreground">{patients.length} patient{patients.length !== 1 ? 's' : ''} under your care</p>
        </div>
        <Button onClick={openCreate} size="sm" className="rounded-xl gap-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Patient
        </Button>
      </motion.div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by name or device ID…"
          className="pl-9 h-9 rounded-xl text-xs bg-muted/30"
        />
      </div>

      {/* Patient list */}
      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary/40" /></div>
      ) : filtered.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-16 text-center">
            <UserCheck className="h-12 w-12 mx-auto mb-3 text-primary/20" />
            <p className="text-sm text-muted-foreground">
              {search ? 'No patients match your search' : 'No patients added yet'}
            </p>
            {!search && (
              <Button onClick={openCreate} variant="outline" size="sm" className="mt-3 rounded-xl text-xs gap-1">
                <Plus className="h-3 w-3" /> Add first patient
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence>
            {filtered.map((patient, i) => (
              <motion.div
                key={patient.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: i * 0.04 }}
              >
                <Card className="glass rounded-2xl hover:border-primary/30 transition-colors group">
                  <CardContent className="p-4 space-y-3">
                    {/* Top row */}
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                          <span className="text-sm font-bold text-primary">
                            {patient.name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <p className="font-semibold text-sm">{patient.name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {patient.age ? `${patient.age} yrs` : 'Age unknown'}
                            {patient.age_group ? ` · ${AGE_GROUPS.find(g => g.value === patient.age_group)?.label}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => openEdit(patient)}>
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-destructive hover:text-destructive" onClick={() => handleDelete(patient.id, patient.name)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    {/* Badges */}
                    <div className="flex flex-wrap gap-1.5">
                      {patient.device_id ? (
                        <Badge variant="secondary" className="text-[9px] rounded-full gap-1">
                          <Cpu className="h-2.5 w-2.5" />{patient.device_id}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[9px] rounded-full text-muted-foreground">No device</Badge>
                      )}
                      {patient.emergency_contact_phone && (
                        <Badge variant="secondary" className="text-[9px] rounded-full gap-1">
                          <Phone className="h-2.5 w-2.5" />Emergency contact
                        </Badge>
                      )}
                    </div>

                    {/* Notes */}
                    {patient.condition_notes && (
                      <p className="text-[10px] text-muted-foreground bg-muted/40 rounded-lg px-2 py-1.5 line-clamp-2">
                        {patient.condition_notes}
                      </p>
                    )}

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-1 border-t border-border/30">
                      <p className="text-[9px] text-muted-foreground">
                        Added {new Date(patient.created_at).toLocaleDateString()}
                      </p>
                      <Link to={`/?patient=${patient.id}`}>
                        <Button variant="ghost" size="sm" className="h-6 rounded-lg text-[10px] gap-1 text-primary hover:text-primary">
                          Monitor <ChevronRight className="h-3 w-3" />
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Add/Edit Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-2xl max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              {editing ? `Edit — ${editing.name}` : 'Add New Patient'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Full Name *</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Mohammed Salah" className="rounded-xl h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Age</Label>
                <Input value={form.age} onChange={e => setForm(f => ({ ...f, age: e.target.value }))}
                  placeholder="75" type="number" className="rounded-xl h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Age Group</Label>
                <Select value={form.age_group} onValueChange={v => setForm(f => ({ ...f, age_group: v }))}>
                  <SelectTrigger className="rounded-xl h-9 text-xs"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    {AGE_GROUPS.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Device ID (optional)</Label>
                <Input value={form.device_id} onChange={e => setForm(f => ({ ...f, device_id: e.target.value }))}
                  placeholder="e.g. SW-A1B2C3" className="rounded-xl h-9 text-xs" />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label className="text-xs">Clinical Notes</Label>
                <textarea value={form.condition_notes} onChange={e => setForm(f => ({ ...f, condition_notes: e.target.value }))}
                  placeholder="Alzheimer's stage, medications, special considerations…"
                  rows={3} className="w-full rounded-xl border border-border/40 bg-background px-3 py-2 text-xs resize-none focus:outline-none focus:ring-1 focus:ring-primary/30" />
              </div>
              <div className="col-span-2 border-t border-border/30 pt-2">
                <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-2">Emergency Contact</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Contact Name</Label>
                <Input value={form.emergency_contact_name} onChange={e => setForm(f => ({ ...f, emergency_contact_name: e.target.value }))}
                  placeholder="e.g. Fatima Salah" className="rounded-xl h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Phone Number</Label>
                <Input value={form.emergency_contact_phone} onChange={e => setForm(f => ({ ...f, emergency_contact_phone: e.target.value }))}
                  placeholder="+213 555 123 456" className="rounded-xl h-9 text-xs" />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" className="rounded-xl text-xs gap-1" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Heart className="h-3 w-3" />}
              {editing ? 'Save Changes' : 'Add Patient'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
