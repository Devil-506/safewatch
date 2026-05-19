// src/components/OfflineBanner.tsx
// Shows offline/syncing status and pending operations count
import { OfflineBanner } from '@/components/OfflineBanner';
import { useNetworkStatus, useAutoSync } from '@/hooks/useOfflineStorage';
import { WifiOff, Wifi, RefreshCw, CloudOff, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';

export default function OfflineBanner() {
  const { isOnline }                         = useNetworkStatus();
  const { syncing, pendingOps, lastSync }    = useAutoSync();
  const [showSyncedMsg, setShowSyncedMsg]    = useState(false);

  useEffect(() => {
    if (lastSync) {
      setShowSyncedMsg(true);
      const t = setTimeout(() => setShowSyncedMsg(false), 3000);
      return () => clearTimeout(t);
    }
  }, [lastSync]);

  return (
    <AnimatePresence>
      {/* Offline banner */}
      {!isOnline && (
        <motion.div
          key="offline"
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -40 }}
          className="fixed top-14 left-0 right-0 z-50 flex items-center justify-center gap-2 px-4 py-2 bg-yellow-500/90 backdrop-blur-sm text-yellow-950 text-xs font-medium"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Offline mode — showing cached data</span>
          {pendingOps > 0 && (
            <span className="ml-2 bg-yellow-900/20 rounded-full px-2 py-0.5 text-[10px]">
              {pendingOps} change{pendingOps > 1 ? 's' : ''} pending sync
            </span>
          )}
        </motion.div>
      )}

      {/* Syncing banner */}
      {isOnline && syncing && (
        <motion.div
          key="syncing"
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -40 }}
          className="fixed top-14 left-0 right-0 z-50 flex items-center justify-center gap-2 px-4 py-2 bg-primary/90 backdrop-blur-sm text-primary-foreground text-xs font-medium"
        >
          <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>Syncing {pendingOps} offline change{pendingOps > 1 ? 's' : ''}…</span>
        </motion.div>
      )}

      {/* Synced confirmation */}
      {isOnline && showSyncedMsg && !syncing && (
        <motion.div
          key="synced"
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -40 }}
          className="fixed top-14 left-0 right-0 z-50 flex items-center justify-center gap-2 px-4 py-2 bg-green-600/90 backdrop-blur-sm text-white text-xs font-medium"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>Back online — all data synced successfully</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
