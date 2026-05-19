// src/lib/offlineApi.ts
// ═══════════════════════════════════════════════════════════════════
//  Offline-aware API client
//  When online  → fetch from backend, update cache
//  When offline → serve from cache, queue mutations for later sync
// ═══════════════════════════════════════════════════════════════════

import { supabase } from '@/integrations/supabase/client';
import {
  cachePatients, getCachedPatients,
  cacheAlerts,   getCachedAlerts,
  cacheSensorReadings, getCachedSensorReadings,
  cacheAIAnalysis,    getCachedAIAnalysis,
  addToSyncQueue,
  getCacheAge,
} from '@/hooks/useOfflineStorage';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const CACHE_TTL_MINUTES = 30; // serve cache if fresher than this

async function getToken(): Promise<string | null> {
  const res = await supabase.auth.getSession();
  return res.data.session?.access_token || null;
}

async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  timeout = 8000,
): Promise<T> {
  const token = await getToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    clearTimeout(timer);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(err.error || `Request failed: ${res.status}`);
    }
    return res.json();
  } catch (err: any) {
    clearTimeout(timer);
    throw err;
  }
}

function isOfflineError(err: any): boolean {
  return (
    !navigator.onLine ||
    err?.name === 'AbortError' ||
    err?.message?.includes('fetch') ||
    err?.message?.includes('network') ||
    err?.message?.includes('Failed to fetch')
  );
}

// ═══════════════════════════════════════════════════════════════════
//  PATIENTS
// ═══════════════════════════════════════════════════════════════════
export const offlinePatientsApi = {
  async list() {
    // Check if cache is fresh enough to use directly
    const cacheAge = getCacheAge('patients');
    if (cacheAge !== null && cacheAge < CACHE_TTL_MINUTES && !navigator.onLine) {
      return { patients: getCachedPatients(), fromCache: true };
    }

    try {
      const data = await apiFetch<{ patients: any[] }>('/api/patients');
      cachePatients(data.patients || []);
      return { ...data, fromCache: false };
    } catch (err) {
      if (isOfflineError(err)) {
        const cached = getCachedPatients();
        if (cached.length > 0) return { patients: cached, fromCache: true };
      }
      throw err;
    }
  },

  async create(payload: any) {
    try {
      return await apiFetch('/api/patients', { method: 'POST', body: JSON.stringify(payload) });
    } catch (err) {
      if (isOfflineError(err)) {
        // Optimistic local update + queue for sync
        const temp = { ...payload, id: `temp_${Date.now()}`, created_at: new Date().toISOString(), _pending: true };
        const cached = getCachedPatients();
        cachePatients([temp, ...cached]);
        addToSyncQueue({ type: 'POST', endpoint: '/api/patients', body: payload });
        return { patient: temp, queued: true };
      }
      throw err;
    }
  },

  async update(id: string, payload: any) {
    try {
      return await apiFetch(`/api/patients/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } catch (err) {
      if (isOfflineError(err)) {
        const cached = getCachedPatients().map(p => p.id === id ? { ...p, ...payload, _pending: true } : p);
        cachePatients(cached);
        addToSyncQueue({ type: 'PUT', endpoint: `/api/patients/${id}`, body: payload });
        return { patient: cached.find(p => p.id === id), queued: true };
      }
      throw err;
    }
  },
};

// ═══════════════════════════════════════════════════════════════════
//  ALERTS
// ═══════════════════════════════════════════════════════════════════
export const offlineAlertsApi = {
  async list(params?: any) {
    try {
      const q = new URLSearchParams();
      if (params?.patient_id)  q.set('patient_id', params.patient_id);
      if (params?.limit)       q.set('limit', String(params.limit || 50));
      const data = await apiFetch<{ alerts: any[] }>(`/api/alerts?${q}`);
      cacheAlerts(data.alerts || []);
      return { ...data, fromCache: false };
    } catch (err) {
      if (isOfflineError(err)) {
        let alerts = getCachedAlerts();
        if (params?.patient_id) alerts = alerts.filter((a: any) => a.patient_id === params.patient_id);
        return { alerts, fromCache: true };
      }
      throw err;
    }
  },

  async acknowledge(id: string) {
    try {
      return await apiFetch(`/api/alerts/${id}/acknowledge`, { method: 'PUT' });
    } catch (err) {
      if (isOfflineError(err)) {
        const cached = getCachedAlerts().map((a: any) => a.id === id ? { ...a, acknowledged: true } : a);
        cacheAlerts(cached);
        addToSyncQueue({ type: 'PUT', endpoint: `/api/alerts/${id}/acknowledge`, body: null });
        return { queued: true };
      }
      throw err;
    }
  },
};

// ═══════════════════════════════════════════════════════════════════
//  SENSOR DATA
// ═══════════════════════════════════════════════════════════════════
export const offlineSensorApi = {
  async recent(patientId: string, minutes = 30, limit = 200) {
    try {
      const data = await apiFetch<{ data: any[] }>(
        `/api/sensor/${patientId}/recent?minutes=${minutes}&limit=${limit}`
      );
      if (data.data?.length) cacheSensorReadings(patientId, data.data);
      return { ...data, fromCache: false };
    } catch (err) {
      if (isOfflineError(err)) {
        return { data: getCachedSensorReadings(patientId), fromCache: true };
      }
      throw err;
    }
  },

  async sendReading(payload: any) {
    try {
      return await apiFetch('/api/sensor/reading', { method: 'POST', body: JSON.stringify(payload) });
    } catch (err) {
      if (isOfflineError(err)) {
        // Store locally and queue for sync
        const tempReading = {
          ...payload,
          timestamp: new Date().toISOString(),
          magnitude: Math.sqrt(payload.ax**2 + payload.ay**2 + payload.az**2),
          _pending: true,
        };
        const patientId = payload.patient_id;
        if (patientId) cacheSensorReadings(patientId, [tempReading]);
        addToSyncQueue({ type: 'POST', endpoint: '/api/sensor/reading', body: payload });
        return { queued: true };
      }
      throw err;
    }
  },
};

// ═══════════════════════════════════════════════════════════════════
//  AI ANALYSIS
// ═══════════════════════════════════════════════════════════════════
export const offlineAnalysisApi = {
  async analyzeAnomaly(patientId: string, windowMinutes = 10) {
    try {
      const data = await apiFetch('/api/analysis/anomaly', {
        method: 'POST',
        body: JSON.stringify({ patient_id: patientId, window_minutes: windowMinutes }),
      });
      if (data?.analysis) cacheAIAnalysis(patientId, data);
      return { ...data, fromCache: false };
    } catch (err) {
      if (isOfflineError(err)) {
        const cached = getCachedAIAnalysis(patientId);
        if (cached) return { ...cached, fromCache: true };
        // Return a meaningful offline placeholder
        return {
          fromCache: true,
          analysis: {
            source: 'offline',
            classification: 'offline',
            risk_level: 'unknown',
            observations: [
              'No internet connection — showing last known analysis.',
              'Reconnect to run a fresh AI assessment.',
            ],
            recommendations: ['Ensure device is connected to internet for live analysis.'],
          },
          stats: null,
        };
      }
      throw err;
    }
  },
};
