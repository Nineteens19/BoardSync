import { create } from 'zustand';
import { apiRequest } from '../lib/api-client.js';

export type BoardViewMode = 'MY_WORK' | 'TEAM' | 'ALL_TEAMS';

export interface ProjectSummary {
  id: string;
  teamId: string;
  teamName: string;
  projectKey: string;
  name: string;
  description: string;
  defaultBugMode: 'TASK_LEVEL' | 'STORY_LEVEL';
  targetStartDate: string | null;
  targetEndDate: string | null;
  roleName?: string;
}

interface ProjectStoreState {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  viewMode: BoardViewMode;
  isLoading: boolean;
  fetchProjects: () => Promise<void>;
  setActiveProject: (projectId: string | null) => void;
  setViewMode: (mode: BoardViewMode) => void;
  resetProjects: () => void;
}

export const useProjectStore = create<ProjectStoreState>((set) => ({
  projects: [],
  activeProjectId: null,
  viewMode: 'TEAM',
  isLoading: false,

  fetchProjects: async () => {
    set({ isLoading: true });
    try {
      const res = await apiRequest<{ projects: ProjectSummary[] }>('/api/v1/projects');
      set((state) => {
        const stillExists =
          state.activeProjectId !== null &&
          res.projects.some((p) => p.id === state.activeProjectId);
        return {
          projects: res.projects,
          activeProjectId: stillExists ? state.activeProjectId : (res.projects[0]?.id ?? null),
          isLoading: false,
        };
      });
    } catch {
      set({ isLoading: false });
    }
  },

  setActiveProject: (projectId) => set({ activeProjectId: projectId }),
  setViewMode: (viewMode) => set({ viewMode }),
  resetProjects: () => set({ projects: [], activeProjectId: null }),
}));
