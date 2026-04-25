import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Heart, Shield, Activity, Brain, Eye, EyeOff, ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: window.location.origin, data: { name } },
        });
        if (error) throw error;
        toast.success("Account created! You can now sign in.");
        setIsSignUp(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate("/dashboard");
      }
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) { toast.error("Enter your email first"); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success("Password reset email sent! Check your inbox.");
      setIsForgotPassword(false);
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left hero panel */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-sidebar items-center justify-center p-12">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-20 left-20 w-72 h-72 rounded-full bg-primary blur-3xl" />
          <div className="absolute bottom-20 right-20 w-96 h-96 rounded-full bg-accent blur-3xl" />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="relative z-10 max-w-md text-sidebar-foreground"
        >
          <div className="h-16 w-16 rounded-2xl bg-primary/20 flex items-center justify-center mb-8">
            <Heart className="h-8 w-8 text-primary" />
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight mb-4">SafeWatch</h1>
          <p className="text-lg text-sidebar-foreground/70 mb-2">
            Elderly Action Recognition & Indoor Motion Monitoring
          </p>
          <p className="text-sm text-sidebar-foreground/50 mb-10">
            Personalized Alzheimer's patient monitoring powered by AI-driven inertial sensor analysis. A Biomedical Engineering PFA Project.
          </p>
          <div className="grid grid-cols-2 gap-4">
            {[
              { icon: Activity, title: "Real-time Monitoring", desc: "IMU sensor data analysis" },
              { icon: Brain, title: "AI Classification", desc: "Age-adapted activity recognition" },
              { icon: Shield, title: "Fall Detection", desc: "Instant caregiver alerts" },
              { icon: Heart, title: "Family Care", desc: "Multi-device secure access" },
            ].map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.15 }}
                className="p-3 rounded-xl bg-sidebar-accent/50 border border-sidebar-border"
              >
                <f.icon className="h-4 w-4 text-primary mb-2" />
                <p className="text-xs font-semibold">{f.title}</p>
                <p className="text-[10px] text-sidebar-foreground/50">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md space-y-8"
        >
          <div className="text-center lg:hidden space-y-2">
            <div className="flex justify-center mb-4">
              <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                <Heart className="h-7 w-7 text-primary" />
              </div>
            </div>
            <h1 className="text-3xl font-bold tracking-tight">SafeWatch</h1>
            <p className="text-muted-foreground text-sm">Elderly Motion Monitoring System</p>
          </div>

          <Card className="glass rounded-2xl shadow-lg">
            <CardHeader>
              <CardTitle className="text-xl">
                {isForgotPassword ? "Reset Password" : isSignUp ? "Create Account" : "Welcome Back"}
              </CardTitle>
              <CardDescription>
                {isForgotPassword
                  ? "Enter your email to receive a reset link"
                  : isSignUp
                  ? "Register as a caregiver to monitor your family"
                  : "Sign in to your monitoring dashboard"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isForgotPassword ? (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="email">Email Address</Label>
                    <Input className="rounded-xl" id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="caregiver@hospital.com" required />
                  </div>
                  <Button type="submit" className="w-full rounded-xl h-11 text-sm font-semibold" disabled={loading}>
                    {loading ? "Sending..." : "Send Reset Link"}
                  </Button>
                  <button type="button" onClick={() => setIsForgotPassword(false)} className="flex items-center gap-1 text-sm text-primary hover:underline w-full justify-center">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
                  </button>
                </form>
              ) : (
                <>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {isSignUp && (
                      <div className="space-y-2">
                        <Label htmlFor="name">Full Name</Label>
                        <Input className="rounded-xl" id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Dr. Ahmed Benali" required />
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="email">Email Address</Label>
                      <Input className="rounded-xl" id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="caregiver@hospital.com" required />
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        {!isSignUp && (
                          <button type="button" onClick={() => setIsForgotPassword(true)} className="text-[11px] text-primary hover:underline">
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Input className="rounded-xl pr-10" id="password" type={showPwd ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required minLength={6} />
                        <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                          {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <Button type="submit" className="w-full rounded-xl h-11 text-sm font-semibold" disabled={loading}>
                      {loading ? "Loading..." : isSignUp ? "Create Account" : "Sign In"}
                    </Button>
                  </form>
                  <div className="mt-4 text-center">
                    <button type="button" onClick={() => setIsSignUp(!isSignUp)} className="text-sm text-primary hover:underline">
                      {isSignUp ? "Already have an account? Sign in" : "Need an account? Sign up"}
                    </button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <p className="text-center text-[10px] text-muted-foreground/50">
            PFA Project — Biomedical Engineering © {new Date().getFullYear()}
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
