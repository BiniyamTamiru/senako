"use client";

import React, { useEffect, useState } from "react";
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
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [loadingUsers, setLoadingUsers] = useState(true);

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
      alert("Please sign in to follow users.");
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
      alert("Could not update follow status. Check Firestore rules.");
    } finally {
      setBusyId(null);
    }
  }

  const suggestedUsers = users
    .filter((u) => u.id !== currentUser?.uid)
    .sort((a, b) => {
      const aFollowsMe = followerIds.has(a.id) ? 1 : 0;
      const bFollowsMe = followerIds.has(b.id) ? 1 : 0;
      return bFollowsMe - aFollowsMe;
    });

  const visibleUsers = showAll ? suggestedUsers : suggestedUsers.slice(0, 6);

  const getFollowLabel = (targetId, isBusy) => {
    if (isBusy) return "...";
    const isFollowing = followingIds.has(targetId);
    const followsMe = followerIds.has(targetId);

    if (isFollowing && followsMe) return "Mutual";
    if (isFollowing) return "Following";
    if (followsMe) return "Follow back";
    return "Follow";
  };

  if (!loadingUsers && visibleUsers.length === 0) {
    return null;
  }

  return (
    <section className="w-full">
      {/* MOBILE CAROUSEL VIEW (< md) */}
      {(variant === "auto" || variant === "mobile") && (
        <div className="my-4 rounded-3xl border border-indigo-950/5 bg-white p-4 shadow-sm md:hidden">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">
              Suggested for you
            </h3>
            {suggestedUsers.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="text-xs font-semibold text-indigo-600"
              >
                {showAll ? "Show less" : "See all"}
              </button>
            )}
          </div>

          {loadingUsers ? (
            <p className="py-3 text-xs text-slate-400">
              Loading suggestions...
            </p>
          ) : (
            <div className="flex snap-x gap-3 overflow-x-auto pb-1 scrollbar-none">
              {visibleUsers.map((person) => {
                const isFollowing = followingIds.has(person.id);
                const followsMe = followerIds.has(person.id);
                const isBusy = busyId === person.id;

                return (
                  <div
                    key={person.id}
                    className="flex w-36 shrink-0 snap-start flex-col items-center rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-center"
                  >
                    <div
                      onClick={() => router.push(`/profile/${person.id}`)}
                      className="flex w-full cursor-pointer flex-col items-center"
                    >
                      <img
                        className="h-14 w-14 rounded-full border border-indigo-100 object-cover"
                        src={person.profileImg || "/default-profile.png"}
                        alt={person.username}
                      />

                      <p className="mt-2 w-full truncate text-sm font-semibold text-slate-900 hover:underline">
                        {person.username}
                      </p>

                      <p className="mt-0.5 w-full truncate text-[11px] text-slate-500">
                        {followsMe && !isFollowing
                          ? "Follows you"
                          : isFollowing && followsMe
                          ? "Follows each other"
                          : person.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleFollow(person)}
                      className={`mt-3 min-h-[34px] w-full rounded-xl px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-50 ${
                        isFollowing
                          ? "bg-slate-200/80 text-slate-800 hover:bg-slate-300/70"
                          : "bg-indigo-950 text-white hover:bg-indigo-900"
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
        <div className="mt-4 hidden md:block">
          <div className="mb-4 mt-3 flex items-center justify-between text-sm">
            <h3 className="font-bold text-gray-400">Suggestions for you</h3>

            {suggestedUsers.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="font-semibold text-gray-600 transition hover:text-gray-900"
              >
                {showAll ? "Show less" : "See all"}
              </button>
            )}
          </div>

          {loadingUsers ? (
            <p className="py-2 text-sm text-gray-400">Loading suggestions...</p>
          ) : (
            visibleUsers.map((person) => {
              const isFollowing = followingIds.has(person.id);
              const followsMe = followerIds.has(person.id);
              const isBusy = busyId === person.id;

              return (
                <div
                  key={person.id}
                  className="mt-3 flex items-center justify-between gap-3"
                >
                  <div
                    onClick={() => router.push(`/profile/${person.id}`)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                  >
                    <img
                      className="h-10 w-10 shrink-0 rounded-full border border-gray-200 object-cover p-[2px]"
                      src={person.profileImg || "/default-profile.png"}
                      alt={person.username}
                    />

                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-semibold text-gray-900 hover:underline">
                        {person.username}
                      </h2>

                      <h3 className="truncate text-xs text-gray-400">
                        {followsMe && !isFollowing
                          ? "Follows you"
                          : isFollowing && followsMe
                          ? "Follows each other"
                          : person.subtitle}
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleFollow(person)}
                    className={`shrink-0 text-xs font-semibold transition disabled:opacity-50 ${
                      isFollowing
                        ? "rounded-full bg-gray-100 px-3 py-1.5 text-gray-700 hover:bg-gray-200"
                        : "rounded-full bg-indigo-50 px-3 py-1.5 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    {getFollowLabel(person.id, isBusy)}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}