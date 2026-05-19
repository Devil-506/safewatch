// src/pages/Auth.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Activity, Loader2, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';

export default function Auth() {
  const navigate = useNavigate();
  const [mode,     setMode]    = useState<'login' | 'register'>('login');
  const [loading,  setLoading] = useState(false);
  const [showPwd,  setShowPwd] = useState(false);
  const [form,     setForm]    = useState({ email: '', password: '', name: '' });

  const handleSubmit = async () => {
    if (!form.email || !form.password) return toast.error('Email and password required');
    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
        if (error) throw error;
        navigate('/');
      } else {
        if (!form.name.trim()) return toast.error('Name required');
        const { error } = await supabase.auth.signUp({
          email: form.email, password: form.password,
          options: { data: { name: form.name } },
        });
        if (error) throw error;
        toast.success('Account created! Please check your email.');
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm space-y-6">
        {/* Logo */}
        <div className="text-center space-y-2">
          <div className="h-14 w-14 rounded-2xl bg-primary flex items-center justify-center mx-auto shadow-lg shadow-primary/20">
            <Activity className="h-7 w-7 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold">SafeWatch</h1>
            <p className="text-xs text-muted-foreground">Alzheimer Monitoring System</p>
          </div>
        </div>

        <Card className="glass rounded-2xl shadow-lg">
          <CardContent className="p-5 space-y-4">
            <div className="flex rounded-xl bg-muted/50 p-0.5">
              {(['login', 'register'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all capitalize ${
                    mode === m ? 'bg-background shadow-sm' : 'text-muted-foreground'
                  }`}
                >
                  {m === 'login' ? 'Sign In' : 'Sign Up'}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {mode === 'register' && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Full Name</Label>
                  <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="Dr. Ahmed Bensalem" className="rounded-xl h-9 text-xs" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Email</Label>
                <Input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="doctor@clinic.dz" className="rounded-xl h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Password</Label>
                <div className="relative">
                  <Input
                    type={showPwd ? 'text' : 'password'}
                    value={form.password}
                    onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                    placeholder="••••••••"
                    className="rounded-xl h-9 text-xs pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(s => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <Button onClick={handleSubmit} disabled={loading} className="w-full rounded-xl h-9 text-xs gap-2">
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-[10px] text-muted-foreground">
          PFA Biomedical Engineering · Alzheimer Monitoring
        </p>
      </motion.div>
    </div>
  );
}
