import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LocateFixed,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useGeolocation } from '../../hooks/useGeolocation'
import { reverseGeocodeCoordinates } from '../../services/mapsService'
import { submitSafetyReport } from '../../services/safetyReportsService'
import { cn } from '../../utils/cn'
import {
  SAFETY_CATEGORY_OPTIONS,
  detectPersonalContactText,
} from '../../utils/hazardDisplay'
import { LocationSearchField } from '../explore/LocationSearchField'

const COMPLAINT_CATEGORIES = new Set([
  'broken_streetlight',
  'damaged_road',
  'public_infrastructure',
])

export function ReportHazardModal({
  isOpen,
  onClose,
  onSubmitted,
  categories = SAFETY_CATEGORY_OPTIONS,
}) {
  const {
    status: geoStatus,
    errorMessage: geoError,
    requestLocation,
  } = useGeolocation()

  const [category, setCategory] = useState('broken_streetlight')
  const [areaLabel, setAreaLabel] = useState('')
  const [locationQuery, setLocationQuery] = useState('')
  const [coords, setCoords] = useState(null)
  const [description, setDescription] = useState('')
  const [recordComplaint, setRecordComplaint] = useState(true)

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [submissionOutcome, setSubmissionOutcome] = useState(null)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const supportsComplaint = COMPLAINT_CATEGORIES.has(category)
  const piiWarning = detectPersonalContactText(description)

  const handleUseCurrentGps = () => {
    setSubmitError('')
    requestLocation({
      onSuccess: (nextCoords) => {
        setCoords({
          lat: nextCoords.latitude,
          lng: nextCoords.longitude,
        })
        if (!areaLabel.trim()) {
          setAreaLabel('Current neighborhood corridor')
        }
        reverseGeocodeCoordinates({
          latitude: nextCoords.latitude,
          longitude: nextCoords.longitude,
        })
          .then((rev) => {
            const generalized = rev?.result?.areaLabel
            if (generalized) {
              setLocationQuery((prev) => prev || generalized)
              setAreaLabel((prev) =>
                !prev.trim() || prev === 'Current neighborhood corridor'
                  ? generalized.slice(0, 90)
                  : prev,
              )
            }
          })
          .catch(() => {
            // Preserve GPS coordinates cleanly if reverse geocoding is unavailable
          })
      },
    })
  }

  const handleResetAndClose = () => {
    setSubmissionOutcome(null)
    setSubmitError('')
    onClose?.()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError('')

    if (!coords) {
      setSubmitError(
        'Select a public neighborhood via Search or click Use Current Location to approximate the ~350 m zone.',
      )
      return
    }
    if (areaLabel.trim().length < 3) {
      setSubmitError(
        'Enter an area or street corridor label (at least 3 characters).',
      )
      return
    }
    if (description.trim().length < 10) {
      setSubmitError(
        'Describe the road or infrastructure condition in at least 10 characters.',
      )
      return
    }
    if (piiWarning) {
      setSubmitError(piiWarning)
      return
    }

    setSubmitting(true)
    try {
      const response = await submitSafetyReport({
        category,
        areaLabel: areaLabel.trim(),
        description: description.trim(),
        latitude: coords.lat,
        longitude: coords.lng,
        recordInfrastructureComplaint: supportsComplaint && recordComplaint,
      })

      setSubmissionOutcome(response)
      onSubmitted?.(response)
      setDescription('')
    } catch (error) {
      setSubmitError(
        error?.message || 'Unable to submit report right now. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-forest/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-hazard-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[24px] sm:rounded-[var(--radius-xl)] bg-surface border border-border-subtle shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-green">
              Community Safety Report
            </p>
            <h2
              id="report-hazard-title"
              className="mt-0.5 text-lg font-bold text-forest"
            >
              {submissionOutcome
                ? submissionOutcome.duplicateDetected
                  ? 'Corroboration Added'
                  : 'Report Recorded'
                : 'Report a Public Road Hazard'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close report dialog"
            className="rounded-full p-1.5 text-forest-muted hover:text-forest hover:bg-sage/40 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {submissionOutcome ? (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-[#B6D0BE] bg-sage/35 p-4 space-y-2">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="h-5 w-5 text-forest shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-forest">
                    {submissionOutcome.message}
                  </p>
                  <p className="text-xs text-forest-muted leading-relaxed">
                    Status:{' '}
                    <strong>Pending moderator verification</strong>. Coordinates
                    were rounded to a ~
                    {submissionOutcome.report?.generalizationRadiusMeters || 350}{' '}
                    m area and your identity is kept private.
                  </p>
                </div>
              </div>
            </div>

            {submissionOutcome.report?.complaintWorkflow?.isComplaint && (
              <div className="rounded-[var(--radius-lg)] border border-[#D9CCE8] bg-[#FAF7FD] p-4 space-y-2 text-xs text-forest">
                <p className="font-semibold">
                  Local Infrastructure Complaint Reference:{' '}
                  <span className="font-mono">
                    {
                      submissionOutcome.report.complaintWorkflow
                        .complaintReferenceCode
                    }
                  </span>
                </p>
                <p className="text-forest-muted leading-relaxed">
                  <strong>Important:</strong> SafePath AI does not send
                  complaints directly to government agencies. Use official civic
                  channels for repair dispatch:
                </p>
                <p className="rounded-[var(--radius-sm)] bg-surface border border-border-subtle p-2.5 text-[11px] leading-relaxed text-forest">
                  {
                    submissionOutcome.report.complaintWorkflow
                      .officialChannelGuidance
                  }
                </p>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmissionOutcome(null)}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-4 py-2 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer"
              >
                Submit another report
              </button>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-[#D9CCE8] bg-lavender/35 p-3 text-[11px] leading-relaxed text-forest flex items-start gap-2">
              <Lock className="h-4 w-4 text-forest shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Your identity is hidden from public reports. Exact GPS points are
                quantized to ~350 m corridors. Never enter victim names, license
                plates, phone numbers, or emails.
              </span>
            </div>

            {/* Category */}
            <div className="space-y-1.5">
              <label
                htmlFor="hazard-category-select"
                className="block text-xs font-semibold text-forest"
              >
                Hazard or issue category
              </label>
              <select
                id="hazard-category-select"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2.5 text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Location Picker */}
            <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-forest">
                  General area location (rounded ~350 m)
                </span>
                <button
                  type="button"
                  onClick={handleUseCurrentGps}
                  disabled={geoStatus === 'requesting'}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-sage/60 hover:bg-sage border border-[#B6D0BE] px-2.5 py-1 text-[11px] font-semibold text-forest transition-colors cursor-pointer disabled:opacity-60"
                >
                  {geoStatus === 'requesting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Use current GPS (opt-in)</span>
                </button>
              </div>

              {geoError && (
                <p className="text-[11px] text-danger-soft">{geoError}</p>
              )}

              <LocationSearchField
                label="Or search neighborhood / junction on OpenStreetMap"
                placeholder="e.g. T Nagar, Guindy, Adyar..."
                value={locationQuery}
                onTextChange={setLocationQuery}
                onSelectPlace={(selected) => {
                  setLocationQuery(selected.label || '')
                  setCoords({
                    lat: selected.latitude,
                    lng: selected.longitude,
                  })
                  if (!areaLabel.trim()) {
                    setAreaLabel(
                      String(selected.label || '').split(',')[0].slice(0, 90),
                    )
                  }
                }}
                onClear={() => {
                  setLocationQuery('')
                  setCoords(null)
                }}
              />

              {coords && (
                <p className="text-[11px] font-medium text-muted-green">
                  Location selected ({coords.lat.toFixed(4)},{' '}
                  {coords.lng.toFixed(4)} — server will round to ~350 m area).
                </p>
              )}
            </div>

            {/* Area Label */}
            <div className="space-y-1.5">
              <label
                htmlFor="hazard-area-label"
                className="block text-xs font-semibold text-forest"
              >
                Public corridor / neighborhood label
              </label>
              <input
                id="hazard-area-label"
                type="text"
                value={areaLabel}
                onChange={(event) => setAreaLabel(event.target.value)}
                placeholder="e.g. Anna Salai service lane near Spencer Plaza"
                maxLength={90}
                required
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label
                htmlFor="hazard-description"
                className="block text-xs font-semibold text-forest"
              >
                Description of public hazard
              </label>
              <textarea
                id="hazard-description"
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe road surface, lighting, waterlogging, or physical obstruction without personal details..."
                maxLength={500}
                required
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-sm text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45 resize-y"
              />
              {piiWarning && (
                <p
                  role="alert"
                  className="text-[11px] text-danger-soft font-medium flex items-center gap-1"
                >
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{piiWarning}</span>
                </p>
              )}
            </div>

            {/* Local streetlight / public infrastructure complaint checkbox */}
            {supportsComplaint && (
              <label className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[#D9CCE8] bg-[#FAF7FD] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordComplaint}
                  onChange={(event) => setRecordComplaint(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border-subtle accent-forest"
                />
                <span className="text-xs text-forest leading-relaxed">
                  <strong>Log a local infrastructure complaint reference</strong>{' '}
                  (e.g., broken streetlight / civic repair). SafePath logs a
                  local reference ID and shows official municipal helpline
                  steps; it does not dispatch directly to authorities.
                </span>
              </label>
            )}

            {submitError && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] bg-peach/70 border border-danger-soft/30 px-3 py-2 text-xs text-danger-soft flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-4 py-2 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || Boolean(piiWarning)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-forest px-4 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-50',
                )}
              >
                {submitting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>{submitting ? 'Submitting...' : 'Submit report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
