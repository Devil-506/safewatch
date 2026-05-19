import { Toaster } from "@/components/ui/toaster";
import { OfflineBanner } from "@/components/OfflineBanner";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Patients from "./pages/Patients";
import PatientDetail from "./pages/PatientDetail";
import Alerts from "./pages/Alerts";
import Settings from "./pages/Settings";
import DeviceConnection from "./pages/DeviceConnection";
import Devices from "./pages/Devices";
import TeamManagement from "./pages/TeamManagement";
import AdminDashboard from "./pages/AdminDashboard";
import MobileSensor from "./pages/MobileSensor";
import AIAssistant from "./pages/AIAssistant";
import LocationTracking from "./pages/LocationTracking";
import NotFound from "./pages/NotFound";
import DashboardLayout from "./components/DashboardLayout";
import AdminGuard from "./components/AdminGuard";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/dashboard" element={<DashboardLayout><Dashboard /></DashboardLayout>} />
          <Route path="/patients" element={<DashboardLayout><Patients /></DashboardLayout>} />
          <Route path="/patients/:id" element={<DashboardLayout><PatientDetail /></DashboardLayout>} />
          <Route path="/alerts" element={<DashboardLayout><Alerts /></DashboardLayout>} />
          <Route path="/devices" element={<DashboardLayout><DeviceConnection /></DashboardLayout>} />
          <Route path="/devices/manage" element={<DashboardLayout><Devices /></DashboardLayout>} />
          <Route path="/admin" element={<DashboardLayout><AdminGuard><AdminDashboard /></AdminGuard></DashboardLayout>} />
          <Route path="/team" element={<DashboardLayout><AdminGuard><TeamManagement /></AdminGuard></DashboardLayout>} />
          <Route path="/settings" element={<DashboardLayout><Settings /></DashboardLayout>} />
          <Route path="/ai-assistant" element={<DashboardLayout><AIAssistant /></DashboardLayout>} />
          <Route path="/location" element={<DashboardLayout><LocationTracking /></DashboardLayout>} />
          <Route path="/sensor" element={<MobileSensor />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
