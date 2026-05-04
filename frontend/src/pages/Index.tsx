import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Heart, Shield, Brain, Activity, Wifi, Bell, ArrowRight, ChevronDown,
  Smartphone, BarChart3, Users, Zap, HeartPulse, Lock, Gauge, BellRing
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.12, duration: 0.6, ease: "easeOut" as const } }),
};

const features = [
  { icon: Activity, title: "Real-Time IMU Monitoring", desc: "Stream accelerometer & gyroscope data from phone or ESP32 at up to 50 Hz with live magnitude tracking.", color: "text-sky" },
  { icon: Brain, title: "AI Clinical Analysis", desc: "Google Gemini LLM performs age-adapted movement classification with clinical observations and recommendations.", color: "text-lavender" },
  { icon: BellRing, title: "Smart Notifications", desc: "Fall detection triggers SMS & email alerts to emergency contacts within seconds. Configurable thresholds per age group.", color: "text-peach" },
  { icon: Shield, title: "Row-Level Security", desc: "PostgreSQL RLS ensures caregivers only access their own patients' data. Zero data leakage by design.", color: "text-mint" },
  { icon: Smartphone, title: "Hardware Agnostic", desc: "Works with any device that sends IMU data — phone browser, ESP32, Arduino, or custom wearable.", color: "text-primary" },
  { icon: BarChart3, title: "Clinical Dashboard", desc: "Professional monitoring dashboard with risk gauges, activity timelines, 3D sensor visualization, and trend charts.", color: "text-warning" },
];

const steps = [
  { num: "01", title: "Connect Sensor", desc: "Open the sensor page on a phone or configure your ESP32 to POST IMU readings.", icon: Wifi },
  { num: "02", title: "Assign Patient", desc: "Create a patient profile with age group and medical notes for age-adapted thresholds.", icon: Users },
  { num: "03", title: "Monitor in Real-Time", desc: "View live data, AI classifications, and receive instant alerts on the clinical dashboard.", icon: Gauge },
];

const Index = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [user, loading, navigate]);

  return (
    <div className="min-h-screen bg-background overflow-x-hidden">
      {/* Nav */}
      <nav className="fixed top-0 w-full z-50 bg-background/80 backdrop-blur-xl border-b border-border/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-primary/15 flex items-center justify-center">
              <HeartPulse className="h-4 w-4 text-primary" />
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight">SafeWatch</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/login">
              <Button variant="ghost" size="sm" className="rounded-xl text-xs sm:text-sm h-8 sm:h-9">Sign In</Button>
            </Link>
            <Link to="/login">
              <Button size="sm" className="rounded-xl text-xs sm:text-sm px-4 sm:px-5 h-8 sm:h-9">Get Started</Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-24 pb-12 sm:pt-36 sm:pb-24 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div initial="hidden" animate="visible" variants={fadeUp} custom={0}>
            <div className="inline-flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-[10px] sm:text-xs font-medium mb-5 sm:mb-6">
              <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              Biomedical Engineering PFA Project
            </div>
          </motion.div>

          <motion.h1
            initial="hidden" animate="visible" variants={fadeUp} custom={1}
            className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1] mb-4 sm:mb-5"
          >
            Intelligent{" "}
            <span className="text-primary">Fall Detection</span>
            <br className="hidden sm:block" />
            {" "}for Elderly Care
          </motion.h1>

          <motion.p
            initial="hidden" animate="visible" variants={fadeUp} custom={2}
            className="text-muted-foreground text-sm sm:text-lg max-w-2xl mx-auto mb-6 sm:mb-8 leading-relaxed px-2"
          >
            Real-time IoT monitoring powered by AI clinical analysis. SafeWatch combines IMU sensor data with Google Gemini to detect falls, classify movements, and alert caregivers — all with age-adapted thresholds.
          </motion.p>

          <motion.div
            initial="hidden" animate="visible" variants={fadeUp} custom={3}
            className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3"
          >
            <Link to="/login" className="w-full sm:w-auto">
              <Button size="lg" className="rounded-xl px-8 text-sm font-semibold h-11 sm:h-12 gap-2 w-full sm:w-auto">
                Start Monitoring <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <a href="#features" className="w-full sm:w-auto">
              <Button variant="outline" size="lg" className="rounded-xl px-8 text-sm h-11 sm:h-12 gap-2 w-full sm:w-auto">
                Learn More <ChevronDown className="h-4 w-4" />
              </Button>
            </a>
          </motion.div>

          {/* Stats */}
          <motion.div
            initial="hidden" animate="visible" variants={fadeUp} custom={4}
            className="grid grid-cols-3 gap-4 sm:gap-6 max-w-md sm:max-w-lg mx-auto mt-10 sm:mt-14"
          >
            {[
              { value: "<1s", label: "Fall Detection" },
              { value: "10+", label: "Classifications" },
              { value: "4", label: "Age Profiles" },
            ].map((s) => (
              <div key={s.label} className="text-center">
                <p className="text-xl sm:text-3xl font-extrabold text-primary">{s.value}</p>
                <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">{s.label}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Architecture Flow */}
      <section className="py-8 sm:py-12 px-4 border-y border-border/40 bg-muted/30">
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-0 text-sm">
            {[
              { icon: Smartphone, label: "Phone / ESP32" },
              { icon: Wifi, label: "Edge Function" },
              { icon: Brain, label: "Gemini AI" },
              { icon: BarChart3, label: "Dashboard" },
            ].map((item, i) => (
              <div key={item.label} className="flex items-center gap-2 sm:gap-0">
                <div className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-card border border-border/60">
                  <item.icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
                  <span className="font-medium text-[10px] sm:text-xs">{item.label}</span>
                </div>
                {i < 3 && (
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground mx-1.5 sm:mx-2 hidden sm:block" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-14 sm:py-20 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-10 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-2 sm:mb-3">
              Built for Clinical Precision
            </h2>
            <p className="text-muted-foreground text-sm max-w-xl mx-auto px-2">
              Every component is designed for healthcare-grade reliability, from sensor ingestion to AI-powered clinical insights.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.5 }}
                className="group p-4 sm:p-6 rounded-2xl border border-border/50 bg-card/60 hover:bg-card hover:shadow-lg hover:border-primary/20 transition-all duration-300"
              >
                <f.icon className={`h-6 w-6 sm:h-8 sm:w-8 ${f.color} mb-3 sm:mb-4`} />
                <h3 className="font-bold text-xs sm:text-sm mb-1.5 sm:mb-2">{f.title}</h3>
                <p className="text-muted-foreground text-[10px] sm:text-xs leading-relaxed">{f.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-14 sm:py-20 px-4 bg-muted/20">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-10 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-2 sm:mb-3">
              Three Steps to Safety
            </h2>
            <p className="text-muted-foreground text-sm max-w-lg mx-auto px-2">
              From sensor setup to real-time monitoring in minutes.
            </p>
          </div>

          <div className="space-y-3 sm:space-y-6">
            {steps.map((step, i) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.15, duration: 0.5 }}
                className="flex gap-3 sm:gap-5 items-start p-4 sm:p-5 rounded-2xl bg-card border border-border/50"
              >
                <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <step.icon className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-0.5 sm:mb-1">
                    <span className="text-[10px] sm:text-xs font-bold text-primary/60">{step.num}</span>
                    <h3 className="font-bold text-xs sm:text-sm">{step.title}</h3>
                  </div>
                  <p className="text-muted-foreground text-[10px] sm:text-xs leading-relaxed">{step.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-14 sm:py-20 px-4">
        <div className="max-w-2xl mx-auto text-center">
          <div className="p-6 sm:p-10 rounded-3xl bg-primary/5 border border-primary/15">
            <Users className="h-8 w-8 sm:h-10 sm:w-10 text-primary mx-auto mb-3 sm:mb-4" />
            <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight mb-2 sm:mb-3">
              Ready to Monitor?
            </h2>
            <p className="text-muted-foreground text-xs sm:text-sm mb-5 sm:mb-6 max-w-md mx-auto px-2">
              Create an account, add your patients, and start receiving real-time fall detection alerts powered by clinical AI.
            </p>
            <Link to="/login">
              <Button size="lg" className="rounded-xl px-8 sm:px-10 h-11 sm:h-12 text-sm font-semibold gap-2">
                Get Started Free <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/40 py-6 sm:py-8 px-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-[10px] sm:text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-3.5 w-3.5 text-primary" />
            <span>SafeWatch — Biomedical Engineering PFA 2026</span>
          </div>
          <p>Built with React, Supabase &amp; Google Gemini AI</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
