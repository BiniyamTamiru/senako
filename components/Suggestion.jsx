"use client";

import React, { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "@/firebase";

export default function Suggestion({ variant = "auto" }) {
  const router = useRouter();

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

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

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
              (data.email ? data.email : "Senako member"),
            profileImg:
              data.profileImage ||
              data.photoURL ||
              data.image ||
              "/default-profile.png",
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
  }, [authReady, currentUser?.uid]);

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
      (snapshot) => {
        setFollowingIds(new Set(snapshot.docs.map((d) => d.id)));
      },
      (error) => console.error("Failed to load following list:", error)
    );

    const unsubFollowers = onSnapshot(
      followersRef,
      (snapshot) => {
        setFollowerIds(new Set(snapshot.docs.map((d) => d.id)));
      },
      (error) => console.error("Failed to load followers list:", error)
    );

    return () => {
      unsubFollowing();
      unsubFollowers();
    };
  }, [currentUser?.uid]);

  async function handleToggleFollow(targetUser) {
    if (!currentUser?.uid) {
      showToast("Please sign in to follow users.");
      return;
    }

    if (!targetUser?.id || targetUser.id === currentUser.uid) return;
    if (busyId === targetUser.id) return;

    const isCurrentlyFollowing = followingIds.has(targetUser.id);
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
        const myName =
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "Anonymous";
        const myAvatar = currentUser.photoURL || "/default-profile.png";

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
      }
    } catch (error) {
      console.error("Follow toggle error:", error);
      showToast("Could not update follow status.");
    } finally {
      setBusyId(null);
    }
  }

  const handleDismiss = (e, userId) => {
    e.stopPropagation();
    setDismissedIds((prev) => new Set(prev).add(userId));
  };

  const suggestedUsers = useMemo(() => {
    return users
      .filter((u) => u.id !== currentUser?.uid && !dismissedIds.has(u.id))
      .sort((a, b) => {
        const aFollowsMe = followerIds.has(a.id) ? 1 : 0;
        const bFollowsMe = followerIds.has(b.id) ? 1 : 0;
        return bFollowsMe - aFollowsMe;
      });
  }, [users, currentUser?.uid, dismissedIds, followerIds]);

  const visibleUsers = showAll ? suggestedUsers : suggestedUsers.slice(0, 6);

  const getFollowLabel = (targetId, isBusy) => {
    if (isBusy) return "Updating...";
    const isFollowing = followingIds.has(targetId);
    const followsMe = followerIds.has(targetId);

    if (isFollowing && followsMe) return "Mutual";
    if (isFollowing) return "Following";
    if (followsMe) return "Follow back";
    return "Follow";
  };

  const getRelationshipBadge = (person, isFollowing, followsMe) => {
    if (isFollowing && followsMe) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Mutual
        </span>
      );
    }
    if (followsMe) {
      return (
        <span className="inline-flex items-center rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
          Follows you
        </span>
      );
    }
    return (
      <span className="block truncate text-xs text-slate-500">
        {person.subtitle}
      </span>
    );
  };

  if (!loadingUsers && visibleUsers.length === 0) {
    return null;
  }

  return (
    <section className="relative w-full" aria-label="Suggested users">
      {/* NON-BLOCKING TOAST */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900/95 px-4 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all"
        >
          {toastMsg}
        </div>
      )}

      {/* MOBILE CAROUSEL VIEW (< md) */}
      {(variant === "auto" || variant === "mobile") && (
        <div className="my-4 rounded-3xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_2px_16px_-4px_rgba(15,23,42,0.06)] backdrop-blur-sm md:hidden">
          <div className="mb-3.5 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold tracking-tight text-slate-900">
                Suggested for you
              </h3>
              <p className="text-[11px] text-slate-400">
                People you might want to connect with
              </p>
            </div>

            {suggestedUsers.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-100 active:scale-95"
              >
                {showAll ? "Show less" : `See all (${suggestedUsers.length})`}
              </button>
            )}
          </div>

          {loadingUsers ? (
            <div className="flex gap-3 overflow-hidden">
              {[...Array(3)].map((_, idx) => (
                <div
                  key={idx}
                  className="flex w-36 shrink-0 animate-pulse flex-col items-center rounded-2xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  <div className="h-14 w-14 rounded-full bg-slate-200" />
                  <div className="mt-3 h-3.5 w-20 rounded bg-slate-200" />
                  <div className="mt-1.5 h-2.5 w-16 rounded bg-slate-200" />
                  <div className="mt-4 h-8 w-full rounded-xl bg-slate-200" />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 scrollbar-none">
              {visibleUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const followsMe = followerIds.has(person.id);
                const isBusy = busyId === person.id;

                return (
                  <div
                    key={person.id}
                    className="group relative flex w-36 shrink-0 snap-start flex-col items-center justify-between rounded-2xl border border-slate-200/70 bg-gradient-to-b from-slate-50/60 to-white p-3.5 text-center shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
                  >
                    {/* Dismiss Button */}
                    <button
                      type="button"
                      onClick={(e) => handleDismiss(e, person.id)}
                      aria-label={`Dismiss ${person.username}`}
                      className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600"
                    >
                      <svg
                        className="h-3 w-3"
                        viewBox="0 0 20 20"
                        fill="currentColor"
                      >
                        <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${person.id}`)}
                      className="flex w-full cursor-pointer flex-col items-center focus:outline-none"
                    >
                      <div
                        className={`rounded-full p-[2px] ${
                          followsMe
                            ? "bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500"
                            : "bg-slate-200/80"
                        }`}
                      >
                        <img
                          className="h-14 w-14 rounded-full border-2 border-white object-cover"
                          src={person.profileImg || "/default-profile.png"}
                          onError={(e) => {
                            e.currentTarget.src = "/default-profile.png";
                          }}
                          alt={person.username}
                        />
                      </div>

                      <p className="mt-2.5 w-full truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-950">
                        {person.username}
                      </p>

                      <div className="mt-1 flex h-5 w-full items-center justify-center">
                        {getRelationshipBadge(person, isFollowing, followsMe)}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleFollow(person)}
                      className={`mt-3 min-h-[34px] w-full rounded-xl px-3 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                        isFollowing
                          ? "border border-slate-200 bg-slate-100/90 text-slate-700 hover:bg-slate-200/80"
                          : "bg-indigo-600 text-white shadow-xs hover:bg-indigo-700"
                      }`}
                    >
                      {getFollowLabel(person.id, isBusy)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DESKTOP SIDEBAR VIEW (md+) */}
      {(variant === "auto" || variant === "desktop") && (
        <div className="mt-4 hidden rounded-2xl border border-slate-200/70 bg-white/90 p-4 shadow-[0_2px_16px_-4px_rgba(15,23,42,0.05)] backdrop-blur-sm md:block">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Suggestions for you
            </h3>

            {suggestedUsers.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-800"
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
                  className="flex animate-pulse items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-200" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-24 rounded bg-slate-200" />
                      <div className="h-2.5 w-16 rounded bg-slate-200" />
                    </div>
                  </div>
                  <div className="h-7 w-16 rounded-full bg-slate-200" />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {visibleUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const followsMe = followerIds.has(person.id);
                const isBusy = busyId === person.id;

                return (
                  <div
                    key={person.id}
                    className="group flex items-center justify-between gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-slate-50"
                  >
                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${person.id}`)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus:outline-none"
                    >
                      <div
                        className={`shrink-0 rounded-full p-[1.5px] ${
                          followsMe
                            ? "bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500"
                            : "bg-slate-200"
                        }`}
                      >
                        <img
                          className="h-10 w-10 rounded-full border-2 border-white object-cover"
                          src={person.profileImg || "/default-profile.png"}
                          onError={(e) => {
                            e.currentTarget.src = "/default-profile.png";
                          }}
                          alt={person.username}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                          {person.username}
                        </p>
                        <div className="mt-0.5">
                          {getRelationshipBadge(person, isFollowing, followsMe)}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleFollow(person)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                          isFollowing
                            ? "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                            : "bg-indigo-600 text-white shadow-xs hover:bg-indigo-700"
                        }`}
                      >
                        {getFollowLabel(person.id, isBusy)}
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handleDismiss(e, person.id)}
                        aria-label={`Dismiss ${person.username}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-slate-300 opacity-0 transition hover:bg-slate-200/70 hover:text-slate-600 group-hover:opacity-100 focus:opacity-100"
                      >
                        <svg
                          className="h-3.5 w-3.5"
                          viewBox="0 0 20 20"
                          fill="currentColor"
                        >
                          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}