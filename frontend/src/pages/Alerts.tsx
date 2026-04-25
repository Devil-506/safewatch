// src/pages/Alerts.tsx
import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Bell, CheckCheck, Loader2, Filter, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { alertsApi, patientsApi } from '@/lib/api';

const SEVERITY_COLORS: Record<string, string> = {
  low:      'bg-green-500/10 text-green-600 border-green-500/20',
  medium:   'bg-yellow-500/10 text-yellow-600 border-yellow-500/20',
  high:     'bg-orange-500/10 text-orange-600 border-orange-500/20',
  critical: 'bg-red-500/10 text-red-600 border-red-500/20',
};

const TYPE_ICONS: Record<string, string> = {
  fall: '🚨', anomaly: '⚠️', wandering: '🔄', tremor: '🫨', default: '🔔',
};

export default function Alerts() {
  const [alerts,   setAlerts]   = useState<any[]>([]);
  const [patients, setPatients] = useState<any[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [filter,   setFilter]   = useState({ patient_id: '', severity: '', acknowledged: '' });

  const load = async () => {
    try {
      const [{ alerts }, { patients }] = await Promise.all([
        alertsApi.list({ limit: 100 }),
        patientsApi.list(),
      ]);
      setAlerts(alerts || []);
      setPatients(patients || []);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAck = async (id: string) => {
    try {
      await alertsApi.acknowledge(id);
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, acknowledged: true } : a));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAckAll = async () => {
    try {
      await alertsApi.acknowledgeAll(filter.patient_id || undefined);
      setAlerts(prev => prev.map(a => ({ ...a, acknowledged: true })));
      toast.success('All alerts acknowledged');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const filtered = alerts.filter(a => {
    if (filter.patient_id && a.patient_id !== filter.patient_id) return false;
    if (filter.severity && a.severity !== filter.severity) return false;
    if (filter.acknowledged === 'true'  && !a.acknowledged) return false;
    if (filter.acknowledged === 'false' && a.acknowledged)  return false;
    return true;
  });

  const unread = alerts.filter(a => !a.acknowledged).length;

  return (
    <div className="space-y-4">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Bell className="h-5 w-5 text-primary" />
            <h1 className="text-lg md:text-2xl font-bold">Alerts</h1>
            {unread > 0 && <Badge variant="destructive" className="text-[9px] rounded-full">{unread}</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">{filtered.length} alerts · {unread} unread</p>
        </div>
        {unread > 0 && (
          <Button size="sm" variant="outline" className="rounded-xl gap-1.5 text-xs" onClick={handleAckAll}>
            <CheckCheck className="h-3.5 w-3.5" /> Acknowledge All
          </Button>
        )}
      </motion.div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <Select value={filter.patient_id} onValueChange={v => setFilter(f => ({ ...f, patient_id: v }))}>
          <SelectTrigger className="h-8 w-[130px] rounded-xl text-xs">
            <SelectValue placeholder="All patients" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All patients</SelectItem>
            {patients.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filter.severity} onValueChange={v => setFilter(f => ({ ...f, severity: v }))}>
          <SelectTrigger className="h-8 w-[110px] rounded-xl text-xs">
            <SelectValue placeholder="Severity" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All severities</SelectItem>
            {['low','medium','high','critical'].map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filter.acknowledged} onValueChange={v => setFilter(f => ({ ...f, acknowledged: v }))}>
          <SelectTrigger className="h-8 w-[110px] rounded-xl text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All status</SelectItem>
            <SelectItem value="false">Unread</SelectItem>
            <SelectItem value="true">Acknowledged</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Alerts list */}
      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary/40" /></div>
      ) : filtered.length === 0 ? (
        <Card className="glass rounded-2xl">
          <CardContent className="py-16 text-center">
            <Bell className="h-12 w-12 mx-auto mb-3 text-primary/20" />
            <p className="text-sm text-muted-foreground">No alerts found</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <AnimatePresence>
            {filtered.map((alert, i) => (
              <motion.div
                key={alert.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.03 }}
              >
                <Card className={`rounded-2xl transition-all ${alert.acknowledged ? 'opacity-50' : ''} ${
                  alert.severity === 'critical' ? 'border-red-500/30' : ''
                }`}>
                  <CardContent className="p-3 md:p-4 flex items-start gap-3">
                    <div className={`h-9 w-9 rounded-xl flex items-center justify-center text-base shrink-0 ${SEVERITY_COLORS[alert.severity] || ''}`}>
                      {TYPE_ICONS[alert.type] || TYPE_ICONS.default}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-xs font-semibold capitalize">{alert.type}</span>
                        <Badge className={`text-[9px] rounded-full border ${SEVERITY_COLORS[alert.severity]}`}>
                          {alert.severity}
                        </Badge>
                        {alert.patients?.name && (
                          <span className="text-[9px] text-muted-foreground">{alert.patients.name}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">{alert.message}</p>
                      <p className="text-[9px] text-muted-foreground/50 mt-1">
                        {new Date(alert.created_at).toLocaleString()}
                      </p>
                    </div>
                    {!alert.acknowledged && (
                      <Button variant="ghost" size="sm" className="rounded-xl h-7 text-[10px] shrink-0" onClick={() => handleAck(alert.id)}>
                        <CheckCheck className="h-3 w-3" />
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
