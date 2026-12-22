import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../context/AuthContext'
import { PreferencesProvider } from '../context/PreferencesContext'
import { TravelProvider } from '../context/TravelContext'
import { AppLayout } from '../layouts/AppLayout'
import { CompanionPage } from '../pages/CompanionPage'
import { DangerZonesPage } from '../pages/DangerZonesPage'
import { ExplorePage } from '../pages/ExplorePage'
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage'
import { HomePage } from '../pages/HomePage'
import { JourneyPage } from '../pages/JourneyPage'
import { LoginPage } from '../pages/LoginPage'
import { NotificationsPage } from '../pages/NotificationsPage'
import { OnboardingPage } from '../pages/OnboardingPage'
import { ProfilePage } from '../pages/ProfilePage'
import { RegisterPage } from '../pages/RegisterPage'
import { ResetPasswordOtpPage } from '../pages/ResetPasswordOtpPage'
import { ResetPasswordPage } from '../pages/ResetPasswordPage'
import { SosPage } from '../pages/SosPage'
import { SplashPage } from '../pages/SplashPage'
import { VerifyOtpPage } from '../pages/VerifyOtpPage'
import { ROUTES } from '../utils/routes'
import { ProtectedRoute } from './ProtectedRoute'

export function AppRouter() {
  return (
    <AuthProvider>
      <PreferencesProvider>
        <TravelProvider>
          <BrowserRouter>
            <Routes>
          <Route path={ROUTES.SPLASH} element={<SplashPage />} />
          <Route path={ROUTES.ONBOARDING} element={<OnboardingPage />} />
          <Route path={ROUTES.LOGIN} element={<LoginPage />} />
          <Route path={ROUTES.REGISTER} element={<RegisterPage />} />
          <Route path={ROUTES.VERIFY_OTP} element={<VerifyOtpPage />} />
          <Route
            path={ROUTES.FORGOT_PASSWORD}
            element={<ForgotPasswordPage />}
          />
          <Route
            path={ROUTES.RESET_PASSWORD_OTP}
            element={<ResetPasswordOtpPage />}
          />
          <Route path={ROUTES.RESET_PASSWORD} element={<ResetPasswordPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path={ROUTES.HOME} element={<HomePage />} />
            <Route path={ROUTES.EXPLORE} element={<ExplorePage />} />
            <Route path={ROUTES.DANGER_ZONES} element={<DangerZonesPage />} />
            <Route path={ROUTES.COMPANION} element={<CompanionPage />} />
            <Route path={ROUTES.SOS} element={<SosPage />} />
            <Route path={ROUTES.JOURNEY} element={<JourneyPage />} />
            <Route path={ROUTES.PROFILE} element={<ProfilePage />} />
            <Route
              path={ROUTES.NOTIFICATIONS}
              element={<NotificationsPage />}
            />
          </Route>

          <Route path="*" element={<Navigate to={ROUTES.SPLASH} replace />} />
        </Routes>
      </BrowserRouter>
      </TravelProvider>
      </PreferencesProvider>
    </AuthProvider>
  )
}
