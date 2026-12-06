
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  doc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import {
  PlusIcon,
  XMarkIcon,
  EyeIcon,
} from "@heroicons/react/24/solid";

import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";

export default function Stories() {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [groupedStories, setGroupedStories] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [uploading, setUploading] = useState(false);

  const [activeGroupIndex, setActiveGroupIndex] = useState(null);
  const [activeItemIndex, setActiveItemIndex] = useState(0);

  const [viewers, setViewers] = useState([]);
  const [showViewersList, setShowViewersList] = useState(false);

  // Listen for authentication changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // Live users map
  useEffect(() => {
    const unsubUsers = onSnapshot(
      collection(db, "users"),
      (snap) => {
        const map = {};

        snap.docs.forEach((d) => {
          map[d.id] = d.data();
        });

        setUsersMap(map);
      },
      (error) => {
        console.error("Users listener error:", error);
      }
    );

    return () => unsubUsers();
  }, []);

  // Load active stories
  useEffect(() => {
    if (!authReady) return;

    const storiesQuery = query(
      collection(db, "stories"),
      where("expiresAt", ">", Timestamp.now()),
      orderBy("expiresAt", "asc")
    );

    const unsubscribe = onSnapshot(
      storiesQuery,
      (snapshot) => {
        const groupsMap = new Map();

        snapshot.docs.forEach((docSnap) => {
          const story = {
            id: docSnap.id,
            ...docSnap.data(),
          };

          const key = story.userId || story.username;

          if (!groupsMap.has(key)) {
            groupsMap.set(key, {
              userId: key,
              username: story.username || "User",
              profileImg: story.profileImg || "/default-profile.png",
              items: [],
            });
          }

          groupsMap.get(key).items.push(story);
        });

        const allGroups = Array.from(groupsMap.values());

        if (currentUser?.uid) {
          allGroups.sort((a, b) =>
            a.userId === currentUser.uid
              ? -1
              : b.userId === currentUser.uid
              ? 1
              : 0
          );
        }

        setGroupedStories(allGroups);
      },
      (error) => {
        console.error("Stories listener error:", error);
      }
    );

    return () => unsubscribe();
  }, [authReady, currentUser?.uid]);

  // Upload story
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!currentUser) {
      alert("Please sign in to post a story.");
      e.target.value = "";
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.type)) {
      alert("Please select a JPG, PNG, WEBP, or GIF image.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Story image must be smaller than 5 MB.");
      e.target.value = "";
      return;
    }

    try {
      setUploading(true);

      const idToken = await currentUser.getIdToken();

      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/stories", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to upload story.");
      }
    } catch (error) {
      console.error("Error uploading story:", error);
      alert(error.message || "Failed to upload story.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  // Active story and group
  const activeGroup =
    activeGroupIndex !== null
      ? groupedStories[activeGroupIndex]
      : null;

  const activeStory =
    activeGroup?.items?.[activeItemIndex] || null;

  const isMyStory =
    Boolean(currentUser?.uid) &&
    activeStory?.userId === currentUser.uid;

  // Resolve user avatar
  const resolveGroupAvatar = (group) => {
    const u = usersMap[group.userId];

    return (
      u?.profileImage ||
      u?.photoURL ||
      group.profileImg ||
      "/default-profile.png"
    );
  };

  // Resolve username
  const resolveGroupName = (group) => {
    const u = usersMap[group.userId];

    return u?.username || group.username || "User";
  };

  // Close story viewer
  const closeViewer = () => {
    setActiveGroupIndex(null);
    setActiveItemIndex(0);
    setShowViewersList(false);
    setViewers([]);
  };

  // Navigate to the story owner's chat
  const handleMessageStoryOwner = (e) => {
    e.stopPropagation();

    if (!currentUser?.uid || !activeStory?.userId) {
      return;
    }

    if (activeStory.userId === currentUser.uid) {
      return;
    }

    const recipientId = activeStory.userId;

    closeViewer();

    router.push(
      `/messages?userId=${encodeURIComponent(recipientId)}`
    );
  };

  // Next story
  const handleNext = () => {
    setShowViewersList(false);

    if (!activeGroup) {
      return closeViewer();
    }

    if (activeItemIndex < activeGroup.items.length - 1) {
      setActiveItemIndex((prev) => prev + 1);
    } else if (activeGroupIndex < groupedStories.length - 1) {
      setActiveGroupIndex((prev) => prev + 1);
      setActiveItemIndex(0);
    } else {
      closeViewer();
    }
  };

  // Previous story
  const handlePrev = () => {
    setShowViewersList(false);

    if (!activeGroup) return;

    if (activeItemIndex > 0) {
      setActiveItemIndex((prev) => prev - 1);
    } else if (activeGroupIndex > 0) {
      const prevGroup = groupedStories[activeGroupIndex - 1];

      setActiveGroupIndex((prev) => prev - 1);
      setActiveItemIndex(
        Math.max(0, prevGroup.items.length - 1)
      );
    }
  };

  // Story views
  useEffect(() => {
    if (!authReady || !activeStory?.id || !currentUser?.uid) {
      setViewers([]);
      return;
    }

    if (activeStory.userId === currentUser.uid) {
      const viewsQuery = query(
        collection(db, "stories", activeStory.id, "views"),
        orderBy("viewedAt", "desc")
      );

      const unsubscribe = onSnapshot(
        viewsQuery,
        (snapshot) => {
          setViewers(
            snapshot.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            }))
          );
        },
        (error) => {
          console.error("Viewers listener error:", error);
        }
      );

      return () => unsubscribe();
    }

    const viewerName =
      currentUser.displayName ||
      currentUser.email?.split("@")[0] ||
      "Anonymous";

    setDoc(
      doc(db, "stories", activeStory.id, "views", currentUser.uid),
      {
        userId: currentUser.uid,
        username: viewerName,
        profileImg:
          currentUser.photoURL || "/default-profile.png",
        viewedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch((error) => {
      console.error("Record view error:", error);
    });
  }, [
    authReady,
    activeStory?.id,
    activeStory?.userId,
    currentUser,
  ]);

  // Automatically advance story after five seconds
  useEffect(() => {
    if (!activeStory || showViewersList) return;

    const timer = setTimeout(() => {
      handleNext();
    }, 5000);

    return () => clearTimeout(timer);
  }, [
    activeStory?.id,
    activeItemIndex,
    activeGroupIndex,
    showViewersList,
  ]);

  // Current user's live profile
  const myLiveProfile = currentUser?.uid
    ? usersMap[currentUser.uid]
    : null;

  const myLiveAvatar =
    myLiveProfile?.profileImage ||
    myLiveProfile?.photoURL ||
    currentUser?.photoURL ||
    "/default-profile.png";

  const currentUsername =
    myLiveProfile?.username ||
    currentUser?.displayName?.split(" ")[0]?.toLowerCase() ||
    currentUser?.email?.split("@")[0] ||
    "your story";

  return (
    <>
      {/* Stories row */}
      <div className="-mx-3 flex snap-x gap-4 overflow-x-auto px-3 pb-3 pt-1 scrollbar-none sm:mx-0 sm:px-0">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Add story */}
        {currentUser && (
          <div className="flex shrink-0 flex-col items-center">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-indigo-400 p-0.5 transition hover:scale-105 disabled:opacity-60"
            >
              <img
                src={myLiveAvatar}
                alt={currentUsername}
                className="h-full w-full rounded-full object-cover"
              />

              <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white ring-2 ring-white">
                <PlusIcon className="h-3.5 w-3.5" />
              </span>
            </button>

            <span className="mt-1.5 w-16 truncate text-center text-xs font-medium text-slate-700">
              {uploading ? "Posting..." : "Add story"}
            </span>
          </div>
        )}

        {/* Story avatars */}
        {groupedStories.map((group, idx) => {
          const groupAvatar = resolveGroupAvatar(group);
          const groupName = resolveGroupName(group);

          return (
            <button
              key={group.userId}
              type="button"
              onClick={() => {
                setActiveGroupIndex(idx);
                setActiveItemIndex(0);
                setShowViewersList(false);
              }}
              className="group flex shrink-0 flex-col items-center"
            >
              <div className="rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-indigo-600 p-[2.5px] transition group-hover:scale-105">
                <div className="rounded-full bg-white p-[2px]">
                  <img
                    src={groupAvatar}
                    alt={groupName}
                    className="h-14 w-14 rounded-full object-cover"
                  />
                </div>
              </div>

              <span className="mt-1.5 w-16 truncate text-center text-xs text-slate-700">
                {group.userId === currentUser?.uid
                  ? "Your story"
                  : groupName}
              </span>
            </button>
          );
        })}

        {authReady &&
          !currentUser &&
          groupedStories.length === 0 && (
            <p className="py-4 text-sm text-slate-500">
              No active stories right now.
            </p>
          )}
      </div>

      {/* Story viewer */}
      {activeStory && activeGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="relative h-[85vh] w-full max-w-md overflow-hidden rounded-3xl bg-neutral-950 shadow-2xl">
            {/* Story progress */}
            <div className="absolute left-3 right-3 top-3 z-20 flex gap-1.5">
              {activeGroup.items.map((item, index) => (
                <div
                  key={item.id}
                  className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
                >
                  <div
                    className={`h-full bg-white transition-all duration-300 ${
                      index <= activeItemIndex ? "w-full" : "w-0"
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Story header */}
            <div className="absolute left-4 right-4 top-7 z-20 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={resolveGroupAvatar(activeGroup)}
                  alt={resolveGroupName(activeGroup)}
                  className="h-9 w-9 rounded-full border border-white/40 object-cover"
                />

                <span className="text-sm font-semibold text-white drop-shadow">
                  {isMyStory
                    ? "Your story"
                    : resolveGroupName(activeGroup)}
                </span>
              </div>

              <button
                type="button"
                aria-label="Close story"
                onClick={closeViewer}
                className="rounded-full bg-black/50 p-1.5 text-white transition hover:bg-black/75"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            {/* Story image */}
            <img
              src={activeStory.image}
              alt={`Story by ${resolveGroupName(activeGroup)}`}
              className="h-full w-full object-contain"
            />

            {/* Story caption */}
            {activeStory.caption && !isMyStory && (
              <div className="absolute bottom-5 left-4 right-4 z-20 rounded-2xl bg-black/60 px-4 py-2.5 text-center text-sm text-white backdrop-blur-sm">
                {activeStory.caption}
              </div>
            )}

            {/* Story navigation */}
            <div className="absolute inset-0 z-10 flex">
              <div
                onClick={handlePrev}
                className="h-full w-1/3 cursor-pointer"
              />
              <div
                onClick={handleNext}
                className="h-full w-2/3 cursor-pointer"
              />
            </div>

            {/* Own story viewers */}
            {isMyStory && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowViewersList(true);
                }}
                className="absolute bottom-4 left-4 z-20 flex items-center gap-2 rounded-full bg-black/65 px-4 py-2 text-sm font-medium text-white backdrop-blur-md transition hover:bg-black/85"
              >
                <EyeIcon className="h-4 w-4 text-indigo-300" />
                <span>Seen by {viewers.length}</span>
              </button>
            )}

            {/* Message story owner */}
            {!isMyStory && currentUser && (
              <button
                type="button"
                onClick={handleMessageStoryOwner}
                className="absolute bottom-4 right-4 z-20 flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:bg-indigo-700"
              >
                <ChatBubbleLeftRightIcon className="h-5 w-5" />
                Message
              </button>
            )}

            {/* Viewers list */}
            {isMyStory && showViewersList && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 z-30 flex max-h-[60%] flex-col rounded-t-3xl bg-white p-5 shadow-2xl"
              >
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <EyeIcon className="h-5 w-5 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-900">
                      Story viewers ({viewers.length})
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowViewersList(false)}
                    className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                </div>

                {viewers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No one has viewed this story yet.
                  </p>
                ) : (
                  <ul className="space-y-3 overflow-y-auto pr-1">
                    {viewers.map((viewer) => (
                      <li
                        key={viewer.id}
                        className="flex items-center gap-3"
                      >
                        <img
                          src={
                            viewer.profileImg ||
                            "/default-profile.png"
                          }
                          alt={viewer.username}
                          className="h-10 w-10 rounded-full border border-slate-200 object-cover"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {viewer.username}
                          </p>

                          {viewer.viewedAt?.toDate && (
                            <p className="text-xs text-slate-400">
                              {viewer.viewedAt
                                .toDate()
                                .toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
