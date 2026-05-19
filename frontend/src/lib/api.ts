// src/lib/api.ts
// ═══════════════════════════════════════════════════════════════════
//  SafeWatch API Client
//  All backend calls go through here — never call backend directly
//  from components. Handles auth headers automatically.
// ═══════════════════════════════════════════════════════════════════

import { supabase } from '@/integrations/supabase/client';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

// Warn in production if the API URL isn't configured
if (!import.meta.env.VITE_API_URL && import.meta.env.PROD) {
  console.error(
    '[SafeWatch] VITE_API_URL is not set!\n' +
    'Add it to Vercel → Settings → Environment Variables:\n' +
    '  VITE_API_URL = https://your-backend.onrender.com'
  );
}

// ── Get current session token ────────────────────────────────────
async function getToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

// ── Base fetch wrapper ───────────────────────────────────────────
async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getToken();

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `Request failed: ${res.status}`);
  }

  return res.json();
}

// ═══════════════════════════════════════════════════════════════════
//  AUTH
// ═══════════════════════════════════════════════════════════════════
export const authApi = {
  me: () => apiFetch('/api/auth/me'),
};

// ═══════════════════════════════════════════════════════════════════
//  PATIENTS
// ═══════════════════════════════════════════════════════════════════
export const patientsApi = {
  list: () => apiFetch<{ patients: any[] }>('/api/patients'),

  get: (id: string) => apiFetch<{ patient: any }>(`/api/patients/${id}`),

  create: (data: {
    name: string; age?: number; age_group?: string;
    condition_notes?: string; device_id?: string;
    emergency_contact_name?: string; emergency_contact_phone?: string;
  }) => apiFetch<{ patient: any }>('/api/patients', { method: 'POST', body: JSON.stringify(data) }),

  update: (id: string, data: any) =>
    apiFetch<{ patient: any }>(`/api/patients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  delete: (id: string) =>
    apiFetch(`/api/patients/${id}`, { method: 'DELETE' }),
};

// ═══════════════════════════════════════════════════════════════════
//  SENSOR DATA
// ═══════════════════════════════════════════════════════════════════
export const sensorApi = {
  sendReading: (data: {
    patient_id?: string; device_id?: string;
    ax: number; ay: number; az: number;
    gx: number; gy: number; gz: number;
  }) => apiFetch('/api/sensor/reading', { method: 'POST', body: JSON.stringify(data) }),

  recent: (patientId: string, minutes = 30, limit = 200) =>
    apiFetch<{ data: any[] }>(`/api/sensor/${patientId}/recent?minutes=${minutes}&limit=${limit}`),
};

// ═══════════════════════════════════════════════════════════════════
//  ANALYSIS (LSTM or LLM — selected by admin)
// ═══════════════════════════════════════════════════════════════════
export const analysisApi = {
  analyzeAnomaly: (patientId: string, windowMinutes = 10) =>
    apiFetch('/api/analysis/anomaly', {
      method: 'POST',
      body: JSON.stringify({ patient_id: patientId, window_minutes: windowMinutes }),
    }),

  history: (patientId: string, limit = 20) =>
    apiFetch<{ data: any[] }>(`/api/analysis/history/${patientId}?limit=${limit}`),
};

// ═══════════════════════════════════════════════════════════════════
//  ALERTS
// ═══════════════════════════════════════════════════════════════════
export const alertsApi = {
  list: (params?: { patient_id?: string; severity?: string; acknowledged?: boolean; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.patient_id)   q.set('patient_id', params.patient_id);
    if (params?.severity)     q.set('severity', params.severity);
    if (params?.acknowledged !== undefined) q.set('acknowledged', String(params.acknowledged));
    if (params?.limit)        q.set('limit', String(params.limit));
    return apiFetch<{ alerts: any[] }>(`/api/alerts?${q.toString()}`);
  },

  acknowledge: (id: string) =>
    apiFetch(`/api/alerts/${id}/acknowledge`, { method: 'PUT' }),

  acknowledgeAll: (patientId?: string) =>
    apiFetch('/api/alerts/acknowledge-all', {
      method: 'PUT',
      body: JSON.stringify({ patient_id: patientId }),
    }),
};

// ═══════════════════════════════════════════════════════════════════
//  AI CHAT (streaming)
// ═══════════════════════════════════════════════════════════════════
export const aiChatApi = {
  /** Returns a ReadableStream for SSE streaming */
  chat: async (messages: { role: string; content: string }[], patientId?: string): Promise<Response> => {
    const token = await getToken();
    return fetch(`${BASE_URL}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ messages, patient_id: patientId }),
    });
  },

  getMode: (patientId: string) =>
    apiFetch<{ mode: string; patient_id: string }>(`/api/ai/mode/${patientId}`),
};

// ═══════════════════════════════════════════════════════════════════
//  ADMIN
// ═══════════════════════════════════════════════════════════════════
export const adminApi = {
  stats: () => apiFetch('/api/admin/stats'),

  getAIMode: () => apiFetch<{ global_mode: string; patient_overrides: Record<string, string> }>('/api/admin/ai-mode'),

  setAIMode: (mode: 'lstm' | 'llm' | 'auto', patientId?: string) =>
    apiFetch('/api/admin/ai-mode', {
      method: 'PUT',
      body: JSON.stringify({ mode, patient_id: patientId }),
    }),

  getSettings: () => apiFetch<{ settings: any[] }>('/api/admin/settings'),

  updateSetting: (key: string, value: string) =>
    apiFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    }),

  getUsers: () => apiFetch<{ users: any[] }>('/api/admin/users'),

  updateUserRole: (id: string, role: 'admin' | 'caregiver') =>
    apiFetch(`/api/admin/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role }),
    }),

  deleteUser: (id: string) =>
    apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' }),
};

// ═══════════════════════════════════════════════════════════════════
//  NOTIFY
// ═══════════════════════════════════════════════════════════════════
export const notifyApi = {
  emergency: (data: {
    patient_id: string; alert_type: string;
    severity: string; message: string; classification?: string;
  }) => apiFetch('/api/notify/emergency', { method: 'POST', body: JSON.stringify(data) }),
};

export default {
  auth: authApi,
  patients: patientsApi,
  sensor: sensorApi,
  analysis: analysisApi,
  alerts: alertsApi,
  ai: aiChatApi,
  admin: adminApi,
  notify: notifyApi,
};
