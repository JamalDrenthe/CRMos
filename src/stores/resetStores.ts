import { useCRMStore } from '@/stores/crmStore';
import { useRecruitmentStore } from '@/stores/recruitmentStore';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { useD2DStore } from '@/stores/d2dStore';
import { useQuotesStore } from '@/stores/quotesStore';
import { useEnhancedStore } from '@/stores/enhancedStore';

/**
 * Wist alle tenant-gebonden lokale Zustand stores (en daarmee stale persist-data)
 * bij uitloggen of sessiewissel, zodat data van een vorige gebruiker nooit zichtbaar blijft.
 */
export function clearAllTenantStores(): void {
  useCRMStore.getState().clearLocalStore();
  useRecruitmentStore.getState().clearLocalStore();
  useContactCenterStore.getState().clearLocalStore();
  useD2DStore.getState().clearLocalStore();
  useQuotesStore.getState().clearLocalStore();
  useEnhancedStore.getState().clearLocalStore();
}
