"use client";

import React, { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  HomeIcon,
  GlobeAltIcon,
  StarIcon,
  BellIcon,
  HeartIcon,
  Cog6ToothIcon,
  ArrowRightOnRectangleIcon,
  XMarkIcon,
  SunIcon,
  MoonIcon,
} from "@heroicons/react/24/outline";
import {
  HomeIcon as HomeSolid,
  GlobeAltIcon as GlobeSolid,
  StarIcon as StarSolid,
  BellIcon as BellSolid,
  HeartIcon as HeartSolid,
  Cog6ToothIcon as CogSolid,
} from "@heroicons/react/24/solid";
import { auth, db } from "@/firebase";
import { useTrackPresence } from "@/hooks/usePresence";
import { useTheme } from "./ThemeProvider";
import SettingsPanel from "./SettingsPanel";

function ExperienceBannerCard() {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-indigo-950/5 bg-gradient-to-b from-[#EAE6FF] via-[#DFD8FF] to-[#CFC4FF] p-3.5 text-center shadow-xs dark:border-violet-500/20 dark:from-violet-950/80 dark:via-indigo-950/80 dark:to-slate-900">
      <div className="mx-auto mb-2 flex h-11 items-end justify-center gap-1.5 rounded-xl bg-white/45 px-3 pb-1.5 dark:bg-white/5">
        <span className="h-6 w-2 rounded-full bg-[#6D4AFF]/75" />
        <span className="h-4 w-2 rounded-full bg-[#4F26E2]/85" />
        <span className="h-5 w-2 rounded-full bg-[#6D4AFF]/75" />
        <span className="h-3.5 w-2 rounded-full bg-[#4F26E2]/85" />
      </div>
      <p className="text-sm font-extrabold leading-snug text-[#251873] dark:text-violet-200">
        Share Your Life Experience
      </p>
      <p className="mt-0.5 text-xs font-medium text-indigo-900/75 dark:text-violet-300/80">
        with Senako{" "}
        <span className="text-[#5B32EA] dark:text-violet-400">💜</span>
      </p>
    </div>
  );
}

function AppShellInner({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { resolvedTheme, setTheme } = useTheme();

  const [currentUser, setCurrentUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(64);

  useTrackPresence(currentUser);

  const isAuthPage = pathname?.startsWith("/auth");
  const currentTab = searchParams?.get("tab");
  const isSettingsOpen = searchParams?.get("settings") === "1";

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

  // Measure actual rendered <header> height so sidebar/drawer never overlaps or leaves a gap
  useEffect(() => {
    if (typeof window === "undefined" || isAuthPage) return;

    function updateHeaderHeight() {
      const headerEl = document.querySelector("header");
      if (headerEl) {
        const rect = headerEl.getBoundingClientRect();
        if (rect.height > 0) {
          setHeaderHeight(Math.round(rect.height));
        }
      }
    }

    updateHeaderHeight();
    const timer = setTimeout(updateHeaderHeight, 100);
    window.addEventListener("resize", updateHeaderHeight);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", updateHeaderHeight);
    };
  }, [pathname, mobileNavOpen, isAuthPage]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUnreadNotifCount(0);
      return;
    }

    const q = query(
      collection(db, "users", currentUser.uid, "notifications"),
      where("read", "==", false)
    );

    const unsub = onSnapshot(q, (snap) => {
      setUnreadNotifCount(snap.size);
    });

    return () => unsub();
  }, [currentUser?.uid]);

  useEffect(() => {
    function handleToggleSidebar() {
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        setMobileNavOpen((prev) => !prev);
      } else {
        setSidebarOpen((prev) => !prev);
      }
    }

    window.addEventListener("senako:toggle-sidebar", handleToggleSidebar);
    return () =>
      window.removeEventListener("senako:toggle-sidebar", handleToggleSidebar);
  }, []);

  useEffect(() => {
    if (!mobileNavOpen || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen]);

  if (isAuthPage) {
    return <>{children}</>;
  }

  function handleNavigate(item) {
    setMobileNavOpen(false);
    if (item.requiresAuth && !currentUser) {
      router.push("/auth/signin");
      return;
    }

    if (item.key === "settings") {
      const params = new URLSearchParams(searchParams?.toString() || "");
      params.set("settings", "1");
      const queryStr = params.toString();
      const targetPath = pathname || "/";
      router.push(
        queryStr ? `${targetPath}?${queryStr}` : `${targetPath}?settings=1`
      );
      return;
    }

    router.push(item.href);
  }

  function handleCloseSettings() {
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.delete("settings");
    const queryStr = params.toString();
    const targetPath = pathname || "/";
    router.replace(queryStr ? `${targetPath}?${queryStr}` : targetPath);
  }

  function handleToggleQuickTheme() {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }

  async function handleLogout() {
    setMobileNavOpen(false);
    await signOut(auth);
    router.push("/auth/signin");
  }

  const navItems = [
    {
      key: "home",
      label: "Home",
      href: "/",
      icon: HomeIcon,
      activeIcon: HomeSolid,
      active: pathname === "/",
      requiresAuth: false,
    },
    {
      key: "discover",
      label: "Discover People",
      href: "/explore",
      icon: GlobeAltIcon,
      activeIcon: GlobeSolid,
      active: pathname === "/explore" && currentTab !== "best",
      requiresAuth: false,
    },
    {
      key: "best-moments",
      label: "Best Moments",
      href: "/explore?tab=best",
      icon: StarIcon,
      activeIcon: StarSolid,
      active: pathname === "/explore" && currentTab === "best",
      requiresAuth: false,
    },
    {
      key: "notifications",
      label: "Notifications",
      href: "/notifications",
      icon: BellIcon,
      activeIcon: BellSolid,
      badge: unreadNotifCount > 0 ? unreadNotifCount : null,
      active: pathname === "/notifications",
      requiresAuth: true,
    },
    {
      key: "saved",
      label: "Saved",
      href: "/profile?tab=saved",
      icon: HeartIcon,
      activeIcon: HeartSolid,
      active: pathname === "/profile" && currentTab === "saved",
      requiresAuth: true,
    },
    {
      key: "settings",
      label: "Settings",
      href: "/profile?settings=1",
      icon: Cog6ToothIcon,
      activeIcon: CogSolid,
      active: isSettingsOpen,
      requiresAuth: true,
    },
  ];

  const desktopStickyTop = headerHeight + 12;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F3F1FC] via-[#EEF0FA] to-[#E6E8FC] text-slate-900 transition-colors duration-200 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950/40 dark:text-slate-100">
      <div className="mx-auto flex max-w-[1380px]">
        {sidebarOpen && (
          <aside className="hidden w-60 shrink-0 px-4 py-5 md:block">
            <div
              style={{ top: `${desktopStickyTop}px` }}
              className="sticky flex max-h-[calc(100vh-9rem)] flex-col justify-between overflow-y-auto scrollbar-none"
            >
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const IconComponent = item.active
                    ? item.activeIcon
                    : item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNavigate(item)}
                      className={`flex w-full items-center justify-between rounded-2xl px-4 py-2.5 text-sm font-medium transition ${
                        item.active
                          ? "bg-[#E4DEFF] font-bold text-[#4F26E2] shadow-2xs dark:bg-violet-950/90 dark:text-violet-300"
                          : "text-slate-700 hover:bg-white/75 dark:text-slate-300 dark:hover:bg-slate-900/80"
                      }`}
                    >
                      <span className="flex items-center gap-3.5">
                        <IconComponent
                          className={`h-5 w-5 ${
                            item.active
                              ? "text-[#4F26E2] dark:text-violet-300"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        />
                        <span>{item.label}</span>
                      </span>

                      {item.badge && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={handleToggleQuickTheme}
                  className="flex w-full items-center justify-between rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-white/75 dark:text-slate-300 dark:hover:bg-slate-900/80"
                >
                  <span className="flex items-center gap-3.5">
                    {resolvedTheme === "dark" ? (
                      <SunIcon className="h-5 w-5 text-amber-400" />
                    ) : (
                      <MoonIcon className="h-5 w-5 text-slate-600" />
                    )}
                    <span>
                      {resolvedTheme === "dark" ? "Bright Mode" : "Dark Mode"}
                    </span>
                  </span>
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {resolvedTheme === "dark" ? "Dark" : "Bright"}
                  </span>
                </button>

                {currentUser && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <ArrowRightOnRectangleIcon className="h-5 w-5 text-slate-600 dark:text-slate-400" />
                    <span>Log Out</span>
                  </button>
                )}
              </nav>

              <ExperienceBannerCard />
            </div>
          </aside>
        )}

        {mobileNavOpen && (
          <div
            style={{ top: `${headerHeight}px` }}
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-x-0 bottom-0 z-40 flex bg-slate-950/45 backdrop-blur-[1px] md:hidden"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-72 max-w-[82vw] flex-col justify-between overflow-y-auto rounded-tr-3xl border-r border-slate-200/70 bg-white p-4 pb-6 shadow-2xl scrollbar-none dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    Menu
                  </span>
                  <button
                    type="button"
                    aria-label="Close Sidebar"
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-xl p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const IconComponent = item.active
                      ? item.activeIcon
                      : item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleNavigate(item)}
                        className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                          item.active
                            ? "bg-[#E4DEFF] font-bold text-[#4F26E2] dark:bg-violet-950/90 dark:text-violet-300"
                            : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <IconComponent
                            className={`h-5 w-5 ${
                              item.active
                                ? "text-[#4F26E2] dark:text-violet-300"
                                : "text-slate-600 dark:text-slate-400"
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {item.badge && (
                          <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleToggleQuickTheme}
                    className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70"
                  >
                    <span className="flex items-center gap-3">
                      {resolvedTheme === "dark" ? (
                        <SunIcon className="h-5 w-5 text-amber-400" />
                      ) : (
                        <MoonIcon className="h-5 w-5 text-slate-600" />
                      )}
                      <span>
                        {resolvedTheme === "dark" ? "Bright Mode" : "Dark Mode"}
                      </span>
                    </span>
                  </button>
                </nav>

                <ExperienceBannerCard />
              </div>

              {currentUser && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-4 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <ArrowRightOnRectangleIcon className="h-5 w-5" />
                  <span>Log Out</span>
                </button>
              )}
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {isSettingsOpen && currentUser && (
        <SettingsPanel isModal onClose={handleCloseSettings} />
      )}
    </div>
  );
}

export default function AppShell({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-[#F3F1FC] via-[#EEF0FA] to-[#E6E8FC] text-slate-900 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950/40 dark:text-slate-100">
          <div className="mx-auto min-w-0 max-w-[1380px] flex-1">
            {children}
          </div>
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}