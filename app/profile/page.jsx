"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import {
  PencilSquareIcon,
  ArrowRightOnRectangleIcon,
  LinkIcon,
} from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";
import Header from "@/components/Header";
import EditProfileModal from "@/components/EditProfileModal";

export default function ProfilePage() {
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [userPosts, setUserPosts] = useState([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthLoading(false);
      if (!user) {
        router.push("/auth/signin");
      }
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!currentUser?.uid) return;
    const uid = currentUser.uid;

    const unsubProfile = onSnapshot(doc(db, "users", uid), (snap) => {
      if (snap.exists()) {
        setProfile(snap.data());
      } else {
        setProfile({
          username:
            currentUser.displayName ||
            currentUser.email?.split("@")[0] ||
            "user",
          name: currentUser.displayName || "",
          bio: "",
          website: "",
          profileImage: currentUser.photoURL || "/image/logo.png",
        });
      }
    });

    const unsubFollowers = onSnapshot(
      collection(db, "users", uid, "followers"),
      (snap) => setFollowersCount(snap.size)
    );

    const unsubFollowing = onSnapshot(
      collection(db, "users", uid, "following"),
      (snap) => setFollowingCount(snap.size)
    );

    const postsQuery = query(
      collection(db, "posts"),
      where("userId", "==", uid)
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
      (err) => console.error("Profile posts error:", err)
    );

    return () => {
      unsubProfile();
      unsubFollowers();
      unsubFollowing();
      unsubPosts();
    };
  }, [currentUser]);

  async function handleSignOut() {
    await signOut(auth);
    router.push("/auth/signin");
  }

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#F3F4FA]">
        <Header />
        <div className="mx-auto max-w-3xl p-6 text-center text-sm text-slate-400">
          Loading profile...
        </div>
      </div>
    );
  }

  const displayAvatar =
    profile?.profileImage || currentUser.photoURL || "/image/logo.png";
  const displayUsername =
    profile?.username ||
    currentUser.displayName ||
    currentUser.email?.split("@")[0] ||
    "User";

  return (
    <div className="min-h-screen bg-[#F3F4FA] pb-20">
      <Header />

      <main className="mx-auto max-w-3xl px-4 pt-6">
        <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-indigo-950/5">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <img
              src={displayAvatar}
              alt={displayUsername}
              referrerPolicy="no-referrer"
              className="h-24 w-24 shrink-0 rounded-full border-2 border-indigo-100 object-cover sm:h-28 sm:w-28"
            />

            <div className="flex-1 text-center sm:text-left">
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
                <div>
                  <h1 className="text-xl font-bold text-indigo-950">
                    {displayUsername}
                  </h1>
                  {profile?.name && (
                    <p className="text-sm font-medium text-slate-500">
                      {profile.name}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-900"
                  >
                    <PencilSquareIcon className="h-4 w-4" />
                    <span>Edit profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Sign out"
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <ArrowRightOnRectangleIcon className="h-4 w-4" />
                    <span className="hidden sm:inline">Sign out</span>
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
                  href={profile.website}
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
              You haven&apos;t shared any stories yet.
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
      </main>

      <EditProfileModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        profile={profile}
      />
    </div>
  );
}