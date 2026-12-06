"use client";

import React, { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  HomeIcon,
  GlobeAltIcon,
  FilmIcon,
  BellIcon,
  HeartIcon,
  Cog6ToothIcon,
  ArrowRightOnRectangleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { HomeIcon as HomeSolid } from "@heroicons/react/24/solid";
import { auth, db } from "@/firebase";

function AppShellInner({ children }) {
  const router = useRouter();
  const pathname = usePathname();

  const [currentUser, setCurrentUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const isAuthPage = pathname?.startsWith("/auth");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUnreadCount(0);
      return;
    }

    const q = query(
      collection(db, "conversations"),
      where("participants", "array-contains", currentUser.uid)
    );

    const unsub = onSnapshot(q, (snap) => {
      let count = 0;
      snap.docs.forEach((d) => {
        const data = d.data();
        if (
          Array.isArray(data.unreadBy) &&
          data.unreadBy.includes(currentUser.uid)
        ) {
          count += 1;
        }
      });
      setUnreadCount(count);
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

  async function handleLogout() {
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
    },
    {
      key: "explore",
      label: "Explore",
      href: "/explore",
      icon: GlobeAltIcon,
      activeIcon: GlobeAltIcon,
      active: pathname === "/explore",
    },
    {
      key: "reels",
      label: "Reels",
      href: "/reels",
      icon: FilmIcon,
      activeIcon: FilmIcon,
      active: pathname === "/reels",
    },
    {
      key: "notifications",
      label: "Notifications",
      href: "/messages",
      icon: BellIcon,
      activeIcon: BellIcon,
      badge: unreadCount > 0 ? unreadCount : null,
      active: pathname === "/messages",
    },
    {
      key: "saved",
      label: "Saved",
      href: "/profile",
      icon: HeartIcon,
      activeIcon: HeartIcon,
      active: false,
    },
    {
      key: "settings",
      label: "Settings",
      href: "/profile",
      icon: Cog6ToothIcon,
      activeIcon: Cog6ToothIcon,
      active: pathname === "/profile",
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F6F5FC] via-[#F2F3FA] to-[#ECEEFF] text-slate-900">
      <div className="mx-auto flex max-w-[1380px]">
        {/* DESKTOP SIDEBAR */}
        {sidebarOpen && (
          <aside className="hidden w-60 shrink-0 flex-col justify-between px-4 py-6 md:flex">
            <nav className="sticky top-32 space-y-1.5">
              {navItems.map((item) => {
                const IconComponent = item.active
                  ? item.activeIcon
                  : item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => router.push(item.href)}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-medium transition ${
                      item.active
                        ? "bg-violet-100/80 font-semibold text-violet-900"
                        : "text-slate-700 hover:bg-white/70"
                    }`}
                  >
                    <span className="flex items-center gap-3.5">
                      <IconComponent
                        className={`h-5 w-5 ${
                          item.active ? "text-violet-700" : "text-slate-600"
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
                  className="flex w-full items-center gap-3.5 rounded-2xl px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600"
                >
                  <ArrowRightOnRectangleIcon className="h-5 w-5 text-slate-600" />
                  <span>Log Out</span>
                </button>
              )}
            </nav>
          </aside>
        )}

        {/* MOBILE DRAWER */}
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
                        onClick={() => {
                          setMobileNavOpen(false);
                          router.push(item.href);
                        }}
                        className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium ${
                          item.active
                            ? "bg-violet-100 font-semibold text-violet-900"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <IconComponent className="h-5 w-5" />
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

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

export default function AppShell({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-[#F6F5FC] via-[#F2F3FA] to-[#ECEEFF] text-slate-900">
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