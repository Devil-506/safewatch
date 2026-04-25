// src/App.tsx
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { Loader2, Activity, Users, Bell, Brain, Settings, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';

// Pages
import Dashboard     from '@/pages/Dashboard';
import Patients      from '@/pages/Patients';
import Alerts        from '@/pages/Alerts';
import AIAssistant   from '@/pages/AIAssistant';
import AdminDashboard from '@/pages/AdminDashboard';
import SettingsPage  from '@/pages/Settings';
import AuthPage      from '@/pages/Auth';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

// ── Layout ──────────────────────────────────────────────────────────
function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { isAdmin } = useAuth();

  const navItems = [
    { to: '/',          icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/patients',  icon: Users,           label: 'Patients'  },
    { to: '/alerts',    icon: Bell,            label: 'Alerts'    },
    { to: '/ai',        icon: Brain,           label: 'AI'        },
    ...(isAdmin ? [{ to: '/admin', icon: ShieldCheck, label: 'Admin' }] : []),
    { to: '/settings',  icon: Settings,        label: 'Settings'  },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top header */}
      <header className="fixed top-0 left-0 right-0 z-50 h-14 border-b border-border/30 bg-background/80 backdrop-blur-xl flex items-center px-4 gap-3">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-xl bg-primary flex items-center justify-center">
            <Activity className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="font-bold text-sm tracking-tight">SafeWatch</span>
        </div>
        <div className="flex-1" />
        <span className="text-[10px] text-muted-foreground hidden sm:block">Alzheimer Monitoring System</span>
      </header>

      {/* Main content */}
      <main className="flex-1 pt-14 pb-20 px-4 max-w-5xl mx-auto w-full">
        <div className="py-4">{children}</div>
      </main>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border/30 bg-background/90 backdrop-blur-xl">
        <div className="flex items-center justify-around max-w-md mx-auto h-16 px-2">
          {navItems.map(({ to, icon: Icon, label }) => {
            const active = location.pathname === to;
            return (
              <Link key={to} to={to} className="flex flex-col items-center gap-0.5 min-w-[48px] py-1 group">
                <motion.div
                  whileTap={{ scale: 0.85 }}
                  className={`h-8 w-8 rounded-xl flex items-center justify-center transition-all ${
                    active ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground group-hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </motion.div>
                <span className={`text-[9px] font-medium ${active ? 'text-primary' : 'text-muted-foreground'}`}>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

// ── Protected route ─────────────────────────────────────────────────
function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary/40" />
    </div>
  );
  if (!user) return <Navigate to="/auth" replace />;
  return <Layout>{children}</Layout>;
}

// ── Admin-only route ────────────────────────────────────────────────
function AdminOnly({ children }: { children: React.ReactNode }) {
  const { isAdmin, loading } = useAuth();
  if (loading) return null;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// ── App ──────────────────────────────────────────────────────────────
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/" element={<Protected><Dashboard /></Protected>} />
            <Route path="/patients" element={<Protected><Patients /></Protected>} />
            <Route path="/alerts" element={<Protected><Alerts /></Protected>} />
            <Route path="/ai" element={<Protected><AIAssistant /></Protected>} />
            <Route path="/admin" element={<Protected><AdminOnly><AdminDashboard /></AdminOnly></Protected>} />
            <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster position="top-center" richColors closeButton />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
