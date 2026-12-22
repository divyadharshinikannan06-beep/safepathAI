import { Check, Copy, ExternalLink, PhoneCall, ShieldAlert, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { cn } from '../../utils/cn'

/**
 * Displays confirmation-required emergency assistance options when an explicit
 * urgent help request is recognized. Never dials numbers or alerts contacts automatically.
 */
export function EmergencyActionsCard({ actions = [] }) {
  const navigate = useNavigate()
  const [pendingAction, setPendingAction] = useState(null)
  const [copiedId, setCopiedId] = useState('')
  const [copyError, setCopyError] = useState('')

  if (!Array.isArray(actions) || actions.length === 0) return null

  const handleConfirm = async (action) => {
    setCopyError('')
    if (action.type === 'ROUTE_LINK' && action.to) {
      setPendingAction(null)
      navigate(action.to, {
        state: {
          fromCompanion: true,
          draftNote:
            'Emergency check-in confirmed via SafePath AI: I need assistance during my trip. Please call me back or escalate to 112 if unreachable.',
        },
      })
      return
    }

    if (action.type === 'TEL_LINK' && action.href) {
      setPendingAction(null)
      window.location.href = action.href
      return
    }

    if (action.type === 'COPY_DRAFT' && action.draftText) {
      try {
        await navigator.clipboard.writeText(action.draftText)
        setCopiedId(action.id)
        setPendingAction(null)
      } catch {
        setCopyError(
          'Unable to access clipboard automatically. Select and copy the draft text manually below.',
        )
      }
    }
  }

  return (
    <div
      role="region"
      aria-label="Emergency assistance options requiring confirmation"
      className="mt-3 rounded-[var(--radius-md)] border border-danger-soft/45 bg-peach/45 p-3.5 space-y-2.5 text-xs text-forest"
    >
      <div className="flex items-start gap-2">
        <ShieldAlert
          className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-0.5">
          <p className="font-bold text-forest">
            Emergency Assistance Options (Confirmation Required)
          </p>
          <p className="text-[11px] text-forest-muted leading-snug">
            SafePath AI has not dialed anyone or notified contacts automatically.
            Choose an option and confirm before opening your dialer or SOS
            screen.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {actions.map((action) => {
          const isPending = pendingAction?.id === action.id
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => {
                setCopyError('')
                setPendingAction(isPending ? null : action)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
                action.type === 'TEL_LINK'
                  ? 'border-danger-soft/40 bg-surface text-danger-soft hover:bg-peach/65'
                  : 'border-border-subtle bg-surface text-forest hover:bg-sage/40',
                isPending && 'ring-2 ring-danger-soft/50',
              )}
            >
              {action.type === 'TEL_LINK' && (
                <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {action.type === 'ROUTE_LINK' && (
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {action.type === 'COPY_DRAFT' &&
                (copiedId === action.id ? (
                  <Check className="h-3.5 w-3.5 text-muted-green" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                ))}
              <span>
                {copiedId === action.id ? 'Draft copied to clipboard' : action.label}
              </span>
            </button>
          )
        })}
      </div>

      {pendingAction && (
        <div
          role="alertdialog"
          aria-label="Confirm emergency action"
          className="rounded-[var(--radius-sm)] border border-danger-soft/50 bg-surface p-3 space-y-2"
        >
          <p className="text-[11px] font-semibold text-forest">
            {pendingAction.confirmPrompt}
          </p>
          {pendingAction.draftText && (
            <p className="rounded bg-ivory border border-border-subtle p-2 text-[11px] text-forest-muted italic">
              {pendingAction.draftText}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConfirm(pendingAction)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-danger-soft px-3 py-1.5 text-[11px] font-semibold text-surface hover:opacity-95 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Confirm</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-3 py-1.5 text-[11px] font-semibold text-forest hover:bg-sage/35 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {copyError && (
        <p className="text-[11px] text-danger-soft font-medium">{copyError}</p>
      )}
    </div>
  )
}
