/**
 * Provider-independent interface & normalized response builders for SafePath AI Companion.
 */

export const AI_PROVIDER_MODES = Object.freeze(['auto', 'deterministic', 'ollama'])

export function createCompanionReplyPayload({
  reply,
  providerId,
  providerLabel,
  isAiGenerated = false,
  modelName = null,
  fallbackUsed = false,
  fallbackReason = null,
  groundingSources = [],
  emergencyDetected = false,
  emergencyActions = null,
  notices = [],
}) {
  return {
    reply: String(reply || '').trim(),
    providerId,
    providerLabel,
    isAiGenerated: Boolean(isAiGenerated),
    modelName: modelName || null,
    fallbackUsed: Boolean(fallbackUsed),
    fallbackReason: fallbackReason || null,
    groundingSources: Array.isArray(groundingSources) ? groundingSources : [],
    emergencyDetected: Boolean(emergencyDetected),
    emergencyActions: Array.isArray(emergencyActions) ? emergencyActions : null,
    notices: Array.isArray(notices) ? notices.filter(Boolean) : [],
  }
}
