"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  ArrowLeftIcon,
  LinkIcon,
  UserPlusIcon,
  CheckIcon,
  ChatBubbleLeftEllipsisIcon,
} from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";
import Header from "@/components/Header";

function OtherUserProfileContent() {
  const params = useParams();
  const router = useRouter();
  const targetUserId = params?.userId;

  const [currentUser, setCurrentUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [userPosts, setUserPosts] = useState([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [busyFollow, setBusyFollow] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (currentUser?.uid && targetUserId && currentUser.uid === targetUserId) {
      router.replace("/profile");
    }
  }, [currentUser?.uid, targetUserId, router]);

  useEffect(() => {
    if (!targetUserId) return;

    setLoadingProfile(true);
    const unsubProfile = onSnapshot(
      doc(db, "users", targetUserId),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data());
        } else {
          setProfile(null);
        }
        setLoadingProfile(false);
      },
      (err) => {
        console.error("Failed to load user profile:", err);
        setLoadingProfile(false);
      }
    );

    const unsubFollowers = onSnapshot(
      collection(db, "users", targetUserId, "followers"),
      (snap) => setFollowersCount(snap.size)
    );

    const unsubFollowing = onSnapshot(
      collection(db, "users", targetUserId, "following"),
      (snap) => setFollowingCount(snap.size)
    );

    const postsQuery = query(
      collection(db, "posts"),
      where("userId", "==", targetUserId)
    );
    const unsubPosts = onSnapshot(
      postsQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const aTime = a.timestamp?.toMillis?.() ?? 0;
            const bTime = b.timestamp?.toMillis?.() ?? 0;
            return bTime - aTime;
          });
        setUserPosts(items);
      },
      (err) => console.error("User posts error:", err)
    );

    return () => {
      unsubProfile();
      unsubFollowers();
      unsubFollowing();
      unsubPosts();
    };
  }, [targetUserId]);

  useEffect(() => {
    if (!currentUser?.uid || !targetUserId || currentUser.uid === targetUserId) {
      setIsFollowing(false);
      setFollowsMe(false);
      return;
    }

    const unsubFollowing = onSnapshot(
      doc(db, "users", currentUser.uid, "following", targetUserId),
      (snap) => setIsFollowing(snap.exists())
    );

    const unsubFollowsMe = onSnapshot(
      doc(db, "users", targetUserId, "following", currentUser.uid),
      (snap) => setFollowsMe(snap.exists())
    );

    return () => {
      unsubFollowing();
      unsubFollowsMe();
    };
  }, [currentUser?.uid, targetUserId]);

  async function handleToggleFollow() {
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    if (!targetUserId || currentUser.uid === targetUserId || busyFollow) return;

    setBusyFollow(true);
    try {
      const myFollowingDoc = doc(
        db,
        "users",
        currentUser.uid,
        "following",
        targetUserId
      );
      const theirFollowersDoc = doc(
        db,
        "users",
        targetUserId,
        "followers",
        currentUser.uid
      );

      if (isFollowing) {
        await Promise.all([
          deleteDoc(myFollowingDoc),
          deleteDoc(theirFollowersDoc),
        ]);
      } else {
        const targetName = profile?.username || profile?.name || "user";
        const targetAvatar =
          profile?.profileImage ||
          profile?.photoURL ||
          profile?.image ||
          "/image/logo.png";
        const myName =
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "Anonymous";
        const myAvatar = currentUser.photoURL || "/image/logo.png";

        await Promise.all([
          setDoc(myFollowingDoc, {
            userId: targetUserId,
            username: targetName,
            profileImg: targetAvatar,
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
      alert("Could not update follow status.");
    } finally {
      setBusyFollow(false);
    }
  }

  const displayAvatar =
    profile?.profileImage ||
    profile?.photoURL ||
    profile?.image ||
    "/image/logo.png";
  const displayUsername =
    profile?.username || profile?.name || profile?.email?.split("@")[0] || "User";

  const getFollowButtonLabel = () => {
    if (busyFollow) return "...";
    if (isFollowing && followsMe) return "Mutual";
    if (isFollowing) return "Following";
    if (followsMe) return "Follow back";
    return "Follow";
  };

  return (
    <div className="min-h-screen bg-[#F3F4FA] pb-20">
      <Header />

      <main className="mx-auto max-w-3xl px-4 pt-5">
        <div className="mb-4">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-indigo-950 shadow-sm ring-1 ring-indigo-950/10 transition hover:bg-indigo-50 active:scale-95"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            <span>Back</span>
          </button>
        </div>

        {loadingProfile ? (
          <div className="rounded-3xl bg-white p-10 text-center text-sm text-slate-400 shadow-sm">
            Loading profile...
          </div>
        ) : !profile ? (
          <div className="rounded-3xl bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
            This user profile could not be found.
          </div>
        ) : (
          <>
            <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-indigo-950/5">
              <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  title="View full profile picture"
                  className="group relative shrink-0 rounded-full focus:outline-none"
                >
                  <img
                    src={displayAvatar}
                    alt={displayUsername}
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 rounded-full border-2 border-indigo-100 object-cover transition group-hover:brightness-95 sm:h-28 sm:w-28"
                  />
                </button>

                <div className="flex-1 text-center sm:text-left">
                  <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
                    <div>
                      <h1 className="text-xl font-bold text-indigo-950">
                        {displayUsername}
                      </h1>
                      {profile?.name && profile.name !== displayUsername && (
                        <p className="text-sm font-medium text-slate-500">
                          {profile.name}
                        </p>
                      )}
                      {followsMe && !isFollowing && (
                        <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                          Follows you
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          currentUser
                            ? router.push(`/messages?userId=${targetUserId}`)
                            : router.push("/auth/signin")
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-950 transition hover:bg-indigo-100 active:scale-95"
                      >
                        <ChatBubbleLeftEllipsisIcon className="h-4 w-4" />
                        <span>Message</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyFollow}
                        onClick={handleToggleFollow}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold transition active:scale-95 disabled:opacity-50 ${
                          isFollowing
                            ? "bg-slate-100 text-slate-800 hover:bg-slate-200"
                            : "bg-indigo-950 text-white hover:bg-indigo-900"
                        }`}
                      >
                        {isFollowing ? (
                          <CheckIcon className="h-4 w-4" />
                        ) : (
                          <UserPlusIcon className="h-4 w-4" />
                        )}
                        <span>{getFollowButtonLabel()}</span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-center gap-8 border-y border-slate-100 py-3 sm:justify-start">
                    <div>
                      <span className="font-bold text-indigo-950">
                        {userPosts.length}
                      </span>{" "}
                      <span className="text-sm text-slate-500">posts</span>
                    </div>
                    <div>
                      <span className="font-bold text-indigo-950">
                        {followersCount}
                      </span>{" "}
                      <span className="text-sm text-slate-500">followers</span>
                    </div>
                    <div>
                      <span className="font-bold text-indigo-950">
                        {followingCount}
                      </span>{" "}
                      <span className="text-sm text-slate-500">following</span>
                    </div>
                  </div>

                  {profile?.bio && (
                    <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {profile.bio}
                    </p>
                  )}

                  {profile?.website && (
                    <a
                      href={
                        profile.website.startsWith("http")
                          ? profile.website
                          : `https://${profile.website}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      <LinkIcon className="h-3.5 w-3.5" />
                      <span>{profile.website.replace(/^https?:\/\//, "")}</span>
                    </a>
                  )}
                </div>
              </div>
            </section>

            <section className="mt-6">
              <h2 className="mb-3 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                Stories ({userPosts.length})
              </h2>

              {userPosts.length === 0 ? (
                <div className="rounded-3xl bg-white p-10 text-center text-sm text-slate-400 shadow-sm">
                  No stories shared yet.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                  {userPosts.map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      onClick={() => router.push(`/?post=${post.id}`)}
                      className="group relative aspect-square overflow-hidden rounded-xl bg-slate-900 sm:rounded-2xl"
                    >
                      {post.image ? (
                        <img
                          src={post.image}
                          alt={post.caption || "Story"}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-indigo-950 p-3 text-center text-xs text-white">
                          <p className="line-clamp-4">{post.caption}</p>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {avatarModalOpen && (
        <div
          onClick={() => setAvatarModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center gap-3"
          >
            <img
              src={displayAvatar}
              alt={displayUsername}
              referrerPolicy="no-referrer"
              className="h-64 w-64 rounded-full border-4 border-white/20 object-cover shadow-2xl sm:h-72 sm:w-72"
            />
            <p className="text-sm font-semibold text-white">{displayUsername}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OtherUserProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F3F4FA]">
          <Header />
          <div className="mx-auto max-w-3xl p-6 text-center text-sm text-slate-400">
            Loading profile...
          </div>
        </div>
      }
    >
      <OtherUserProfileContent />
    </Suspense>
  );
}