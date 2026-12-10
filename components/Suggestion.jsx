"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "@/firebase";
import { useTheme } from "@/components/ThemeProvider";

const FALLBACK_AVATAR = "/default-profile.png";
const PREVIEW_COUNT = 6;

/* -------------------------------------------------------------------------- */
/*  Theme tokens                                                              */
/* -------------------------------------------------------------------------- */

const PALETTE = {
  light: {
    card: "border border-zinc-200 bg-white shadow-sm",
    tile: "border border-zinc-200 bg-zinc-50/70",
    tileSkeleton: "border border-zinc-100",
    title: "text-zinc-900",
    muted: "text-zinc-500",
    rowHover: "hover:bg-zinc-50",
    skeleton: "bg-zinc-200",
    linkBtn: "text-violet-600 hover:bg-violet-50",
    linkText: "text-violet-600 hover:text-violet-500",
    badgeMutual: "bg-emerald-50 text-emerald-700",
    badgeFollows: "bg-violet-50 text-violet-700",
    followPrimary: "bg-violet-600 text-white hover:bg-violet-500",
    followSecondary: "bg-zinc-100 text-zinc-700 hover:bg-zinc-200",
    dismiss: "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700",
    ringIdle: "bg-zinc-200",
    avatarBorder: "border-white",
    focusOffset: "focus-visible:ring-offset-white",
    toast: "bg-zinc-900 text-white",
  },
  dark: {
    card: "border border-zinc-800 bg-zinc-900",
    tile: "border border-zinc-800 bg-zinc-950/40",
    tileSkeleton: "border border-zinc-800",
    title: "text-zinc-50",
    muted: "text-zinc-400",
    rowHover: "hover:bg-zinc-800/60",
    skeleton: "bg-zinc-800",
    linkBtn: "text-violet-300 hover:bg-violet-500/10",
    linkText: "text-violet-300 hover:text-violet-200",
    badgeMutual: "bg-emerald-500/10 text-emerald-300",
    badgeFollows: "bg-violet-500/15 text-violet-300",
    followPrimary: "bg-violet-500 text-white hover:bg-violet-400",
    followSecondary: "bg-zinc-800 text-zinc-200 hover:bg-zinc-700",
    dismiss: "text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200",
    ringIdle: "bg-zinc-700",
    avatarBorder: "border-zinc-900",
    focusOffset: "focus-visible:ring-offset-zinc-900",
    toast: "bg-zinc-100 text-zinc-900",
  },
};

function useTokens() {
  const { resolvedTheme } = useTheme();
  return PALETTE[resolvedTheme === "dark" ? "dark" : "light"];
}

/* -------------------------------------------------------------------------- */
/*  Small presentational pieces                                               */
/* -------------------------------------------------------------------------- */

function Avatar({ src, alt, size = "md", highlighted = false }) {
  const c = useTokens();
  const sizes = { md: "h-11 w-11", lg: "h-16 w-16" };

  return (
    <span
      className={`shrink-0 rounded-full p-0.5 ${
        highlighted
          ? "bg-gradient-to-tr from-violet-500 via-fuchsia-500 to-pink-500"
          : c.ringIdle
      }`}
    >
      <img
        src={src || FALLBACK_AVATAR}
        alt={alt}
        onError={(e) => {
          e.currentTarget.src = FALLBACK_AVATAR;
        }}
        className={`${sizes[size]} rounded-full border-2 object-cover ${c.avatarBorder}`}
      />
    </span>
  );
}

function RelationBadge({ person, isFollowing, followsMe, centered = false }) {
  const c = useTokens();

  if (isFollowing && followsMe) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${c.badgeMutual}`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Mutual
      </span>
    );
  }

  if (followsMe) {
    return (
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${c.badgeFollows}`}
      >
        Follows you
      </span>
    );
  }

  return (
    <span
      className={`block truncate text-xs ${c.muted} ${
        centered ? "text-center" : ""
      }`}
    >
      {person.subtitle}
    </span>
  );
}

function FollowButton({ label, isFollowing, busy, onClick, className = "" }) {
  const c = useTokens();

  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={isFollowing}
      onClick={onClick}
      className={`inline-flex items-center justify-center rounded-full px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100 ${
        c.focusOffset
      } ${isFollowing ? c.followSecondary : c.followPrimary} ${className}`}
    >
      {label}
    </button>
  );
}

function DismissButton({ username, onClick, className = "" }) {
  const c = useTokens();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Dismiss ${username}`}
      className={`flex h-6 w-6 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${c.dismiss} ${className}`}
    >
      <svg
        className="h-3.5 w-3.5"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
      </svg>
    </button>
  );
}

function Skeleton({ className = "" }) {
  const c = useTokens();
  return (
    <div
      className={`animate-pulse rounded motion-reduce:animate-none ${c.skeleton} ${className}`}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Main component                                                            */
/* -------------------------------------------------------------------------- */

export default function Suggestion({ variant = "auto" }) {
  const router = useRouter();
  const c = useTokens();

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [users, setUsers] = useState([]);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [followerIds, setFollowerIds] = useState(new Set());
  const [dismissedIds, setDismissedIds] = useState(new Set());
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  const toastTimer = useRef(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3200);
  };

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* ------------------------------ Auth ------------------------------ */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  /* ------------------------------ Users ----------------------------- */
  useEffect(() => {
    if (!authReady) return;

    setLoadingUsers(true);
    const unsubscribe = onSnapshot(
      collection(db, "users"),
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const uid = data.uid || docSnap.id;

          return {
            id: uid,
            username:
              data.username ||
              data.name ||
              data.email?.split("@")[0] ||
              "user",
            subtitle:
              data.bio ||
              data.jobTitle ||
              (data.email ? data.email : "YouthConnect member"),
            profileImg:
              data.profileImage ||
              data.photoURL ||
              data.image ||
              FALLBACK_AVATAR,
            allowFollowerNotifs:
              data.settings?.notifications?.newFollowers !== false,
          };
        });

        setUsers(list);
        setLoadingUsers(false);
      },
      (error) => {
        console.error("Failed to load suggested users:", error);
        setLoadingUsers(false);
      }
    );

    return () => unsubscribe();
  }, [authReady]);

  /* ------------------- Following / followers listeners -------------- */
  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowingIds(new Set());
      setFollowerIds(new Set());
      return;
    }

    const followingRef = collection(db, "users", currentUser.uid, "following");
    const followersRef = collection(db, "users", currentUser.uid, "followers");

    const unsubFollowing = onSnapshot(
      followingRef,
      (snapshot) => setFollowingIds(new Set(snapshot.docs.map((d) => d.id))),
      (error) => console.error("Failed to load following list:", error)
    );

    const unsubFollowers = onSnapshot(
      followersRef,
      (snapshot) => setFollowerIds(new Set(snapshot.docs.map((d) => d.id))),
      (error) => console.error("Failed to load followers list:", error)
    );

    return () => {
      unsubFollowing();
      unsubFollowers();
    };
  }, [currentUser?.uid]);

  /* ------------------------------ Actions --------------------------- */
  async function handleToggleFollow(targetUser) {
    if (!currentUser?.uid) {
      showToast("Sign in to follow people.");
      return;
    }

    if (!targetUser?.id || targetUser.id === currentUser.uid) return;
    if (busyId === targetUser.id) return;

    const isCurrentlyFollowing = followingIds.has(targetUser.id);
    const followsMe = followerIds.has(targetUser.id);
    setBusyId(targetUser.id);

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

      if (isCurrentlyFollowing) {
        await Promise.all([
          deleteDoc(myFollowingDoc),
          deleteDoc(theirFollowersDoc),
        ]);
      } else {
        const myProfileSnap = await getDoc(doc(db, "users", currentUser.uid));
        const myProfile = myProfileSnap.exists() ? myProfileSnap.data() : {};

        const myName =
          myProfile.username ||
          myProfile.name ||
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "Anonymous";
        const myAvatar =
          myProfile.profileImage ||
          myProfile.photoURL ||
          myProfile.image ||
          currentUser.photoURL ||
          FALLBACK_AVATAR;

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

        if (targetUser.allowFollowerNotifs !== false) {
          await addDoc(
            collection(db, "users", targetUser.id, "notifications"),
            {
              type: followsMe ? "mutual_follow" : "new_follower",
              actorId: currentUser.uid,
              actorName: myName,
              actorAvatar: myAvatar,
              targetUserId: currentUser.uid,
              read: false,
              createdAt: serverTimestamp(),
            }
          );
        }
      }
    } catch (error) {
      console.error("Follow toggle error:", error);
      showToast("Couldn't update follow status. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  const handleDismiss = (e, userId) => {
    e.stopPropagation();
    setDismissedIds((prev) => new Set(prev).add(userId));
  };

  /* ------------------------------ Derived --------------------------- */
  const suggestedUsers = useMemo(() => {
    return users
      .filter((u) => u.id !== currentUser?.uid && !dismissedIds.has(u.id))
      .sort(
        (a, b) =>
          (followerIds.has(b.id) ? 1 : 0) - (followerIds.has(a.id) ? 1 : 0)
      );
  }, [users, currentUser?.uid, dismissedIds, followerIds]);

  const visibleUsers = showAll
    ? suggestedUsers
    : suggestedUsers.slice(0, PREVIEW_COUNT);

  const getFollowLabel = (targetId, isBusy) => {
    if (isBusy) return "Updating…";
    const isFollowing = followingIds.has(targetId);
    const followsMe = followerIds.has(targetId);

    if (isFollowing && followsMe) return "Mutual";
    if (isFollowing) return "Following";
    if (followsMe) return "Follow back";
    return "Follow";
  };

  if (!loadingUsers && visibleUsers.length === 0) return null;

  return (
    <section className="relative w-full" aria-label="Suggested people">
      {/* Toast */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-medium shadow-lg ${c.toast}`}
        >
          {toastMsg}
        </div>
      )}

      {/* ------------------------- Mobile carousel ------------------------- */}
      {(variant === "auto" || variant === "mobile") && (
        <div className={`my-4 rounded-3xl p-4 md:hidden ${c.card}`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3
                className={`text-base font-semibold tracking-tight ${c.title}`}
              >
                Suggested for you
              </h3>
              <p className={`text-xs ${c.muted}`}>
                People whose stories you might enjoy
              </p>
            </div>

            {suggestedUsers.length > PREVIEW_COUNT && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${c.linkBtn}`}
              >
                {showAll ? "Show less" : `See all ${suggestedUsers.length}`}
              </button>
            )}
          </div>

          {loadingUsers ? (
            <div className="flex gap-3 overflow-hidden">
              {[...Array(3)].map((_, idx) => (
                <div
                  key={idx}
                  className={`flex w-40 shrink-0 flex-col items-center rounded-2xl p-4 ${c.tileSkeleton}`}
                >
                  <Skeleton className="h-16 w-16 rounded-full" />
                  <Skeleton className="mt-3 h-3.5 w-24" />
                  <Skeleton className="mt-2 h-3 w-16" />
                  <Skeleton className="mt-4 h-8 w-full rounded-full" />
                </div>
              ))}
            </div>
          ) : (
            <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {visibleUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const followsMe = followerIds.has(person.id);
                const isBusy = busyId === person.id;

                return (
                  <li
                    key={person.id}
                    className={`relative flex w-40 shrink-0 snap-start flex-col items-center rounded-2xl p-4 ${c.tile}`}
                  >
                    <DismissButton
                      username={person.username}
                      onClick={(e) => handleDismiss(e, person.id)}
                      className="absolute right-2 top-2"
                    />

                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${person.id}`)}
                      className="flex w-full flex-col items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      <Avatar
                        src={person.profileImg}
                        alt={person.username}
                        size="lg"
                        highlighted={followsMe}
                      />

                      <p
                        className={`mt-3 w-full truncate text-sm font-semibold ${c.title}`}
                      >
                        {person.username}
                      </p>

                      <div className="mt-1 flex h-5 w-full items-center justify-center">
                        <RelationBadge
                          person={person}
                          isFollowing={isFollowing}
                          followsMe={followsMe}
                          centered
                        />
                      </div>
                    </button>

                    <FollowButton
                      label={getFollowLabel(person.id, isBusy)}
                      isFollowing={isFollowing}
                      busy={isBusy}
                      onClick={() => handleToggleFollow(person)}
                      className="mt-3 w-full py-2"
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ------------------------- Desktop sidebar ------------------------- */}
      {(variant === "auto" || variant === "desktop") && (
        <div className={`mt-4 hidden rounded-2xl p-4 md:block ${c.card}`}>
          <div className="mb-2 flex items-center justify-between">
            <h3 className={`text-sm font-semibold tracking-tight ${c.title}`}>
              Suggested for you
            </h3>

            {suggestedUsers.length > PREVIEW_COUNT && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className={`rounded-md text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${c.linkText}`}
              >
                {showAll ? "Show less" : "See all"}
              </button>
            )}
          </div>

          {loadingUsers ? (
            <div className="space-y-3 py-1">
              {[...Array(4)].map((_, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-11 w-11 rounded-full" />
                    <div className="space-y-2">
                      <Skeleton className="h-3.5 w-24" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                  </div>
                  <Skeleton className="h-7 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : (
            <ul className="-mx-1.5">
              {visibleUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const followsMe = followerIds.has(person.id);
                const isBusy = busyId === person.id;

                return (
                  <li
                    key={person.id}
                    className={`group flex items-center justify-between gap-2 rounded-xl p-1.5 transition-colors ${c.rowHover}`}
                  >
                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${person.id}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      <Avatar
                        src={person.profileImg}
                        alt={person.username}
                        highlighted={followsMe}
                      />

                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-sm font-semibold ${c.title}`}
                        >
                          {person.username}
                        </span>
                        <span className="mt-0.5 block">
                          <RelationBadge
                            person={person}
                            isFollowing={isFollowing}
                            followsMe={followsMe}
                          />
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <FollowButton
                        label={getFollowLabel(person.id, isBusy)}
                        isFollowing={isFollowing}
                        busy={isBusy}
                        onClick={() => handleToggleFollow(person)}
                      />
                      <DismissButton
                        username={person.username}
                        onClick={(e) => handleDismiss(e, person.id)}
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}