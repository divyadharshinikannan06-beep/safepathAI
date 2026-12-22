import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
  Lightbulb,
  Loader2,
  MapPin,
  ShieldCheck,
  Users,
  Waves,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { fetchModerationHistory } from '../../services/safetyReportsService'
import { cn } from '../../utils/cn'
import {
  formatApproximateDateTime,
  getCategoryMeta,
  getComplaintWorkflowMeta,
  getFreshnessMeta,
  getVerificationMeta,
} from '../../utils/hazardDisplay'

function CategoryIcon({ category, className = 'h-4 w-4' }) {
  switch (category) {
    case 'broken_streetlight':
      return <Lightbulb className={className} aria-hidden="true" />
    case 'damaged_road':
      return <AlertTriangle className={className} aria-hidden="true" />
    case 'road_obstruction':
      return <Ban className={className} aria-hidden="true" />
    case 'flooding':
      return <Waves className={className} aria-hidden="true" />
    case 'public_infrastructure':
      return <Wrench className={className} aria-hidden="true" />
    default:
      return <Info className={className} aria-hidden="true" />
  }
}

export function HazardReportCard({
  report,
  isSelected = false,
  onSelect,
  onFocusOnMap,
  canModerate = false,
  onModerateReport,
}) {
  const categoryMeta = getCategoryMeta(report.category)
  const verificationMeta = getVerificationMeta(report.verificationStatus)
  const freshnessMeta = getFreshnessMeta(report)
  const complaintMeta = getComplaintWorkflowMeta(report.complaintWorkflow)

  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyEntries, setHistoryEntries] = useState(null)
  const [historyError, setHistoryError] = useState('')

  const [modNote, setModNote] = useState('')
  const [moderatingAction, setModeratingAction] = useState('')
  const [modError, setModError] = useState('')

  const handleToggleHistory = async (event) => {
    event.stopPropagation()
    const nextOpen = !historyOpen
    setHistoryOpen(nextOpen)
    if (!nextOpen || historyEntries !== null) return

    setHistoryLoading(true)
    setHistoryError('')
    try {
      const response = await fetchModerationHistory(report.id)
      setHistoryEntries(Array.isArray(response?.history) ? response.history : [])
    } catch (error) {
      setHistoryError(
        error?.message || 'Unable to load moderation history right now.',
      )
    } finally {
      setHistoryLoading(false)
    }
  }

  const handleModeration = async (action) => {
    if (!onModerateReport || moderatingAction) return
    setModeratingAction(action)
    setModError('')
    try {
      await onModerateReport(report.id, { action, note: modNote })
      setModNote('')
      // Refresh history if expanded or previously loaded
      if (historyEntries !== null) {
        const refreshed = await fetchModerationHistory(report.id)
        setHistoryEntries(
          Array.isArray(refreshed?.history) ? refreshed.history : [],
        )
      }
    } catch (error) {
      setModError(error?.message || 'Unable to apply moderation action.')
    } finally {
      setModeratingAction('')
    }
  }

  return (
    <article
      onClick={() => onSelect?.(report.id)}
      className={cn(
        'rounded-[var(--radius-lg)] bg-surface border p-4 transition-all cursor-pointer space-y-3',
        isSelected
          ? 'border-forest ring-2 ring-sage/80 shadow-[0_10px_24px_-12px_rgba(38,59,53,0.28)]'
          : 'border-border-subtle hover:border-muted-green/70 shadow-[0_4px_14px_-10px_rgba(38,59,53,0.16)]',
      )}
    >
      {/* Top category and status pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
              categoryMeta.badgeClass,
            )}
          >
            <CategoryIcon category={report.category} className="h-3.5 w-3.5" />
            <span>{categoryMeta.label}</span>
          </span>

          {report.isSyntheticDemo && (
            <span className="inline-flex items-center rounded-full border border-[#D9CCE8] bg-[#F5F1FA] px-2 py-0.5 text-[10px] font-semibold text-[#4A3B61]">
              Synthetic Demo
            </span>
          )}

          {report.isOwnReport && (
            <span className="inline-flex items-center rounded-full border border-[#BFD3C4] bg-ivory px-2 py-0.5 text-[10px] font-semibold text-forest">
              Your report
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
              verificationMeta.badgeClass,
            )}
          >
            {report.verificationStatus === 'VERIFIED' ? (
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Clock className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{verificationMeta.label}</span>
          </span>

          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
              freshnessMeta.badgeClass,
            )}
          >
            {freshnessMeta.label}
          </span>
        </div>
      </div>

      {/* Generalized location header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-forest leading-snug">
            {report.areaLabel}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-forest-muted">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              Generalized ~{report.generalizationRadiusMeters || 350} m corridor
            </span>
            <span>•</span>
            <span>Reported {formatApproximateDateTime(report.reportedAt)}</span>
          </p>
        </div>

        {onFocusOnMap && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onFocusOnMap(report.id)
            }}
            className="shrink-0 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-sage/45 transition-colors cursor-pointer"
          >
            View zone
          </button>
        )}
      </div>

      {/* Report description */}
      <p className="text-xs leading-relaxed text-forest/90">
        {report.description}
      </p>

      {/* Corroboration & Expiry row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-forest-muted pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          {report.corroborationCount > 1 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ivory border border-border-subtle px-2 py-0.5 font-medium text-forest">
              <Users className="h-3 w-3 text-muted-green" aria-hidden="true" />
              {report.corroborationCount} community submissions (awaiting or
              reviewed by moderator — count alone does not verify)
            </span>
          ) : (
            <span>Source: Community safety report</span>
          )}
        </div>

        {report.resolutionStatus !== 'RESOLVED' && report.expiresAt && (
          <span>Expires {formatApproximateDateTime(report.expiresAt)}</span>
        )}
      </div>

      {/* Local infrastructure complaint card */}
      {complaintMeta && (
        <div
          onClick={(event) => event.stopPropagation()}
          className="rounded-[var(--radius-md)] border border-[#D9CCE8] bg-[#FAF7FD] p-3 space-y-1.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-forest flex items-center gap-1.5">
              <CheckCircle2
                className="h-3.5 w-3.5 text-muted-green shrink-0"
                aria-hidden="true"
              />
              Local Complaint Log • {complaintMeta.referenceCode}
            </span>
            <span
              className={cn(
                'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                complaintMeta.badgeClass,
              )}
            >
              {complaintMeta.statusLabel}
            </span>
          </div>
          <p className="text-[11px] text-forest-muted leading-relaxed">
            <strong>Notice:</strong> Not automatically sent to municipal or
            government authorities. {complaintMeta.officialChannelGuidance}
          </p>
        </div>
      )}

      {/* Expandable moderation audit trail */}
      <div className="pt-1 border-t border-border-subtle/70">
        <button
          type="button"
          onClick={handleToggleHistory}
          aria-expanded={historyOpen}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-forest-muted hover:text-forest transition-colors cursor-pointer"
        >
          {historyOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Verification & resolution log</span>
        </button>

        {historyOpen && (
          <div
            onClick={(event) => event.stopPropagation()}
            className="mt-2 rounded-[var(--radius-md)] bg-ivory border border-border-subtle p-2.5 space-y-1.5 text-[11px]"
          >
            {historyLoading && (
              <div className="flex items-center gap-2 text-forest-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Loading history...</span>
              </div>
            )}

            {historyError && (
              <p className="text-danger-soft font-medium">{historyError}</p>
            )}

            {!historyLoading &&
              !historyError &&
              Array.isArray(historyEntries) &&
              historyEntries.length === 0 && (
                <p className="text-forest-muted">
                  No moderation actions recorded yet.
                </p>
              )}

            {!historyLoading &&
              !historyError &&
              Array.isArray(historyEntries) &&
              historyEntries.length > 0 && (
                <ul className="space-y-1.5">
                  {historyEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-0.5 border-b border-border-subtle/60 last:border-b-0 pb-1.5 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-forest font-medium">
                        <span>
                          {entry.action} ({entry.actorType})
                        </span>
                        <span className="text-[10px] text-forest-muted font-normal">
                          {formatApproximateDateTime(entry.actedAt)}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="text-forest-muted">{entry.note}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </div>
        )}
      </div>

      {/* Moderator controls (strictly RBAC-gated) */}
      {canModerate && (
        <div
          onClick={(event) => event.stopPropagation()}
          className="rounded-[var(--radius-md)] border border-sage bg-sage/25 p-3 space-y-2.5"
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-forest">
            Moderator Review Actions
          </p>
          <input
            type="text"
            value={modNote}
            onChange={(event) => setModNote(event.target.value)}
            placeholder="Optional moderator note (audit logged)"
            maxLength={240}
            className="w-full rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-xs text-forest focus:outline-none focus:ring-2 focus:ring-muted-green/45"
          />

          {modError && (
            <p className="text-[11px] text-danger-soft font-medium">
              {modError}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={Boolean(moderatingAction)}
              onClick={() => void handleModeration('VERIFY')}
              className="rounded-[var(--radius-sm)] bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-ivory hover:bg-forest/90 disabled:opacity-50 cursor-pointer"
            >
              {moderatingAction === 'VERIFY' ? 'Saving...' : 'Verify'}
            </button>
            <button
              type="button"
              disabled={Boolean(moderatingAction)}
              onClick={() => void handleModeration('MARK_IN_PROGRESS')}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/40 disabled:opacity-50 cursor-pointer"
            >
              In progress
            </button>
            <button
              type="button"
              disabled={Boolean(moderatingAction)}
              onClick={() => void handleModeration('RESOLVED')}
              className="rounded-[var(--radius-sm)] border border-[#B6D0BE] bg-[#DCE9DF] px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-[#CBE0D0] disabled:opacity-50 cursor-pointer"
            >
              Resolve
            </button>
            <button
              type="button"
              disabled={Boolean(moderatingAction)}
              onClick={() => void handleModeration('EXPIRE')}
              className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-forest-muted hover:text-forest disabled:opacity-50 cursor-pointer"
            >
              Expire
            </button>
            <button
              type="button"
              disabled={Boolean(moderatingAction)}
              onClick={() => void handleModeration('REJECT')}
              className="rounded-[var(--radius-sm)] border border-danger-soft/30 bg-peach/65 px-2.5 py-1.5 text-[11px] font-semibold text-danger-soft hover:bg-peach disabled:opacity-50 cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
