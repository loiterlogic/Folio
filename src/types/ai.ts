export interface DeepSeekSettings {
  /** OpenAI-compatible endpoint root or full /chat/completions URL. */
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AiSettings {
  deepseek: DeepSeekSettings;
}

export interface WordInsightSynonym {
  word: string;
  diff: string;
}

export interface WordInsightExample {
  en: string;
  zh: string;
}

export interface WordInsight {
  word: string;
  providerLabel: string;
  model: string;
  etymology: string;
  collocations: string[];
  examFocus: string;
  synonyms: WordInsightSynonym[];
  examples: WordInsightExample[];
}

export interface PassageToken {
  text: string;
  highlighted: boolean;
}
