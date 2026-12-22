import {
  AlertCircle,
  Info,
  ListFilter,
  Map as MapIcon,
  Plus,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { LoadingIndicator } from '../components/LoadingIndicator'
import { HazardAdvisoryMap } from '../components/danger-zones/HazardAdvisoryMap'
import { HazardReportCard } from '../components/danger-zones/HazardReportCard'
import { ReportHazardModal } from '../components/danger-zones/ReportHazardModal'
import { useAuth } from '../hooks/useAuth'
import {
  fetchSafetyCategories,
  fetchSafetyReports,
  moderateSafetyReport,
} from '../services/safetyReportsService'
import { cn } from '../utils/cn'
import { SAFETY_CATEGORY_OPTIONS } from '../utils/hazardDisplay'

export function DangerZonesPage() {
  const { user } = useAuth()
  const isModerator = user?.role === 'moderator'

  const [categories, setCategories] = useState(SAFETY_CATEGORY_OPTIONS)
  const [selectedCategory, setSelectedCategory] = useState('')
  const [verificationFilter, setVerificationFilter] = useState('')
  const [includeExpired, setIncludeExpired] = useState(true)
  const [mobileView, setMobileView] = useState('list')

  const [reports, setReports] = useState([])
  const [counts, setCounts] = useState({
    total: 0,
    verifiedActive: 0,
    pendingVerification: 0,
    resolved: 0,
    expired: 0,
  })
  const [privacyNotice, setPrivacyNotice] = useState(
    'Locations are generalized to ~350 m areas and reporter identities are omitted.',
  )
  const [dataAvailabilityNotice, setDataAvailabilityNotice] = useState(
    'Missing reports in an area mean no community submission has been verified there—not that crime risk is zero.',
  )

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selectedReportId, setSelectedReportId] = useState(null)
  const [focusSignal, setFocusSignal] = useState(0)
  const [isReportModalOpen, setIsReportModalOpen] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const triggerRefresh = () => {
    setLoading(true)
    setLoadError('')
    setRefreshTick((prev) => prev + 1)
  }

  useEffect(() => {
    let active = true
    fetchSafetyCategories()
      .then((res) => {
        if (!active || !Array.isArray(res?.categories)) return
        setCategories(res.categories)
      })
      .catch(() => {
        // Fallback to static SAFETY_CATEGORY_OPTIONS metadata silently
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetchSafetyReports({
      category: selectedCategory || undefined,
      verificationStatus: verificationFilter || undefined,
      includeExpired,
      limit: 80,
      signal: controller.signal,
    })
      .then((response) => {
        if (cancelled) return
        const items = Array.isArray(response?.reports) ? response.reports : []
        setReports(items)
        if (response?.counts) {
          setCounts(response.counts)
        }
        if (response?.privacyNotice) {
          setPrivacyNotice(response.privacyNotice)
        }
        if (response?.dataAvailabilityNotice) {
          setDataAvailabilityNotice(response.dataAvailabilityNotice)
        }
        setSelectedReportId((prev) =>
          prev && items.some((item) => item.id === prev)
            ? prev
            : items[0]?.id || null,
        )
        setLoadError('')
        setLoading(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setLoadError(
          error?.message ||
            'Unable to load community road hazards right now. Please try again.',
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedCategory, verificationFilter, includeExpired, refreshTick])

  const handleModerateReport = async (reportId, { action, note }) => {
    const response = await moderateSafetyReport(reportId, { action, note })
    if (response?.report) {
      triggerRefresh()
    }
  }

  const handleFocusOnMap = (reportId) => {
    setSelectedReportId(reportId)
    setFocusSignal((prev) => prev + 1)
    setMobileView('map')
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-ivory">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8 space-y-5">
        {/* Header Bar */}
        <header className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-4 sm:p-5 shadow-[0_10px_28px_-18px_rgba(38,59,53,0.18)] flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-peach/70 border border-[#E6C7BA] px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Community Safety & Infrastructure
              </span>
              {isModerator && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sage/60 border border-[#B6D0BE] px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Moderator role active
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-forest tracking-tight">
              Road Hazards & Public Advisories
            </h1>
            <p className="text-xs sm:text-sm text-forest-muted max-w-2xl leading-relaxed">
              Review generalized public road hazards, unverified community notes,
              and local infrastructure complaint records without exposing
              personal identities or private addresses.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={triggerRefresh}
              aria-label="Refresh reports"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2.5 text-xs font-semibold text-forest hover:bg-sage/40 transition-colors cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-4 py-2.5 text-xs sm:text-sm font-semibold text-ivory hover:bg-forest/90 transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Report a hazard</span>
            </button>
          </div>
        </header>

        {/* Evidence & Privacy Data Availability Notice */}
        <section
          aria-label="Data availability and privacy notes"
          className="rounded-[var(--radius-lg)] bg-lavender/40 border border-lavender p-3.5 text-xs text-forest flex items-start gap-2.5"
        >
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-forest" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">
            <p>
              <strong>Evidence transparency:</strong> {dataAvailabilityNotice}{' '}
              Verified road advisories remain separate from{' '}
              <span className="font-semibold">TAMORSI v1</span> route scores.
            </p>
            <p className="text-[11px] text-forest-muted">{privacyNotice}</p>
          </div>
        </section>

        {/* Summary Counters */}
        <section
          aria-label="Report summary metrics"
          className="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-3">
            <p className="text-[11px] font-medium text-forest-muted">
              Verified active
            </p>
            <p className="mt-1 text-lg font-bold text-forest">
              {counts.verifiedActive}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-3">
            <p className="text-[11px] font-medium text-forest-muted">
              Pending review
            </p>
            <p className="mt-1 text-lg font-bold text-forest">
              {counts.pendingVerification}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-3">
            <p className="text-[11px] font-medium text-forest-muted">
              Resolved
            </p>
            <p className="mt-1 text-lg font-bold text-forest">
              {counts.resolved}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-surface border border-border-subtle p-3">
            <p className="text-[11px] font-medium text-forest-muted">
              Expired / Outdated
            </p>
            <p className="mt-1 text-lg font-bold text-forest">
              {counts.expired}
            </p>
          </div>
        </section>

        {/* Filters + Mobile View Toggle */}
        <section className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLoading(true)
                  setSelectedCategory('')
                }}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  selectedCategory === ''
                    ? 'border-forest bg-forest text-ivory'
                    : 'border-border-subtle bg-ivory text-forest hover:bg-sage/35',
                )}
              >
                All categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    setSelectedCategory(cat.id)
                  }}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                    selectedCategory === cat.id
                      ? 'border-forest bg-forest text-ivory font-semibold'
                      : 'border-border-subtle bg-ivory text-forest hover:bg-sage/35',
                  )}
                >
                  {cat.shortLabel || cat.label}
                </button>
              ))}
            </div>

            {/* Mobile List vs Map switch */}
            <div className="inline-flex lg:hidden rounded-[var(--radius-md)] border border-border-subtle bg-ivory p-0.5">
              <button
                type="button"
                onClick={() => setMobileView('list')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1 text-xs font-semibold cursor-pointer',
                  mobileView === 'list'
                    ? 'bg-surface text-forest shadow-xs'
                    : 'text-forest-muted',
                )}
              >
                <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reports</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileView('map')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1 text-xs font-semibold cursor-pointer',
                  mobileView === 'map'
                    ? 'bg-surface text-forest shadow-xs'
                    : 'text-forest-muted',
                )}
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Zone Map</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle/70">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="verification-filter"
                className="text-xs font-medium text-forest-muted"
              >
                Verification:
              </label>
              <select
                id="verification-filter"
                value={verificationFilter}
                onChange={(event) => {
                  setLoading(true)
                  setVerificationFilter(event.target.value)
                }}
                className="rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-2.5 py-1 text-xs text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              >
                <option value="">All statuses</option>
                <option value="VERIFIED">Moderator verified</option>
                <option value="PENDING_VERIFICATION">
                  Unverified (Pending review)
                </option>
                <option value="REJECTED">Declined</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-forest cursor-pointer">
              <input
                type="checkbox"
                checked={includeExpired}
                onChange={(event) => {
                  setLoading(true)
                  setIncludeExpired(event.target.checked)
                }}
                className="h-4 w-4 rounded border-border-subtle accent-forest"
              />
              <span>Include resolved & expired reports</span>
            </label>
          </div>
        </section>

        {/* Main Split Content: Reports List + Generalized Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div
            className={cn(
              'lg:col-span-7 space-y-3',
              mobileView === 'map' && 'hidden lg:block',
            )}
          >
            {loading && (
              <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle p-8 flex items-center justify-center">
                <LoadingIndicator
                  label="Loading community road reports"
                  showLabel
                />
              </div>
            )}

            {!loading && loadError && (
              <div
                role="alert"
                className="rounded-[var(--radius-lg)] bg-peach/65 border border-danger-soft/30 p-4 space-y-2 text-xs text-forest"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  onClick={triggerRefresh}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-3 py-1.5 text-xs font-semibold text-forest hover:bg-sage/40 cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {!loading && !loadError && reports.length === 0 && (
              <div className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-8 text-center space-y-3">
                <div className="mx-auto h-11 w-11 rounded-full bg-sage/50 flex items-center justify-center text-forest">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-forest">
                    No road hazard reports recorded for these filters
                  </h2>
                  <p className="text-xs text-forest-muted max-w-md mx-auto leading-relaxed">
                    No verified or pending reports match your current filter.
                    Absence of reports does not guarantee that a street or road
                    segment is hazard-free.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {(selectedCategory || verificationFilter || !includeExpired) && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoading(true)
                        setSelectedCategory('')
                        setVerificationFilter('')
                        setIncludeExpired(true)
                      }}
                      className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3.5 py-2 text-xs font-semibold text-forest hover:bg-sage/35 cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsReportModalOpen(true)}
                    className="rounded-[var(--radius-md)] bg-forest px-3.5 py-2 text-xs font-semibold text-ivory hover:bg-forest/90 cursor-pointer"
                  >
                    Report a road hazard
                  </button>
                </div>
              </div>
            )}

            {!loading &&
              !loadError &&
              reports.map((report) => (
                <HazardReportCard
                  key={report.id}
                  report={report}
                  isSelected={report.id === selectedReportId}
                  onSelect={(id) => setSelectedReportId(id)}
                  onFocusOnMap={handleFocusOnMap}
                  canModerate={isModerator}
                  onModerateReport={handleModerateReport}
                />
              ))}
          </div>

          <div
            className={cn(
              'lg:col-span-5 lg:sticky lg:top-5 h-[360px] lg:h-[560px]',
              mobileView === 'list' && 'hidden lg:block',
            )}
          >
            <HazardAdvisoryMap
              reports={reports}
              selectedReportId={selectedReportId}
              onSelectReport={(id) => setSelectedReportId(id)}
              focusSignal={focusSignal}
            />
          </div>
        </div>
      </div>

      <ReportHazardModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        onSubmitted={triggerRefresh}
        categories={categories}
      />
    </div>
  )
}
