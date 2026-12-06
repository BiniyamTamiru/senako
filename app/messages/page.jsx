
"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  arrayRemove,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import {
  ArrowLeftIcon,
  PaperAirplaneIcon,
  ChatBubbleLeftRightIcon,
  PlusIcon,
  XMarkIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  EllipsisHorizontalIcon,
  PhotoIcon,
  FaceSmileIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";

import { auth, db } from "@/firebase";
import Header from "@/components/Header";

function getConversationId(uidA, uidB) {
  return [uidA, uidB].sort().join("_");
}

function formatMessageTime(timestamp) {
  if (!timestamp) return "Sending...";

  const date =
    typeof timestamp?.toDate === "function"
      ? timestamp.toDate()
      : timestamp instanceof Date
      ? timestamp
      : new Date(timestamp);

  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

function MessagesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPeerId = searchParams.get("userId");

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);
  const messageInputRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [conversations, setConversations] = useState([]);
  const [activePeerId, setActivePeerId] = useState(initialPeerId || null);
  const [peerProfile, setPeerProfile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [groupedStories, setGroupedStories] = useState([]);
  const [uploadingStory, setUploadingStory] = useState(false);

  const [activeGroupIndex, setActiveGroupIndex] = useState(null);
  const [activeItemIndex, setActiveItemIndex] = useState(0);

  const [storyReply, setStoryReply] = useState("");
  const [sendingStoryReply, setSendingStoryReply] = useState(false);

  const [viewers, setViewers] = useState([]);
  const [showViewersList, setShowViewersList] = useState(false);

  useEffect(() => {
    if (initialPeerId) {
      setActivePeerId(initialPeerId);
    }
  }, [initialPeerId]);

  // AUTHENTICATION
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      setAuthLoading(false);

      if (!user) {
        router.push("/auth/signin");
      }
    });

    return () => unsub();
  }, [router]);

  // LOAD STORIES
  useEffect(() => {
    if (!authReady) return;

    const storiesQuery = query(
      collection(db, "stories"),
      where("expiresAt", ">", Timestamp.now()),
      orderBy("expiresAt", "asc")
    );

    const unsub = onSnapshot(
      storiesQuery,
      (snap) => {
        const groupsMap = new Map();

        snap.docs.forEach((docSnap) => {
          const story = { id: docSnap.id, ...docSnap.data() };
          const key = story.userId || story.username;

          if (!groupsMap.has(key)) {
            groupsMap.set(key, {
              userId: key,
              username: story.username || "User",
              profileImg: story.profileImg || "/image/logo.png",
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
      (err) => console.error("Stories listener error:", err)
    );

    return () => unsub();
  }, [authReady, currentUser?.uid]);

  // LOAD CONVERSATIONS
  useEffect(() => {
    if (!currentUser?.uid) return;

    const q = query(
      collection(db, "conversations"),
      where("participants", "array-contains", currentUser.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const aTime = a.updatedAt?.toMillis?.() ?? 0;
            const bTime = b.updatedAt?.toMillis?.() ?? 0;
            return bTime - aTime;
          });

        setConversations(list);
      },
      (err) => console.error("Conversations error:", err)
    );

    return () => unsub();
  }, [currentUser?.uid]);

  // MARK CONVERSATION AS READ
  useEffect(() => {
    if (!currentUser?.uid || !activePeerId) return;

    const convId = getConversationId(currentUser.uid, activePeerId);

    updateDoc(doc(db, "conversations", convId), {
      unreadBy: arrayRemove(currentUser.uid),
    }).catch(() => {});
  }, [currentUser?.uid, activePeerId, conversations]);

  // LOAD ACTIVE USER PROFILE
  useEffect(() => {
    if (!activePeerId) {
      setPeerProfile(null);
      return;
    }

    const unsub = onSnapshot(doc(db, "users", activePeerId), (snap) => {
      if (snap.exists()) {
        setPeerProfile({ id: snap.id, ...snap.data() });
      } else {
        setPeerProfile({ id: activePeerId, username: "User" });
      }
    });

    return () => unsub();
  }, [activePeerId]);

  // LOAD MESSAGES
  useEffect(() => {
    if (!currentUser?.uid || !activePeerId) {
      setMessages([]);
      return;
    }

    const convId = getConversationId(currentUser.uid, activePeerId);

    const q = query(
      collection(db, "conversations", convId, "messages"),
      orderBy("timestamp", "asc")
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => console.error("Messages error:", err)
    );

    return () => unsub();
  }, [currentUser?.uid, activePeerId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const activeGroup =
    activeGroupIndex !== null ? groupedStories[activeGroupIndex] : null;

  const activeStory = activeGroup?.items?.[activeItemIndex] || null;

  const isMyStory =
    Boolean(currentUser?.uid) && activeStory?.userId === currentUser?.uid;

  const closeViewer = () => {
    setActiveGroupIndex(null);
    setActiveItemIndex(0);
    setShowViewersList(false);
    setViewers([]);
    setStoryReply("");
  };

  const handleNextStory = () => {
    setShowViewersList(false);

    if (!activeGroup) return closeViewer();

    if (activeItemIndex < activeGroup.items.length - 1) {
      setActiveItemIndex((prev) => prev + 1);
    } else if (activeGroupIndex < groupedStories.length - 1) {
      setActiveGroupIndex((prev) => prev + 1);
      setActiveItemIndex(0);
    } else {
      closeViewer();
    }
  };

  const handlePrevStory = () => {
    setShowViewersList(false);

    if (!activeGroup) return;

    if (activeItemIndex > 0) {
      setActiveItemIndex((prev) => prev - 1);
    } else if (activeGroupIndex > 0) {
      const prevGroup = groupedStories[activeGroupIndex - 1];

      setActiveGroupIndex((prev) => prev - 1);
      setActiveItemIndex(Math.max(0, prevGroup.items.length - 1));
    }
  };

  // RECORD STORY VIEWS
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

      const unsub = onSnapshot(
        viewsQuery,
        (snap) => {
          setViewers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        },
        (err) => console.error("Viewers listener error:", err)
      );

      return () => unsub();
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
        profileImg: currentUser.photoURL || "/image/logo.png",
        viewedAt: serverTimestamp(),
      },
      { merge: true }
    ).catch((err) => console.error("Record view error:", err));
  }, [authReady, activeStory?.id, activeStory?.userId, currentUser]);

  // AUTOMATIC STORY PROGRESSION
  useEffect(() => {
    if (!activeStory || showViewersList || storyReply.trim().length > 0) {
      return;
    }

    const timer = setTimeout(() => {
      handleNextStory();
    }, 5000);

    return () => clearTimeout(timer);
  }, [
    activeStory?.id,
    activeItemIndex,
    activeGroupIndex,
    showViewersList,
    storyReply,
  ]);

  // UPLOAD STORY
  async function handleStoryUpload(e) {
    const file = e.target.files?.[0];

    if (!file || !currentUser) return;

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
      setUploadingStory(true);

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
    } catch (err) {
      console.error("Story upload error:", err);
      alert(err.message || "Failed to upload story.");
    } finally {
      setUploadingStory(false);
      e.target.value = "";
    }
  }

  // SEND DIRECT MESSAGE
  async function sendDirectMessage({
    recipientId,
    recipientName,
    recipientAvatar,
    messageText,
    storyContext = null,
  }) {
    if (
      !messageText ||
      !currentUser?.uid ||
      !recipientId ||
      recipientId === currentUser.uid
    ) {
      return;
    }

    const convId = getConversationId(currentUser.uid, recipientId);
    const convRef = doc(db, "conversations", convId);

    const myName =
      currentUser.displayName ||
      currentUser.email?.split("@")[0] ||
      "User";

    const myAvatar = currentUser.photoURL || "/image/logo.png";

    await setDoc(
      convRef,
      {
        participants: [currentUser.uid, recipientId],

        participantMeta: {
          [currentUser.uid]: {
            username: myName,
            profileImg: myAvatar,
          },

          [recipientId]: {
            username: recipientName || "User",
            profileImg: recipientAvatar || "/image/logo.png",
          },
        },

        lastMessage: messageText,
        lastSenderId: currentUser.uid,
        unreadBy: [recipientId],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await addDoc(
      collection(db, "conversations", convId, "messages"),
      {
        senderId: currentUser.uid,
        text: messageText,
        ...(storyContext ? { storyContext } : {}),
        timestamp: serverTimestamp(),
      }
    );
  }

  async function handleSendMessage(e) {
    e.preventDefault();

    const trimmed = text.trim();

    if (!trimmed || !currentUser?.uid || !activePeerId || sending) {
      return;
    }

    setText("");
    setSending(true);

    const peerName =
      peerProfile?.username ||
      peerProfile?.name ||
      peerProfile?.email?.split("@")[0] ||
      "User";

    const peerAvatar =
      peerProfile?.profileImage ||
      peerProfile?.photoURL ||
      peerProfile?.image ||
      "/image/logo.png";

    try {
      await sendDirectMessage({
        recipientId: activePeerId,
        recipientName: peerName,
        recipientAvatar: peerAvatar,
        messageText: trimmed,
      });
    } catch (err) {
      console.error("Send message error:", err);
      setText(trimmed);
    } finally {
      setSending(false);
      messageInputRef.current?.focus();
    }
  }

  async function handleSendStoryReply(e) {
    e.preventDefault();
    e.stopPropagation();

    const trimmed = storyReply.trim();

    if (
      !trimmed ||
      !activeStory ||
      !activeGroup ||
      !currentUser?.uid ||
      isMyStory ||
      sendingStoryReply
    ) {
      return;
    }

    setStoryReply("");
    setSendingStoryReply(true);

    try {
      await sendDirectMessage({
        recipientId: activeGroup.userId,
        recipientName: activeGroup.username,
        recipientAvatar: activeGroup.profileImg,
        messageText: trimmed,

        storyContext: {
          storyId: activeStory.id,
          image: activeStory.image || "",
          caption: activeStory.caption || "",
        },
      });

      setActivePeerId(activeGroup.userId);
      closeViewer();
    } catch (err) {
      console.error("Story reply error:", err);
      setStoryReply(trimmed);
      alert("Could not send message from story.");
    } finally {
      setSendingStoryReply(false);
    }
  }

  const peerName =
    peerProfile?.username ||
    peerProfile?.name ||
    peerProfile?.email?.split("@")[0] ||
    "User";

  const peerAvatar =
    peerProfile?.profileImage ||
    peerProfile?.photoURL ||
    peerProfile?.image ||
    "/image/logo.png";

  const filteredConversations = conversations.filter((conv) => {
    const otherId = conv.participants?.find(
      (id) => id !== currentUser?.uid
    );

    const meta = conv.participantMeta?.[otherId] || {};
    const name = meta.username || "User";

    return name.toLowerCase().includes(searchText.toLowerCase());
  });

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#F6F7FB]">
        <Header />
        <div className="mx-auto max-w-5xl p-10 text-center text-sm text-slate-400">
          Loading your messages...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] pb-10">
      <Header />

      <main className="mx-auto max-w-7xl px-3 pb-8 pt-5 sm:px-6 lg:px-8">

        {/* PAGE INTRO */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Messages
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Stay connected and share your moments with others.
            </p>
          </div>

          <div className="flex h-10 items-center gap-2 rounded-full bg-white px-4 text-xs font-medium text-slate-500 shadow-sm ring-1 ring-slate-200/70">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Your conversations
          </div>
        </div>

        {/* STORIES SECTION */}
        <section className="mb-5 overflow-hidden rounded-3xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Stories
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                See what people are sharing today
              </p>
            </div>

            <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-600">
              Moments
            </span>
          </div>

          <div className="flex snap-x items-start gap-4 overflow-x-auto pb-2 scrollbar-none">

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleStoryUpload}
              className="hidden"
            />

            {/* ADD STORY */}
            <button
              type="button"
              disabled={uploadingStory}
              onClick={() => fileInputRef.current?.click()}
              className="group flex w-[68px] shrink-0 flex-col items-center gap-2 disabled:opacity-60"
            >
              <div className="relative rounded-full border-2 border-dashed border-indigo-300 p-1 transition group-hover:border-indigo-600 group-hover:scale-105">
                <img
                  src={currentUser.photoURL || "/image/logo.png"}
                  alt="Your profile"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-full object-cover"
                />

                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white">
                  <PlusIcon className="h-3.5 w-3.5" />
                </span>
              </div>

              <span className="w-full truncate text-center text-[11px] font-semibold text-slate-600">
                {uploadingStory ? "Posting..." : "Your story"}
              </span>
            </button>

            {/* OTHER STORIES */}
            {groupedStories.map((group, idx) => (
              <button
                key={group.userId}
                type="button"
                onClick={() => {
                  setActiveGroupIndex(idx);
                  setActiveItemIndex(0);
                  setShowViewersList(false);
                }}
                className="group flex w-[68px] shrink-0 flex-col items-center gap-2"
              >
                <div className="rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-indigo-600 p-[2.5px] transition group-hover:scale-105">
                  <div className="rounded-full bg-white p-[2px]">
                    <img
                      src={group.profileImg || "/image/logo.png"}
                      alt={group.username}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full object-cover"
                    />
                  </div>
                </div>

                <span className="w-full truncate text-center text-[11px] font-medium text-slate-600">
                  {group.userId === currentUser.uid
                    ? "Your story"
                    : group.username}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* MAIN MESSAGING LAYOUT */}
        <div className="grid min-h-[650px] grid-cols-1 overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm md:h-[75vh] md:grid-cols-[320px_minmax(0,1fr)]">

          {/* CONVERSATION SIDEBAR */}
          <aside
            className={`flex min-h-0 flex-col border-r border-slate-100 bg-white ${
              activePeerId ? "hidden md:flex" : "flex"
            }`}
          >
            {/* SIDEBAR HEADER */}
            <div className="border-b border-slate-100 p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Inbox
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Your private conversations
                  </p>
                </div>

                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <ChatBubbleLeftRightIcon className="h-5 w-5" />
                </div>
              </div>

              {/* SEARCH */}
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100 transition focus-within:ring-2 focus-within:ring-indigo-200">
                <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-slate-400" />

                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search conversations..."
                  className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* CONVERSATION LIST */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filteredConversations.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-5 py-12 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
                    <ChatBubbleLeftRightIcon className="h-7 w-7" />
                  </div>

                  <h3 className="text-sm font-bold text-slate-800">
                    {searchText
                      ? "No conversations found"
                      : "Your inbox is waiting"}
                  </h3>

                  <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-400">
                    {searchText
                      ? "Try searching with another username."
                      : "Start a conversation by visiting someone's profile or replying to their story."}
                  </p>
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const otherId = conv.participants?.find(
                    (id) => id !== currentUser.uid
                  );

                  const meta = conv.participantMeta?.[otherId] || {};
                  const isSelected = otherId === activePeerId;

                  const hasUnread =
                    Array.isArray(conv.unreadBy) &&
                    conv.unreadBy.includes(currentUser.uid);

                  const convTime = formatMessageTime(conv.updatedAt);

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setActivePeerId(otherId)}
                      className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${
                        isSelected
                          ? "bg-indigo-50 ring-1 ring-indigo-100"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={meta.profileImg || "/image/logo.png"}
                          alt={meta.username || "User"}
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 rounded-full border border-slate-100 object-cover"
                        />

                        {hasUnread && (
                          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-indigo-600" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-sm ${
                              hasUnread
                                ? "font-bold text-slate-900"
                                : "font-semibold text-slate-700"
                            }`}
                          >
                            {meta.username || "User"}
                          </p>

                          <span className="shrink-0 text-[10px] text-slate-400">
                            {convTime}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-xs ${
                              hasUnread
                                ? "font-semibold text-slate-700"
                                : "text-slate-400"
                            }`}
                          >
                            {conv.lastMessage || "Start a conversation"}
                          </p>

                          {hasUnread && (
                            <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[9px] font-bold text-white">
                              New
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* CURRENT USER FOOTER */}
            <div className="border-t border-slate-100 p-3">
              <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <img
                  src={currentUser.photoURL || "/image/logo.png"}
                  alt="Your profile"
                  className="h-9 w-9 rounded-full object-cover"
                />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-800">
                    {currentUser.displayName ||
                      currentUser.email?.split("@")[0] ||
                      "You"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Your Senako account
                  </p>
                </div>

                <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </div>
            </div>
          </aside>

          {/* ACTIVE CHAT */}
          <section
            className={`min-h-0 flex-col bg-[#FAFBFE] ${
              activePeerId ? "flex" : "hidden md:flex"
            }`}
          >
            {!activePeerId ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-[28px] bg-indigo-50 text-indigo-500">
                  <ChatBubbleLeftRightIcon className="h-11 w-11" />
                </div>

                <h2 className="text-xl font-bold text-slate-900">
                  Your messages
                </h2>

                <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
                  Every great connection starts with a conversation. Select
                  someone from your inbox and start sharing your thoughts.
                </p>

                <div className="mt-5 rounded-full bg-white px-4 py-2 text-xs font-medium text-indigo-600 shadow-sm ring-1 ring-slate-100">
                  Welcome to Senako Messages
                </div>
              </div>
            ) : (
              <>
                {/* CHAT HEADER */}
                <div className="flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      aria-label="Back to conversations"
                      onClick={() => setActivePeerId(null)}
                      className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 md:hidden"
                    >
                      <ArrowLeftIcon className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${activePeerId}`)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <img
                        src={peerAvatar}
                        alt={peerName}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 shrink-0 rounded-full border border-slate-100 object-cover"
                      />

                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 hover:text-indigo-600">
                          {peerName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          View profile
                        </p>
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => router.push(`/profile/${activePeerId}`)}
                    aria-label="View profile"
                    className="rounded-full p-2.5 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600"
                  >
                    <EllipsisHorizontalIcon className="h-6 w-6" />
                  </button>
                </div>

                {/* CHAT BODY */}
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-5 sm:px-6">
                  <div className="mb-6 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-300">
                      Conversation
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      This is the beginning of your conversation.
                    </p>
                  </div>

                  {messages.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                      <img
                        src={peerAvatar}
                        alt={peerName}
                        className="mb-4 h-16 w-16 rounded-full border-4 border-white object-cover shadow-sm"
                      />

                      <h3 className="text-base font-bold text-slate-800">
                        Say hello to {peerName}
                      </h3>

                      <p className="mt-1 text-xs text-slate-400">
                        Start a friendly conversation.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-auto space-y-4">
                      {messages.map((msg) => {
                        const isMine = msg.senderId === currentUser.uid;
                        const msgTime = formatMessageTime(msg.timestamp);

                        return (
                          <div
                            key={msg.id}
                            className={`flex items-end gap-2 ${
                              isMine ? "justify-end" : "justify-start"
                            }`}
                          >
                            {!isMine && (
                              <img
                                src={peerAvatar}
                                alt={peerName}
                                className="mb-5 h-7 w-7 shrink-0 rounded-full object-cover"
                              />
                            )}

                            <div className="max-w-[82%] sm:max-w-[70%]">
                              <div
                                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                                  isMine
                                    ? "rounded-br-md bg-indigo-600 text-white"
                                    : "rounded-bl-md border border-slate-100 bg-white text-slate-700"
                                }`}
                              >
                                {msg.storyContext && (
                                  <div
                                    className={`mb-3 flex items-center gap-2 rounded-xl p-2 ${
                                      isMine
                                        ? "bg-white/15"
                                        : "bg-indigo-50"
                                    }`}
                                  >
                                    {msg.storyContext.image && (
                                      <img
                                        src={msg.storyContext.image}
                                        alt="Replied story"
                                        className="h-12 w-10 shrink-0 rounded-lg object-cover"
                                      />
                                    )}

                                    <div className="min-w-0">
                                      <p
                                        className={`text-[10px] font-bold ${
                                          isMine
                                            ? "text-indigo-100"
                                            : "text-indigo-600"
                                        }`}
                                      >
                                        Replied to story
                                      </p>

                                      <p
                                        className={`line-clamp-2 text-xs ${
                                          isMine
                                            ? "text-white/80"
                                            : "text-slate-500"
                                        }`}
                                      >
                                        {msg.storyContext.caption ||
                                          "Shared a story"}
                                      </p>
                                    </div>
                                  </div>
                                )}

                                <p className="whitespace-pre-wrap break-words">
                                  {msg.text}
                                </p>
                              </div>

                              <div
                                className={`mt-1 flex items-center gap-1 px-1 text-[10px] text-slate-400 ${
                                  isMine
                                    ? "justify-end"
                                    : "justify-start"
                                }`}
                              >
                                <span>{msgTime}</span>

                                {isMine && (
                                  <CheckIcon className="h-3 w-3 text-indigo-400" />
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div ref={bottomRef} />
                </div>

                {/* MESSAGE COMPOSER */}
                <form
                  onSubmit={handleSendMessage}
                  className="border-t border-slate-100 bg-white p-3 sm:px-5 sm:py-4"
                >
                  <div className="flex items-center gap-2 rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-100 transition focus-within:ring-2 focus-within:ring-indigo-200">
                    <button
                      type="button"
                      disabled
                      title="Image sharing is not available yet"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-300"
                    >
                      <PhotoIcon className="h-5 w-5" />
                    </button>

                    <input
                      ref={messageInputRef}
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={`Write a message to ${peerName}...`}
                      className="min-h-[42px] min-w-0 flex-1 bg-transparent px-1 text-sm text-slate-700 outline-none placeholder:text-slate-400"
                    />

                    <button
                      type="button"
                      disabled
                      title="Emoji support coming soon"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-300"
                    >
                      <FaceSmileIcon className="h-5 w-5" />
                    </button>

                    <button
                      type="submit"
                      disabled={!text.trim() || sending}
                      aria-label="Send message"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <PaperAirplaneIcon className="h-5 w-5" />
                    </button>
                  </div>

                  <p className="mt-2 text-center text-[10px] text-slate-300">
                    Share your thoughts, moments, and experiences.
                  </p>
                </form>
              </>
            )}
          </section>
        </div>
      </main>

      {/* FULL SCREEN STORY VIEWER */}
      {activeStory && activeGroup && (
        <div
          onClick={closeViewer}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-3 backdrop-blur-sm sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-neutral-950 shadow-2xl"
          >
            {/* STORY PROGRESS */}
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

            {/* STORY HEADER */}
            <div className="absolute left-4 right-4 top-7 z-20 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const targetId = activeGroup.userId;
                  closeViewer();

                  router.push(
                    targetId === currentUser.uid
                      ? "/profile"
                      : `/profile/${targetId}`
                  );
                }}
                className="flex items-center gap-2.5 text-left"
              >
                <img
                  src={activeGroup.profileImg || "/image/logo.png"}
                  alt={activeGroup.username}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full border border-white/40 object-cover"
                />

                <span className="text-sm font-semibold text-white drop-shadow">
                  {isMyStory ? "Your story" : activeGroup.username}
                </span>
              </button>

              <button
                type="button"
                aria-label="Close story"
                onClick={closeViewer}
                className="rounded-full bg-black/50 p-1.5 text-white transition hover:bg-black/75"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            {/* STORY IMAGE */}
            <div className="relative flex-1 overflow-hidden">
              <img
                src={activeStory.image}
                alt={`Story by ${activeGroup.username}`}
                className="h-full w-full object-contain"
              />

              <div className="absolute inset-0 z-10 flex">
                <div
                  onClick={handlePrevStory}
                  className="h-full w-1/3 cursor-pointer"
                />

                <div
                  onClick={handleNextStory}
                  className="h-full w-2/3 cursor-pointer"
                />
              </div>
            </div>

            {/* STORY REPLY */}
            {!isMyStory ? (
              <form
                onSubmit={handleSendStoryReply}
                className="relative z-20 flex items-center gap-2 bg-black/80 px-3 py-3 backdrop-blur-md"
              >
                <input
                  type="text"
                  value={storyReply}
                  onChange={(e) => setStoryReply(e.target.value)}
                  placeholder={`Reply to ${activeGroup.username}...`}
                  className="min-h-[44px] flex-1 rounded-full border border-white/20 bg-white/10 px-4 text-sm text-white outline-none placeholder:text-white/60 focus:border-white/50"
                />

                <button
                  type="submit"
                  disabled={!storyReply.trim() || sendingStoryReply}
                  aria-label="Send story reply"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-indigo-950 transition hover:bg-indigo-100 active:scale-95 disabled:opacity-40"
                >
                  <PaperAirplaneIcon className="h-5 w-5" />
                </button>
              </form>
            ) : (
              <div className="relative z-20 flex items-center justify-between bg-black/80 px-4 py-3 backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setShowViewersList(true)}
                  className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/25"
                >
                  <EyeIcon className="h-4 w-4 text-indigo-300" />
                  <span>Seen by {viewers.length}</span>
                </button>
              </div>
            )}

            {/* STORY VIEWERS */}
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
                          src={viewer.profileImg || "/image/logo.png"}
                          alt={viewer.username}
                          className="h-10 w-10 rounded-full border border-slate-200 object-cover"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {viewer.username}
                          </p>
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
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F6F7FB]">
          <Header />
          <div className="mx-auto max-w-5xl p-6 text-center text-sm text-slate-400">
            Loading messages...
          </div>
        </div>
      }
    >
      <MessagesContent />
    </Suspense>
  );
}
