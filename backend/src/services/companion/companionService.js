import { badRequest } from '../../utils/errors.js'
import { AI_PROVIDER_MODES } from './aiProviderInterface.js'
import { createDeterministicCompanionProvider } from './deterministicCompanionProvider.js'
import { createOllamaCompanionProvider } from './ollamaCompanionProvider.js'
import {
  detectExplicitEmergencyRequest,
  detectPromptInjection,
  scrubSensitivePiiAndCoords,
} from './safetyAndPrivacy.js'

function sanitizeIncomingTravelContext(rawContext) {
  if (!rawContext || typeof rawContext !== 'object') return null

  // Whitelist strictly non-sensitive trip metadata and never forward raw coordinates
  const scrubString = (val, maxLen = 160) =>
    scrubSensitivePiiAndCoords(String(val || '').trim()).cleanedText.slice(
      0,
      maxLen,
    )

  const sanitizeRoute = (r) => {
    if (!r || typeof r !== 'object') return null
    return {
      id: typeof r.id === 'string' ? r.id.slice(0, 64) : null,
      label: scrubString(r.label || 'Route', 80),
      distanceMeters:
        typeof r.distanceMeters === 'number' && Number.isFinite(r.distanceMeters)
          ? r.distanceMeters
          : null,
      durationSeconds:
        typeof r.durationSeconds === 'number' &&
        Number.isFinite(r.durationSeconds)
          ? r.durationSeconds
          : null,
      extraDurationSeconds:
        typeof r.extraDurationSeconds === 'number' &&
        Number.isFinite(r.extraDurationSeconds)
          ? r.extraDurationSeconds
          : 0,
      durationSourceLabel: r.durationSourceLabel
        ? scrubString(r.durationSourceLabel, 140)
        : null,
      isFastest: Boolean(r.isFastest),
      isRecommended: Boolean(r.isRecommended),
      confidenceLevel: r.confidenceLevel
        ? scrubString(r.confidenceLevel, 30)
        : null,
      counts: r.counts && typeof r.counts === 'object' ? r.counts : null,
      reasons: Array.isArray(r.reasons)
        ? r.reasons.slice(0, 5).map((item) => scrubString(item, 220))
        : [],
      limitations: Array.isArray(r.limitations)
        ? r.limitations.slice(0, 5).map((item) => scrubString(item, 220))
        : [],
      corridorAmenitiesSample: Array.isArray(r.corridorAmenitiesSample)
        ? r.corridorAmenitiesSample.slice(0, 12).map((item) => ({
            name: scrubString(item?.name || 'Service', 90),
            categoryLabel: scrubString(item?.categoryLabel || 'Service', 50),
            openingStatus: scrubString(item?.openingStatus || 'UNKNOWN', 20),
            openingLabel: scrubString(item?.openingLabel || 'Unknown', 40),
            estimatedPassLocalLabel: item?.estimatedPassLocalLabel
              ? scrubString(item.estimatedPassLocalLabel, 40)
              : null,
            distanceToRouteMeters:
              typeof item?.distanceToRouteMeters === 'number'
                ? Math.round(item.distanceToRouteMeters)
                : null,
          }))
        : [],
    }
  }

  return {
    hasRouteData: Boolean(rawContext.hasRouteData),
    originLabel: scrubString(rawContext.originLabel, 120),
    destinationLabel: scrubString(rawContext.destinationLabel, 120),
    travelMode: scrubString(rawContext.travelMode || 'DRIVE', 20),
    departureLocalLabel: rawContext.departureLocalLabel
      ? scrubString(rawContext.departureLocalLabel, 60)
      : null,
    timeZone: scrubString(rawContext.timeZone || 'Asia/Kolkata', 40),
    recommendationHeadline: rawContext.recommendationHeadline
      ? scrubString(rawContext.recommendationHeadline, 180)
      : null,
    recommendationDetail: rawContext.recommendationDetail
      ? scrubString(rawContext.recommendationDetail, 260)
      : null,
    trafficNotice: rawContext.trafficNotice
      ? scrubString(rawContext.trafficNotice, 220)
      : null,
    selectedRoute: sanitizeRoute(rawContext.selectedRoute),
    alternativeRoutes: Array.isArray(rawContext.alternativeRoutes)
      ? rawContext.alternativeRoutes.slice(0, 3).map(sanitizeRoute).filter(Boolean)
      : [],
    nearbyServices:
      rawContext.nearbyServices && typeof rawContext.nearbyServices === 'object'
        ? {
            totalCount: Number(rawContext.nearbyServices.totalCount) || 0,
            openCount: Number(rawContext.nearbyServices.openCount) || 0,
            closedCount: Number(rawContext.nearbyServices.closedCount) || 0,
            unknownCount: Number(rawContext.nearbyServices.unknownCount) || 0,
          }
        : null,
    advisories:
      rawContext.advisories && typeof rawContext.advisories === 'object'
        ? {
            verifiedActive: Array.isArray(rawContext.advisories.verifiedActive)
              ? rawContext.advisories.verifiedActive.slice(0, 8).map((a) => ({
                  categoryLabel: scrubString(a?.categoryLabel, 60),
                  areaLabel: scrubString(a?.areaLabel, 120),
                  freshnessLabel: scrubString(a?.freshnessLabel, 40),
                  description: scrubString(a?.description, 220),
                }))
              : [],
            unverifiedPendingCount:
              Number(rawContext.advisories.unverifiedPendingCount) || 0,
            outdatedOrExpiredCount:
              Number(rawContext.advisories.outdatedOrExpiredCount) || 0,
          }
        : null,
    activeJourneySummary:
      rawContext.activeJourneySummary &&
      typeof rawContext.activeJourneySummary === 'object'
        ? {
            status: scrubString(rawContext.activeJourneySummary.status, 30),
            destinationLabel: scrubString(
              rawContext.activeJourneySummary.destinationLabel,
              120,
            ),
            originLabel: scrubString(
              rawContext.activeJourneySummary.originLabel,
              120,
            ),
            checkInIntervalMinutes:
              Number(
                rawContext.activeJourneySummary.checkInIntervalMinutes,
              ) || 10,
            nextCheckInAt:
              rawContext.activeJourneySummary.nextCheckInAt || null,
            progressPercent:
              Number(rawContext.activeJourneySummary.progressPercent) || 0,
            remainingDistanceMeters:
              typeof rawContext.activeJourneySummary.remainingDistanceMeters ===
              'number'
                ? Math.round(
                    rawContext.activeJourneySummary.remainingDistanceMeters,
                  )
                : null,
            remainingDurationSeconds:
              typeof rawContext.activeJourneySummary
                .remainingDurationSeconds === 'number'
                ? Math.round(
                    rawContext.activeJourneySummary.remainingDurationSeconds,
                  )
                : null,
            estimatedArrivalAt:
              rawContext.activeJourneySummary.estimatedArrivalAt || null,
            isDeviated: Boolean(rawContext.activeJourneySummary.isDeviated),
            isDelayed: Boolean(rawContext.activeJourneySummary.isDelayed),
            inaccurateGps: Boolean(
              rawContext.activeJourneySummary.inaccurateGps,
            ),
            gpsStatus: scrubString(
              rawContext.activeJourneySummary.gpsStatus || 'idle',
              24,
            ),
          }
        : null,
  }
}

/**
 * Coordinates AI provider selection, deterministic fallback, emergency gating,
 * travel context enrichment, and session-only privacy guarantees.
 */
export function createCompanionService({
  config = {},
  hazardReportService = null,
  journeyService = null,
  aiFetch = globalThis.fetch,
} = {}) {
  const mode = AI_PROVIDER_MODES.includes(config.aiProviderMode)
    ? config.aiProviderMode
    : 'auto'

  const deterministicProvider = createDeterministicCompanionProvider()
  const ollamaProvider = createOllamaCompanionProvider({
    baseUrl: config.ollamaBaseUrl || '',
    modelName: config.ollamaModel || 'qwen2.5:1.5b',
    probeTimeoutMs: config.aiProbeTimeoutMs ?? 900,
    requestTimeoutMs: config.aiRequestTimeoutMs ?? 12000,
    fetchImpl: aiFetch,
  })

  return {
    async getStatus() {
      const ollamaStatus =
        mode === 'deterministic'
          ? {
              available: false,
              serviceReachable: false,
              modelReady: false,
              targetModel: config.ollamaModel || 'qwen2.5:1.5b',
              reason: 'Server is configured to run in deterministic mode.',
            }
          : await ollamaProvider.getStatus()

      const useOllama = mode !== 'deterministic' && Boolean(ollamaStatus.available)

      return {
        configuredMode: mode,
        activeProviderId: useOllama ? 'ollama' : 'deterministic',
        activeProviderLabel: useOllama
          ? ollamaProvider.label
          : deterministicProvider.label,
        isAiModelAvailable: useOllama,
        cloudProviders: {
          gemini: {
            configured: false,
            status: 'Unavailable (paid API access disabled)',
          },
        },
        localModel: {
          provider: 'ollama',
          targetModel: ollamaStatus.targetModel,
          serviceReachable: Boolean(ollamaStatus.serviceReachable),
          modelReady: Boolean(ollamaStatus.modelReady),
          reason: ollamaStatus.reason || null,
        },
        privacyPolicy: {
          sessionOnly: true,
          storesMicrophoneAudio: false,
          autoDispatchesSos: false,
        },
      }
    },

    async generateReply({
      viewerUserId,
      message,
      history = [],
      travelContext = null,
      shareTravelContext = false,
    }) {
      const cleanedRaw = String(message || '').trim()
      if (cleanedRaw.length === 0) {
        throw badRequest(
          'EMPTY_COMPANION_MESSAGE',
          'Enter or dictate a question before sending.',
        )
      }
      if (cleanedRaw.length > 1000) {
        throw badRequest(
          'COMPANION_MESSAGE_TOO_LONG',
          'Questions must be 1000 characters or fewer.',
        )
      }

      const { cleanedText, redactedFields } =
        scrubSensitivePiiAndCoords(cleanedRaw)
      const notices = []
      if (redactedFields.length > 0) {
        notices.push(
          `Privacy guard redacted sensitive details (${redactedFields.join(', ')}) from the prompt.`,
        )
      }

      const injectionState = detectPromptInjection(cleanedText)
      const emergencyState = detectExplicitEmergencyRequest(cleanedText)

      const sanitizedHistory = Array.isArray(history)
        ? history
            .filter(
              (item) =>
                item &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.text === 'string',
            )
            .slice(-8)
            .map((item) => ({
              role: item.role,
              text: scrubSensitivePiiAndCoords(item.text).cleanedText.slice(
                0,
                600,
              ),
            }))
        : []

      let sanitizedContext = shareTravelContext
        ? sanitizeIncomingTravelContext(travelContext)
        : null

      // When sharing context is enabled and no advisories came from client, hydrate general DB advisories safely
      if (
        shareTravelContext &&
        hazardReportService &&
        (!sanitizedContext || !sanitizedContext.advisories)
      ) {
        try {
          const adv = await hazardReportService.getExploreAdvisories({
            viewerUserId,
          })
          sanitizedContext = {
            ...(sanitizedContext || { hasRouteData: false }),
            advisories: {
              verifiedActive: (adv.verifiedActive || [])
                .slice(0, 6)
                .map((a) => ({
                  categoryLabel: a.categoryLabel,
                  areaLabel: a.areaLabel,
                  freshnessLabel: a.freshnessLabel,
                  description: a.description,
                })),
              unverifiedPendingCount: adv.counts?.unverifiedPending || 0,
              outdatedOrExpiredCount: adv.counts?.outdatedOrExpired || 0,
            },
          }
        } catch {
          // Non-blocking advisory hydration
        }
      }

      // Hydrate active Journey Guardian status cleanly without leaking exact coordinates
      if (
        shareTravelContext &&
        journeyService &&
        (!sanitizedContext || !sanitizedContext.activeJourneySummary)
      ) {
        try {
          const jState = await journeyService.getJourneyState({
            userId: viewerUserId,
          })
          if (jState?.activeJourney) {
            const j = jState.activeJourney
            sanitizedContext = {
              ...(sanitizedContext || { hasRouteData: false }),
              activeJourneySummary: {
                status: j.status,
                destinationLabel: j.routeSummary?.destinationLabel || '',
                originLabel: j.routeSummary?.originLabel || '',
                checkInIntervalMinutes: j.checkInIntervalMinutes,
                nextCheckInAt: j.nextCheckInAt,
                progressPercent: j.lastKnownProgress?.progressPercent ?? 0,
                remainingDistanceMeters:
                  j.lastKnownProgress?.remainingDistanceMeters ?? null,
                remainingDurationSeconds:
                  j.lastKnownProgress?.remainingDurationSeconds ?? null,
                estimatedArrivalAt:
                  j.lastKnownProgress?.estimatedArrivalAt || j.expectedArrivalAt,
                isDeviated: Boolean(j.lastKnownProgress?.isDeviated),
                isDelayed: Boolean(j.lastKnownProgress?.isDelayed),
                inaccurateGps: Boolean(j.lastKnownProgress?.inaccurateGps),
                gpsStatus: j.lastKnownProgress?.gpsStatus || 'IDLE',
              },
            }
          }
        } catch {
          // Non-blocking journey hydration
        }
      }

      // Emergency requests and injection deflections ALWAYS stay inside deterministic guardrails
      if (emergencyState.isEmergency || injectionState.flagged) {
        return deterministicProvider.generateReply({
          message: cleanedText,
          travelContext: sanitizedContext,
          shareTravelContext,
          emergencyState,
          injectionState,
          fallbackReason: null,
          notices,
        })
      }

      let fallbackReason = null

      if (mode === 'ollama' || mode === 'auto') {
        const probe = await ollamaProvider.getStatus()
        if (probe.available) {
          const aiResult = await ollamaProvider.generateReply({
            message: cleanedText,
            history: sanitizedHistory,
            travelContext: sanitizedContext,
            notices,
          })
          if (aiResult.ok) {
            return aiResult.payload
          }
          fallbackReason = aiResult.reason
        } else {
          fallbackReason =
            probe.reason || 'Local Ollama AI model is unavailable.'
        }
      } else {
        fallbackReason = 'Server configured in deterministic assistant mode.'
      }

      return deterministicProvider.generateReply({
        message: cleanedText,
        travelContext: sanitizedContext,
        shareTravelContext,
        emergencyState,
        injectionState,
        fallbackReason,
        notices,
      })
    },
  }
}
