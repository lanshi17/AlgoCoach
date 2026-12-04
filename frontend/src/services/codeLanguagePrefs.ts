import type { CodeLanguage } from '@/types'
import { CODE_LANGUAGES } from './languages'

/**
 * Shared code-language preference. The workspace editor and the guided code
 * stage both read and write it, so the last picked language follows the
 * learner across surfaces and reloads.
 */
export const CODE_LANGUAGE_PREFERENCE_KEY = 'algocoach.language'

export function readCodeLanguagePreference(fallback: CodeLanguage = 'python3'): CodeLanguage {
  try {
    const saved = window.localStorage.getItem(CODE_LANGUAGE_PREFERENCE_KEY)
    return CODE_LANGUAGES.includes(saved as CodeLanguage) ? saved as CodeLanguage : fallback
  } catch {
    return fallback
  }
}

export function saveCodeLanguagePreference(language: CodeLanguage): void {
  try {
    window.localStorage.setItem(CODE_LANGUAGE_PREFERENCE_KEY, language)
  } catch {
    /* local storage is optional */
  }
}
