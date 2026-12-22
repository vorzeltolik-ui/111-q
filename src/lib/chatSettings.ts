export type ResponseLanguagePolicy = 'follow_ui' | 'force_uk' | 'force_ru' | 'match_user';

export interface ChatSettingsData {
  systemPrompt: string;
  coreContextOverride: string;
  modeBusiness: string;
  modeProducts: string;
  modeOnboarding: string;
  modeObjections: string;
  disclaimerTextUk: string;
  disclaimerTextRu: string;
  usePublishedKnowledgeBase: boolean;
  responseLanguagePolicy: ResponseLanguagePolicy;
  updatedBy?: string;
}

export const DEFAULT_CHAT_SETTINGS: ChatSettingsData = {
  systemPrompt: '',
  coreContextOverride: '',
  modeBusiness: '',
  modeProducts: '',
  modeOnboarding: '',
  modeObjections: '',
  disclaimerTextUk: '',
  disclaimerTextRu: '',
  usePublishedKnowledgeBase: true,
  responseLanguagePolicy: 'follow_ui',
};

export const CHAT_SETTINGS_LIMITS = {
  systemPrompt: 6000,
  coreContextOverride: 12000,
  modeInstruction: 2000,
  disclaimerText: 400,
} as const;
