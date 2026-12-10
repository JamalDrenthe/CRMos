import { confirmWrite } from '@/lib/persistAction';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Call, Campaign, CallList, CallListItemStatus } from '@/types';
import {
  saveCallToFirestore,
  subscribeToCalls,
  saveCampaignToFirestore,
  deleteCampaignFromFirestore,
  subscribeToCampaigns,
  saveCallListToFirestore,
  deleteCallListFromFirestore,
  subscribeToCallLists,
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
  callLists: CallList[];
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
  setCallLists: (callLists: CallList[]) => void;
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

  addCallList: (data: { name: string; description?: string; contactIds?: string[] }) => Promise<CallList | null>;
  updateCallList: (id: string, updates: Partial<CallList>) => Promise<boolean>;
  deleteCallList: (id: string) => Promise<boolean>;
  addContactsToCallList: (listId: string, contactIds: string[]) => Promise<boolean>;
  removeContactFromCallList: (listId: string, contactId: string) => Promise<boolean>;
  updateCallListItemStatus: (
    listId: string,
    contactId: string,
    status: CallListItemStatus,
    notes?: string
  ) => Promise<boolean>;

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
      callLists: [],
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
      setCallLists: (callLists) => set({ callLists }),
      clearLocalStore: () =>
        set({
          calls: [],
          campaigns: [],
          callLists: [],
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

        const unsubCallLists = subscribeToCallLists(orgId, (firestoreCallLists) => {
          set({ callLists: firestoreCallLists || [] });
        });
        unsubs.push(unsubCallLists);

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

      addCallList: async ({ name, description, contactIds = [] }) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId(undefined, authState.user, authState.organization);
        const now = new Date().toISOString();
        const uniqueIds = Array.from(new Set(contactIds.filter(Boolean)));
        const newList: CallList = {
          id: `cl_${generateId()}`,
          org_id: orgId,
          company_name: authState.user?.company_name || authState.organization?.name || 'CRMos',
          name: name.trim(),
          ...(description?.trim() ? { description: description.trim() } : {}),
          status: 'active',
          contact_ids: uniqueIds,
          items: uniqueIds.map((contact_id) => ({
            contact_id,
            status: 'pending' as const,
            added_at: now,
          })),
          created_by: authState.user?.id,
          created_at: now,
          updated_at: now,
        };
        if (!await confirmWrite(saveCallListToFirestore(newList, orgId))) return null;
        set((state) => ({ callLists: [newList, ...state.callLists.filter((l) => l.id !== newList.id)] }));
        return newList;
      },

      updateCallList: async (id, updates) => {
        const existing = get().callLists.find((l) => l.id === id);
        if (!existing) return false;
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId(existing.org_id, authState.user, authState.organization);
        const updated: CallList = {
          ...existing,
          ...updates,
          updated_at: new Date().toISOString(),
        };
        if (!await confirmWrite(saveCallListToFirestore(updated, orgId))) return false;
        set((state) => ({
          callLists: state.callLists.map((l) => (l.id === id ? updated : l)),
        }));
        return true;
      },

      deleteCallList: async (id) => {
        if (!await confirmWrite(deleteCallListFromFirestore(id))) return false;
        set((state) => ({ callLists: state.callLists.filter((l) => l.id !== id) }));
        return true;
      },

      addContactsToCallList: async (listId, contactIds) => {
        const existing = get().callLists.find((l) => l.id === listId);
        if (!existing) return false;
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId(existing.org_id, authState.user, authState.organization);
        const now = new Date().toISOString();
        const existingIds = new Set(existing.contact_ids || []);
        const newIds = contactIds.filter((cid) => cid && !existingIds.has(cid));
        if (newIds.length === 0) return true;
        const updated: CallList = {
          ...existing,
          contact_ids: [...(existing.contact_ids || []), ...newIds],
          items: [
            ...(existing.items || []),
            ...newIds.map((contact_id) => ({
              contact_id,
              status: 'pending' as const,
              added_at: now,
            })),
          ],
          updated_at: now,
        };
        if (!await confirmWrite(saveCallListToFirestore(updated, orgId))) return false;
        set((state) => ({
          callLists: state.callLists.map((l) => (l.id === listId ? updated : l)),
        }));
        return true;
      },

      removeContactFromCallList: async (listId, contactId) => {
        const existing = get().callLists.find((l) => l.id === listId);
        if (!existing) return false;
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId(existing.org_id, authState.user, authState.organization);
        const updated: CallList = {
          ...existing,
          contact_ids: (existing.contact_ids || []).filter((id) => id !== contactId),
          items: (existing.items || []).filter((item) => item.contact_id !== contactId),
          updated_at: new Date().toISOString(),
        };
        if (!await confirmWrite(saveCallListToFirestore(updated, orgId))) return false;
        set((state) => ({
          callLists: state.callLists.map((l) => (l.id === listId ? updated : l)),
        }));
        return true;
      },

      updateCallListItemStatus: async (listId, contactId, status, notes) => {
        const existing = get().callLists.find((l) => l.id === listId);
        if (!existing) return false;
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId(existing.org_id, authState.user, authState.organization);
        const now = new Date().toISOString();
        const hasItem = (existing.items || []).some((item) => item.contact_id === contactId);
        const nextItems = hasItem
          ? (existing.items || []).map((item) =>
              item.contact_id === contactId
                ? {
                    ...item,
                    status,
                    ...(notes !== undefined ? { notes } : {}),
                    last_called_at: status === 'called' || status === 'completed' || status === 'no_answer' || status === 'callback'
                      ? now
                      : item.last_called_at,
                  }
                : item
            )
          : [
              ...(existing.items || []),
              {
                contact_id: contactId,
                status,
                ...(notes !== undefined ? { notes } : {}),
                added_at: now,
                last_called_at: now,
              },
            ];
        const updated: CallList = {
          ...existing,
          items: nextItems,
          updated_at: now,
        };
        if (!await confirmWrite(saveCallListToFirestore(updated, orgId))) return false;
        set((state) => ({
          callLists: state.callLists.map((l) => (l.id === listId ? updated : l)),
        }));
        return true;
      },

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
