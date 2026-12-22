import { BookOpen, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { SAFEPATH_HELP_TOPICS } from '../../utils/preferencesDefaults'
import { cn } from '../../utils/cn'

/**
 * Collapsible Help, Methodology, Limitations & Attribution Section.
 */
export function HelpSupportSection() {
  const [openTopicIds, setOpenTopicIds] = useState(() => ['disclaimer'])

  const toggleTopic = (id) => {
    setOpenTopicIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  return (
    <section
      aria-labelledby="help-about-heading"
      className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 sm:p-6 shadow-[0_10px_28px_-16px_rgba(38,59,53,0.16)] space-y-4"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lavender/65 border border-[#D9CCE8] text-forest">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 id="help-about-heading" className="text-base font-bold text-forest">
            Help, Limitations & Attribution
          </h2>
          <p className="text-xs text-forest-muted leading-relaxed">
            Transparent explanations of SafePath AI features, TAMORSI v1
            scoring, data uncertainty, browser GPS constraints, and open-source
            data providers.
          </p>
        </div>
      </div>

      <div className="rounded-[var(--radius-md)] border border-[#E6C7BA] bg-peach/40 px-3.5 py-2.5 text-xs text-forest flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-forest shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Assistance disclaimer:</strong> SafePath AI is an
          informational travel assistance tool, not a guaranteed safety
          predictor or emergency response service. For urgent threats in India,
          always call <strong>112</strong> directly.
        </p>
      </div>

      <div className="space-y-2">
        {SAFEPATH_HELP_TOPICS.map((topic) => {
          const isOpen = openTopicIds.includes(topic.id)
          const panelId = `help-panel-${topic.id}`
          return (
            <div
              key={topic.id}
              className={cn(
                'rounded-[var(--radius-md)] border transition-colors',
                isOpen
                  ? 'border-[#B6D0BE] bg-ivory/95'
                  : 'border-border-subtle bg-surface hover:bg-ivory/60',
              )}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleTopic(topic.id)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-semibold text-forest">
                  {topic.title}
                </span>
                {isOpen ? (
                  <ChevronUp
                    className="h-4 w-4 text-forest-muted shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronDown
                    className="h-4 w-4 text-forest-muted shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  className="px-4 pb-3.5 text-xs text-forest-muted leading-relaxed border-t border-border-subtle/70 pt-2.5"
                >
                  {topic.body}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
