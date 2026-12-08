"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bars3Icon,
  MagnifyingGlassIcon,
  XMarkIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  GlobeAltIcon,
  PlusIcon,
  BellIcon,
  HomeIcon,
} from "@heroicons/react/24/outline";
import {
  HomeIcon as HomeSolid,
  GlobeAltIcon as GlobeSolid,
  BellIcon as BellSolid,
  ChatBubbleOvalLeftEllipsisIcon as ChatSolid,
} from "@heroicons/react/24/solid";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "@/firebase";
import { useModalStore } from "../store/modalStore";
import { notifyOnFollow } from "@/lib/notifications";
import { AvatarWithStatus } from "@/components/OnlineIndicator";

const focusRing =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950";

// --------------------------------------------------
// SMALL PIECES
// --------------------------------------------------

function CountBadge({ count, className = "" }) {
  if (!count || count <= 0) return null;

  return (
    <span
      className={`flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-950 ${className}`}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

// Tab in the top bar (large screens)
function DesktopTab({ label, active, onClick, badge = 0, Icon, ActiveIcon }) {
  const Current = active ? ActiveIcon : Icon;

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`group relative flex h-full w-20 items-center justify-center transition ${focusRing} ${
        active
          ? "text-[#5B32EA] dark:text-violet-300"
          : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      }`}
    >
      <span
        className={`relative flex h-10 w-14 items-center justify-center rounded-xl transition ${
          active ? "" : "group-hover:bg-slate-100 dark:group-hover:bg-slate-800"
        }`}
      >
        <Current className="h-6 w-6" />
        <CountBadge count={badge} className="absolute right-1 top-0" />
      </span>

      {active && (
        <span className="absolute inset-x-4 bottom-0 h-[3px] rounded-t-full bg-[#5B32EA] dark:bg-violet-400" />
      )}
    </button>
  );
}

// Tab in the bottom bar (phones and tablets)
function BottomTab({ label, active, onClick, badge = 0, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`relative flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 ${focusRing} ${
        active
          ? "text-[#5B32EA] dark:text-violet-300"
          : "text-slate-500 dark:text-slate-400"
      }`}
    >
      <span className="relative">
        {children}
        <CountBadge count={badge} className="absolute -right-2.5 -top-1.5" />
      </span>
      <span>{label}</span>
    </button>
  );
}

// --------------------------------------------------
// HEADER
// --------------------------------------------------

function HeaderInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchContainerRef = useRef(null);
  const desktopInputRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const openModal = useModalStore((state) => state.openModal);

  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchActivated, setSearchActivated] = useState(false);

  const [allUsers, setAllUsers] = useState([]);
  const [allPosts, setAllPosts] = useState([]);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [busyFollowId, setBusyFollowId] = useState(null);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  const isAuthPage = pathname?.startsWith("/auth");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  // Close any open search when the page changes
  useEffect(() => {
    setSearchOpen(false);
    setMobileSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      return;
    }

    const unsubProfile = onSnapshot(
      doc(db, "users", currentUser.uid),
      (snap) => {
        setUserProfile(snap.exists() ? snap.data() : null);
      }
    );

    return () => unsubProfile();
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUnreadMessagesCount(0);
      setUnreadNotifCount(0);
      return;
    }

    const convQuery = query(
      collection(db, "conversations"),
      where("participants", "array-contains", currentUser.uid)
    );

    const unsubConv = onSnapshot(
      convQuery,
      (snap) => {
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
        setUnreadMessagesCount(count);
      },
      (err) => console.error("Unread messages listener error:", err)
    );

    const notifQuery = query(
      collection(db, "users", currentUser.uid, "notifications"),
      where("read", "==", false)
    );

    const unsubNotif = onSnapshot(
      notifQuery,
      (snap) => setUnreadNotifCount(snap.size),
      (err) => console.error("Unread notifications listener error:", err)
    );

    return () => {
      unsubConv();
      unsubNotif();
    };
  }, [currentUser?.uid]);

  // Search data loads only after the person first opens search,
  // so the header doesn't download every user and post on each page.
  useEffect(() => {
    if (!searchActivated) return;

    const unsubUsers = onSnapshot(
      collection(db, "users"),
      (snapshot) => {
        setAllUsers(
          snapshot.docs.map((docSnap) => {
            const data = docSnap.data();
            return {
              id: data.uid || docSnap.id,
              username:
                data.username ||
                data.name ||
                data.email?.split("@")[0] ||
                "user",
              subtitle: data.bio || data.jobTitle || data.email || "",
              profileImg:
                data.profileImage ||
                data.photoURL ||
                data.image ||
                "/image/logo.png",
            };
          })
        );
      },
      (err) => console.error("Search users error:", err)
    );

    const postsQuery = query(
      collection(db, "posts"),
      orderBy("timestamp", "desc")
    );
    const unsubPosts = onSnapshot(
      postsQuery,
      (snapshot) => {
        setAllPosts(
          snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          }))
        );
      },
      (err) => console.error("Search posts error:", err)
    );

    return () => {
      unsubUsers();
      unsubPosts();
    };
  }, [searchActivated]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowingIds(new Set());
      return;
    }

    const followingRef = collection(db, "users", currentUser.uid, "following");
    const unsubscribe = onSnapshot(followingRef, (snapshot) => {
      setFollowingIds(new Set(snapshot.docs.map((d) => d.id)));
    });

    return () => unsubscribe();
  }, [currentUser?.uid]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target)
      ) {
        setSearchOpen(false);
      }
    }

    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileSearchOpen(false);
        return;
      }

      // Press "/" anywhere to jump to search (large screens)
      const tag = e.target?.tagName;
      const typing =
        tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable;
      if (e.key === "/" && !typing && desktopInputRef.current?.offsetParent) {
        e.preventDefault();
        desktopInputRef.current.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (isAuthPage) {
    return null;
  }

  // --------------------------------------------------
  // ACTIONS
  // --------------------------------------------------

  function go(path, needsAuth = false) {
    setSearchOpen(false);
    setMobileSearchOpen(false);

    if (needsAuth && !currentUser) {
      router.push("/auth/signin");
      return;
    }
    router.push(path);
  }

  function handleCreate() {
    if (!currentUser) {
      router.push("/auth/signin");
      return;
    }
    openModal();
  }

  function openMobileSearch() {
    setSearchActivated(true);
    setMobileSearchOpen(true);
  }

  function closeMobileSearch() {
    setMobileSearchOpen(false);
    setSearchTerm("");
  }

  async function handleToggleFollow(e, targetUser) {
    e.stopPropagation();
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    if (!targetUser?.id || targetUser.id === currentUser.uid) return;
    if (busyFollowId === targetUser.id) return;

    const isFollowing = followingIds.has(targetUser.id);
    setBusyFollowId(targetUser.id);

    try {
      const myFollowingDoc = doc(
        db,
        "users",
        currentUser.uid,
        "following",
        targetUser.id
      );
      const theirFollowersDoc = doc(
        db,
        "users",
        targetUser.id,
        "followers",
        currentUser.uid
      );

      if (isFollowing) {
        await Promise.all([
          deleteDoc(myFollowingDoc),
          deleteDoc(theirFollowersDoc),
        ]);
      } else {
        const myName =
          userProfile?.username ||
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "Anonymous";
        const myAvatar =
          userProfile?.profileImage ||
          currentUser.photoURL ||
          "/image/logo.png";

        await Promise.all([
          setDoc(myFollowingDoc, {
            userId: targetUser.id,
            username: targetUser.username,
            profileImg: targetUser.profileImg,
            followedAt: serverTimestamp(),
          }),
          setDoc(theirFollowersDoc, {
            userId: currentUser.uid,
            username: myName,
            profileImg: myAvatar,
            followedAt: serverTimestamp(),
          }),
        ]);

        await notifyOnFollow({
          actor: { uid: currentUser.uid, username: myName, profileImg: myAvatar },
          targetUserId: targetUser.id,
        });
      }
    } catch (error) {
      console.error("Follow toggle error:", error);
    } finally {
      setBusyFollowId(null);
    }
  }

  function handleSelectPost(postId) {
    setSearchOpen(false);
    setMobileSearchOpen(false);
    router.push(`/?post=${postId}`);

    const el = document.getElementById(`post-${postId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function handleSelectUser(userId) {
    setSearchOpen(false);
    setMobileSearchOpen(false);
    setSearchTerm("");
    if (userId === currentUser?.uid) {
      router.push("/profile");
    } else {
      router.push(`/profile/${userId}`);
    }
  }

  // --------------------------------------------------
  // DERIVED VALUES
  // --------------------------------------------------

  const trimmedQuery = searchTerm.trim().toLowerCase();

  const matchedUsers = trimmedQuery
    ? allUsers
        .filter(
          (u) =>
            u.username?.toLowerCase().includes(trimmedQuery) ||
            u.subtitle?.toLowerCase().includes(trimmedQuery)
        )
        .slice(0, 5)
    : [];

  const matchedPosts = trimmedQuery
    ? allPosts
        .filter(
          (p) =>
            p.caption?.toLowerCase().includes(trimmedQuery) ||
            p.username?.toLowerCase().includes(trimmedQuery)
        )
        .slice(0, 5)
    : [];

  const hasResults = matchedUsers.length > 0 || matchedPosts.length > 0;

  const myAvatar =
    userProfile?.profileImage || currentUser?.photoURL || "/image/logo.png";

  const isHome = pathname === "/";
  const isExplore = pathname?.startsWith("/explore");
  const isActivity = pathname?.startsWith("/notifications");
  const isProfile = pathname?.startsWith("/profile");
  const isMessages = pathname?.startsWith("/messages");

  // The chat screen has its own message box at the bottom
  const hideBottomNav = isMessages;

  // Search results, shared by the desktop dropdown and the mobile sheet
  const searchResults = !trimmedQuery ? (
    <p className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
      Search for people or stories on Senako
    </p>
  ) : !hasResults ? (
    <div className="flex flex-col items-center gap-1 px-3 py-8 text-center">
      <MagnifyingGlassIcon className="h-8 w-8 text-slate-300 dark:text-slate-600" />
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
        No results for &ldquo;{searchTerm}&rdquo;
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Check the spelling or try a different word.
      </p>
    </div>
  ) : (
    <>
      {matchedUsers.length > 0 && (
        <div className="mb-2">
          <p className="px-3 pb-1 pt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            People
          </p>

          {matchedUsers.map((person) => {
            const isSelf = person.id === currentUser?.uid;
            const isFollowing = followingIds.has(person.id);
            const isBusy = busyFollowId === person.id;

            return (
              <div
                key={person.id}
                onClick={() => handleSelectUser(person.id)}
                className="flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <AvatarWithStatus
                  userId={person.id}
                  src={person.profileImg}
                  alt={person.username}
                  sizeClass="h-11 w-11"
                  dotSize="sm"
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {person.username}
                  </p>
                  {person.subtitle && (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {person.subtitle}
                    </p>
                  )}
                </div>

                {!isSelf && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => handleToggleFollow(e, person)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 disabled:opacity-50 ${
                      isFollowing
                        ? "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        : "bg-[#5B32EA] text-white hover:bg-violet-700"
                    }`}
                  >
                    {isBusy ? "..." : isFollowing ? "Following" : "Follow"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {matchedPosts.length > 0 && (
        <div>
          <p className="px-3 pb-1 pt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            Stories
          </p>

          {matchedPosts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => handleSelectPost(post.id)}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
            >
              <img
                src={post.image || post.profileImg || "/image/logo.png"}
                alt={post.username || "Story"}
                referrerPolicy="no-referrer"
                className={`h-11 w-11 shrink-0 object-cover ${
                  post.image ? "rounded-xl" : "rounded-full"
                }`}
              />

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#5B32EA] dark:text-violet-300">
                  {post.username || "Anonymous"}
                </p>
                <p className="truncate text-sm text-slate-700 dark:text-slate-300">
                  {post.caption || "Shared a story"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-slate-200/70 bg-white/85 backdrop-blur-xl transition-colors dark:border-slate-800 dark:bg-slate-950/85">
        <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-3 sm:px-5 lg:grid lg:h-16 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          {/* LEFT: menu, logo, search (large screens) */}
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() =>
                window.dispatchEvent(new Event("senako:toggle-sidebar"))
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:text-slate-200 dark:hover:bg-slate-800 ${focusRing}`}
            >
              <Bars3Icon className="h-6 w-6" />
            </button>

            <button
              type="button"
              aria-label="Senako home"
              onClick={() => {
                setSearchTerm("");
                go("/");
              }}
              className={`flex shrink-0 items-center gap-2 rounded-xl ${focusRing}`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C5CFF] to-[#4F26E2] text-base font-extrabold text-white shadow-sm shadow-violet-500/30">
                S
              </span>
              <span className="text-xl font-extrabold tracking-tight text-[#251873] dark:text-white">
                Senako
              </span>
            </button>

            {/* Desktop search */}
            <div
              ref={searchContainerRef}
              className="relative ml-2 hidden min-w-0 max-w-[280px] flex-1 lg:block"
            >
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />

              <input
                ref={desktopInputRef}
                type="text"
                value={searchTerm}
                onFocus={() => {
                  setSearchActivated(true);
                  setSearchOpen(true);
                }}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search Senako"
                aria-label="Search Senako"
                className="w-full rounded-full border border-transparent bg-slate-100 py-2.5 pl-10 pr-10 text-sm text-slate-800 outline-none transition placeholder:text-slate-500 focus:border-[#5B32EA]/40 focus:bg-white focus:ring-4 focus:ring-[#5B32EA]/10 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-900 dark:focus:ring-violet-500/20"
              />

              {searchTerm ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchTerm("");
                    desktopInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              ) : (
                !searchOpen && (
                  <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-slate-300 bg-white px-1.5 text-[11px] font-semibold text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-500">
                    /
                  </kbd>
                )
              )}

              {searchOpen && (
                <div className="absolute left-0 top-12 z-50 max-h-[75vh] w-[24rem] overflow-y-auto rounded-3xl border border-slate-200/80 bg-white p-2 shadow-2xl shadow-slate-900/10 dark:border-slate-800 dark:bg-slate-900">
                  {searchResults}
                </div>
              )}
            </div>
          </div>

          {/* CENTER: tabs (large screens) */}
          <nav
            aria-label="Primary navigation"
            className="hidden h-full items-stretch lg:flex"
          >
            <DesktopTab
              label="Home"
              active={isHome}
              Icon={HomeIcon}
              ActiveIcon={HomeSolid}
              onClick={() => {
                setSearchTerm("");
                go("/");
              }}
            />
            <DesktopTab
              label="Explore"
              active={isExplore}
              Icon={GlobeAltIcon}
              ActiveIcon={GlobeSolid}
              onClick={() => go("/explore")}
            />
            <DesktopTab
              label="Activity"
              active={isActivity}
              badge={unreadNotifCount}
              Icon={BellIcon}
              ActiveIcon={BellSolid}
              onClick={() => go("/notifications", true)}
            />
          </nav>

          {/* RIGHT: actions */}
          <div className="flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              aria-label="Search"
              onClick={openMobileSearch}
              className={`flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 active:scale-95 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 lg:hidden ${focusRing}`}
            >
              <MagnifyingGlassIcon className="h-5 w-5" />
            </button>

            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={handleCreate}
                  className={`hidden items-center gap-1.5 rounded-full bg-gradient-to-br from-[#7C5CFF] to-[#4F26E2] px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-violet-500/30 transition hover:brightness-110 active:scale-95 lg:inline-flex ${focusRing}`}
                >
                  <PlusIcon className="h-4 w-4 stroke-[2.5]" />
                  <span>Create</span>
                </button>

                <button
                  type="button"
                  aria-label="Messages"
                  onClick={() => go("/messages", true)}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full transition active:scale-95 ${focusRing} ${
                    isMessages
                      ? "bg-violet-100 text-[#5B32EA] dark:bg-violet-950/70 dark:text-violet-300"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {isMessages ? (
                    <ChatSolid className="h-5 w-5" />
                  ) : (
                    <ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />
                  )}
                  <CountBadge
                    count={unreadMessagesCount}
                    className="absolute -right-0.5 -top-0.5"
                  />
                </button>

                <button
                  type="button"
                  aria-label="Open profile"
                  onClick={() => go("/profile")}
                  className={`hidden h-10 w-10 overflow-hidden rounded-full ring-2 transition lg:block ${focusRing} ${
                    isProfile
                      ? "ring-[#5B32EA]"
                      : "ring-transparent hover:ring-violet-300"
                  }`}
                >
                  <img
                    src={myAvatar}
                    alt="Your profile"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => router.push("/auth/signin")}
                className={`rounded-full bg-[#5B32EA] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700 active:scale-95 ${focusRing}`}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE SEARCH SHEET (outside the header so it can sit full screen) */}
      {mobileSearchOpen && (
        <div className="fixed inset-x-0 bottom-0 top-14 z-40 overflow-y-auto bg-white p-3 dark:bg-slate-950 lg:hidden">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              <input
                autoFocus
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search people and stories"
                aria-label="Search Senako"
                className="w-full rounded-full bg-slate-100 py-3 pl-10 pr-4 text-base text-slate-800 outline-none placeholder:text-slate-500 focus:ring-4 focus:ring-[#5B32EA]/15 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
              />
            </div>

            <button
              type="button"
              onClick={closeMobileSearch}
              className={`rounded-full px-3 py-2 text-sm font-semibold text-[#5B32EA] dark:text-violet-300 ${focusRing}`}
            >
              Cancel
            </button>
          </div>

          <div className="mt-3">{searchResults}</div>
        </div>
      )}

      {/* BOTTOM NAV (phones and tablets) */}
      {!hideBottomNav && (
        <nav
          aria-label="Primary navigation"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200/70 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/90 lg:hidden"
        >
          <div className="mx-auto flex max-w-lg items-end justify-around px-2">
            <BottomTab
              label="Home"
              active={isHome}
              onClick={() => {
                setSearchTerm("");
                go("/");
              }}
            >
              {isHome ? (
                <HomeSolid className="h-6 w-6" />
              ) : (
                <HomeIcon className="h-6 w-6" />
              )}
            </BottomTab>

            <BottomTab
              label="Explore"
              active={isExplore}
              onClick={() => go("/explore")}
            >
              {isExplore ? (
                <GlobeSolid className="h-6 w-6" />
              ) : (
                <GlobeAltIcon className="h-6 w-6" />
              )}
            </BottomTab>

            <div className="flex flex-1 justify-center pb-2">
              <button
                type="button"
                aria-label="Create"
                onClick={handleCreate}
                className={`-mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#4F26E2] text-white shadow-lg shadow-violet-500/40 ring-4 ring-white transition active:scale-95 dark:ring-slate-950 ${focusRing}`}
              >
                <PlusIcon className="h-7 w-7 stroke-[2.5]" />
              </button>
            </div>

            <BottomTab
              label="Activity"
              active={isActivity}
              badge={unreadNotifCount}
              onClick={() => go("/notifications", true)}
            >
              {isActivity ? (
                <BellSolid className="h-6 w-6" />
              ) : (
                <BellIcon className="h-6 w-6" />
              )}
            </BottomTab>

            <BottomTab
              label="Profile"
              active={isProfile}
              onClick={() => go("/profile", true)}
            >
              <img
                src={myAvatar}
                alt=""
                referrerPolicy="no-referrer"
                className={`h-6 w-6 rounded-full object-cover ring-2 ${
                  isProfile ? "ring-[#5B32EA]" : "ring-transparent"
                }`}
              />
            </BottomTab>
          </div>
        </nav>
      )}
    </>
  );
}

export default function Header() {
  return (
    <Suspense
      fallback={
        <header className="sticky top-0 z-50 h-14 w-full border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/85 lg:h-16" />
      }
    >
      <HeaderInner />
    </Suspense>
  );
}