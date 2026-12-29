import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useFamilyStore } from "@/store/familyStore";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { isPlaidOAuthReturn } from "@/lib/plaidLink";
import OnboardingFlow from "@/components/onboarding/OnboardingFlow";
import AppLayout from "@/components/layout/AppLayout";
import HomePage from "@/pages/HomePage";
import AreasPage from "@/pages/AreasPage";
import GoalsPage from "@/pages/GoalsPage";
import MoneyDatePage from "@/pages/MoneyDatePage";
import ReviewPage from "@/pages/ReviewPage";
import YearPage from "@/pages/YearPage";
import MoneyYearPage from "@/pages/MoneyYearPage";
import SyncPage from "@/pages/SyncPage";
import WorkPage from "@/pages/WorkPage";
import CalendarPage from "@/pages/CalendarPage";
import TasksPage from "@/pages/TasksPage";
import MealsPage from "@/pages/MealsPage";
import SettingsPage from "@/pages/SettingsPage";
import AuthPage from "@/pages/AuthPage";
import ResetPasswordPage from "@/pages/ResetPasswordPage";
import AcceptInvitePage from "@/pages/AcceptInvitePage";
import PrivacyPage from "@/pages/PrivacyPage";
import TermsPage from "@/pages/TermsPage";
import LandingPage from "@/pages/LandingPage";
import NotFound from "@/pages/NotFound";

// FinancePage pulls in recharts (+ react-plaid-link) — by far the heaviest
// route. Split it out so calendar-only users never download it.
const FinancePage = lazy(() => import("@/pages/FinancePage"));

// Only fetched when a bank redirects back with ?oauth_state_id=… — keeps
// react-plaid-link out of the main bundle.
const PlaidOAuthReturn = lazy(
  () => import("@/components/finance/PlaidOAuthReturn"),
);

const queryClient = new QueryClient();

function PageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

// Plaid's OAuth return can land on any signed-in route (whatever
// PLAID_REDIRECT_URI points at), so this sits outside <Routes>.
function PlaidOAuthGate() {
  const { search } = useLocation();
  if (!isPlaidOAuthReturn(search)) return null;
  return (
    <Suspense fallback={null}>
      <PlaidOAuthReturn />
    </Suspense>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();
  const storeOnboardingComplete = useFamilyStore((s) => s.onboardingComplete);
  // The server's flag (from /api/auth/me) is authoritative; the persisted
  // store starts false on a fresh browser and only catches up async. OR-ing
  // them prevents a returning user from flashing the onboarding wizard.
  const onboardingComplete =
    storeOnboardingComplete || !!user?.onboardingComplete;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  // Not logged in → public pages + auth
  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  // Logged in but hasn't completed onboarding
  if (!onboardingComplete) {
    return (
      <Routes>
        {/* Someone who signed up before opening their invite lands here
            with no family yet: the invite must still open. */}
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="*" element={<OnboardingFlow />} />
      </Routes>
    );
  }

  return (
    <>
      <PlaidOAuthGate />
      <Routes>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/auth" element={<Navigate to="/home" replace />} />
        <Route
          path="/home"
          element={
            <AppLayout>
              <HomePage />
            </AppLayout>
          }
        />
        <Route
          path="/work"
          element={
            <AppLayout>
              <WorkPage />
            </AppLayout>
          }
        />
        <Route
          path="/areas"
          element={
            <AppLayout>
              <AreasPage />
            </AppLayout>
          }
        />
        <Route
          path="/sync"
          element={
            <AppLayout>
              <SyncPage />
            </AppLayout>
          }
        />
        <Route
          path="/goals"
          element={
            <AppLayout>
              <GoalsPage />
            </AppLayout>
          }
        />
        <Route
          path="/money-date"
          element={
            <AppLayout>
              <MoneyDatePage />
            </AppLayout>
          }
        />
        <Route
          path="/review"
          element={
            <AppLayout>
              <ReviewPage />
            </AppLayout>
          }
        />
        <Route
          path="/year"
          element={
            <AppLayout>
              <YearPage />
            </AppLayout>
          }
        />
        <Route
          path="/money-year"
          element={
            <AppLayout>
              <MoneyYearPage />
            </AppLayout>
          }
        />
        <Route
          path="/calendar"
          element={
            <AppLayout>
              <CalendarPage />
            </AppLayout>
          }
        />
        <Route
          path="/tasks"
          element={
            <AppLayout>
              <TasksPage />
            </AppLayout>
          }
        />
        <Route
          path="/meals"
          element={
            <AppLayout>
              <MealsPage />
            </AppLayout>
          }
        />
        <Route
          path="/finance"
          element={
            <AppLayout>
              <Suspense fallback={<PageSpinner />}>
                <FinancePage />
              </Suspense>
            </AppLayout>
          }
        />
        <Route
          path="/settings"
          element={
            <AppLayout>
              <SettingsPage />
            </AppLayout>
          }
        />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
