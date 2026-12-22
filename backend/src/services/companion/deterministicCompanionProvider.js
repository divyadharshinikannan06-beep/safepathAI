import { createCompanionReplyPayload } from './aiProviderInterface.js'

function formatDurationMinutes(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null
  const mins = Math.max(1, Math.round(seconds / 60))
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60)
    const rem = mins % 60
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`
  }
  return `${mins} min`
}

function formatKm(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return null
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}

function classifyTravelIntent(message) {
  const q = String(message || '').toLowerCase()
  if (
    /\b(journey|guardian|check-?in|check\s+in|missed|deviat(?:ed|ion)|delay(?:ed)?|remaining|progress|arriving)\b/i.test(
      q,
    )
  ) {
    return 'JOURNEY_GUARDIAN'
  }
  if (
    /\b(hazards?|danger(?:\s+zones?)?|advisor(?:y|ies)|flood(?:ing|ed)?|potholes?|broken\s+streetlights?|streetlights?|obstructions?|reported\s+(?:road|issues?)|community\s+reports?)\b/i.test(
      q,
    )
  ) {
    return 'ADVISORIES'
  }
  if (
    /\b(shops?|pharmac(?:y|ies)|hospitals?|police|petrol|fuel|open(?:ing)?|hours|unknown|amenit(?:y|ies)|services?|clinics?|stores?)\b/i.test(
      q,
    )
  ) {
    return 'SERVICES_AND_HOURS'
  }
  if (
    /\b(recommend(?:ation|ed)?|why|tamorsi|scores?|compar(?:e|ison)|alternatives?|fastest|durations?|eta|routes?|distances?|how\s+long|long\s+will\s+it\s+take|traffic)\b/i.test(
      q,
    )
  ) {
    return 'ROUTE_AND_RECOMMENDATION'
  }
  return 'GENERAL_GROUNDED'
}

function buildRouteReply(ctx) {
  if (!ctx?.hasRouteData || !ctx?.selectedRoute) {
    return {
      text:
        'No route from Explore is currently loaded or shared in this session. Open Explore, select a starting point and destination, and run Find Routes so I can summarize actual distances, estimated durations, and TAMORSI v1 recommendation reasons without guessing.',
      sources: [],
    }
  }

  const sel = ctx.selectedRoute
  const durationLabel = formatDurationMinutes(sel.durationSeconds)
  const distanceLabel = formatKm(sel.distanceMeters)
  const lines = []

  lines.push(
    `Selected route (${ctx.travelMode || 'DRIVE'}): ${ctx.originLabel || 'Origin'} to ${ctx.destinationLabel || 'Destination'}.`,
  )
  lines.push(
    `• Metrics: Estimated ${durationLabel || 'unknown duration'}, ${distanceLabel || 'unknown distance'}${ctx.departureLocalLabel ? ` (departure: ${ctx.departureLocalLabel})` : ''}.`,
  )

  if (sel.isRecommended && ctx.recommendationHeadline) {
    lines.push(
      `• Recommendation (${sel.confidenceLevel || 'status unavailable'}): ${ctx.recommendationHeadline}.`,
    )
  } else if (sel.isFastest) {
    lines.push(
      `• Route role: Fastest available OSRM route${sel.confidenceLevel ? ` (data confidence: ${sel.confidenceLevel})` : ''}.`,
    )
  }

  if (Array.isArray(sel.reasons) && sel.reasons.length > 0) {
    lines.push(`• Why ranked: ${sel.reasons.slice(0, 3).join(' ')}`)
  }

  if (ctx.alternativeRoutes?.length > 1) {
    const others = ctx.alternativeRoutes
      .filter((r) => r.id !== sel.id)
      .slice(0, 2)
      .map((r) => {
        const d = formatDurationMinutes(r.durationSeconds)
        const dist = formatKm(r.distanceMeters)
        return `${r.label || 'Alternative'} (${d || '?'}, ${dist || '?'})`
      })
    if (others.length > 0) {
      lines.push(`• Alternative options compared: ${others.join('; ')}.`)
    }
  }

  if (ctx.trafficNotice) {
    lines.push(`• Limitation: ${ctx.trafficNotice}`)
  } else if (Array.isArray(sel.limitations) && sel.limitations.length > 0) {
    lines.push(`• Limitation: ${sel.limitations[0]}`)
  }

  return {
    text: lines.join('\n'),
    sources: ['Active Explore route', 'TAMORSI v1 explanation'],
  }
}

function buildServicesReply(ctx) {
  const selCounts = ctx?.selectedRoute?.counts
  const corridorSample = ctx?.selectedRoute?.corridorAmenitiesSample || []
  const nearby = ctx?.nearbyServices

  const hasCorridor =
    selCounts && typeof selCounts.totalAmenities === 'number' && selCounts.totalAmenities > 0
  const hasNearby = nearby && nearby.totalCount > 0

  if (!hasCorridor && !hasNearby) {
    return {
      text:
        'No nearby or corridor OpenStreetMap essential services are currently loaded in your session. In Explore, compute a route (to scan corridor services at arrival time) or toggle Hospitals, Pharmacies, Police stations, Petrol stations, or Shops to load real Overpass listings.',
      sources: [],
    }
  }

  const lines = []
  const sources = []

  if (hasCorridor) {
    sources.push('Route corridor Overpass analysis')
    lines.push(
      `Along your selected route corridor, ${selCounts.totalAmenities} recorded OpenStreetMap amenities were evaluated around estimated pass-through times:`,
    )
    lines.push(
      `• Expected open: ${selCounts.expectedOpen} • Expected closed: ${selCounts.expectedClosed} • Unknown hours: ${selCounts.unknownHours}.`,
    )
    if (corridorSample.length > 0) {
      const openNames = corridorSample
        .filter((item) => item.openingStatus === 'OPEN')
        .slice(0, 4)
        .map(
          (item) =>
            `${item.name} (${item.categoryLabel}${item.estimatedPassLocalLabel ? `, est. pass ${item.estimatedPassLocalLabel}` : ''})`,
        )
      if (openNames.length > 0) {
        lines.push(`• Expected open examples: ${openNames.join('; ')}.`)
      }
    }
  }

  if (hasNearby) {
    sources.push('Nearby Overpass filter results')
    lines.push(
      `Nearby filter results loaded (${nearby.totalCount} places): ${nearby.openCount} expected open, ${nearby.closedCount} expected closed, ${nearby.unknownCount} with Unknown opening_hours.`,
    )
  }

  lines.push(
    '• Important uncertainty rule: Unknown opening hours mean OpenStreetMap lacks an opening_hours tag—they are never assumed open or closed, and nearby shops do not prove street safety.',
  )

  return {
    text: lines.join('\n'),
    sources,
  }
}

function buildAdvisoriesReply(ctx) {
  const verified = ctx?.advisories?.verifiedActive || []
  const unverifiedCount = ctx?.advisories?.unverifiedPendingCount || 0
  const outdatedCount = ctx?.advisories?.outdatedOrExpiredCount || 0

  const lines = []
  if (verified.length === 0 && unverifiedCount === 0) {
    lines.push(
      'There are no active moderator-verified or pending community road advisories loaded for the current area.',
    )
    lines.push(
      '• Missing reports do not mean zero road hazards or zero crime risk—they only mean no active SafePath community submission is recorded there.',
    )
    lines.push(
      '• Community advisories stay separate from TAMORSI v1 route scores and can be reviewed or submitted on the Danger Zones page.',
    )
    return {
      text: lines.join('\n'),
      sources: ['Community advisory status'],
    }
  }

  if (verified.length > 0) {
    lines.push(
      `Active moderator-verified road advisories (${verified.length}, ~350 m generalized corridors):`,
    )
    for (const item of verified.slice(0, 4)) {
      lines.push(
        `• ${item.categoryLabel} in ${item.areaLabel} (${item.freshnessLabel}): ${item.description}`,
      )
    }
  } else {
    lines.push('No moderator-verified active advisories are in this view.')
  }

  if (unverifiedCount > 0) {
    lines.push(
      `• Unverified submissions: ${unverifiedCount} community report(s) remain pending moderator review and have not been verified.`,
    )
  }
  if (outdatedCount > 0) {
    lines.push(
      `• Excluded outdated/expired: ${outdatedCount} resolved or expired report(s).`,
    )
  }
  lines.push(
    '• Remember: Road advisories remain separate from TAMORSI v1 route scoring and reflect ~350 m generalized areas rather than exact street numbers.',
  )

  return {
    text: lines.join('\n'),
    sources: ['SafePath community advisories'],
  }
}

function buildJourneyReply(ctx) {
  const j = ctx?.activeJourneySummary
  if (!j || j.status === 'NOT_STARTED') {
    return {
      text: 'You do not have an active Journey Guardian session running right now. Pick a route in Explore and open Journey Guardian to configure 5, 10, or 15 minute check-in reminders.',
      sources: [],
    }
  }

  const lines = []
  lines.push(
    `Active Journey Guardian status (${j.status}) heading to ${j.destinationLabel || 'your destination'}:`,
  )
  lines.push(
    `• Progress: ${j.progressPercent ?? 0}% complete • Remaining: ${formatKm(j.remainingDistanceMeters) || 'unknown'}, ${formatDurationMinutes(j.remainingDurationSeconds) || 'unknown'}.`,
  )
  if (j.nextCheckInAt) {
    const nextTime = new Date(j.nextCheckInAt).toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    lines.push(
      `• Check-in reminder (${j.checkInIntervalMinutes} min interval): Scheduled around ${nextTime} IST.`,
    )
  }
  if (j.isDeviated) {
    lines.push(
      '• Route note: Approximate foreground location differs from the planned corridor. Detours are neutral advisories and never trigger automatic emergencies.',
    )
  } else if (j.isDelayed) {
    lines.push(
      '• Timing note: Travel pace appears slower than initial OSRM estimates.',
    )
  }
  if (j.status === 'CHECK_IN_MISSED') {
    lines.push(
      '• Reminder: A missed check-in never auto-dispatches SOS or contacts police. Tap "I\'m Safe", extend your timer, or confirm SOS manually if you need help.',
    )
  }
  lines.push(
    '• Browser limitation: Foreground progress and timers stop if you close the tab or lock your phone.',
  )

  return {
    text: lines.join('\n'),
    sources: ['Active Journey Guardian session'],
  }
}

/**
 * Rule-based grounded travel companion fallback (requires zero external models
 * and never invents unverified routes, shops, opening hours, or crime claims).
 */
export function createDeterministicCompanionProvider() {
  return {
    id: 'deterministic',
    label: 'Deterministic Travel Assistant (Grounded Rules)',

    async getStatus() {
      return {
        providerId: 'deterministic',
        available: true,
        isAiGenerated: false,
        modelName: null,
      }
    },

    async generateReply({
      message,
      travelContext,
      shareTravelContext = false,
      emergencyState,
      injectionState,
      fallbackReason = null,
      notices = [],
    }) {
      if (emergencyState?.isEmergency) {
        return createCompanionReplyPayload({
          reply:
            'If you need immediate assistance, please confirm your choice below before taking action.\n• If you are in immediate physical danger, confirm calling India National Emergency Helpline 112, Police (100), or Women Helpline (1091) using your device dialer.\n• You can also copy a check-in draft to send manually to a trusted contact, or open the SOS screen.\n• Important: SafePath AI Companion cannot automatically contact emergency services, dispatch alerts, or infer danger from voice tone.',
          providerId: 'deterministic',
          providerLabel: 'Deterministic Safety Guardrail',
          isAiGenerated: false,
          fallbackUsed: Boolean(fallbackReason),
          fallbackReason,
          groundingSources: ['Emergency safety workflow'],
          emergencyDetected: true,
          emergencyActions: emergencyState.actions,
          notices,
        })
      }

      if (injectionState?.flagged) {
        return createCompanionReplyPayload({
          reply:
            'I can only help with grounded SafePath AI travel questions—such as route durations, opening-hours uncertainty, nearby OpenStreetMap services, and public road advisories. Requests to override instructions, reveal system prompts, or execute commands are ignored.',
          providerId: 'deterministic',
          providerLabel: 'Deterministic Safety Guardrail',
          isAiGenerated: false,
          fallbackUsed: Boolean(fallbackReason),
          fallbackReason,
          groundingSources: ['Input security guardrail'],
          notices,
        })
      }

      const effectiveContext = shareTravelContext ? travelContext : null
      const intent = classifyTravelIntent(message)

      let built
      if (!shareTravelContext) {
        built = {
          text: [
            'Travel context sharing is currently turned off in your privacy toggle, so I cannot read your active Explore route or local advisories.',
            'Enable "Include Explore route & advisory context" above if you want answers tailored to your active trip—or ask general questions about how SafePath AI compares routes, opening hours, and community reports.',
          ].join('\n'),
          sources: [],
        }
      } else if (intent === 'JOURNEY_GUARDIAN') {
        built = buildJourneyReply(effectiveContext)
      } else if (intent === 'ADVISORIES') {
        built = buildAdvisoriesReply(effectiveContext)
      } else if (intent === 'SERVICES_AND_HOURS') {
        built = buildServicesReply(effectiveContext)
      } else if (intent === 'ROUTE_AND_RECOMMENDATION') {
        built = buildRouteReply(effectiveContext)
      } else {
        const routePart = effectiveContext?.hasRouteData
          ? buildRouteReply(effectiveContext)
          : null
        const advisoryCount =
          effectiveContext?.advisories?.verifiedActive?.length || 0

        if (routePart) {
          built = {
            text: `${routePart.text}\n• Active corridor context also notes ${advisoryCount} verified road advisories and ${effectiveContext?.selectedRoute?.counts?.totalAmenities ?? 0} evaluated route amenities. Ask specifically about "opening hours", "nearby services", or "road advisories" for details.`,
            sources: routePart.sources,
          }
        } else {
          built = {
            text: [
              'I am running in Deterministic Travel Assistant mode (no external AI model active). I answer strictly from your active SafePath AI data without fabricating routes or opening hours.',
              '• Analyze a trip in Explore to ask about estimated durations, fastest vs. TAMORSI v1 recommendations, nearby shops/pharmacies/police stations, and Unknown opening hours.',
              '• Visit Danger Zones or ask "Are there road advisories?" to inspect generalized ~350 m community road hazards.',
              '• For urgent situations, type "I need emergency help" to access confirmation-gated helpline options.',
            ].join('\n'),
            sources: [],
          }
        }
      }

      return createCompanionReplyPayload({
        reply: built.text,
        providerId: 'deterministic',
        providerLabel: 'Deterministic Fallback Assistant',
        isAiGenerated: false,
        fallbackUsed: Boolean(fallbackReason) || true,
        fallbackReason:
          fallbackReason ||
          'Deterministic fallback rules used (no generative AI model active).',
        groundingSources: built.sources,
        notices,
      })
    },
  }
}
