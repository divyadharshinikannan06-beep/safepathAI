export const SAFETY_CATEGORY_META = {
  broken_streetlight: {
    id: 'broken_streetlight',
    label: 'Broken streetlights',
    shortLabel: 'Streetlight',
    description:
      'Unlit street poles, flickering lamps, or dark public footpath stretches.',
    badgeClass: 'border-[#D9CCE8] bg-[#E8E1F4] text-[#45345B]',
    mapFillColor: '#8B74AB',
    mapBorderColor: '#5B4578',
  },
  damaged_road: {
    id: 'damaged_road',
    label: 'Damaged roads',
    shortLabel: 'Damaged road',
    description:
      'Deep potholes, eroded shoulders, broken curb edges, or uneven surface.',
    badgeClass: 'border-[#E6C7BA] bg-[#F6DDD2] text-[#6B3F30]',
    mapFillColor: '#B87B64',
    mapBorderColor: '#834F3C',
  },
  road_obstruction: {
    id: 'road_obstruction',
    label: 'Road obstructions',
    shortLabel: 'Obstruction',
    description:
      'Fallen tree limbs, unlit road barriers, debris, or blocked pedestrian walkways.',
    badgeClass: 'border-[#BFD3C4] bg-[#DCE9DF] text-[#263B35]',
    mapFillColor: '#668C76',
    mapBorderColor: '#3B5C49',
  },
  flooding: {
    id: 'flooding',
    label: 'Flooding',
    shortLabel: 'Flooding',
    description:
      'Standing water, stormwater accumulation, or submerged street crossings.',
    badgeClass: 'border-[#C5D8E5] bg-[#E4EEF5] text-[#2B4B61]',
    mapFillColor: '#5D87A3',
    mapBorderColor: '#385C75',
  },
  public_infrastructure: {
    id: 'public_infrastructure',
    label: 'Public infrastructure problems',
    shortLabel: 'Infrastructure',
    description:
      'Missing drain covers, damaged pedestrian railings, or faulty crossing signals.',
    badgeClass: 'border-[#E0D2BA] bg-[#F5ECE0] text-[#5C472A]',
    mapFillColor: '#A6885E',
    mapBorderColor: '#725A38',
  },
  general_travel_concern: {
    id: 'general_travel_concern',
    label: 'General travel safety concerns',
    shortLabel: 'Travel concern',
    description:
      'Public environmental visibility or access concerns without private or victim details.',
    badgeClass: 'border-[#D5D8D3] bg-[#EEF1ED] text-[#35443E]',
    mapFillColor: '#75827C',
    mapBorderColor: '#48544E',
  },
}

export const SAFETY_CATEGORY_OPTIONS = Object.values(SAFETY_CATEGORY_META)

export function getCategoryMeta(categoryId) {
  return (
    SAFETY_CATEGORY_META[categoryId] || {
      id: categoryId || 'UNKNOWN',
      label: 'Public road advisory',
      shortLabel: 'Advisory',
      description: 'Community-reported public road or infrastructure note.',
      badgeClass: 'border-[#D5D8D3] bg-[#EEF1ED] text-[#35443E]',
      mapFillColor: '#75827C',
      mapBorderColor: '#48544E',
    }
  )
}

export function getVerificationMeta(verificationStatus) {
  switch (verificationStatus) {
    case 'VERIFIED':
      return {
        label: 'Moderator verified',
        shortLabel: 'Verified',
        badgeClass: 'border-[#B6D0BE] bg-[#DCE9DF] text-[#263B35]',
        tone: 'verified',
      }
    case 'REJECTED':
      return {
        label: 'Declined',
        shortLabel: 'Declined',
        badgeClass: 'border-[#D8D6D0] bg-[#EFECE6] text-[#5D6661]',
        tone: 'rejected',
      }
    case 'PENDING_VERIFICATION':
    default:
      return {
        label: 'Unverified (Pending review)',
        shortLabel: 'Unverified',
        badgeClass: 'border-[#D9CCE8] bg-[#E8E1F4] text-[#4A3B61]',
        tone: 'pending',
      }
  }
}

export function getFreshnessMeta(report) {
  const freshness = report?.freshness || report?.resolutionStatus || 'FRESH'
  switch (freshness) {
    case 'RESOLVED':
      return {
        label: report?.freshnessLabel || 'Resolved',
        badgeClass: 'border-[#B6D0BE] bg-[#EDF5EF] text-[#2B473C]',
        isInactive: true,
      }
    case 'EXPIRED':
      return {
        label: report?.freshnessLabel || 'Expired',
        badgeClass: 'border-[#DEDAD2] bg-[#F4F1EA] text-[#636B67]',
        isInactive: true,
      }
    case 'OUTDATED':
      return {
        label: report?.freshnessLabel || 'Outdated',
        badgeClass: 'border-[#E6C7BA] bg-[#FAF0EB] text-[#6B4333]',
        isInactive: false,
      }
    case 'AGING':
      return {
        label: report?.freshnessLabel || 'Aging',
        badgeClass: 'border-[#E2D5BE] bg-[#F8F3E9] text-[#5F4C2F]',
        isInactive: false,
      }
    case 'FRESH':
    default:
      return {
        label: report?.freshnessLabel || 'Recent',
        badgeClass: 'border-[#BFD3C4] bg-[#FAF9F6] text-[#263B35]',
        isInactive: false,
      }
  }
}

export function getComplaintWorkflowMeta(complaintWorkflow) {
  if (!complaintWorkflow?.isComplaint) {
    return null
  }

  let statusLabel = 'Recorded locally on SafePath'
  let badgeClass = 'border-[#D9CCE8] bg-[#E8E1F4] text-[#45345B]'

  if (complaintWorkflow.complaintStatus === 'ACKNOWLEDGED_BY_MODERATOR') {
    statusLabel = 'Reviewed by moderator (local log)'
    badgeClass = 'border-[#BFD3C4] bg-[#DCE9DF] text-[#263B35]'
  } else if (complaintWorkflow.complaintStatus === 'RESOLVED') {
    statusLabel = 'Marked resolved in SafePath'
    badgeClass = 'border-[#B6D0BE] bg-[#EDF5EF] text-[#2B473C]'
  }

  return {
    statusLabel,
    badgeClass,
    referenceCode: complaintWorkflow.complaintReferenceCode || 'Pending reference',
    officialChannelGuidance:
      complaintWorkflow.officialChannelGuidance ||
      'Report directly through your municipal corporation helpline or civic portal.',
    dispatchedToAuthority: false,
  }
}

export function formatApproximateDateTime(isoString) {
  if (!isoString) return 'Date unavailable'
  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable'
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const PHONE_REGEX = /(?:\+?\d[\d\s\-()]{8,}\d)/

export function detectPersonalContactText(text) {
  const input = String(text || '')
  if (EMAIL_REGEX.test(input)) {
    return 'Remove email addresses from the description to protect privacy.'
  }
  const digits = input.replace(/\D/g, '')
  if (PHONE_REGEX.test(input) && digits.length >= 10) {
    return 'Remove phone numbers or personal contact details from the description.'
  }
  return ''
}
