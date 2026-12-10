"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  ArrowLeftIcon,
  ArrowRightOnRectangleIcon,
  BookmarkIcon,
  CameraIcon,
  ChatBubbleLeftEllipsisIcon,
  CheckIcon,
  Cog6ToothIcon,
  GlobeAltIcon,
  PencilSquareIcon,
  PlusIcon,
  Squares2X2Icon,
  TrashIcon,
  UserPlusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";
import { useModalStore } from "../store/modalStore";
import Post from "@/components/post";
import EditProfileModal from "@/components/EditProfileModal";
import OnlineIndicator from "@/components/OnlineIndicator";

const focusRing =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900";

function buildRecoveredProfile(user, fallbackAvatar = "/image/logo.png") {
  const rawHandle = (
    user.displayName ||
    user.email?.split("@")[0] ||
    "user"
  )
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  const username = rawHandle || "user";
  const displayName =
    user.displayName || user.email?.split("@")[0] || "Senako Member";

  return {
    uid: user.uid,
    email: user.email || "",
    username,
    usernameLower: username.toLowerCase(),
    name: displayName,
    bio: "",
    website: "",
    profileImage: user.photoURL || fallbackAvatar,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function compressImage(file, maxWidth = 1200, maxBytes = 300 * 1024) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let quality = 0.8;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length * 0.75 > maxBytes && quality > 0.4) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }

      if (dataUrl.length * 0.75 > 700 * 1024) {
        reject(new Error("Image is still too large after compression."));
        return;
      }
      resolve(dataUrl);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read this image."));
    };

    img.src = objectUrl;
  });
}

function Stat({ value, label }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 px-2 py-3">
      <span className="text-lg font-extrabold leading-none text-indigo-950 dark:text-white">
        {value}
      </span>
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-44 w-full bg-slate-200 sm:h-56 dark:bg-slate-800" />
      <div className="px-5 sm:px-7">
        <div className="-mt-12 h-24 w-24 rounded-full border-4 border-white bg-slate-300 sm:h-28 sm:w-28 dark:border-slate-900 dark:bg-slate-700" />
        <div className="mt-4 h-6 w-48 rounded-full bg-slate-200 dark:bg-slate-800" />
        <div className="mt-2 h-4 w-28 rounded-full bg-slate-200 dark:bg-slate-800" />
        <div className="mt-6 h-16 w-full rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
      </div>
    </div>
  );
}

export default function ProfileView({ targetUserId = null }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openModal = useModalStore((state) => state.openModal);
  const activeTab = searchParams?.get("tab") === "saved" ? "saved" : "posts";

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [userPosts, setUserPosts] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);

  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [busyFollow, setBusyFollow] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  const coverInputRef = useRef(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const resolvedUid = targetUserId || currentUser?.uid || null;
  const isOwnProfile = Boolean(
    currentUser?.uid && resolvedUid && currentUser.uid === resolvedUid
  );

  useEffect(() => {
    if (authReady && !targetUserId && !currentUser) {
      router.replace("/auth/signin");
    }
  }, [authReady, targetUserId, currentUser, router]);

  useEffect(() => {
    if (currentUser?.uid && targetUserId && currentUser.uid === targetUserId) {
      router.replace("/profile");
    }
  }, [currentUser?.uid, targetUserId, router]);

  useEffect(() => {
    if (!resolvedUid) return;

    setLoadingProfile(true);
    setLoadingPosts(true);

    const unsubProfile = onSnapshot(
      doc(db, "users", resolvedUid),
      async (snap) => {
        if (snap.exists()) {
          setProfile(snap.data());
        } else if (currentUser && currentUser.uid === resolvedUid) {
          const recovered = buildRecoveredProfile(
            currentUser,
            "/image/logo.png"
          );
          setProfile(recovered);

          try {
            await setDoc(doc(db, "users", resolvedUid), recovered, {
              merge: true,
            });
          } catch (writeErr) {
            console.error("Failed to recreate deleted user profile:", writeErr);
          }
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
      collection(db, "users", resolvedUid, "followers"),
      (snap) => setFollowersCount(snap.size)
    );

    const unsubFollowing = onSnapshot(
      collection(db, "users", resolvedUid, "following"),
      (snap) => setFollowingCount(snap.size)
    );

    const postsQuery = query(
      collection(db, "posts"),
      where("userId", "==", resolvedUid)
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
        setLoadingPosts(false);
      },
      (err) => {
        console.error("User posts error:", err);
        setLoadingPosts(false);
      }
    );

    return () => {
      unsubProfile();
      unsubFollowers();
      unsubFollowing();
      unsubPosts();
    };
  }, [resolvedUid, currentUser]);

  useEffect(() => {
    if (!currentUser?.uid || !resolvedUid || currentUser.uid === resolvedUid) {
      setIsFollowing(false);
      setFollowsMe(false);
      return;
    }

    const unsubFollowing = onSnapshot(
      doc(db, "users", currentUser.uid, "following", resolvedUid),
      (snap) => setIsFollowing(snap.exists())
    );

    const unsubFollowsMe = onSnapshot(
      doc(db, "users", resolvedUid, "following", currentUser.uid),
      (snap) => setFollowsMe(snap.exists())
    );

    return () => {
      unsubFollowing();
      unsubFollowsMe();
    };
  }, [currentUser?.uid, resolvedUid]);

  useEffect(() => {
    if (!isOwnProfile || !currentUser?.uid || activeTab !== "saved") {
      setSavedPosts([]);
      return;
    }

    let saveUnsubs = [];
    const allPostsQuery = query(
      collection(db, "posts"),
      orderBy("timestamp", "desc")
    );

    const unsubAll = onSnapshot(allPostsQuery, (snap) => {
      saveUnsubs.forEach((fn) => fn());
      saveUnsubs = [];

      const allDocs = snap.docs.map((postDoc) => ({
        id: postDoc.id,
        ...postDoc.data(),
      }));

      saveUnsubs = allDocs.map((postItem) =>
        onSnapshot(
          doc(db, "posts", postItem.id, "saves", currentUser.uid),
          (saveSnap) => {
            setSavedPosts((prev) => {
              const filtered = prev.filter((p) => p.id !== postItem.id);
              return saveSnap.exists() ? [postItem, ...filtered] : filtered;
            });
          }
        )
      );
    });

    return () => {
      saveUnsubs.forEach((fn) => fn());
      unsubAll();
    };
  }, [isOwnProfile, currentUser?.uid, activeTab]);

  async function handleToggleFollow() {
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    if (!resolvedUid || currentUser.uid === resolvedUid || busyFollow) return;

    setBusyFollow(true);
    try {
      const myFollowingDoc = doc(
        db,
        "users",
        currentUser.uid,
        "following",
        resolvedUid
      );
      const theirFollowersDoc = doc(
        db,
        "users",
        resolvedUid,
        "followers",
        currentUser.uid
      );

      if (isFollowing) {
        await Promise.all([
          deleteDoc(myFollowingDoc),
          deleteDoc(theirFollowersDoc),
        ]);
      } else {
        const targetName =
          profile?.username ||
          profile?.name ||
          userPosts[0]?.username ||
          "user";
        const targetAvatar =
          profile?.profileImage ||
          profile?.photoURL ||
          profile?.image ||
          userPosts[0]?.profileImg ||
          "/image/logo.png";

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
          "/image/logo.png";

        await Promise.all([
          setDoc(myFollowingDoc, {
            userId: resolvedUid,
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

        const allowFollowerNotifs =
          profile?.settings?.notifications?.newFollowers !== false;

        if (allowFollowerNotifs) {
          await addDoc(collection(db, "users", resolvedUid, "notifications"), {
            type: followsMe ? "mutual_follow" : "new_follower",
            actorId: currentUser.uid,
            actorName: myName,
            actorAvatar: myAvatar,
            targetUserId: currentUser.uid,
            read: false,
            createdAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      console.error("Follow toggle error:", error);
      alert("Could not update follow status.");
    } finally {
      setBusyFollow(false);
    }
  }

  function handleOpenCreate() {
    if (!currentUser) {
      router.push("/auth/signin");
      return;
    }
    openModal();
  }

  async function handleSignOut() {
    await signOut(auth);
    router.push("/auth/signin");
  }

  async function handleCoverChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !currentUser?.uid) return;

    if (!file.type.startsWith("image/")) {
      setCoverError("Choose an image file (JPG, PNG or WebP).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setCoverError("Image is too large. Choose one under 15 MB.");
      return;
    }

    setCoverError("");
    setUploadingCover(true);
    try {
      const dataUrl = await compressImage(file);
      await setDoc(
        doc(db, "users", currentUser.uid),
        { coverImage: dataUrl },
        { merge: true }
      );
    } catch (err) {
      console.error("Cover upload error:", err);
      setCoverError(err?.message || "Could not save the cover. Try again.");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleRemoveCover() {
    if (!currentUser?.uid || uploadingCover) return;
    setCoverError("");
    setUploadingCover(true);
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        { coverImage: "" },
        { merge: true }
      );
    } catch (err) {
      console.error("Cover remove error:", err);
      setCoverError("Could not remove the cover. Try again.");
    } finally {
      setUploadingCover(false);
    }
  }

  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  function switchTab(tab) {
    const base = pathname || "/profile";
    router.replace(tab === "saved" ? `${base}?tab=saved` : base, {
      scroll: false,
    });
  }

  function openSettingsOnCurrentPage() {
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("settings", "1");
    const queryStr = params.toString();
    const base = pathname || "/profile";
    router.push(`${base}?${queryStr}`);
  }

  const totalRelates = useMemo(
    () => userPosts.reduce((sum, p) => sum + (Number(p.relates) || 0), 0),
    [userPosts]
  );

  const postFallbackName =
    userPosts[0]?.username || userPosts[0]?.authorName || "";
  const postFallbackAvatar = userPosts[0]?.profileImg || "";

  const cleanPostHandle = postFallbackName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  const displayAvatar =
    profile?.profileImage ||
    profile?.photoURL ||
    profile?.image ||
    (isOwnProfile ? currentUser?.photoURL : null) ||
    postFallbackAvatar ||
    "/image/logo.png";

  const displayName =
    profile?.name ||
    profile?.username ||
    (isOwnProfile ? currentUser?.displayName : null) ||
    profile?.email?.split("@")[0] ||
    postFallbackName ||
    "Senako Member";

  const handleName =
    profile?.username ||
    (isOwnProfile ? currentUser?.email?.split("@")[0] : null) ||
    cleanPostHandle ||
    "member";

  const coverUrl = profile?.coverImage || "";

  const getFollowButtonLabel = () => {
    if (busyFollow) return "...";
    if (isFollowing && followsMe) return "Mutual";
    if (isFollowing) return "Following";
    if (followsMe) return "Follow back";
    return "Follow";
  };

  const displayedPosts =
    isOwnProfile && activeTab === "saved" ? savedPosts : userPosts;

  const topBar = (showIdentity) => (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200/70 bg-white/80 px-3 py-2.5 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/80">
      <button
        type="button"
        onClick={handleBack}
        aria-label="Go back"
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-indigo-950 transition hover:bg-slate-100 active:scale-95 dark:text-slate-100 dark:hover:bg-slate-800 ${focusRing}`}
      >
        <ArrowLeftIcon className="h-5 w-5 stroke-2" />
      </button>

      <div className="min-w-0 flex-1">
        {showIdentity ? (
          <>
            <p className="truncate text-sm font-extrabold leading-tight text-indigo-950 dark:text-white">
              {displayName}
            </p>
            <p className="text-xs leading-tight text-slate-500 dark:text-slate-400">
              {userPosts.length} {userPosts.length === 1 ? "story" : "stories"}
            </p>
          </>
        ) : (
          <p className="text-sm font-extrabold text-indigo-950 dark:text-white">
            Profile
          </p>
        )}
      </div>

      {isOwnProfile && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Open settings"
            onClick={openSettingsOnCurrentPage}
            className={`flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:text-slate-200 dark:hover:bg-slate-800 ${focusRing}`}
          >
            <Cog6ToothIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Sign out"
            onClick={handleSignOut}
            className={`flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 ${focusRing}`}
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5" />
          </button>
        </div>
      )}
    </header>
  );

  if (!authReady || (!resolvedUid && !targetUserId) || loadingProfile) {
    return (
      <div className="mx-auto w-full max-w-3xl pb-24">
        {topBar(false)}
        <ProfileSkeleton />
      </div>
    );
  }

  if (!profile && !isOwnProfile && userPosts.length === 0 && !loadingPosts) {
    return (
      <div className="mx-auto w-full max-w-3xl pb-24">
        {topBar(false)}
        <div className="px-4 pt-6">
          <div className="rounded-3xl bg-white p-10 text-center shadow-xs dark:bg-slate-900">
            <p className="text-base font-bold text-indigo-950 dark:text-white">
              Profile not found
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              This account may have been removed or the link is wrong.
            </p>
            <button
              type="button"
              onClick={handleBack}
              className={`mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#5B32EA] px-5 text-sm font-bold text-white transition hover:bg-violet-700 active:scale-95 ${focusRing}`}
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tabBase =
    "relative flex flex-1 items-center justify-center gap-2 py-3.5 text-sm font-bold transition";
  const tabActive = "text-[#5B32EA] dark:text-violet-300";
  const tabIdle =
    "text-slate-500 hover:text-indigo-950 dark:text-slate-400 dark:hover:text-slate-100";

  return (
    <div className="mx-auto w-full max-w-3xl pb-24">
      {topBar(true)}

      <section className="overflow-hidden bg-white transition-colors sm:mt-3 sm:rounded-3xl sm:border sm:border-indigo-950/10 sm:shadow-xs dark:bg-slate-900 dark:sm:border-slate-800">
        <div className="relative h-40 w-full bg-[radial-gradient(120%_140%_at_0%_0%,#8A6BFF_0%,#5B32EA_45%,#2B1480_100%)] sm:h-52">
          {coverUrl && (
            <img
              src={coverUrl}
              alt={`${displayName}'s cover`}
              className="h-full w-full object-cover"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />

          {isOwnProfile && (
            <>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                onChange={handleCoverChange}
                className="hidden"
              />
              <div className="absolute bottom-3 right-3 flex items-center gap-2">
                {coverUrl && (
                  <button
                    type="button"
                    aria-label="Remove cover image"
                    disabled={uploadingCover}
                    onClick={handleRemoveCover}
                    className={`flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-rose-600/80 active:scale-95 disabled:opacity-50 ${focusRing}`}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/45 px-3.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-black/60 active:scale-95 disabled:opacity-60 ${focusRing}`}
                >
                  <CameraIcon className="h-4 w-4" />
                  <span>
                    {uploadingCover
                      ? "Uploading..."
                      : coverUrl
                      ? "Change cover"
                      : "Add cover"}
                  </span>
                </button>
              </div>
              {coverError && (
                <p
                  role="alert"
                  className="absolute left-3 top-3 max-w-[80%] rounded-full bg-rose-600/90 px-3 py-1 text-xs font-semibold text-white"
                >
                  {coverError}
                </p>
              )}
            </>
          )}
        </div>

        <div className="px-5 pb-2 sm:px-7">
          <div className="flex items-end justify-between gap-3">
            <div className="relative -mt-12 shrink-0 sm:-mt-14">
              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                title="View full profile picture"
                className={`group relative block h-24 w-24 overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-lg sm:h-28 sm:w-28 dark:border-slate-900 dark:bg-slate-800 ${focusRing}`}
              >
                <img
                  src={displayAvatar}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition group-hover:brightness-95"
                />
              </button>
              <OnlineIndicator
                userId={resolvedUid}
                variant="dot"
                size="lg"
                className="absolute bottom-1 right-1"
              />
            </div>

            {isOwnProfile ? (
              <div className="flex items-center gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-slate-100 px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-200/80 active:scale-95 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 ${focusRing}`}
                >
                  <PencilSquareIcon className="h-4 w-4" />
                  <span>Edit profile</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#5B32EA] px-4 text-xs font-bold text-white shadow-sm shadow-violet-500/30 transition hover:bg-violet-700 active:scale-95 ${focusRing}`}
                >
                  <PlusIcon className="h-4 w-4 stroke-[2.5]" />
                  <span>Share story</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-3">
                <button
                  type="button"
                  aria-label="Send message"
                  onClick={() =>
                    currentUser
                      ? router.push(`/messages?userId=${resolvedUid}`)
                      : router.push("/auth/signin")
                  }
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-slate-100 px-4 text-xs font-bold text-slate-800 transition hover:bg-slate-200/80 active:scale-95 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 ${focusRing}`}
                >
                  <ChatBubbleLeftEllipsisIcon className="h-4 w-4" />
                  <span>Message</span>
                </button>

                <button
                  type="button"
                  disabled={busyFollow}
                  onClick={handleToggleFollow}
                  className={`inline-flex min-h-[40px] min-w-[104px] items-center justify-center gap-1.5 rounded-full px-5 text-xs font-bold transition active:scale-95 disabled:opacity-50 ${focusRing} ${
                    isFollowing
                      ? "bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      : "bg-[#5B32EA] text-white shadow-sm shadow-violet-500/30 hover:bg-violet-700"
                  }`}
                >
                  {isFollowing ? (
                    <CheckIcon className="h-4 w-4 stroke-[2.5]" />
                  ) : (
                    <UserPlusIcon className="h-4 w-4" />
                  )}
                  <span>{getFollowButtonLabel()}</span>
                </button>
              </div>
            )}
          </div>

          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-indigo-950 dark:text-white">
                {displayName}
              </h1>
              {!isOwnProfile && followsMe && !isFollowing && (
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950/80 dark:text-violet-300">
                  Follows you
                </span>
              )}
            </div>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              @{handleName}
            </p>
            <OnlineIndicator
              userId={resolvedUid}
              variant="text"
              className="mt-1"
            />
          </div>

          {profile?.bio ? (
            <p className="mt-3 max-w-prose whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {profile.bio}
            </p>
          ) : isOwnProfile ? (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className={`mt-3 rounded text-sm font-semibold text-[#5B32EA] hover:underline dark:text-violet-400 ${focusRing}`}
            >
              Add a bio so people know who you are
            </button>
          ) : null}

          {profile?.website && (
            <a
              href={
                profile.website.startsWith("http")
                  ? profile.website
                  : `https://${profile.website}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className={`mt-2 inline-flex items-center gap-1.5 rounded text-sm font-semibold text-[#5B32EA] hover:underline dark:text-violet-400 ${focusRing}`}
            >
              <GlobeAltIcon className="h-4 w-4" />
              <span>{profile.website.replace(/^https?:\/\//, "")}</span>
            </a>
          )}

          <div className="mt-5 flex divide-x divide-slate-100 rounded-2xl bg-slate-50 dark:divide-slate-700/60 dark:bg-slate-800/60">
            <Stat value={userPosts.length} label="Stories" />
            <Stat value={totalRelates} label="Relates" />
            <Stat value={followersCount} label="Followers" />
            <Stat value={followingCount} label="Following" />
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Profile sections"
          className="mt-3 flex border-t border-slate-100 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "posts"}
            onClick={() => switchTab("posts")}
            className={`${tabBase} ${activeTab === "posts" ? tabActive : tabIdle} ${focusRing}`}
          >
            <Squares2X2Icon className="h-5 w-5" />
            <span>Stories</span>
            {activeTab === "posts" && (
              <span className="absolute inset-x-6 bottom-0 h-[3px] rounded-t-full bg-[#5B32EA] dark:bg-violet-400" />
            )}
          </button>

          {isOwnProfile && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "saved"}
              onClick={() => switchTab("saved")}
              className={`${tabBase} ${activeTab === "saved" ? tabActive : tabIdle} ${focusRing}`}
            >
              <BookmarkIcon className="h-5 w-5" />
              <span>Saved</span>
              {activeTab === "saved" && (
                <span className="absolute inset-x-6 bottom-0 h-[3px] rounded-t-full bg-[#5B32EA] dark:bg-violet-400" />
              )}
            </button>
          )}
        </div>
      </section>

      <div className="mt-4 space-y-4 px-3 sm:px-0">
        {isOwnProfile && activeTab === "posts" && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className={`flex w-full items-center gap-3 rounded-3xl border border-indigo-950/5 bg-white p-3 text-left shadow-xs transition hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700 ${focusRing}`}
          >
            <img
              src={displayAvatar}
              alt=""
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-full object-cover"
            />
            <span className="flex-1 truncate rounded-full bg-slate-100 px-4 py-2.5 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Share a real moment, {displayName.split(" ")[0]}
            </span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#5B32EA] text-white">
              <PlusIcon className="h-5 w-5 stroke-[2.5]" />
            </span>
          </button>
        )}

        {loadingPosts ? (
          <div className="space-y-4">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-3xl bg-white dark:bg-slate-900"
              />
            ))}
          </div>
        ) : displayedPosts.length === 0 ? (
          <div className="rounded-3xl border border-indigo-950/5 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-base font-bold text-indigo-950 dark:text-white">
              {activeTab === "saved"
                ? "No saved stories yet"
                : "No stories shared yet"}
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {activeTab === "saved"
                ? "Tap the bookmark on any story to keep it here."
                : isOwnProfile
                ? "Stories you share will show up here."
                : `${displayName} hasn't shared any stories yet.`}
            </p>
          </div>
        ) : (
          displayedPosts.map((post) => (
            <Post
              key={post.id}
              id={post.id}
              userId={post.userId}
              username={post.username}
              profileImg={post.profileImg}
              image={post.image}
              caption={post.caption}
              relates={post.relates}
              supports={post.supports}
              category={post.category}
              feeling={post.feeling}
              location={post.location}
              audience={post.audience}
              postType={post.postType}
              timestamp={post.timestamp}
            />
          ))
        )}
      </div>

      {avatarModalOpen && (
        <div
          onClick={() => setAvatarModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-md overflow-hidden rounded-3xl bg-white p-3 shadow-2xl dark:bg-slate-900"
          >
            <button
              type="button"
              aria-label="Close avatar preview"
              onClick={() => setAvatarModalOpen(false)}
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
            <img
              src={displayAvatar}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}

      {editOpen && isOwnProfile && (
        <EditProfileModal
          isOpen={editOpen}
          onClose={() => setEditOpen(false)}
          profile={profile}
        />
      )}
    </div>
  );
}