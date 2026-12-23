import { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Home,
  Calendar,
  CheckSquare,
  UtensilsCrossed,
  Wallet,
  Settings,
} from "lucide-react";
import { useFamilyStore } from "@/store/familyStore";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { HEADER_HEIGHT_CLASS } from "@/lib/headerClasses";
import { getMemberInitials, MEMBER_COLORS } from "@/lib/memberColors";
import { cn } from "@/lib/utils";
import type { FamilyMember } from "@/types/family";

const tabs = [
  { path: "/home", label: "Home", icon: Home },
  { path: "/calendar", label: "Calendar", icon: Calendar },
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/meals", label: "Meals", icon: UtensilsCrossed },
  { path: "/finance", label: "Finance", icon: Wallet },
];

/** The family at a glance. It sits inside the Settings link, which is where
 *  the family is managed, so it is never a picture that does nothing. */
function MemberStack({ members }: { members: FamilyMember[] }) {
  if (members.length === 0) return null;
  return (
    <span className="flex -space-x-1.5" aria-hidden>
      {members.slice(0, 4).map((m) => (
        <Avatar key={m.id} className="h-7 w-7 border-2 border-card">
          <AvatarFallback
            className={cn(
              "text-[10px] font-semibold text-member-foreground",
              MEMBER_COLORS[m.colorIndex] || "bg-muted",
            )}
          >
            {getMemberInitials(m.name)}
          </AvatarFallback>
        </Avatar>
      ))}
      {members.length > 4 && (
        <Avatar className="h-7 w-7 border-2 border-card">
          <AvatarFallback className="text-[10px] font-semibold bg-muted text-muted-foreground">
            +{members.length - 4}
          </AvatarFallback>
        </Avatar>
      )}
    </span>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  // Narrow selectors: the layout wraps every page, so subscribing to the
  // whole store would re-render the entire shell on any state change.
  const familyName = useFamilyStore((s) => s.familyName);
  const members = useFamilyStore((s) => s.members);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Desktop sidebar — hidden on mobile */}
      <aside className="hidden md:flex md:flex-col md:w-60 lg:w-64 border-r border-border bg-card shrink-0">
        {/* Sidebar header */}
        <div
          data-testid="sidebar-header"
          className={cn(
            HEADER_HEIGHT_CLASS,
            "flex shrink-0 items-center px-6 border-b border-border",
          )}
        >
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold tracking-tight text-foreground">
              {familyName || "Homebase"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              Your family's command center
            </p>
          </div>
        </div>

        {/* Sidebar nav links — real anchors so middle-click/cmd-click work */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {tabs.map((tab) => {
            const isActive =
              location.pathname === tab.path ||
              location.pathname.startsWith(tab.path + "/");
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={cn(
                  "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted",
                )}
              >
                <tab.icon
                  className={cn("h-5 w-5", isActive && "stroke-[2.5]")}
                />
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar footer: one link to Settings, showing whose family it is */}
        <div className="border-t border-border px-3 py-3">
          <Link
            to="/settings"
            aria-label="Settings"
            className={cn(
              "flex items-center gap-3 w-full px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              location.pathname.startsWith("/settings")
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground hover:bg-muted",
            )}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span className="flex-1">Settings</span>
            <MemberStack members={members} />
          </Link>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">
        {/* Mobile header — hidden on desktop. safe-area-top clears the iOS
            status bar (the Capacitor StatusBar plugin overlays the WebView). */}
        <header className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-card/95 backdrop-blur-sm border-b border-border md:hidden safe-area-top">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold tracking-tight text-foreground">
              {familyName || "Homebase"}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              Your family's command center
            </p>
          </div>
          <Link
            to="/settings"
            aria-label="Settings"
            className="-mr-2 flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 hover:bg-muted transition-colors"
          >
            <MemberStack members={members} />
            <Settings className="h-5 w-5 text-muted-foreground" />
          </Link>
        </header>

        {/* Main content. Bottom padding clears the floating mobile nav AND
            the home-indicator safe area on iPhone X+. md:pb-0 zeroes it on
            desktop where there's no fixed bottom nav. */}
        <main className="flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
          {children}
        </main>

        {/* Mobile bottom nav — hidden on desktop */}
        <nav className="fixed bottom-0 left-0 right-0 bg-card/95 backdrop-blur-sm border-t border-border z-30 safe-area-bottom md:hidden">
          <div className="flex items-center justify-around py-1.5 px-2">
            {tabs.map((tab) => {
              const isActive =
                location.pathname === tab.path ||
                location.pathname.startsWith(tab.path + "/");
              return (
                <Link
                  key={tab.path}
                  to={tab.path}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-1.5 rounded-xl transition-all",
                    isActive
                      ? "text-primary bg-primary/8"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <tab.icon
                    className={cn("h-5 w-5", isActive && "stroke-[2.5]")}
                  />
                  <span
                    className={cn(
                      "text-[10px]",
                      isActive ? "font-semibold" : "font-medium",
                    )}
                  >
                    {tab.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
