export const SUGGESTED_COMPANION_PROMPTS = [
  'How is my active Journey Guardian check-in going?',
  'Compare my active routes and travel durations',
  'Why did SafePath recommend this route?',
  'Which nearby essential services are expected open?',
  'Are there any road hazards or community advisories?',
  'How do I get emergency help?',
]

export const VOICE_PRIVACY_DISCLOSURE =
  'Browser speech recognition activates only while listening (never in the background) and may process audio through your browser vendor speech service. SafePath AI never records or stores microphone audio.'

export function getVoiceSupportStatus(
  win = typeof window !== 'undefined' ? window : null,
) {
  const hasRecognition = Boolean(
    win && (win.SpeechRecognition || win.webkitSpeechRecognition),
  )
  const hasSynthesis = Boolean(
    win &&
      'speechSynthesis' in win &&
      typeof win.SpeechSynthesisUtterance === 'function',
  )

  return {
    recognitionSupported: hasRecognition,
    synthesisSupported: hasSynthesis,
    disclosure: VOICE_PRIVACY_DISCLOSURE,
  }
}

let sessionMessageCounter = 0

export function createCompanionMessage(role, fields = {}) {
  sessionMessageCounter += 1
  const createdAt = new Date().toISOString()
  return {
    id: `${role}-${sessionMessageCounter}-${createdAt}`,
    role,
    createdAt,
    ...fields,
  }
}

export function readSessionMessages(storageKey) {
  if (typeof sessionStorage === 'undefined' || !storageKey) return []
  try {
    const raw = sessionStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string',
      )
      .slice(-40)
  } catch {
    return []
  }
}

export function writeSessionMessages(storageKey, messages) {
  if (typeof sessionStorage === 'undefined' || !storageKey) return
  try {
    if (!Array.isArray(messages) || messages.length === 0) {
      sessionStorage.removeItem(storageKey)
      return
    }
    sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)))
  } catch {
    // Ignore storage quota restrictions silently
  }
}
