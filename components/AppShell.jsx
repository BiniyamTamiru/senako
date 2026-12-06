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

function ExperienceBannerCard() {
  return (
    <div className="mt-6 overflow-hidden rounded-3xl border border-indigo-950/5 bg-gradient-to-b from-[#EAE6FF] via-[#DFD8FF] to-[#CFC4FF] p-4 text-center shadow-xs">
      <div className="mx-auto mb-2.5 flex h-14 items-end justify-center gap-1.5 rounded-2xl bg-white/40 px-3 pb-2">
        <span className="h-7 w-2 rounded-full bg-[#6D4AFF]/70" />
        <span className="h-5 w-2 rounded-full bg-[#4F26E2]/80" />
        <span className="h-6 w-2 rounded-full bg-[#6D4AFF]/70" />
        <span className="h-4 w-2 rounded-full bg-[#4F26E2]/80" />
      </div>
      <p className="text-sm font-extrabold leading-snug text-[#251873]">
        Share Your
        <br />
        Life Experience
      </p>
      <p className="mt-1 text-xs font-medium text-indigo-900/75">
        with Senako <span className="text-[#5B32EA]">💜</span>
      </p>
    </div>
  );
}

function AppShellInner({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [currentUser, setCurrentUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  const isAuthPage = pathname?.startsWith("/auth");
  const currentTab = searchParams?.get("tab");
  const isSettingsOpen = searchParams?.get("settings") === "1";

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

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

  if (isAuthPage) {
    return <>{children}</>;
  }

  function handleNavigate(item) {
    setMobileNavOpen(false);
    if (item.requiresAuth && !currentUser) {
      router.push("/auth/signin");
      return;
    }
    router.push(item.href);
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
      active: pathname === "/profile" && isSettingsOpen,
      requiresAuth: true,
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F3F1FC] via-[#EEF0FA] to-[#E6E8FC] text-slate-900">
      <div className="mx-auto flex max-w-[1380px]">
        {sidebarOpen && (
          <aside className="hidden w-60 shrink-0 px-4 py-5 md:block">
            <div className="sticky top-20 flex max-h-[calc(100vh-5.5rem)] flex-col justify-between overflow-y-auto">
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
                          ? "bg-[#E4DEFF] font-bold text-[#4F26E2] shadow-2xs"
                          : "text-slate-700 hover:bg-white/75"
                      }`}
                    >
                      <span className="flex items-center gap-3.5">
                        <IconComponent
                          className={`h-5 w-5 ${
                            item.active ? "text-[#4F26E2]" : "text-slate-600"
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

                {currentUser && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <ArrowRightOnRectangleIcon className="h-5 w-5 text-slate-600" />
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
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 z-40 flex bg-black/40 pt-[116px] md:hidden"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-64 max-w-[82vw] flex-col justify-between overflow-y-auto bg-white p-4 pb-20 shadow-2xl"
            >
              <div>
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <span className="text-sm font-bold uppercase tracking-wider text-slate-400">
                    Menu
                  </span>
                  <button
                    type="button"
                    aria-label="Close Sidebar"
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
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
                        className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium ${
                          item.active
                            ? "bg-[#E4DEFF] font-bold text-[#4F26E2]"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <IconComponent
                            className={`h-5 w-5 ${
                              item.active ? "text-[#4F26E2]" : "text-slate-600"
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
                </nav>

                <ExperienceBannerCard />
              </div>

              {currentUser && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-6 flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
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
    </div>
  );
}

export default function AppShell({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-[#F3F1FC] via-[#EEF0FA] to-[#E6E8FC] text-slate-900">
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