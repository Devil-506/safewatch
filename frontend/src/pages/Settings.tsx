// src/pages/Settings.tsx
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Settings as SettingsIcon, Brain, Bot, Zap,
  Shield, Bell, LogOut, ChevronRight, CheckCircle2, Loader2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { adminApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

type AIMode = 'lstm' | 'llm' | 'auto';

export default function Settings() {
  const { user, profile, signOut, isAdmin } = useAuth();
  const [aiMode,       setAiMode]       = useState<AIMode>('auto');
  const [aiLoading,    setAiLoading]    = useState(false);
  const [loading,      setLoading]      = useState(true);
  const [notifications,setNotifications]= useState(true);

  useEffect(() => {
    if (!isAdmin) { setLoading(false); return; }
    adminApi.getAIMode().then(({ global_mode }) => {
      setAiMode((global_mode as AIMode) || 'auto');
    }).catch(console.error).finally(() => setLoading(false));
  }, [isAdmin]);

  const handleAIModeChange = async (mode: AIMode) => {
    if (!isAdmin) return;
    setAiLoading(true);
    try {
      await adminApi.setAIMode(mode);
      setAiMode(mode);
      toast.success(`AI mode → ${mode.toUpperCase()}`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const AI_MODES: { mode: AIMode; icon: any; label: string; desc: string }[] = [
    { mode: 'lstm', icon: Brain, label: 'LSTM Model',    desc: 'Offline-capable, zero API cost' },
    { mode: 'llm',  icon: Bot,   label: 'LLM (GPT)',    desc: 'Rich analysis, needs internet' },
    { mode: 'auto', icon: Zap,   label: 'Auto',          desc: 'LSTM first, LLM fallback' },
  ];

  return (
    <div className="space-y-4 max-w-lg mx-auto">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center gap-2 mb-0.5">
          <SettingsIcon className="h-5 w-5 text-primary" />
          <h1 className="text-lg md:text-2xl font-bold">Settings</h1>
        </div>
        <p className="text-xs text-muted-foreground">Manage your account and system preferences</p>
      </motion.div>

      {/* Profile */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/40">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <span className="text-sm font-bold text-primary">
                {(profile?.name || user?.email || 'U').charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{profile?.name || 'No name set'}</p>
              <p className="text-[10px] text-muted-foreground truncate">{user?.email}</p>
            </div>
            <Badge variant={profile?.role === 'admin' ? 'default' : 'secondary'} className="text-[9px] rounded-full">
              {profile?.role || 'caregiver'}
            </Badge>
          </div>
          <Button variant="destructive" size="sm" className="w-full rounded-xl gap-2 text-xs" onClick={signOut}>
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </CardContent>
      </Card>

      {/* AI Mode — Admin only */}
      {isAdmin && (
        <Card className="glass rounded-2xl border-primary/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Brain className="h-4 w-4 text-primary" /> AI Analysis Engine
              {aiLoading && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
            </CardTitle>
            <CardDescription className="text-xs">
              Switch which model powers anomaly detection. Applied globally.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? (
              <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary/40" /></div>
            ) : (
              AI_MODES.map(({ mode, icon: Icon, label, desc }) => (
                <button
                  key={mode}
                  onClick={() => handleAIModeChange(mode)}
                  disabled={aiLoading}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all text-left ${
                    aiMode === mode
                      ? 'bg-primary/10 border-primary/40 text-primary'
                      : 'bg-muted/30 border-border/30 hover:bg-muted/50'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${aiMode === mode ? 'text-primary' : 'text-muted-foreground'}`} />
                  <div className="flex-1">
                    <p className="text-xs font-semibold">{label}</p>
                    <p className="text-[9px] text-muted-foreground">{desc}</p>
                  </div>
                  {aiMode === mode && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                </button>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Notifications */}
      <Card className="glass rounded-2xl">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Notifications
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {[
            { label: 'Fall Alerts', desc: 'Notify when fall is detected', checked: true },
            { label: 'Crisis Alerts', desc: 'LSTM/LLM anomaly detections', checked: true },
            { label: 'Daily Summary', desc: 'Morning activity report', checked: false },
          ].map((item, i) => (
            <div key={i} className="flex items-center justify-between py-1">
              <div>
                <p className="text-xs font-medium">{item.label}</p>
                <p className="text-[10px] text-muted-foreground">{item.desc}</p>
              </div>
              <Switch defaultChecked={item.checked} className="scale-90" />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* About */}
      <Card className="glass rounded-2xl">
        <CardContent className="p-4 space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <Shield className="h-4 w-4 text-primary" />
            <p className="text-xs font-semibold">SafeWatch v2.0</p>
            <Badge variant="secondary" className="text-[8px] rounded-full">PFA Biomedical</Badge>
          </div>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            Alzheimer's crisis detection using BiLSTM neural network + LLM clinical analysis.
            Frontend on Vercel · Backend on Render · ML service on Render.
          </p>
          <div className="flex flex-col gap-1 pt-1">
            {[
              { label: 'Backend', value: import.meta.env.VITE_API_URL || 'localhost:4000' },
              { label: 'Model', value: 'BiLSTM + Attention (21 features)' },
              { label: 'Window', value: '100 timesteps @ 50Hz = 2 seconds' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between text-[9px]">
                <span className="text-muted-foreground">{item.label}</span>
                <span className="font-mono text-foreground/70 truncate max-w-[180px]">{item.value}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
