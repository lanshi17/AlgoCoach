import { workspaceStorageKey } from './deepTutorCapabilities'
import { findAcWingTopic, findTrainingTopic } from './trainingTopics'

export type PickerPlatform = 'LEETCODE' | 'ACWING' | 'HDU'

export type PickerDifficulty = '' | 'EASY' | 'MEDIUM' | 'HARD'

export interface ProblemPickerPrefs {
  platform: PickerPlatform
  difficulty: PickerDifficulty
  topic: string
  showAccepted: boolean
  page: number
}

const PROBLEM_PICKER_PREFS_KEY = workspaceStorageKey('algocoach.problemPickerPrefs')

const PLATFORMS: readonly PickerPlatform[] = ['LEETCODE', 'ACWING', 'HDU']
const DIFFICULTIES: readonly Exclude<PickerDifficulty, ''>[] = ['EASY', 'MEDIUM', 'HARD']

export const DEFAULT_PROBLEM_PICKER_PREFS: ProblemPickerPrefs = {
  platform: 'LEETCODE',
  difficulty: '',
  topic: '',
  showAccepted: false,
  page: 1,
}

function isTopicForPlatform(platform: PickerPlatform, topic: string): boolean {
  if (!topic) return true
  if (platform === 'LEETCODE') return Boolean(findTrainingTopic(topic))
  if (platform === 'ACWING') return Boolean(findAcWingTopic(topic))
  return false
}

/**
 * Remember the picker's source, difficulty, topic, AC filter, and page so
 * reopening the picker does not force the user to rebuild them. Values are sanitized against
 * the current platform: an unknown or cross-platform topic falls back to all
 * problems, and difficulty only applies to LeetCode.
 */
export function readProblemPickerPrefs(): ProblemPickerPrefs {
  let parsed: unknown
  try {
    parsed = JSON.parse(window.localStorage.getItem(PROBLEM_PICKER_PREFS_KEY) ?? 'null')
  } catch {
    return DEFAULT_PROBLEM_PICKER_PREFS
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return DEFAULT_PROBLEM_PICKER_PREFS
  }
  const value = parsed as Partial<Record<keyof ProblemPickerPrefs, unknown>>
  const platform = PLATFORMS.find(item => item === value.platform) ?? DEFAULT_PROBLEM_PICKER_PREFS.platform
  const difficulty = platform === 'LEETCODE'
    && DIFFICULTIES.some(item => item === value.difficulty)
    ? value.difficulty as Exclude<PickerDifficulty, ''>
    : ''
  const topic = typeof value.topic === 'string' && isTopicForPlatform(platform, value.topic)
    ? value.topic
    : ''
  const page = typeof value.page === 'number' && Number.isInteger(value.page) && value.page >= 1
    ? value.page
    : DEFAULT_PROBLEM_PICKER_PREFS.page
  return { platform, difficulty, topic, showAccepted: value.showAccepted === true, page }
}

export function saveProblemPickerPrefs(prefs: ProblemPickerPrefs): void {
  const next: ProblemPickerPrefs = {
    platform: prefs.platform,
    difficulty: prefs.platform === 'LEETCODE' ? prefs.difficulty : '',
    topic: isTopicForPlatform(prefs.platform, prefs.topic) ? prefs.topic : '',
    showAccepted: prefs.showAccepted,
    page: Number.isInteger(prefs.page) && prefs.page >= 1 ? prefs.page : DEFAULT_PROBLEM_PICKER_PREFS.page,
  }
  try {
    window.localStorage.setItem(PROBLEM_PICKER_PREFS_KEY, JSON.stringify(next))
  } catch {
    /* local storage is optional */
  }
}
