import { useCallback, useEffect, useRef, useState } from 'react'
import { getVoiceSupportStatus } from '../utils/companionDisplay'

function mapSpeechRecognitionError(errorCode) {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        permissionDenied: true,
        message:
          'Microphone permission was denied. Enable microphone access in your browser settings to dictate questions, or use text chat.',
      }
    case 'no-speech':
      return {
        permissionDenied: false,
        message:
          'No speech was detected. Tap the microphone button and speak clearly, or type your message.',
      }
    case 'audio-capture':
      return {
        permissionDenied: false,
        message:
          'No active microphone input device was found on your system.',
      }
    case 'network':
      return {
        permissionDenied: false,
        message:
          'Your browser speech recognition service is unavailable right now. Please type your message instead.',
      }
    case 'aborted':
      return {
        permissionDenied: false,
        message: '',
      }
    default:
      return {
        permissionDenied: false,
        message: 'Voice input stopped unexpectedly. Please try again or use text chat.',
      }
  }
}

/**
 * Explicit opt-in single-utterance Web Speech API hook.
 * Never activates microphone in the background or stores recordings.
 */
export function useVoiceAssistant({
  speechLang = 'en-IN',
  speechRate = 1.0,
} = {}) {
  const [support] = useState(() => getVoiceSupportStatus())
  const [isListening, setIsListening] = useState(false)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)

  const recognitionRef = useRef(null)
  const finalTranscriptRef = useRef('')

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore already-stopped instance
      }
    }
    setIsListening(false)
  }, [])

  const startListening = useCallback(
    ({ onResult, onFinalTranscript } = {}) => {
      if (!support.recognitionSupported) {
        setVoiceError(
          'Speech recognition is not supported in this browser. Type your travel question below.',
        )
        return
      }

      if (isListening) {
        stopListening()
        return
      }

      const SpeechRec =
        window.SpeechRecognition || window.webkitSpeechRecognition
      if (!SpeechRec) return

      setVoiceError('')
      setPermissionDenied(false)
      setInterimTranscript('')
      finalTranscriptRef.current = ''

      const recognition = new SpeechRec()
      recognition.lang = String(speechLang || 'en-IN')
      recognition.continuous = false // Single-utterance only; never monitor continuously
      recognition.interimResults = true
      recognition.maxAlternatives = 1

      recognition.onstart = () => {
        setIsListening(true)
      }

      recognition.onresult = (event) => {
        let finalText = ''
        let interimText = ''
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || ''
          if (event.results[i].isFinal) {
            finalText += piece
          } else {
            interimText += piece
          }
        }
        const merged = `${finalText}${interimText}`.trim()
        finalTranscriptRef.current = finalText.trim()
        setInterimTranscript(interimText.trim())
        if (merged) {
          onResult?.(merged)
        }
      }

      recognition.onerror = (event) => {
        const mapped = mapSpeechRecognitionError(event?.error)
        setPermissionDenied(mapped.permissionDenied)
        if (mapped.message) {
          setVoiceError(mapped.message)
        }
        setIsListening(false)
      }

      recognition.onend = () => {
        setIsListening(false)
        setInterimTranscript('')
        recognitionRef.current = null
        if (finalTranscriptRef.current) {
          onFinalTranscript?.(finalTranscriptRef.current)
        }
      }

      recognitionRef.current = recognition
      try {
        recognition.start()
      } catch {
        setIsListening(false)
        recognitionRef.current = null
        setVoiceError('Unable to activate microphone right now.')
      }
    },
    [isListening, speechLang, stopListening, support.recognitionSupported],
  )

  const stopSpeaking = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.speechSynthesis.cancel === 'function'
    ) {
      window.speechSynthesis.cancel()
    }
    setIsSpeaking(false)
  }, [])

  const speak = useCallback(
    (text) => {
      if (!support.synthesisSupported) return
      const clean = String(text || '').trim()
      if (!clean) return

      window.speechSynthesis.cancel()
      const utterance = new window.SpeechSynthesisUtterance(clean)
      utterance.lang = String(speechLang || 'en-IN')
      utterance.rate = Math.min(1.4, Math.max(0.7, Number(speechRate) || 1.0))
      utterance.onstart = () => setIsSpeaking(true)
      utterance.onend = () => setIsSpeaking(false)
      utterance.onerror = () => setIsSpeaking(false)
      window.speechSynthesis.speak(utterance)
    },
    [speechLang, speechRate, support.synthesisSupported],
  )

  const clearVoiceError = useCallback(() => {
    setVoiceError('')
  }, [])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // Ignore unmount cleanup error
        }
        recognitionRef.current = null
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  return {
    recognitionSupported: support.recognitionSupported,
    synthesisSupported: support.synthesisSupported,
    voiceDisclosure: support.disclosure,
    isListening,
    interimTranscript,
    voiceError,
    clearVoiceError,
    permissionDenied,
    isSpeaking,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  }
}
