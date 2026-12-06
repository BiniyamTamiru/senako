"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import {
  Bars3Icon,
  MagnifyingGlassIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  PlusIcon,
  HomeIcon,
  CompassIcon,
  PlaySquareIcon,
  BellIcon,
  HeartIcon,
  Cog6ToothIcon,
  ArrowRightOnRectangleIcon,
  ChevronRightIcon,
  SparklesIcon,
  EllipsisHorizontalIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { HomeIcon as HomeSolid } from "@heroicons/react/24/solid";
import { auth, db } from "@/firebase";
import { useModalStore } from "@/store/modalStore";
import Post from "@/components/post";

export default function SenakoFeedLayout() {
  const router = useRouter();
  const storiesScrollerRef = useRef(null);
  const storyFileInputRef = useRef(null);
  const openModal = useModalStore((state) => state.openModal);

  const [currentUser, setCurrentUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("home");

  const [searchQuery, setSearchQuery] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [uploadingStory, setUploadingStory] = useState(false);

  const [storyGroups, setStoryGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [followerIds, setFollowerIds] = useState(new Set());
  const [posts, setPosts] = useState([]);
  const [busyUserId, setBusyUserId] = useState(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

  // Unread conversations badge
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

  // Active stories grouped by user
  useEffect(() => {
    const q = query(
      collection(db, "stories"),
      where("expiresAt", ">", Timestamp.now()),
      orderBy("expiresAt", "asc")
    );

    const unsub = onSnapshot(q, (snap) => {
      const map = new Map();
      snap.docs.forEach((docSnap) => {
        const s = { id: docSnap.id, ...docSnap.data() };
        const key = s.userId || s.username;
        if (!map.has(key)) {
          map.set(key, {
            userId: key,
            username: s.username || "User",
            profileImg: s.profileImg || "/image/logo.png",
            items: [],
          });
        }
        map.get(key).items.push(s);
      });

      const list = Array.from(map.values());
      if (currentUser?.uid) {
        list.sort((a, b) =>
          a.userId === currentUser.uid ? -1 : b.userId === currentUser.uid ? 1 : 0
        );
      }
      setStoryGroups(list);
    });

    return () => unsub();
  }, [currentUser?.uid]);

  // Users for "Suggested for you"
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setUsers(
        snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }))
      );
    });
    return () => unsub();
  }, []);

  // Following & followers sets
  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowingIds(new Set());
      setFollowerIds(new Set());
      return;
    }

    const unsubFollowing = onSnapshot(
      collection(db, "users", currentUser.uid, "following"),
      (snap) => setFollowingIds(new Set(snap.docs.map((d) => d.id)))
    );

    const unsubFollowers = onSnapshot(
      collection(db, "users", currentUser.uid, "followers"),
      (snap) => setFollowerIds(new Set(snap.docs.map((d) => d.id)))
    );

    return () => {
      unsubFollowing();
      unsubFollowers();
    };
  }, [currentUser?.uid]);

  // Feed posts
  useEffect(() => {
    const q = query(collection(db, "posts"), orderBy("timestamp", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setPosts(
        snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }))
      );
    });
    return () => unsub();
  }, []);

  async function handleStoryUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!currentUser) {
      router.push("/auth/signin");
      return;
    }

    try {
      setUploadingStory(true);
      const idToken = await currentUser.getIdToken();
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to upload story");
      }
    } catch (err) {
      console.error("Story upload error:", err);
      alert(err.message || "Could not post story");
    } finally {
      setUploadingStory(false);
      e.target.value = "";
    }
  }

  async function handleToggleFollow(targetUser) {
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    if (!targetUser?.id || targetUser.id === currentUser.uid || busyUserId) {
      return;
    }

    const alreadyFollowing = followingIds.has(targetUser.id);
    setBusyUserId(targetUser.id);

    try {
      const myFollowingRef = doc(
        db,
        "users",
        currentUser.uid,
        "following",
        targetUser.id
      );
      const theirFollowersRef = doc(
        db,
        "users",
        targetUser.id,
        "followers",
        currentUser.uid
      );

      if (alreadyFollowing) {
        await Promise.all([deleteDoc(myFollowingRef), deleteDoc(theirFollowersRef)]);
      } else {
        const targetName =
          targetUser.username || targetUser.name || "user";
        const targetAvatar =
          targetUser.profileImage || targetUser.photoURL || "/image/logo.png";
        const myName =
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "Anonymous";
        const myAvatar = currentUser.photoURL || "/image/logo.png";

        await Promise.all([
          setDoc(myFollowingRef, {
            userId: targetUser.id,
            username: targetName,
            profileImg: targetAvatar,
            followedAt: serverTimestamp(),
          }),
          setDoc(theirFollowersRef, {
            userId: currentUser.uid,
            username: myName,
            profileImg: myAvatar,
            followedAt: serverTimestamp(),
          }),
        ]);
      }
    } catch (err) {
      console.error("Follow action error:", err);
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleLogout() {
    await signOut(auth);
    router.push("/auth/signin");
  }

  const trimmedSearch = searchQuery.trim().toLowerCase();

  const suggestedUsers = users
    .filter((u) => u.id !== currentUser?.uid)
    .filter((u) => {
      if (!trimmedSearch) return true;
      const nameMatch = (u.username || u.name || "")
        .toLowerCase()
        .includes(trimmedSearch);
      const subMatch = (u.bio || u.email || "")
        .toLowerCase()
        .includes(trimmedSearch);
      return nameMatch || subMatch;
    })
    .slice(0, 3);

  const visiblePosts = posts.filter((p) => {
    if (!trimmedSearch) return true;
    return (
      (p.caption || "").toLowerCase().includes(trimmedSearch) ||
      (p.username || "").toLowerCase().includes(trimmedSearch)
    );
  });

  const navItems = [
    {
      key: "home",
      label: "Home",
      icon: HomeIcon,
      activeIcon: HomeSolid,
      onClick: () => {
        setActiveNav("home");
        router.push("/");
      },
    },
    {
      key: "explore",
      label: "Explore",
      icon: CompassIcon,
      activeIcon: CompassIcon,
      onClick: () => {
        setActiveNav("explore");
        router.push("/explore");
      },
    },
    {
      key: "reels",
      label: "Reels",
      icon: PlaySquareIcon,
      activeIcon: PlaySquareIcon,
      onClick: () => {
        setActiveNav("reels");
        router.push("/reels");
      },
    },
    {
      key: "notifications",
      label: "Notifications",
      icon: BellIcon,
      activeIcon: BellIcon,
      badge: unreadCount > 0 ? unreadCount : null,
      onClick: () => {
        setActiveNav("notifications");
        router.push("/messages");
      },
    },
    {
      key: "saved",
      label: "Saved",
      icon: HeartIcon,
      activeIcon: HeartIcon,
      onClick: () => {
        setActiveNav("saved");
        router.push("/profile");
      },
    },
    {
      key: "settings",
      label: "Settings",
      icon: Cog6ToothIcon,
      activeIcon: Cog6ToothIcon,
      onClick: () => {
        setActiveNav("settings");
        router.push("/profile");
      },
    },
  ];

  const myAvatar = currentUser?.photoURL || "/image/logo.png";

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F6F5FC] via-[#F2F3FA] to-[#ECEEFF] text-slate-900">
      {/* TOP BAR */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-indigo-950/5 bg-white/90 px-4 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Open Sidebar"
            onClick={() => {
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setMobileNavOpen((prev) => !prev);
              } else {
                setSidebarOpen((prev) => !prev);
              }
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition hover:bg-slate-100"
          >
            <Bars3Icon className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex items-center gap-2 text-left"
          >
            <img
              src="/image/logo.png"
              alt="Senako"
              className="h-8 w-8 object-contain"
            />
            <span className="text-xl font-extrabold tracking-tight text-indigo-950">
              Senako
            </span>
          </button>
        </div>

        {/* CENTER SEARCH PILL */}
        <div className="relative mx-2 w-full max-w-md">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search people or stories..."
            className="w-full rounded-full bg-[#F1F2F7] py-2.5 pl-10 pr-9 text-sm text-slate-800 outline-none ring-1 ring-transparent transition placeholder:text-slate-400 focus:bg-white focus:ring-indigo-300"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-600"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* RIGHT ACTION ICONS */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            aria-label="Home"
            onClick={() => router.push("/")}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm transition hover:bg-violet-700"
          >
            <HomeSolid className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="Messages"
            onClick={() => router.push("/messages")}
            className="relative flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
          >
            <ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Create post"
            onClick={() => (currentUser ? openModal() : router.push("/auth/signin"))}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50"
          >
            <PlusIcon className="h-5 w-5" />
          </button>

          <button
            type="button"
            aria-label="Profile"
            onClick={() => router.push(currentUser ? "/profile" : "/auth/signin")}
            className="ml-0.5 h-10 w-10 overflow-hidden rounded-full ring-2 ring-violet-500/30 transition hover:ring-violet-500"
          >
            <img
              src={myAvatar}
              alt="Profile"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </button>
        </div>
      </header>

      {/* BODY: LEFT SIDEBAR + MAIN FEED */}
      <div className="mx-auto flex max-w-[1380px]">
        {/* DESKTOP LEFT SIDEBAR */}
        {sidebarOpen && (
          <aside className="hidden w-60 shrink-0 flex-col justify-between px-4 py-6 md:flex">
            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const isActive = activeNav === item.key;
                const IconComponent = isActive ? item.activeIcon : item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? "bg-violet-100/80 font-semibold text-violet-900"
                        : "text-slate-700 hover:bg-white/70"
                    }`}
                  >
                    <span className="flex items-center gap-3.5">
                      <IconComponent
                        className={`h-5 w-5 ${
                          isActive ? "text-violet-700" : "text-slate-600"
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
                onClick={handleLogout}
                className="flex w-full items-center gap-3.5 rounded-2xl px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <ArrowRightOnRectangleIcon className="h-5 w-5 text-slate-600" />
                <span>Log Out</span>
              </button>
            </nav>

            <div className="mt-10 px-2 opacity-60">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-violet-200 to-indigo-100" />
            </div>
          </aside>
        )}

        {/* MOBILE DRAWER SIDEBAR */}
        {mobileNavOpen && (
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 z-50 flex bg-black/40 md:hidden"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-64 flex-col justify-between bg-white p-4 shadow-2xl"
            >
              <div>
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-lg font-extrabold text-indigo-950">
                    Senako
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const isActive = activeNav === item.key;
                    const IconComponent = isActive ? item.activeIcon : item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setMobileNavOpen(false);
                          item.onClick();
                        }}
                        className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium ${
                          isActive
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

              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                <ArrowRightOnRectangleIcon className="h-5 w-5" />
                <span>Log Out</span>
              </button>
            </aside>
          </div>
        )}

        {/* MAIN CONTENT COLUMN */}
        <main className="min-w-0 flex-1 space-y-5 px-3 py-5 sm:px-6">
          {/* 1. STORIES CARD */}
          <section className="relative rounded-3xl bg-white px-5 py-4 shadow-[0_8px_24px_-16px_rgba(30,27,75,0.2)] ring-1 ring-indigo-950/5">
            <input
              ref={storyFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleStoryUpload}
              className="hidden"
            />

            <div className="flex items-center gap-5">
              {/* Add story */}
              <button
                type="button"
                disabled={uploadingStory}
                onClick={() => storyFileInputRef.current?.click()}
                className="group flex shrink-0 flex-col items-center gap-1.5"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-violet-300 bg-violet-50/40 transition group-hover:border-violet-500">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-600 text-white shadow-xs">
                    <PlusIcon className="h-4 w-4 stroke-[2.5]" />
                  </span>
                </div>
                <span className="w-20 truncate text-center text-xs font-medium text-slate-700">
                  {uploadingStory ? "Posting..." : "Add story"}
                </span>
              </button>

              {/* Scrollable Story Rings */}
              <div
                ref={storiesScrollerRef}
                className="flex flex-1 items-center gap-5 overflow-x-auto pb-1 scrollbar-none"
              >
                {storyGroups.map((group) => {
                  const isMine = group.userId === currentUser?.uid;
                  return (
                    <button
                      key={group.userId}
                      type="button"
                      onClick={() => router.push("/messages")}
                      className="group flex shrink-0 flex-col items-center gap-1.5"
                    >
                      <div className="rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 p-[2.5px] transition group-hover:scale-105">
                        <div className="rounded-full bg-white p-[2px]">
                          <img
                            src={group.profileImg || "/image/logo.png"}
                            alt={group.username}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 rounded-full object-cover"
                          />
                        </div>
                      </div>
                      <span className="w-20 truncate text-center text-xs text-slate-700">
                        {isMine ? "Your story" : group.username}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Scroll Right Button */}
              <button
                type="button"
                aria-label="Scroll stories right"
                onClick={() =>
                  storiesScrollerRef.current?.scrollBy({
                    left: 220,
                    behavior: "smooth",
                  })
                }
                className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs transition hover:bg-slate-50 sm:flex"
              >
                <ChevronRightIcon className="h-4 w-4" />
              </button>
            </div>
          </section>

          {/* 2. SUGGESTED FOR YOU CARD */}
          <section className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-16px_rgba(30,27,75,0.2)] ring-1 ring-indigo-950/5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SparklesIcon className="h-5 w-5 text-violet-600" />
                <h2 className="text-[15px] font-bold text-indigo-950">
                  Suggested for you
                </h2>
              </div>

              <button
                type="button"
                onClick={() => router.push("/explore")}
                className="text-xs font-semibold text-violet-600 hover:underline"
              >
                See all →
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {suggestedUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const isFollower = followerIds.has(person.id);
                const isMutual = isFollowing && isFollower;
                const displayName =
                  person.username || person.name || "user";
                const subtitle = isMutual
                  ? "Follows each other"
                  : person.bio || person.email || "New to Senako";
                const avatar =
                  person.profileImage || person.photoURL || "/image/logo.png";
                const isInitialLetter = !person.profileImage && !person.photoURL;

                return (
                  <div
                    key={person.id}
                    onClick={() => router.push(`/profile/${person.id}`)}
                    className="flex cursor-pointer flex-col items-center rounded-2xl border border-slate-100 bg-[#FAF9FF] px-4 py-5 text-center transition hover:border-violet-200 hover:bg-violet-50/40"
                  >
                    {isInitialLetter ? (
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-500 text-xl font-bold text-white shadow-xs">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    ) : (
                      <img
                        src={avatar}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 rounded-full border border-slate-200 object-cover"
                      />
                    )}

                    <p className="mt-3 w-full truncate text-sm font-bold text-indigo-950">
                      {displayName}
                    </p>
                    <p className="mt-0.5 w-full truncate text-xs text-slate-500">
                      {subtitle}
                    </p>

                    <button
                      type="button"
                      disabled={busyUserId === person.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFollow(person);
                      }}
                      className={`mt-4 w-full max-w-[180px] rounded-full py-2 text-xs font-semibold transition active:scale-95 ${
                        isMutual
                          ? "border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"
                          : isFollowing
                          ? "bg-slate-200 text-slate-800 hover:bg-slate-300"
                          : "bg-violet-600 text-white hover:bg-violet-700"
                      }`}
                    >
                      {busyUserId === person.id
                        ? "..."
                        : isMutual
                        ? "Mutual"
                        : isFollowing
                        ? "Following"
                        : "Follow"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. FEED POSTS */}
          <section className="space-y-5">
            {visiblePosts.map((postItem) => (
              <div
                key={postItem.id}
                className="rounded-3xl bg-white shadow-[0_8px_24px_-16px_rgba(30,27,75,0.2)] ring-1 ring-indigo-950/5"
              >
                <Post
                  id={postItem.id}
                  userId={postItem.userId}
                  username={postItem.username}
                  profileImg={postItem.profileImg}
                  caption={postItem.caption}
                  image={postItem.image}
                  relates={postItem.relates}
                  supports={postItem.supports}
                />
              </div>
            ))}
          </section>
        </main>
      </div>
    </div>
  );
}