import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { User, Mail, Save, Shield, Key, Download, Activity, Bell, Database, Clock, Smartphone, Brain } from "lucide-react";
import { motion } from "framer-motion";

const Settings = () => {
  const { user, session } = useAuth();
  const [profile, setProfile] = useState({ name: "", email: "" });
  const [loading, setLoading] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: "", newPwd: "", confirm: "" });
  const [changingPwd, setChangingPwd] = useState(false);
  const [stats, setStats] = useState({ patients: 0, alerts: 0, sensorReadings: 0 });
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!user) return;
    const fetchProfile = async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      if (data) setProfile({ name: data.name, email: data.email || "" });
    };
    const fetchStats = async () => {
      const [p, a, s] = await Promise.all([
        supabase.from("patients").select("id", { count: "exact", head: true }),
        supabase.from("alerts").select("id", { count: "exact", head: true }),
        supabase.from("sensor_data").select("id", { count: "exact", head: true }),
      ]);
      setStats({
        patients: p.count || 0,
        alerts: a.count || 0,
        sensorReadings: s.count || 0,
      });
    };
    fetchProfile();
    fetchStats();
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    setLoading(true);
    const { error } = await supabase.from("profiles").update({ name: profile.name }).eq("id", user.id);
    if (error) toast.error(error.message);
    else toast.success("Profile updated!");
    setLoading(false);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPwd !== passwordForm.confirm) {
      toast.error("Passwords do not match");
      return;
    }
    if (passwordForm.newPwd.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setChangingPwd(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: passwordForm.newPwd });
      if (error) throw error;
      toast.success("Password updated!");
      setPasswordForm({ current: "", newPwd: "", confirm: "" });
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setChangingPwd(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    try {
      // Fetch all patients and their sensor data
      const { data: patients } = await supabase.from("patients").select("*");
      const { data: alerts } = await supabase.from("alerts").select("*");
      const { data: sensorData } = await supabase.from("sensor_data").select("*").limit(1000);

      const exportData = {
        exported_at: new Date().toISOString(),
        caregiver: { email: user?.email, name: profile.name },
        patients: patients || [],
        alerts: alerts || [],
        sensor_data_sample: sensorData || [],
        stats,
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `safewatch-export-${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Data exported successfully!");
    } catch (error: any) {
      toast.error("Export failed: " + error.message);
    } finally {
      setExporting(false);
    }
  };

  const sessionExpiry = session?.expires_at ? new Date(session.expires_at * 1000) : null;

  return (
    <div className="space-y-4 md:space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-lg md:text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground text-xs md:text-sm">Manage your account, security & data</p>
      </div>

      {/* Profile */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <User className="h-4 w-4 text-primary" /> Profile
            </CardTitle>
            <CardDescription>Your caregiver account information</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Display Name</Label>
              <Input className="rounded-xl" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-1"><Mail className="h-3 w-3" /> Email</Label>
              <Input className="rounded-xl" value={user?.email || ""} disabled />
              <p className="text-[10px] text-muted-foreground">Email cannot be changed here</p>
            </div>
            <Button onClick={handleSave} disabled={loading} className="rounded-xl gap-2">
              <Save className="h-4 w-4" /> {loading ? "Saving..." : "Save Changes"}
            </Button>
          </CardContent>
        </Card>
      </motion.div>

      {/* Change Password */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
        <Card className="glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Key className="h-4 w-4 text-warning" /> Change Password
            </CardTitle>
            <CardDescription>Update your account password</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>New Password</Label>
                  <Input className="rounded-xl" type="password" value={passwordForm.newPwd} onChange={(e) => setPasswordForm({ ...passwordForm, newPwd: e.target.value })} placeholder="••••••••" required minLength={6} />
                </div>
                <div className="space-y-2">
                  <Label>Confirm Password</Label>
                  <Input className="rounded-xl" type="password" value={passwordForm.confirm} onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })} placeholder="••••••••" required minLength={6} />
                </div>
              </div>
              <Button type="submit" variant="outline" className="rounded-xl gap-2" disabled={changingPwd}>
                <Key className="h-4 w-4" /> {changingPwd ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </motion.div>

      {/* Session Info */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
        <Card className="glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-accent" /> Active Session
            </CardTitle>
            <CardDescription>Current login session details</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-success/5 border border-success/10">
                <p className="text-[10px] text-muted-foreground uppercase">Status</p>
                <div className="flex items-center gap-1 mt-1">
                  <div className="h-2 w-2 rounded-full bg-success" />
                  <p className="text-xs font-semibold text-success">Active</p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-muted/30">
                <p className="text-[10px] text-muted-foreground uppercase">Provider</p>
                <p className="text-xs font-medium mt-1">Email/Password</p>
              </div>
              {sessionExpiry && (
                <div className="p-3 rounded-xl bg-muted/30">
                  <p className="text-[10px] text-muted-foreground uppercase">Expires</p>
                  <p className="text-xs font-medium mt-1">{sessionExpiry.toLocaleString()}</p>
                </div>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground mt-3">
              You can sign in on multiple devices simultaneously using the same credentials.
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* Data Export */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
        <Card className="glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Download className="h-4 w-4 text-primary" /> Data Export
            </CardTitle>
            <CardDescription>Download all your monitoring data</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Export all patients, alerts, and sensor readings as a JSON file for analysis or backup.
            </p>
            <Button onClick={handleExportData} disabled={exporting} variant="outline" className="rounded-xl gap-2">
              <Download className="h-4 w-4" /> {exporting ? "Exporting..." : "Export All Data"}
            </Button>
          </CardContent>
        </Card>
      </motion.div>

      {/* System Overview */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
        <Card className="glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent" /> System Overview
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-2 md:gap-4">
              <div className="text-center p-2.5 md:p-4 rounded-xl bg-primary/5 border border-primary/10">
                <Activity className="h-4 w-4 md:h-5 md:w-5 text-primary mx-auto mb-1" />
                <p className="text-lg md:text-2xl font-bold text-primary">{stats.patients}</p>
                <p className="text-[10px] md:text-xs text-muted-foreground">People</p>
              </div>
              <div className="text-center p-2.5 md:p-4 rounded-xl bg-warning/5 border border-warning/10">
                <Bell className="h-4 w-4 md:h-5 md:w-5 text-warning mx-auto mb-1" />
                <p className="text-lg md:text-2xl font-bold text-warning">{stats.alerts}</p>
                <p className="text-[10px] md:text-xs text-muted-foreground">Alerts</p>
              </div>
              <div className="text-center p-2.5 md:p-4 rounded-xl bg-accent/5 border border-accent/10">
                <Database className="h-4 w-4 md:h-5 md:w-5 text-accent mx-auto mb-1" />
                <p className="text-lg md:text-2xl font-bold text-accent">{stats.sensorReadings.toLocaleString()}</p>
                <p className="text-[10px] md:text-xs text-muted-foreground">Readings</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>



      {/* AI Engine — Admin only */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
        <Card className="glass rounded-2xl border-primary/20">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Brain className="h-4 w-4 text-primary" /> AI Engine
            </CardTitle>
            <CardDescription>Admin-only: Switch the analysis engine globally</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-3">
              Configure in the <a href="/admin" className="text-primary hover:underline">Admin Panel</a> for full control including per-patient overrides.
            </p>
          </CardContent>
        </Card>
      </motion.div>

      {/* About */}
      <Card className="glass rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base">About SafeWatch</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p><strong>Project:</strong> Elderly Action Recognition with Indoor Motion</p>
          <p><strong>Type:</strong> PFA — Biomedical Engineering Graduation Project</p>
          <p><strong>Stack:</strong> React + TypeScript + Lovable Cloud + AI (Gemini)</p>
          <p><strong>Features:</strong> Real-time IMU analysis, age-adapted AI fall detection, automated anomaly classification, multi-device caregiver access, emergency contacts</p>
          <p className="text-[10px] text-muted-foreground/50 pt-2 border-t border-border/30">
            Version 2.0 · © {new Date().getFullYear()} Biomedical Engineering PFA
          </p>
        </CardContent>
      </Card>
    </div>
  );
};

export default Settings;
