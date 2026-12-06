import { confirmWrite } from '@/lib/persistAction';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Call, Campaign } from '@/types';
import {
  saveCallToFirestore,
  subscribeToCalls,
  saveCampaignToFirestore,
  deleteCampaignFromFirestore,
  subscribeToCampaigns,
} from '@/services/firestoreService';
import { useAuthStore } from '@/stores/authStore';
import { isFirebaseConfigured } from '@/lib/firebase';
import { getWriteOrgId } from '@/lib/companyAccess';

if (typeof window !== 'undefined') {
  window.localStorage.removeItem('crmos-contactcenter-storage');
  window.localStorage.removeItem('crmos-contact-center-storage');
}

const generateId = () => Math.random().toString(36).substring(2, 15);

interface ContactCenterState {
  calls: Call[];
  campaigns: Campaign[];
  activeCall: Call | null;
  selectedCampaign: Campaign | null;
  isMuted: boolean;
  isPaused: boolean;

  // Stats
  todayStats: {
    callsMade: number;
    callsCompleted: number;
    avgDuration: number;
    conversionRate: number;
  };

  // Actions
  setCalls: (calls: Call[]) => void;
  setCampaigns: (campaigns: Campaign[]) => void;
  clearLocalStore: () => void;
  syncWithFirestore: (orgId: string) => () => void;

  addCall: (call: Omit<Call, 'id'>) => Promise<Call | null>;
  updateCall: (id: string, updates: Partial<Call>) => void;
  endCall: (id: string, notes?: string, disposition?: string, rating?: number) => Promise<boolean>;

  addCampaign: (campaign: Omit<Campaign, 'id' | 'created_at' | 'updated_at'>) => Campaign;
  updateCampaign: (id: string, updates: Partial<Campaign>) => void;
  deleteCampaign: (id: string) => Promise<boolean>;
  startCampaign: (id: string) => void;
  pauseCampaign: (id: string) => void;
  completeCampaign: (id: string) => void;
  selectCampaign: (campaign: Campaign | null) => void;

  setActiveCall: (call: Call | null) => void;
  toggleMute: () => void;
  togglePause: () => void;

  getCallsByAgent: (agentId: string) => Call[];
  getCallsByCampaign: (campaignId: string) => Call[];
  getCallsByContact: (contactId: string) => Call[];
  getTodayCalls: (agentId: string) => Call[];

  updateTodayStats: (agentId: string) => void;
}

export const useContactCenterStore = create<ContactCenterState>()(
  persist(
    (set, get) => ({
      calls: [],
      campaigns: [],
      activeCall: null,
      selectedCampaign: null,
      isMuted: false,
      isPaused: false,
      todayStats: {
        callsMade: 0,
        callsCompleted: 0,
        avgDuration: 0,
        conversionRate: 0,
      },

      setCalls: (calls) => set({ calls }),
      setCampaigns: (campaigns) => set({ campaigns }),
      clearLocalStore: () =>
        set({
          calls: [],
          campaigns: [],
          activeCall: null,
          selectedCampaign: null,
          todayStats: { callsMade: 0, callsCompleted: 0, avgDuration: 0, conversionRate: 0 },
        }),

      syncWithFirestore: (orgId: string) => {
        if (!isFirebaseConfigured()) return () => {};
        const unsubs: (() => void)[] = [];

        const unsubCalls = subscribeToCalls(orgId, (firestoreCalls) => {
          set({ calls: firestoreCalls || [] });
        });
        unsubs.push(unsubCalls);

        const unsubCampaigns = subscribeToCampaigns(orgId, (firestoreCampaigns) => {
          set({ campaigns: firestoreCampaigns || [] });
        });
        unsubs.push(unsubCampaigns);

        return () => {
          unsubs.forEach((u) => u());
        };
      },

      addCall: async (callData) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId((callData as { org_id?: string }).org_id, authState.user, authState.organization);
        const newCall: Call = {
          ...callData,
          id: generateId(),
        };
        if (!await confirmWrite(saveCallToFirestore(newCall, orgId))) return null;
        set(state => ({ calls: [newCall, ...state.calls.filter(c => c.id !== newCall.id)] }));
        return newCall;
      },

      updateCall: (id, updates) => {
        set((state) => {
          const updatedCalls = state.calls.map((c) => (c.id === id ? { ...c, ...updates } : c));
          const updated = updatedCalls.find((c) => c.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            void confirmWrite(saveCallToFirestore(updated, orgId));
          }
          return { calls: updatedCalls };
        });
      },

      endCall: async (id, notes, disposition, rating) => {
        const { activeCall, calls } = get();
        const original = activeCall?.id === id ? activeCall : calls.find(c => c.id === id);
        if (!original) return false;
        const { user, organization } = useAuthStore.getState();
        const orgId = getWriteOrgId(original.org_id, user, organization);
        const ended_at = new Date().toISOString();
        const updated: Call = { ...original, org_id: orgId, ended_at, status: disposition === 'No Answer' ? 'missed' : 'completed',
          duration: Math.max(0, Math.round((Date.parse(ended_at) - Date.parse(original.started_at)) / 1000)), notes, disposition, rating };
        if (!await confirmWrite(saveCallToFirestore(updated, orgId))) return false;
        set(state => ({ calls: [updated, ...state.calls.filter(c => c.id !== id)], activeCall: null }));
        return true;
      },

      addCampaign: (campaignData) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId((campaignData as { org_id?: string }).org_id, authState.user, authState.organization);
        const newCampaign: Campaign = {
          ...campaignData,
          id: generateId(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        set((state) => ({ campaigns: [...state.campaigns, newCampaign] }));
        saveCampaignToFirestore(newCampaign, orgId);
        return newCampaign;
      },

      updateCampaign: (id, updates) => {
        set((state) => {
          const updatedCampaigns = state.campaigns.map((c) =>
            c.id === id ? { ...c, ...updates, updated_at: new Date().toISOString() } : c
          );
          const updated = updatedCampaigns.find((c) => c.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveCampaignToFirestore(updated, orgId);
          }
          return { campaigns: updatedCampaigns };
        });
      },

      deleteCampaign: async (id) => {
        if (!await confirmWrite(deleteCampaignFromFirestore(id))) return false;
        set((state) => ({
          campaigns: state.campaigns.filter((c) => c.id !== id),
        }));
        return true;
      },

      startCampaign: (id) => {
        set((state) => {
          const updatedCampaigns = state.campaigns.map((c) =>
            c.id === id ? { ...c, status: 'active' as const, updated_at: new Date().toISOString() } : c
          );
          const updated = updatedCampaigns.find((c) => c.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveCampaignToFirestore(updated, orgId);
          }
          return { campaigns: updatedCampaigns };
        });
      },

      pauseCampaign: (id) => {
        set((state) => {
          const updatedCampaigns = state.campaigns.map((c) =>
            c.id === id ? { ...c, status: 'paused' as const, updated_at: new Date().toISOString() } : c
          );
          const updated = updatedCampaigns.find((c) => c.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveCampaignToFirestore(updated, orgId);
          }
          return { campaigns: updatedCampaigns };
        });
      },

      completeCampaign: (id) => {
        set((state) => {
          const updatedCampaigns = state.campaigns.map((c) =>
            c.id === id ? { ...c, status: 'completed' as const, updated_at: new Date().toISOString() } : c
          );
          const updated = updatedCampaigns.find((c) => c.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveCampaignToFirestore(updated, orgId);
          }
          return { campaigns: updatedCampaigns };
        });
      },

      selectCampaign: (campaign) => set({ selectedCampaign: campaign }),

      setActiveCall: (call) => set({ activeCall: call }),

      toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),

      togglePause: () => set((state) => ({ isPaused: !state.isPaused })),

      getCallsByAgent: (agentId) => {
        return get().calls.filter((c) => c.agent_id === agentId);
      },

      getCallsByCampaign: (campaignId) => {
        return get().calls.filter((c) => c.campaign_id === campaignId);
      },

      getCallsByContact: (contactId) => {
        return get().calls.filter((c) => c.contact_id === contactId);
      },

      getTodayCalls: (agentId) => {
        const today = new Date().toISOString().split('T')[0];
        return get().calls.filter(
          (c) => c.agent_id === agentId && c.started_at.startsWith(today)
        );
      },

      updateTodayStats: (agentId) => {
        const todayCalls = get().getTodayCalls(agentId);
        const completedCalls = todayCalls.filter((c) => c.status === 'completed');
        const avgDuration =
          completedCalls.length > 0
            ? completedCalls.reduce((sum, c) => sum + (c.duration || 0), 0) / completedCalls.length
            : 0;
        const conversionRate =
          completedCalls.length > 0
            ? (completedCalls.filter((c) => c.disposition === 'Interested').length /
                completedCalls.length) *
              100
            : 0;

        set({
          todayStats: {
            callsMade: todayCalls.length,
            callsCompleted: completedCalls.length,
            avgDuration: Math.round(avgDuration),
            conversionRate: Math.round(conversionRate),
          },
        });
      },
    }),
    {
      name: 'crmos-contactcenter-live-v3',
    }
  )
);
