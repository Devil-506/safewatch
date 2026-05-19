import { useState, useEffect } from "react";
import { OfflineBanner } from "@/components/OfflineBanner";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Heart, LayoutDashboard, Users, Bell, LogOut, Menu, X, Settings, ChevronLeft, PlugZap, Shield, Loader2, Cpu, UsersRound, ShieldCheck, Brain, MapPin } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import NotificationCenter from "@/components/NotificationCenter";

const navItems = [
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "/patients", label: "My People", icon: Users },
  { path: "/alerts", label: "Alerts & AI", icon: Bell },
  { path: "/ai-assistant", label: "AI Assistant", icon: Brain },
  { path: "/location", label: "Location", icon: MapPin },
  { path: "/devices", label: "Device Connect", icon: PlugZap },
  { path: "/devices/manage", label: "Devices", icon: Cpu },
  { path: "/settings", label: "Settings", icon: Settings },
];

const adminNavItems = [
  { path: "/admin", label: "Admin Panel", icon: ShieldCheck },
  { path: "/team", label: "Team", icon: UsersRound },
];

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [profile, setProfile] = useState<{ name: string; role: string } | null>(null);

  // Auth guard: redirect to login if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      navigate("/login", { replace: true });
    }
  }, [user, loading, navigate]);

  // Fetch profile for role display
  useEffect(() => {
    if (!user) return;
    supabase.from("profiles").select("name, role").eq("id", user.id).single()
      .then(({ data }) => { if (data) setProfile(data); });
  }, [user]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/login");
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  // Show loading while checking auth
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Don't render if not authenticated
  if (!user) return null;

  const initials = profile?.name
    ? profile.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)
    : user?.email?.slice(0, 2).toUpperCase() || "SW";

  const roleBadge = profile?.role === "admin" ? "Admin" : "Caregiver";

  return (
    <div className="min-h-screen flex bg-background">
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-foreground/20 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 bg-sidebar text-sidebar-foreground flex flex-col transition-all duration-300 lg:static",
        collapsed ? "w-[72px]" : "w-64",
        sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      )}>
        <div className={cn("p-4 flex items-center gap-3 border-b border-sidebar-border", collapsed && "justify-center")}>
          <div className="h-10 w-10 rounded-2xl bg-primary/20 flex items-center justify-center shrink-0">
            <Heart className="h-5 w-5 text-primary" />
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <h1 className="font-bold text-sm tracking-wide">SafeWatch</h1>
              <p className="text-[10px] text-sidebar-foreground/50 truncate">Alzheimer Monitoring</p>
            </div>
          )}
          <button className="lg:hidden ml-auto" onClick={() => setSidebarOpen(false)}>
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* User info */}
        {!collapsed && (
          <div className="px-4 py-3 border-b border-sidebar-border">
            <div className="flex items-center gap-2">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary/20 text-primary text-xs font-semibold">{initials}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{profile?.name || "Caregiver"}</p>
                <div className="flex items-center gap-1">
                  <Badge variant="secondary" className="text-[9px] rounded-full px-1.5 py-0 h-4 bg-sidebar-accent text-sidebar-foreground/60">
                    <Shield className="h-2.5 w-2.5 mr-0.5" />{roleBadge}
                  </Badge>
                </div>
              </div>
            </div>
          </div>
        )}

        <nav className="flex-1 p-2 space-y-0.5 mt-1 overflow-y-auto">
          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-150",
                collapsed && "justify-center px-0",
                location.pathname === item.path
                  ? "bg-sidebar-accent text-sidebar-primary font-semibold"
                  : "text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && item.label}
            </Link>
          ))}

          {/* Admin-only section */}
          {profile?.role === "admin" && (
            <>
              {!collapsed && (
                <div className="pt-3 pb-1 px-3">
                  <p className="text-[9px] font-semibold uppercase tracking-widest text-sidebar-foreground/30">Admin</p>
                </div>
              )}
              {collapsed && <div className="border-t border-sidebar-border my-2" />}
              {adminNavItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setSidebarOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-150",
                    collapsed && "justify-center px-0",
                    location.pathname === item.path
                      ? "bg-sidebar-accent text-sidebar-primary font-semibold"
                      : "text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && item.label}
                </Link>
              ))}
            </>
          )}
        </nav>

        <div className="p-2 border-t border-sidebar-border space-y-1">
          <ThemeToggle collapsed={collapsed} />
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden lg:flex w-full items-center gap-3 px-3 py-2 rounded-xl text-xs text-sidebar-foreground/40 hover:text-sidebar-foreground hover:bg-sidebar-accent/30 transition-colors"
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
            {!collapsed && "Collapse"}
          </button>
          <Button variant="ghost" size="sm" className={cn("w-full justify-start text-sidebar-foreground/50 hover:text-sidebar-foreground rounded-xl", collapsed && "justify-center px-0")} onClick={handleLogout}>
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="ml-2">Sign Out</span>}
          </Button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-border/50 flex items-center px-4 gap-3 bg-card/50 backdrop-blur-sm sticky top-0 z-30">
          <button className="lg:hidden" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <h2 className="font-semibold text-sm truncate">
            {navItems.find((i) => i.path === location.pathname)?.label || "Dashboard"}
          </h2>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-[10px] text-muted-foreground hidden sm:block">
              Biomedical Engineering PFA
            </span>
            <NotificationCenter />
          </div>
        </header>
        <OfflineBanner />
      <main className="flex-1 p-4 md:p-6 overflow-auto">{children}</main>
      </div>
    </div>
  );
};

export default DashboardLayout;
