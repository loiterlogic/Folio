import type { AgentProfile } from '../types/agent';
import { createEmptyAgentProfile, sanitizeAgentProfile } from './agentRules';

const AGENT_PROFILE_KEY = 'folio_agent_profile_v1';

export function loadAgentProfile(): AgentProfile {
  try {
    if (typeof window === 'undefined') return createEmptyAgentProfile();
    const raw = window.localStorage.getItem(AGENT_PROFILE_KEY);
    if (!raw) return createEmptyAgentProfile();
    return sanitizeAgentProfile(JSON.parse(raw));
  } catch {
    return createEmptyAgentProfile();
  }
}

export function saveAgentProfile(profile: AgentProfile): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(AGENT_PROFILE_KEY, JSON.stringify(sanitizeAgentProfile(profile)));
  } catch {
    // Quota / private mode failures must never block training.
  }
}
