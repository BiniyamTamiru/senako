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
  UsersIcon,
} from "@heroicons/react/24/outline";
import { HomeIcon as HomeSolid } from "@heroicons/react/24/solid";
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

function HeaderInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchContainerRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const openModal = useModalStore((state) => state.openModal);

  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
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

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      return;
    }

    const unsubProfile = onSnapshot(
      doc(db, "users", currentUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data());
        } else {
          setUserProfile(null);
        }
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

  useEffect(() => {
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
  }, []);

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
      if (e.key === "Escape") setSearchOpen(false);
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
    router.push(`/?post=${postId}`);

    const el = document.getElementById(`post-${postId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function handleSelectUser(userId) {
    setSearchOpen(false);
    setSearchTerm("");
    if (userId === currentUser?.uid) {
      router.push("/profile");
    } else {
      router.push(`/profile/${userId}`);
    }
  }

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
  const isExplore = pathname === "/explore";
  const isActivity = pathname === "/notifications";
  const isFriends = pathname === "/profile";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-indigo-950/10 bg-white/95 shadow-xs backdrop-blur-md transition-colors duration-200 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto max-w-[1380px] px-3 pt-2.5 sm:px-6">
        <div className="flex items-center justify-between gap-2 pb-2.5 sm:gap-3">
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Open Sidebar"
              onClick={() =>
                window.dispatchEvent(new Event("senako:toggle-sidebar"))
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-800 transition hover:bg-violet-50 hover:text-violet-700 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-violet-300"
            >
              <Bars3Icon className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => router.push("/")}
              className="text-left text-xl font-extrabold tracking-tight text-[#251873] dark:text-white sm:text-2xl"
            >
              Senako
            </button>
          </div>

          <div
            ref={searchContainerRef}
            className="relative min-w-0 max-w-md flex-1"
          >
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />

            <input
              type="text"
              value={searchTerm}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search Senako..."
              aria-label="Search Senako"
              className="w-full rounded-full border border-slate-200/80 bg-[#F3F4F8] py-2 pl-9 pr-8 text-xs text-slate-800 outline-none transition placeholder:text-slate-500 focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-100 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-violet-500 dark:focus:bg-slate-800 dark:focus:ring-violet-950 sm:text-sm"
            />

            {searchTerm && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchTerm("");
                  setSearchOpen(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                <XMarkIcon className="h-3.5 w-3.5" />
              </button>
            )}

            {searchOpen && trimmedQuery.length > 0 && (
              <div className="absolute left-0 right-0 top-11 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-slate-100 bg-white p-2 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                {!hasResults ? (
                  <p className="py-6 text-center text-sm text-slate-400">
                    No results found for &ldquo;{searchTerm}&rdquo;
                  </p>
                ) : (
                  <>
                    {matchedUsers.length > 0 && (
                      <div className="mb-2">
                        <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                              className="flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 transition hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <img
                                src={person.profileImg || "/image/logo.png"}
                                alt={person.username}
                                referrerPolicy="no-referrer"
                                className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                              />

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {person.username}
                                </p>
                                {person.subtitle && (
                                  <p className="truncate text-xs text-slate-400">
                                    {person.subtitle}
                                  </p>
                                )}
                              </div>

                              {!isSelf && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={(e) => handleToggleFollow(e, person)}
                                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                                    isFollowing
                                      ? "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                      : "bg-indigo-950 text-white hover:bg-indigo-900 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
                                  }`}
                                >
                                  {isBusy
                                    ? "..."
                                    : isFollowing
                                    ? "Following"
                                    : "Follow"}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {matchedPosts.length > 0 && (
                      <div>
                        <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Stories
                        </p>

                        {matchedPosts.map((post) => (
                          <button
                            key={post.id}
                            type="button"
                            onClick={() => handleSelectPost(post.id)}
                            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {post.image ? (
                              <img
                                src={post.image}
                                alt={post.username || "Story"}
                                className="h-10 w-10 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <img
                                src={post.profileImg || "/image/logo.png"}
                                alt={post.username || "User"}
                                className="h-10 w-10 shrink-0 rounded-full object-cover"
                              />
                            )}

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-indigo-950 dark:text-violet-300">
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
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {currentUser ? (
              <>
                <button
                  type="button"
                  aria-label="Messages"
                  onClick={() => router.push("/messages")}
                  className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/90 bg-slate-50 text-slate-800 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />
                  {unreadMessagesCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-900">
                      {unreadMessagesCount > 9 ? "9+" : unreadMessagesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-label="Open profile"
                  onClick={() => router.push("/profile")}
                  className="h-10 w-10 overflow-hidden rounded-full ring-2 ring-violet-500/25 transition hover:ring-violet-500"
                >
                  <img
                    src={myAvatar}
                    alt="Profile"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => router.push("/auth/signin")}
                className="rounded-full bg-[#4F26E2] px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 sm:text-sm"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="grid grid-cols-5 border-t border-slate-100 pt-2 dark:border-slate-800"
        >
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              setSearchOpen(false);
              router.push("/");
            }}
            className="group relative flex flex-col items-center gap-1 pb-2 text-center"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-xl transition ${
                isHome
                  ? "bg-[#4F26E2] text-white shadow-xs"
                  : "text-slate-700 group-hover:bg-slate-100 dark:text-slate-300 dark:group-hover:bg-slate-800"
              }`}
            >
              <HomeSolid className="h-5 w-5" />
            </span>
            <span
              className={`text-[11px] font-semibold ${
                isHome
                  ? "text-[#4F26E2] dark:text-violet-400"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              Home
            </span>
            {isHome && (
              <span className="absolute bottom-0 h-[3px] w-14 rounded-full bg-[#4F26E2] dark:bg-violet-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => router.push("/explore")}
            className="group relative flex flex-col items-center gap-1 pb-2 text-center"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-xl transition ${
                isExplore
                  ? "bg-[#4F26E2] text-white shadow-xs"
                  : "text-slate-700 group-hover:bg-slate-100 dark:text-slate-300 dark:group-hover:bg-slate-800"
              }`}
            >
              <GlobeAltIcon className="h-5 w-5" />
            </span>
            <span
              className={`text-[11px] font-semibold ${
                isExplore
                  ? "text-[#4F26E2] dark:text-violet-400"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              Explore
            </span>
            {isExplore && (
              <span className="absolute bottom-0 h-[3px] w-14 rounded-full bg-[#4F26E2] dark:bg-violet-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              currentUser ? openModal() : router.push("/auth/signin")
            }
            className="group relative flex flex-col items-center gap-1 pb-2 text-center"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#4F26E2] text-white shadow-xs transition group-hover:scale-105 group-hover:bg-violet-700">
              <PlusIcon className="h-5 w-5 stroke-[2.5]" />
            </span>
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Create
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              currentUser
                ? router.push("/notifications")
                : router.push("/auth/signin")
            }
            className="group relative flex flex-col items-center gap-1 pb-2 text-center"
          >
            <span
              className={`relative flex h-9 w-11 items-center justify-center rounded-xl transition ${
                isActivity
                  ? "bg-[#4F26E2] text-white shadow-xs"
                  : "text-slate-700 group-hover:bg-slate-100 dark:text-slate-300 dark:group-hover:bg-slate-800"
              }`}
            >
              <BellIcon className="h-5 w-5" />
              {unreadNotifCount > 0 && (
                <span className="absolute right-1.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-900">
                  {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                </span>
              )}
            </span>
            <span
              className={`text-[11px] font-semibold ${
                isActivity
                  ? "text-[#4F26E2] dark:text-violet-400"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              Activity
            </span>
            {isActivity && (
              <span className="absolute bottom-0 h-[3px] w-14 rounded-full bg-[#4F26E2] dark:bg-violet-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              currentUser ? router.push("/profile") : router.push("/auth/signin")
            }
            className="group relative flex flex-col items-center gap-1 pb-2 text-center"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-xl transition ${
                isFriends
                  ? "bg-[#4F26E2] text-white shadow-xs"
                  : "text-slate-700 group-hover:bg-slate-100 dark:text-slate-300 dark:group-hover:bg-slate-800"
              }`}
            >
              <UsersIcon className="h-5 w-5" />
            </span>
            <span
              className={`text-[11px] font-semibold ${
                isFriends
                  ? "text-[#4F26E2] dark:text-violet-400"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              Friends
            </span>
            {isFriends && (
              <span className="absolute bottom-0 h-[3px] w-14 rounded-full bg-[#4F26E2] dark:bg-violet-500" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}

export default function Header() {
  return (
    <Suspense
      fallback={
        <header className="sticky top-0 z-50 h-[112px] w-full border-b border-indigo-950/10 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95" />
      }
    >
      <HeaderInner />
    </Suspense>
  );
}