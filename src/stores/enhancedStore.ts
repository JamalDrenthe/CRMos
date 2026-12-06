import { confirmWrite } from '@/lib/persistAction';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useAuthStore } from '@/stores/authStore';
import { getWriteOrgId } from '@/lib/companyAccess';
import { collection, doc, onSnapshot, setDoc, deleteDoc, runTransaction } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase';
import { 
  saveTerritoryToFirestore, 
  deleteTerritoryFromFirestore,
  subscribeToTerritories,
  saveWorkflow,
  deleteWorkflow,
  subscribeToWorkflows,
  saveAuditLog,
  subscribeToAuditLogs
} from '@/services/firestoreService';
import type { 
  GamificationProfile, 
  LeaderboardEntry, 
  Badge, 
  Workflow, 
  Dashboard,
  DashboardWidget,
  AuditLog,
  PitchFlow,
  Territory
} from '@/types';

const generateId = () => Math.random().toString(36).substring(2, 15);

// Sample Gamification Data
const sampleBadges: Badge[] = [
  { id: '1', name: 'First Deal', description: 'Close your first deal', icon: 'Trophy', color: '#fbbf24', earned_at: new Date(Date.now() - 7776000000).toISOString() },
  { id: '2', name: 'Deal Closer', description: 'Close 10 deals', icon: 'Target', color: '#22c55e', earned_at: new Date(Date.now() - 5184000000).toISOString() },
  { id: '3', name: 'Speed Demon', description: 'Close a deal in under 7 days', icon: 'Zap', color: '#3b82f6', earned_at: new Date(Date.now() - 2592000000).toISOString() },
  { id: '4', name: 'Team Player', description: 'Help a colleague close a deal', icon: 'Users', color: '#a855f7', earned_at: new Date(Date.now() - 864000000).toISOString() },
];

const sampleGamificationProfiles: Record<string, GamificationProfile> = {
  user1: {
    user_id: 'user1',
    points: 12500,
    level: 12,
    title: 'Sales Master',
    badges: sampleBadges,
    commission_rate: 0.08,
    total_commission_earned: 45000,
    monthly_points: 3200,
    weekly_points: 850,
    streak_days: 15,
    rank: 2,
  },
  user2: {
    user_id: 'user2',
    points: 15800,
    level: 15,
    title: 'Sales Legend',
    badges: [...sampleBadges, { id: '5', name: 'Top Performer', description: 'Rank #1 for a month', icon: 'Crown', color: '#f59e0b', earned_at: new Date(Date.now() - 432000000).toISOString() }],
    commission_rate: 0.10,
    total_commission_earned: 62000,
    monthly_points: 4100,
    weekly_points: 1200,
    streak_days: 23,
    rank: 1,
  },
};

const sampleLeaderboard: LeaderboardEntry[] = [
  { user_id: 'user2', user_name: 'Maria Garcia', avatar: 'https://i.pravatar.cc/150?u=user2', points: 15800, deals_closed: 24, revenue: 850000, calls_made: 340, rank: 1 },
  { user_id: 'user1', user_name: 'Alex Johnson', avatar: 'https://i.pravatar.cc/150?u=user1', points: 12500, deals_closed: 18, revenue: 620000, calls_made: 280, rank: 2 },
  { user_id: 'user3', user_name: 'James Wilson', avatar: 'https://i.pravatar.cc/150?u=user3', points: 9800, deals_closed: 14, revenue: 480000, calls_made: 220, rank: 3 },
  { user_id: 'user4', user_name: 'Sarah Chen', avatar: 'https://i.pravatar.cc/150?u=user4', points: 8200, deals_closed: 11, revenue: 390000, calls_made: 195, rank: 4 },
  { user_id: 'user5', user_name: 'Mike Brown', avatar: 'https://i.pravatar.cc/150?u=user5', points: 6500, deals_closed: 9, revenue: 310000, calls_made: 160, rank: 5 },
];

// Sample Workflows
const sampleWorkflows: Workflow[] = [
  {
    id: '1',
    name: 'New Lead Follow-up',
    description: 'Automatically follow up with new leads',
    trigger: { type: 'contact_created', config: { status: 'lead' } },
    actions: [
      { id: '1', type: 'delay', config: { duration: 3600 }, order: 0 },
      { id: '2', type: 'send_email', config: { template: 'welcome_email' }, order: 1 },
      { id: '3', type: 'create_task', config: { title: 'Follow up with new lead', due_in_days: 1 }, order: 2 },
    ],
    is_active: true,
    run_count: 156,
    last_run_at: new Date(Date.now() - 86400000).toISOString(),
    created_by: 'user1',
    created_at: new Date(Date.now() - 2592000000).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: '2',
    name: 'Deal Won Celebration',
    description: 'Send celebration email and create onboarding task when deal is won',
    trigger: { type: 'deal_won', config: {} },
    actions: [
      { id: '1', type: 'send_email', config: { template: 'deal_won_celebration' }, order: 0 },
      { id: '2', type: 'create_task', config: { title: 'Start customer onboarding', due_in_days: 1 }, order: 1 },
      { id: '3', type: 'webhook', config: { url: 'https://api.example.com/webhooks/deal-won' }, order: 2 },
    ],
    is_active: true,
    run_count: 89,
    last_run_at: new Date(Date.now() - 172800000).toISOString(),
    created_by: 'user1',
    created_at: new Date(Date.now() - 5184000000).toISOString(),
    updated_at: new Date(Date.now() - 172800000).toISOString(),
  },
  {
    id: '3',
    name: 'Stage Change Notification',
    description: 'Notify team when deal moves to negotiation',
    trigger: { type: 'deal_stage_changed', config: { stage: 'negotiation' } },
    actions: [
      { id: '1', type: 'send_email', config: { template: 'stage_change_notification', to: 'manager' }, order: 0 },
      { id: '2', type: 'create_activity', config: { type: 'task', title: 'Review negotiation strategy' }, order: 1 },
    ],
    is_active: false,
    run_count: 45,
    last_run_at: new Date(Date.now() - 604800000).toISOString(),
    created_by: 'user2',
    created_at: new Date(Date.now() - 7776000000).toISOString(),
    updated_at: new Date(Date.now() - 604800000).toISOString(),
  },
];

// Sample Dashboards
const sampleDashboards: Dashboard[] = [
  {
    id: '1',
    name: 'Sales Dashboard',
    is_default: true,
    widgets: [
      { id: '1', type: 'stats', title: 'Key Metrics', config: {}, position: { x: 0, y: 0, w: 4, h: 2 } },
      { id: '2', type: 'pipeline', title: 'Pipeline Overview', config: {}, position: { x: 4, y: 0, w: 4, h: 4 } },
      { id: '3', type: 'chart', title: 'Revenue Trend', config: { chart_type: 'line' }, position: { x: 0, y: 2, w: 4, h: 3 } },
      { id: '4', type: 'list', title: 'Top Deals', config: { limit: 5 }, position: { x: 8, y: 0, w: 4, h: 4 } },
      { id: '5', type: 'activity', title: 'Recent Activity', config: { limit: 10 }, position: { x: 0, y: 5, w: 6, h: 3 } },
      { id: '6', type: 'tasks', title: 'My Tasks', config: {}, position: { x: 6, y: 4, w: 6, h: 4 } },
    ],
    created_by: 'user1',
    created_at: new Date(Date.now() - 2592000000).toISOString(),
    updated_at: new Date(Date.now() - 86400000).toISOString(),
  },
];

// Sample Pitch Flows
const samplePitchFlows: PitchFlow[] = [
  {
    id: '1',
    name: 'Enterprise Software Pitch',
    description: 'Standard pitch for enterprise prospects',
    steps: [
      { id: '1', order: 0, type: 'intro', title: 'Introduction', content: 'Hi [Name], this is [Agent] from CRMos. How are you today?' },
      { id: '2', order: 1, type: 'question', title: 'Discovery', content: 'Can you tell me about your current CRM challenges?', branching: [
        { condition: 'has_crm', next_step_id: '3', label: 'Has CRM' },
        { condition: 'no_crm', next_step_id: '4', label: 'No CRM' },
      ]},
      { id: '3', order: 2, type: 'value_prop', title: 'Migration Value', content: 'Our migration tool makes switching seamless. Most customers are up and running in 48 hours.' },
      { id: '4', order: 3, type: 'value_prop', title: 'First CRM Value', content: 'Starting with a CRM can transform your sales process. Our customers see 40% productivity gains on average.' },
      { id: '5', order: 4, type: 'close', title: 'Schedule Demo', content: 'I\'d love to show you how CRMos can help. Are you available for a 15-minute demo this week?' },
    ],
    is_active: true,
    created_at: new Date(Date.now() - 2592000000).toISOString(),
  },
];

// Sample Territories (Nederlandse D2D & Field Sales Rayons)
const sampleTerritories: Territory[] = [
  {
    id: 'terr_ams_01',
    name: 'Amsterdam Centrum & Grachtengordel',
    description: 'Singel, Herengracht, Keizersgracht & Prinsengracht (Postcodes 1011, 1012, 1016)',
    geometry: {
      type: 'Polygon',
      coordinates: [[[4.880, 52.365], [4.905, 52.365], [4.905, 52.380], [4.880, 52.380], [4.880, 52.365]]],
    },
    agent_ids: ['agent_jamal', 'agent_maria'],
    color: '#3b82f6',
    postcode_prefixes: ['1011', '1012', '1016'],
    status: 'active',
    target_doors: 1200,
    metrics: { 
      contacts_count: 520, 
      deals_count: 94, 
      revenue: 380000, 
      total_doors: 1200, 
      visited_doors: 850, 
      last_updated: new Date().toISOString() 
    },
    created_at: new Date(Date.now() - 5184000000).toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'terr_rdam_01',
    name: 'Rotterdam Centrum & Kop van Zuid',
    description: 'Coolsingel, Meent, Witte de Withstraat & Wilhelminapier (Postcodes 3011, 3012, 3072)',
    geometry: {
      type: 'Polygon',
      coordinates: [[[4.460, 51.905], [4.495, 51.905], [4.495, 51.930], [4.460, 51.930], [4.460, 51.905]]],
    },
    agent_ids: ['agent_alex'],
    color: '#22c55e',
    postcode_prefixes: ['3011', '3012', '3072'],
    status: 'active',
    target_doors: 980,
    metrics: { 
      contacts_count: 410, 
      deals_count: 76, 
      revenue: 290000, 
      total_doors: 980, 
      visited_doors: 620, 
      last_updated: new Date().toISOString() 
    },
    created_at: new Date(Date.now() - 5184000000).toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'terr_utr_01',
    name: 'Utrecht Binnenstad & Stationskwartier',
    description: 'Oudegracht, Neude, Vredenburg & Singel (Postcodes 3511, 3512)',
    geometry: {
      type: 'Polygon',
      coordinates: [[[5.105, 52.080], [5.135, 52.080], [5.135, 52.100], [5.105, 52.100], [5.105, 52.080]]],
    },
    agent_ids: ['agent_jamal'],
    color: '#f59e0b',
    postcode_prefixes: ['3511', '3512'],
    status: 'active',
    target_doors: 850,
    metrics: { 
      contacts_count: 340, 
      deals_count: 58, 
      revenue: 215000, 
      total_doors: 850, 
      visited_doors: 490, 
      last_updated: new Date().toISOString() 
    },
    created_at: new Date(Date.now() - 5184000000).toISOString(),
    updated_at: new Date().toISOString(),
  },
];

// Sample Audit Logs
const sampleAuditLogs: AuditLog[] = [
  {
    id: '1',
    action: 'deal_created',
    entity_type: 'deal',
    entity_id: '1',
    user_id: 'user1',
    user_name: 'Alex Johnson',
    new_values: { name: 'Acme Corp - Enterprise License', value: 150000 },
    ip_address: '192.168.1.1',
    created_at: new Date(Date.now() - 5184000000).toISOString(),
  },
  {
    id: '2',
    action: 'deal_updated',
    entity_type: 'deal',
    entity_id: '1',
    user_id: 'user1',
    user_name: 'Alex Johnson',
    old_values: { stage: 'proposal' },
    new_values: { stage: 'negotiation' },
    ip_address: '192.168.1.1',
    created_at: new Date(Date.now() - 604800000).toISOString(),
  },
  {
    id: '3',
    action: 'contact_created',
    entity_type: 'contact',
    entity_id: '1',
    user_id: 'user2',
    user_name: 'Maria Garcia',
    new_values: { first_name: 'John', last_name: 'Smith', email: 'john.smith@acme.com' },
    ip_address: '192.168.1.2',
    created_at: new Date(Date.now() - 7776000000).toISOString(),
  },
];

function teamCollection(name: 'dashboards' | 'pitchFlows') {
  const { user, organization } = useAuthStore.getState();
  if (!user?.org_id) throw new Error('Organisatie ontbreekt.');
  return collection(db, 'organizations', getWriteOrgId(undefined, user, organization), name);
}

interface EnhancedState {
  syncTeamContent: () => () => void;
  // Gamification
  gamificationProfiles: Record<string, GamificationProfile>;
  leaderboard: LeaderboardEntry[];
  
  // Workflows
  workflows: Workflow[];
  selectedWorkflow: Workflow | null;
  
  // Dashboards
  dashboards: Dashboard[];
  currentDashboard: Dashboard | null;
  
  // Pitch Flows
  pitchFlows: PitchFlow[];
  selectedPitchFlow: PitchFlow | null;
  
  // Territories
  territories: Territory[];
  selectedTerritory: Territory | null;
  
  // Audit Logs
  auditLogs: AuditLog[];
  
  // Actions - Gamification
  addPoints: (userId: string, points: number) => void;
  awardBadge: (userId: string, badge: Badge) => void;
  getLeaderboard: (period: 'daily' | 'weekly' | 'monthly') => LeaderboardEntry[];
  getUserRank: (userId: string) => number;
  
  // Actions - Workflows
  addWorkflow: (workflow: Omit<Workflow, 'id' | 'created_at' | 'updated_at' | 'run_count'>) => Workflow;
  updateWorkflow: (id: string, updates: Partial<Workflow>) => void;
  deleteWorkflow: (id: string) => Promise<boolean>;
  toggleWorkflow: (id: string) => void;
  selectWorkflow: (workflow: Workflow | null) => void;
  syncWorkflowsWithFirestore: (orgId: string) => () => void;
  
  changeWidgets: (id: string, change: (items: DashboardWidget[]) => DashboardWidget[]) => Promise<boolean>;
  // Actions - Dashboards
  addDashboard: (dashboard: Omit<Dashboard, 'id' | 'created_at' | 'updated_at'>) => Promise<Dashboard | null>;
  updateDashboard: (id: string, updates: Partial<Dashboard>) => Promise<boolean>;
  deleteDashboard: (id: string) => Promise<boolean>;
  setCurrentDashboard: (dashboard: Dashboard | null) => void;
  addWidget: (dashboardId: string, widget: Omit<DashboardWidget, 'id'>) => Promise<boolean>;
  updateWidget: (dashboardId: string, widgetId: string, updates: Partial<DashboardWidget>) => Promise<boolean>;
  removeWidget: (dashboardId: string, widgetId: string) => Promise<boolean>;
  
  // Actions - Pitch Flows
  addPitchFlow: (pitchFlow: Omit<PitchFlow, 'id' | 'created_at'>) => Promise<PitchFlow | null>;
  updatePitchFlow: (id: string, updates: Partial<PitchFlow>) => Promise<boolean>;
  deletePitchFlow: (id: string) => Promise<boolean>;
  selectPitchFlow: (pitchFlow: PitchFlow | null) => void;
  
  // Actions - Territories
  addTerritory: (territory: Omit<Territory, 'id' | 'created_at' | 'updated_at'>) => Territory;
  updateTerritory: (id: string, updates: Partial<Territory>) => void;
  deleteTerritory: (id: string) => Promise<boolean>;
  assignAgentToTerritory: (territoryId: string, agentId: string) => void;
  removeAgentFromTerritory: (territoryId: string, agentId: string) => void;
  selectTerritory: (territory: Territory | null) => void;
  syncTerritoriesWithFirestore: (orgId: string) => () => void;
  
  // Actions - Audit Logs
  addAuditLog: (log: Omit<AuditLog, 'id' | 'created_at'>) => void;
  getAuditLogsByEntity: (entityType: string, entityId: string) => AuditLog[];
  getAuditLogsByUser: (userId: string) => AuditLog[];
  syncAuditLogsWithFirestore: (orgId: string) => () => void;

  // Store Cleanup
  clearLocalStore: () => void;
}

export const useEnhancedStore = create<EnhancedState>()(
  persist(
    (set, get) => ({
      // Initial state
      gamificationProfiles: isFirebaseConfigured() ? {} : sampleGamificationProfiles,
      leaderboard: isFirebaseConfigured() ? [] : sampleLeaderboard,
      workflows: isFirebaseConfigured() ? [] : sampleWorkflows,
      selectedWorkflow: null,
      dashboards: isFirebaseConfigured() ? [] : sampleDashboards,
      currentDashboard: isFirebaseConfigured() ? null : sampleDashboards[0],
      pitchFlows: isFirebaseConfigured() ? [] : samplePitchFlows,
      selectedPitchFlow: null,
      territories: isFirebaseConfigured() ? [] : sampleTerritories,
      selectedTerritory: null,
      auditLogs: isFirebaseConfigured() ? [] : sampleAuditLogs,

      clearLocalStore: () =>
        set({
          workflows: [],
          selectedWorkflow: null,
          dashboards: [], currentDashboard: null, pitchFlows: [], selectedPitchFlow: null,
          gamificationProfiles: {}, leaderboard: [],
          territories: [],
          selectedTerritory: null,
          auditLogs: [],
        }),

      // Gamification Actions
      addPoints: (userId, points) => {
        set((state) => ({
          gamificationProfiles: {
            ...state.gamificationProfiles,
            [userId]: {
              ...state.gamificationProfiles[userId],
              points: (state.gamificationProfiles[userId]?.points || 0) + points,
              monthly_points: (state.gamificationProfiles[userId]?.monthly_points || 0) + points,
              weekly_points: (state.gamificationProfiles[userId]?.weekly_points || 0) + points,
            },
          },
        }));
      },

      awardBadge: (userId, badge) => {
        set((state) => ({
          gamificationProfiles: {
            ...state.gamificationProfiles,
            [userId]: {
              ...state.gamificationProfiles[userId],
              badges: [...(state.gamificationProfiles[userId]?.badges || []), badge],
            },
          },
        }));
      },

      getLeaderboard: (period) => {
        const entries = get().leaderboard;
        // Sort by appropriate metric based on period
        return [...entries].sort((a, b) => {
          if (period === 'daily') return b.calls_made - a.calls_made;
          if (period === 'weekly') return b.points - a.points;
          return b.revenue - a.revenue;
        });
      },

      getUserRank: (userId) => {
        const entry = get().leaderboard.find((e) => e.user_id === userId);
        return entry?.rank || 0;
      },

      // Workflow Actions
      addWorkflow: (workflowData) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId((workflowData as { org_id?: string }).org_id, authState.user, authState.organization);
        const newWorkflow: Workflow = {
          ...workflowData,
          id: generateId(),
          run_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        set((state) => ({ workflows: [...state.workflows, newWorkflow] }));
        saveWorkflow(newWorkflow, orgId);
        return newWorkflow;
      },

      updateWorkflow: (id, updates) => {
        set((state) => {
          const updatedWorkflows = state.workflows.map((w) =>
            w.id === id ? { ...w, ...updates, updated_at: new Date().toISOString() } : w
          );
          const target = updatedWorkflows.find((w) => w.id === id);
          if (target) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((target as { org_id?: string }).org_id, authState.user, authState.organization);
            saveWorkflow(target, orgId);
          }
          return { workflows: updatedWorkflows };
        });
      },

      deleteWorkflow: async (id) => {
        if (!await confirmWrite(deleteWorkflow(id))) return false;
        set((state) => ({
          workflows: state.workflows.filter((w) => w.id !== id),
        }));
        return true;
      },

      toggleWorkflow: (id) => {
        set((state) => {
          const updatedWorkflows = state.workflows.map((w) =>
            w.id === id ? { ...w, is_active: !w.is_active, updated_at: new Date().toISOString() } : w
          );
          const target = updatedWorkflows.find((w) => w.id === id);
          if (target) {
            const authState = useAuthStore.getState();
            const orgId = getWriteOrgId((target as { org_id?: string }).org_id, authState.user, authState.organization);
            saveWorkflow(target, orgId);
          }
          return { workflows: updatedWorkflows };
        });
      },

      selectWorkflow: (workflow) => set({ selectedWorkflow: workflow }),

      syncWorkflowsWithFirestore: (orgId: string) => {
        return subscribeToWorkflows(orgId, (firestoreWorkflows) => {
          set({ workflows: firestoreWorkflows || [] });
        });
      },

      syncTeamContent: () => {
        if (!isFirebaseConfigured()) return () => {};
        set({ dashboards: [], pitchFlows: [], currentDashboard: null, selectedPitchFlow: null });
        const dashboards = onSnapshot(teamCollection('dashboards'), snap => {
          const rows = snap.docs.map(d => ({ ...d.data(), id: d.id } as Dashboard));
          set(state => ({ dashboards: rows, currentDashboard: rows.find(d => d.id === state.currentDashboard?.id) || rows[0] || null }));
        }, () => set({ dashboards: [], currentDashboard: null }));
        const scripts = onSnapshot(teamCollection('pitchFlows'), snap => {
          const rows = snap.docs.map(d => ({ ...d.data(), id: d.id } as PitchFlow));
          set(state => ({ pitchFlows: rows, selectedPitchFlow: rows.find(d => d.id === state.selectedPitchFlow?.id) || null }));
        }, () => set({ pitchFlows: [], selectedPitchFlow: null }));
        return () => { dashboards(); scripts(); };
      },

      addDashboard: async data => {
        const now = new Date().toISOString();
        const item = { ...data, id: generateId(), created_at: now, updated_at: now };
        if (isFirebaseConfigured()) {
          if (!await confirmWrite(setDoc(doc(teamCollection('dashboards'), item.id), item))) return null;
        } else set(state => ({ dashboards: [...state.dashboards, item], currentDashboard: item }));
        return item;
      },
      setCurrentDashboard: currentDashboard => set({ currentDashboard }),
      changeWidgets: async (id, change) => {
        if (isFirebaseConfigured()) {
          const ref = doc(teamCollection('dashboards'), id);
          return confirmWrite(runTransaction(db, async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists()) throw new Error('Dashboard ontbreekt.');
            tx.update(ref, { widgets: change(snap.data().widgets || []), updated_at: new Date().toISOString() });
          }));
        }
        set(state => ({ dashboards: state.dashboards.map(d => d.id === id ? { ...d, widgets: change(d.widgets) } : d) }));
        return true;
      },
      addWidget: (id, data) => {
        const widget = { ...data, id: generateId() };
        return get().changeWidgets(id, items => [...items, widget]);
      },
      removeWidget: (id, widgetId) => get().changeWidgets(id, items => items.filter(w => w.id !== widgetId)),
      updateWidget: (id, widgetId, data) => get().changeWidgets(id, items => items.map(w => w.id === widgetId ? { ...w, ...data } : w)),
      updateDashboard: async (id, data) => {
        if (isFirebaseConfigured()) return confirmWrite(setDoc(doc(teamCollection('dashboards'), id), data, { merge: true }));
        set(state => ({ dashboards: state.dashboards.map(d => d.id === id ? { ...d, ...data } : d) }));
        return true;
      },
      deleteDashboard: async id => {
        if (isFirebaseConfigured()) return confirmWrite(deleteDoc(doc(teamCollection('dashboards'), id)));
        set(state => ({ dashboards: state.dashboards.filter(d => d.id !== id) }));
        return true;
      },
      addPitchFlow: async data => {
        const item = { ...data, id: generateId(), created_at: new Date().toISOString() };
        if (isFirebaseConfigured()) {
          if (!await confirmWrite(setDoc(doc(teamCollection('pitchFlows'), item.id), item))) return null;
        } else set(state => ({ pitchFlows: [...state.pitchFlows, item] }));
        return item;
      },
      updatePitchFlow: async (id, data) => {
        if (isFirebaseConfigured()) return confirmWrite(setDoc(doc(teamCollection('pitchFlows'), id), data, { merge: true }));
        set(state => ({ pitchFlows: state.pitchFlows.map(f => f.id === id ? { ...f, ...data } : f) }));
        return true;
      },
      deletePitchFlow: async id => {
        if (isFirebaseConfigured()) return confirmWrite(deleteDoc(doc(teamCollection('pitchFlows'), id)));
        set(state => ({ pitchFlows: state.pitchFlows.filter(f => f.id !== id) }));
        return true;
      },
      selectPitchFlow: selectedPitchFlow => set({ selectedPitchFlow }),

      // Territory Actions
      addTerritory: (territoryData) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId((territoryData as { org_id?: string }).org_id, authState.user, authState.organization);
        const newTerritory: Territory = {
          org_id: orgId,
          ...territoryData,
          id: generateId(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        set((state) => ({ territories: [...state.territories, newTerritory] }));
        saveTerritoryToFirestore(newTerritory, orgId);
        return newTerritory;
      },

      updateTerritory: (id, updates) => {
        set((state) => {
          const updatedTerritories = state.territories.map((t) =>
            t.id === id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t
          );
          const updated = updatedTerritories.find((t) => t.id === id);
          if (updated) {
            const authState = useAuthStore.getState();
            const writeOrgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveTerritoryToFirestore(updated, writeOrgId);
          }
          return { territories: updatedTerritories };
        });
      },

      deleteTerritory: async (id) => {
        if (!await confirmWrite(deleteTerritoryFromFirestore(id))) return false;
        set((state) => ({
          territories: state.territories.filter((t) => t.id !== id),
        }));
        return true;
      },

      assignAgentToTerritory: (territoryId, agentId) => {
        set((state) => {
          const updatedTerritories = state.territories.map((t) =>
            t.id === territoryId && !t.agent_ids.includes(agentId)
              ? { ...t, agent_ids: [...t.agent_ids, agentId], updated_at: new Date().toISOString() }
              : t
          );
          const updated = updatedTerritories.find((t) => t.id === territoryId);
          if (updated) {
            const authState = useAuthStore.getState();
            const writeOrgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveTerritoryToFirestore(updated, writeOrgId);
          }
          return { territories: updatedTerritories };
        });
      },

      removeAgentFromTerritory: (territoryId, agentId) => {
        set((state) => {
          const updatedTerritories = state.territories.map((t) =>
            t.id === territoryId
              ? { ...t, agent_ids: t.agent_ids.filter((id) => id !== agentId), updated_at: new Date().toISOString() }
              : t
          );
          const updated = updatedTerritories.find((t) => t.id === territoryId);
          if (updated) {
            const authState = useAuthStore.getState();
            const writeOrgId = getWriteOrgId((updated as { org_id?: string }).org_id, authState.user, authState.organization);
            saveTerritoryToFirestore(updated, writeOrgId);
          }
          return { territories: updatedTerritories };
        });
      },

      selectTerritory: (territory) => set({ selectedTerritory: territory }),

      syncTerritoriesWithFirestore: (orgId: string) => {
        return subscribeToTerritories(orgId, (firestoreTerritories) => {
          set({ territories: firestoreTerritories || [] });
        });
      },

      // Audit Log Actions
      addAuditLog: (logData) => {
        const authState = useAuthStore.getState();
        const orgId = getWriteOrgId((logData as { org_id?: string }).org_id, authState.user, authState.organization);
        const newLog: AuditLog = {
          ...logData,
          id: generateId(),
          created_at: new Date().toISOString(),
        };
        set((state) => ({ auditLogs: [newLog, ...state.auditLogs] }));
        saveAuditLog(newLog, orgId);
      },

      getAuditLogsByEntity: (entityType, entityId) => {
        return get().auditLogs.filter(
          (log) => log.entity_type === entityType && log.entity_id === entityId
        );
      },

      getAuditLogsByUser: (userId) => {
        return get().auditLogs.filter((log) => log.user_id === userId);
      },

      syncAuditLogsWithFirestore: (orgId: string) => {
        return subscribeToAuditLogs(orgId, (firestoreLogs) => {
          set({ auditLogs: firestoreLogs || [] });
        });
      },
    }),
    {
      name: 'crmos-enhanced-storage',
      partialize: state => isFirebaseConfigured() ? {} : state,
      merge: (saved, state) => isFirebaseConfigured() ? state : { ...state, ...(saved as Partial<EnhancedState>) },
    }
  )
);
