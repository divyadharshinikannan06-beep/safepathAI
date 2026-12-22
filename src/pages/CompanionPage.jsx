import {
  AlertCircle,
  Bot,
  Compass,
  Cpu,
  Lock,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmergencyActionsCard } from '../components/companion/EmergencyActionsCard'
import { LoadingIndicator } from '../components/LoadingIndicator'
import {
  COMPANION_STORAGE_KEY,
  buildSafeCompanionContext,
} from '../utils/travelContextSanitizer'
import { usePreferences } from '../hooks/usePreferences'
import { useTravelContext } from '../hooks/useTravelContext'
import { useVoiceAssistant } from '../hooks/useVoiceAssistant'
import {
  fetchCompanionStatus,
  sendCompanionMessage,
} from '../services/companionService'
import { cn } from '../utils/cn'
import {
  SUGGESTED_COMPANION_PROMPTS,
  createCompanionMessage,
  readSessionMessages,
  writeSessionMessages,
} from '../utils/companionDisplay'
import { ROUTES } from '../utils/routes'

function formatMessageTime(iso) {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function CompanionPage() {
  const { travelSnapshot } = useTravelContext()
  const { preferences } = usePreferences()
  const {
    recognitionSupported,
    synthesisSupported,
    voiceDisclosure,
    isListening,
    interimTranscript,
    voiceError,
    clearVoiceError,
    isSpeaking,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoiceAssistant({
    speechLang: preferences.companionSpeechLang,
    speechRate: preferences.companionSpeechRate,
  })

  const [messages, setMessages] = useState(() =>
    readSessionMessages(COMPANION_STORAGE_KEY),
  )
  const [inputText, setInputText] = useState('')
  const [shareTravelContext, setShareTravelContext] = useState(true)
  const [voiceReplyOverride, setVoiceReplyOverride] = useState(null)
  const voiceReplyEnabled =
    voiceReplyOverride !== null
      ? voiceReplyOverride
      : Boolean(preferences.companionVoiceEnabled)

  const [statusLoading, setStatusLoading] = useState(true)
  const [aiStatus, setAiStatus] = useState(null)
  const [isSending, setIsSending] = useState(false)
  const [chatError, setChatError] = useState('')

  const feedEndRef = useRef(null)
  const abortControllerRef = useRef(null)

  const safeTravelContext = useMemo(
    () => buildSafeCompanionContext(travelSnapshot),
    [travelSnapshot],
  )

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    fetchCompanionStatus({ signal: controller.signal })
      .then((res) => {
        if (cancelled) return
        setAiStatus(res)
        setStatusLoading(false)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'REQUEST_CANCELLED') return
        setAiStatus(null)
        setStatusLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
      abortControllerRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    writeSessionMessages(COMPANION_STORAGE_KEY, messages)
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const submitQuestion = async (rawQuestion) => {
    const cleaned = String(rawQuestion || '').trim()
    if (!cleaned || isSending) return

    setChatError('')
    const userMessage = createCompanionMessage('user', { text: cleaned })

    const historyBeforeSend = messages.slice(-8).map((item) => ({
      role: item.role,
      text: item.text,
    }))

    setMessages((prev) => [...prev, userMessage])
    setInputText('')
    setIsSending(true)

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller

    try {
      const response = await sendCompanionMessage(
        {
          message: cleaned,
          history: historyBeforeSend,
          travelContext: shareTravelContext ? safeTravelContext : null,
          shareTravelContext,
        },
        { signal: controller.signal },
      )

      const assistantMessage = createCompanionMessage('assistant', {
        text: response.reply,
        providerId: response.providerId,
        providerLabel: response.providerLabel,
        isAiGenerated: Boolean(response.isAiGenerated),
        modelName: response.modelName || null,
        fallbackUsed: Boolean(response.fallbackUsed),
        fallbackReason: response.fallbackReason || null,
        groundingSources: response.groundingSources || [],
        emergencyDetected: Boolean(response.emergencyDetected),
        emergencyActions: response.emergencyActions || null,
        notices: response.notices || [],
      })

      setMessages((prev) => [...prev, assistantMessage])

      if (voiceReplyEnabled && synthesisSupported) {
        speak(response.reply)
      }
    } catch (error) {
      if (error?.code === 'REQUEST_CANCELLED') return
      setChatError(
        error?.message ||
          'Unable to reach the SafePath Companion service right now. Please try again.',
      )
    } finally {
      if (abortControllerRef.current === controller) {
        setIsSending(false)
      }
    }
  }

  const handleFormSubmit = (event) => {
    event.preventDefault()
    void submitQuestion(inputText)
  }

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitQuestion(inputText)
    }
  }

  const handleMicToggle = () => {
    setChatError('')
    if (isListening) {
      stopListening()
      return
    }
    startListening({
      onResult: (transcript) => {
        setInputText(transcript)
      },
      onFinalTranscript: (finalText) => {
        setInputText(finalText)
      },
    })
  }

  const handleClearConversation = () => {
    abortControllerRef.current?.abort()
    stopListening()
    stopSpeaking()
    clearVoiceError()
    setIsSending(false)
    setMessages([])
    setChatError('')
    writeSessionMessages(COMPANION_STORAGE_KEY, [])
  }

  const selectedRoute = safeTravelContext.selectedRoute
  const verifiedAdvisoriesCount =
    safeTravelContext.advisories?.verifiedActive?.length || 0

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-ivory">
      {/* Header + AI Status & Context Strip */}
      <header className="shrink-0 border-b border-border-subtle bg-surface/95 px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender border border-[#D9CCE8] text-forest">
                <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold text-forest leading-tight">
                    Travel Companion
                  </h1>
                  {statusLoading ? (
                    <span className="inline-flex items-center rounded-full border border-border-subtle bg-ivory px-2.5 py-0.5 text-[10px] font-medium text-forest-muted">
                      Checking AI provider...
                    </span>
                  ) : aiStatus?.isAiModelAvailable ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#B6D0BE] bg-sage/75 px-2.5 py-0.5 text-[10px] font-semibold text-forest">
                      <Cpu className="h-3 w-3" aria-hidden="true" />
                      Local AI Ready ({aiStatus.localModel?.targetModel})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#D9CCE8] bg-lavender/75 px-2.5 py-0.5 text-[10px] font-semibold text-forest">
                      <Bot className="h-3 w-3" aria-hidden="true" />
                      Deterministic Fallback Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-forest-muted truncate">
                  {aiStatus?.isAiModelAvailable
                    ? 'Grounded local Ollama model active • Session-only history'
                    : aiStatus?.localModel?.reason ||
                      'Gemini API unavailable & no local Ollama model detected • Grounded deterministic travel answers active'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearConversation}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-subtle bg-ivory px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-peach/50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear conversation</span>
                </button>
              )}
            </div>
          </div>

          {/* Grounded Context & Privacy Consent Bar */}
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-ivory/90 px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px]">
            <label className="inline-flex items-center gap-2 cursor-pointer text-forest font-medium">
              <input
                type="checkbox"
                checked={shareTravelContext}
                onChange={(event) =>
                  setShareTravelContext(event.target.checked)
                }
                className="h-3.5 w-3.5 rounded border-border-subtle accent-forest shrink-0"
              />
              <span>Include active Explore route & advisory context</span>
            </label>

            <div className="flex flex-wrap items-center gap-2 text-forest-muted">
              {safeTravelContext.hasRouteData && selectedRoute ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-sage/50 border border-[#B6D0BE] px-2 py-0.5 text-[10px] font-semibold text-forest">
                  <Compass className="h-3 w-3" aria-hidden="true" />
                  Route loaded ({safeTravelContext.destinationLabel || 'Trip'}) •{' '}
                  {verifiedAdvisoriesCount} verified advisories
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span>No Explore route analyzed yet.</span>
                  <Link
                    to={ROUTES.EXPLORE}
                    className="font-semibold text-forest underline underline-offset-2 hover:text-muted-green"
                  >
                    Open Explore
                  </Link>
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Scrollable Session Message Feed */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6"
      >
        <div className="mx-auto max-w-4xl space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 pt-2">
              <div className="rounded-[var(--radius-xl)] bg-surface border border-border-subtle p-5 shadow-[0_8px_24px_-16px_rgba(38,59,53,0.16)] space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage text-forest">
                    <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-forest">
                      Calm, Evidence-Grounded Travel Guidance
                    </h2>
                    <p className="text-xs text-forest-muted leading-relaxed">
                      Ask about your selected Explore route duration, why
                      TAMORSI v1 ranked an alternative higher, nearby
                      essential services and Unknown opening hours, or active
                      generalized road advisories. Missing data is always
                      reported honestly.
                    </p>
                  </div>
                </div>

                <div className="rounded-[var(--radius-md)] border border-[#D9CCE8] bg-lavender/35 px-3 py-2 text-[11px] text-forest flex items-start gap-2 leading-relaxed">
                  <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Session & voice privacy:</strong> Conversations live
                    only in your active session and clear on sign-out.{' '}
                    {voiceDisclosure}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.05em] text-forest-muted px-1">
                  Suggested questions
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SUGGESTED_COMPANION_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void submitQuestion(prompt)}
                      disabled={isSending}
                      className="text-left rounded-[var(--radius-md)] border border-border-subtle bg-surface px-3.5 py-2.5 text-xs font-medium text-forest hover:bg-sage/35 hover:border-muted-green/60 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user'
              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex w-full',
                    isUser ? 'justify-end' : 'justify-start',
                  )}
                >
                  <article
                    className={cn(
                      'max-w-[92%] sm:max-w-[82%] rounded-[var(--radius-lg)] px-4 py-3 space-y-2',
                      isUser
                        ? 'bg-forest text-ivory shadow-sm'
                        : 'bg-surface text-forest border border-border-subtle shadow-[0_6px_18px_-12px_rgba(38,59,53,0.18)]',
                    )}
                  >
                    {!isUser && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border-subtle/70">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                              msg.isAiGenerated
                                ? 'border-[#B6D0BE] bg-sage/65 text-forest'
                                : 'border-[#D9CCE8] bg-lavender/65 text-forest',
                            )}
                          >
                            {msg.isAiGenerated ? (
                              <Cpu className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Bot className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>
                              {msg.isAiGenerated
                                ? `AI Model (${msg.modelName || 'Ollama'})`
                                : 'Deterministic Fallback'}
                            </span>
                          </span>
                          <span className="text-[10px] text-forest-muted">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                        </div>

                        {synthesisSupported && (
                          <button
                            type="button"
                            onClick={() => speak(msg.text)}
                            aria-label="Read reply aloud"
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-forest-muted hover:text-forest hover:bg-sage/35 cursor-pointer"
                          >
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                            <span>Listen</span>
                          </button>
                        )}
                      </div>
                    )}

                    <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-line break-words">
                      {msg.text}
                    </p>

                    {!isUser && msg.notices?.length > 0 && (
                      <div className="rounded-[var(--radius-sm)] bg-ivory border border-border-subtle px-2.5 py-1.5 text-[10px] text-forest-muted space-y-0.5">
                        {msg.notices.map((n, idx) => (
                          <p key={idx}>{n}</p>
                        ))}
                      </div>
                    )}

                    {!isUser && msg.groundingSources?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {msg.groundingSources.map((src) => (
                          <span
                            key={src}
                            className="rounded-full bg-ivory border border-border-subtle px-2 py-0.5 text-[10px] text-forest-muted"
                          >
                            {src}
                          </span>
                        ))}
                      </div>
                    )}

                    {!isUser && msg.emergencyDetected && (
                      <EmergencyActionsCard actions={msg.emergencyActions} />
                    )}

                    {isUser && (
                      <p className="text-right text-[10px] text-ivory/75">
                        {formatMessageTime(msg.createdAt)}
                      </p>
                    )}
                  </article>
                </div>
              )
            })
          )}

          {isSending && (
            <div className="flex justify-start">
              <div className="rounded-[var(--radius-lg)] bg-surface border border-border-subtle px-4 py-3">
                <LoadingIndicator label="Preparing grounded response" showLabel />
              </div>
            </div>
          )}

          <div ref={feedEndRef} />
        </div>
      </div>

      {/* Pinned Voice & Text Input Footer */}
      <footer className="shrink-0 border-t border-border-subtle bg-surface/95 px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-2.5">
          {messages.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {SUGGESTED_COMPANION_PROMPTS.slice(0, 4).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void submitQuestion(prompt)}
                  disabled={isSending}
                  className="shrink-0 rounded-full border border-border-subtle bg-ivory px-2.5 py-1 text-[11px] font-medium text-forest hover:bg-sage/40 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {isListening && (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-muted-green bg-sage/55 px-3 py-2 text-xs text-forest flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-danger-soft animate-pulse shrink-0"
                />
                <span className="truncate font-medium">
                  Listening for one question
                  {interimTranscript ? `: "${interimTranscript}"` : '...'}
                </span>
              </div>
              <button
                type="button"
                onClick={stopListening}
                className="shrink-0 rounded-[var(--radius-sm)] bg-surface border border-border-subtle px-2.5 py-1 text-[11px] font-semibold text-forest hover:bg-peach/45 cursor-pointer"
              >
                Stop
              </button>
            </div>
          )}

          {(voiceError || chatError) && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-danger-soft/35 bg-peach/65 px-3 py-2 text-xs text-forest flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle
                  className="h-4 w-4 text-danger-soft shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{chatError || voiceError}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => {
                  setChatError('')
                  clearVoiceError()
                }}
                className="shrink-0 rounded p-0.5 text-forest-muted hover:text-forest hover:bg-surface/60 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleMicToggle}
              aria-label={
                isListening ? 'Stop voice input' : 'Start voice input'
              }
              aria-pressed={isListening}
              title={
                recognitionSupported
                  ? 'Tap to dictate one question (never monitors continuously)'
                  : 'Browser speech recognition unsupported'
              }
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border transition-colors cursor-pointer',
                isListening
                  ? 'border-danger-soft bg-peach text-danger-soft'
                  : 'border-border-subtle bg-ivory text-forest hover:bg-sage/40',
                !recognitionSupported && 'opacity-70',
              )}
            >
              {isListening ? (
                <MicOff className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <Mic className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isSpeaking) stopSpeaking()
                setVoiceReplyOverride(!voiceReplyEnabled)
              }}
              disabled={!synthesisSupported}
              aria-label={
                voiceReplyEnabled
                  ? 'Disable voice replies'
                  : 'Enable voice replies'
              }
              aria-pressed={voiceReplyEnabled}
              title={
                synthesisSupported
                  ? 'Toggle automatic spoken replies'
                  : 'Speech synthesis unsupported in this browser'
              }
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                voiceReplyEnabled
                  ? 'border-muted-green bg-sage text-forest'
                  : 'border-border-subtle bg-ivory text-forest-muted hover:text-forest hover:bg-sage/35',
              )}
            >
              {voiceReplyEnabled ? (
                <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </button>

            <div className="flex-1 min-w-0">
              <label htmlFor="companion-input" className="sr-only">
                Ask the SafePath Travel Companion
              </label>
              <textarea
                id="companion-input"
                rows={1}
                value={inputText}
                onChange={(event) => setInputText(event.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Ask about your route, hours, or advisories..."
                maxLength={1000}
                className="w-full min-h-[40px] max-h-28 resize-none overflow-y-auto rounded-[var(--radius-md)] border border-border-subtle bg-ivory px-3 py-2 text-xs sm:text-sm text-forest placeholder:text-forest-muted/80 focus:outline-none focus:ring-2 focus:ring-muted-green/45"
              />
            </div>

            <button
              type="submit"
              disabled={!inputText.trim() || isSending}
              aria-label="Send message"
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-forest px-3.5 text-xs font-semibold text-ivory hover:bg-forest/90 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </footer>
    </div>
  )
}
