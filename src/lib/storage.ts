import {
  IntegrationConfig,
  ReportSchedule,
  StudioPreferences,
  TeamMember,
  VideoJobRecord,
} from '../types/studio';
import {
  CLEAN_TEAM,
  DEFAULT_INTEGRATIONS,
  DEFAULT_PREFERENCES,
  DEFAULT_REPORTS,
} from './defaults';

const KEYS = {
  jobs: 'lumaclear.v1.jobs',
  team: 'lumaclear.v1.team',
  integrations: 'lumaclear.v1.integrations',
  reports: 'lumaclear.v1.reports',
  prefs: 'lumaclear.v1.prefs',
} as const;

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or restricted
  }
}

export const storage = {
  loadJobs: (): VideoJobRecord[] => readJson(KEYS.jobs, []),
  saveJobs: (jobs: VideoJobRecord[]) => writeJson(KEYS.jobs, jobs),

  loadTeam: (): TeamMember[] => readJson(KEYS.team, CLEAN_TEAM),
  saveTeam: (team: TeamMember[]) => writeJson(KEYS.team, team),

  loadIntegrations: (): IntegrationConfig[] =>
    readJson(KEYS.integrations, DEFAULT_INTEGRATIONS),
  saveIntegrations: (items: IntegrationConfig[]) =>
    writeJson(KEYS.integrations, items),

  loadReports: (): ReportSchedule[] => readJson(KEYS.reports, DEFAULT_REPORTS),
  saveReports: (items: ReportSchedule[]) => writeJson(KEYS.reports, items),

  loadPrefs: (): StudioPreferences => {
    const stored = readJson<Partial<StudioPreferences>>(KEYS.prefs, {});
    return {
      ...DEFAULT_PREFERENCES,
      ...stored,
      customPreset: {
        ...DEFAULT_PREFERENCES.customPreset,
        ...(stored.customPreset || {}),
      },
    };
  },
  savePrefs: (prefs: StudioPreferences) => writeJson(KEYS.prefs, prefs),

  getStorageUsageBytes: (): number => {
    if (typeof window === 'undefined') return 0;
    let total = 0;
    Object.values(KEYS).forEach((k) => {
      const v = window.localStorage.getItem(k);
      if (v) total += v.length * 2;
    });
    return total;
  },

  resetAll: () => {
    if (typeof window === 'undefined') return;
    Object.values(KEYS).forEach((k) => window.localStorage.removeItem(k));
  },
};
