import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { BrandLogo, Button } from '../components'
import { ONBOARDING_SLIDES } from '../components/onboarding/onboardingSlides'
import { OnboardingSlide } from '../components/onboarding/OnboardingSlide'
import { PageIndicators } from '../components/onboarding/PageIndicators'
import {
  isOnboardingCompleted,
  markOnboardingCompleted,
} from '../services/onboardingStorage'
import { ROUTES } from '../utils/routes'

const SWIPE_THRESHOLD_PX = 45

/**
 * Interactive 3-screen onboarding experience for SafePath AI.
 * Supports button navigation, animated page indicators, touch swipe gestures,
 * keyboard navigation, reduced-motion accessibility, and localStorage persistence.
 */
export function OnboardingPage() {
  const navigate = useNavigate()
  const [currentIndex, setCurrentIndex] = useState(0)
  const [direction, setDirection] = useState('next')
  const touchStartRef = useRef(null)

  const totalSlides = ONBOARDING_SLIDES.length
  const isFirstSlide = currentIndex === 0
  const isLastSlide = currentIndex === totalSlides - 1
  const activeSlide = ONBOARDING_SLIDES[currentIndex]
  const SlideIllustration = activeSlide.Illustration

  const finishOnboarding = useCallback(() => {
    markOnboardingCompleted()
    navigate(ROUTES.LOGIN, { replace: true })
  }, [navigate])

  const goToSlide = useCallback(
    (targetIndex) => {
      if (targetIndex < 0 || targetIndex >= totalSlides || targetIndex === currentIndex) {
        return
      }
      setDirection(targetIndex > currentIndex ? 'next' : 'prev')
      setCurrentIndex(targetIndex)
    },
    [currentIndex, totalSlides],
  )

  const handleNext = useCallback(() => {
    if (isLastSlide) {
      finishOnboarding()
      return
    }
    goToSlide(currentIndex + 1)
  }, [currentIndex, finishOnboarding, goToSlide, isLastSlide])

  const handleBack = useCallback(() => {
    if (!isFirstSlide) {
      goToSlide(currentIndex - 1)
    }
  }, [currentIndex, goToSlide, isFirstSlide])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (currentIndex < totalSlides - 1) {
          goToSlide(currentIndex + 1)
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (currentIndex > 0) {
          goToSlide(currentIndex - 1)
        }
      } else if (event.key === 'Home') {
        event.preventDefault()
        goToSlide(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        goToSlide(totalSlides - 1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [currentIndex, goToSlide, totalSlides])

  if (isOnboardingCompleted()) {
    return <Navigate to={ROUTES.LOGIN} replace />
  }

  const handleTouchStart = (event) => {
    const touch = event.touches?.[0]
    if (!touch) return
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    const touch = event.changedTouches?.[0]
    if (!start || !touch) return

    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y

    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy) * 1.2) {
      return
    }

    if (dx < 0 && !isLastSlide) {
      goToSlide(currentIndex + 1)
    } else if (dx > 0 && !isFirstSlide) {
      goToSlide(currentIndex - 1)
    }
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="min-h-dvh w-full bg-ivory text-forest flex flex-col overflow-x-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col justify-between">
        {/* Minimal top bar */}
        <header className="w-full flex items-center justify-between min-h-11">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={30} decorative />
            <span className="text-[15px] font-bold tracking-[-0.015em] text-forest">
              SafePath AI
            </span>
          </div>

          <button
            type="button"
            onClick={finishOnboarding}
            aria-hidden={isLastSlide}
            tabIndex={isLastSlide ? -1 : 0}
            className={
              isLastSlide
                ? 'px-3 py-2 text-sm font-semibold text-forest-muted opacity-0 pointer-events-none select-none'
                : 'px-3 py-2 rounded-[var(--radius-sm)] text-sm font-semibold text-forest-muted hover:text-forest hover:bg-sage/45 transition-colors duration-150 cursor-pointer'
            }
          >
            Skip
          </button>
        </header>

        {/* Main onboarding slide content */}
        <main
          aria-live="polite"
          className="flex-1 flex items-center justify-center py-4 sm:py-8"
        >
          <OnboardingSlide
            key={activeSlide.id}
            heading={activeSlide.heading}
            description={activeSlide.description}
            illustration={
              <SlideIllustration className="w-full h-auto max-h-[34dvh] sm:max-h-[38dvh] lg:max-h-none" />
            }
            direction={direction}
          />
        </main>

        {/* Bottom progress indicator & navigation controls */}
        <footer className="w-full pt-3 pb-2 flex flex-col items-center gap-5 lg:flex-row lg:items-center lg:justify-between">
          <PageIndicators
            total={totalSlides}
            activeIndex={currentIndex}
            onSelect={goToSlide}
            stepLabels={ONBOARDING_SLIDES.map((slide) => slide.heading)}
          />

          <div className="w-full max-w-[360px] lg:max-w-none lg:w-auto flex items-center gap-3">
            {!isFirstSlide && (
              <Button
                variant="surface"
                size="md"
                leftIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={handleBack}
                className="min-w-[104px]"
              >
                Back
              </Button>
            )}

            <Button
              variant="primary"
              size="md"
              fullWidth={isFirstSlide}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleNext}
              className={
                isFirstSlide
                  ? 'lg:w-auto lg:min-w-[180px]'
                  : 'flex-1 lg:flex-none lg:min-w-[172px]'
              }
            >
              {isLastSlide ? 'Get Started' : 'Continue'}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  )
}
