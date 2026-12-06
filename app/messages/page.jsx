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

  const timeStr = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (isSameDay) return timeStr;

  const dateStr = date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });

  return `${dateStr}, ${timeStr}`;
}

function MessagesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPeerId = searchParams.get("userId");

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [conversations, setConversations] = useState([]);
  const [activePeerId, setActivePeerId] = useState(initialPeerId || null);
  const [peerProfile, setPeerProfile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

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

  useEffect(() => {
    if (!currentUser?.uid || !activePeerId) return;

    const convId = getConversationId(currentUser.uid, activePeerId);
    const convRef = doc(db, "conversations", convId);

    updateDoc(convRef, {
      unreadBy: arrayRemove(currentUser.uid),
    }).catch(() => {});
  }, [currentUser?.uid, activePeerId, conversations]);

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
    } else {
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
    }
  }, [authReady, activeStory?.id, activeStory?.userId, currentUser]);

  useEffect(() => {
    if (!activeStory || showViewersList || storyReply.trim().length > 0) return;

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
        headers: { Authorization: `Bearer ${idToken}` },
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
      currentUser.displayName || currentUser.email?.split("@")[0] || "User";
    const myAvatar = currentUser.photoURL || "/image/logo.png";

    await setDoc(
      convRef,
      {
        participants: [currentUser.uid, recipientId],
        participantMeta: {
          [currentUser.uid]: { username: myName, profileImg: myAvatar },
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

    await addDoc(collection(db, "conversations", convId, "messages"), {
      senderId: currentUser.uid,
      text: messageText,
      ...(storyContext ? { storyContext } : {}),
      timestamp: serverTimestamp(),
    });
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !currentUser?.uid || !activePeerId || sending) return;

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

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#F3F4FA]">
        <Header />
        <div className="mx-auto max-w-5xl p-6 text-center text-sm text-slate-400">
          Loading messages...
        </div>
      </div>
    );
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

  return (
    <div className="min-h-screen bg-[#F3F4FA] pb-10">
      <Header />

      <main className="mx-auto max-w-5xl px-3 pt-4 sm:px-6">
        {/* STORIES STRIP */}
        <section className="mb-4 rounded-3xl bg-white px-4 py-3 shadow-sm ring-1 ring-indigo-950/5">
          <div className="flex snap-x items-center gap-4 overflow-x-auto pb-1 scrollbar-none">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleStoryUpload}
              className="hidden"
            />

            <div className="flex shrink-0 flex-col items-center">
              <button
                type="button"
                disabled={uploadingStory}
                onClick={() => fileInputRef.current?.click()}
                className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-indigo-400 p-0.5 transition hover:scale-105 disabled:opacity-60"
              >
                <img
                  src={currentUser.photoURL || "/image/logo.png"}
                  alt="Add story"
                  referrerPolicy="no-referrer"
                  className="h-full w-full rounded-full object-cover"
                />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white ring-2 ring-white">
                  <PlusIcon className="h-3.5 w-3.5" />
                </span>
              </button>
              <span className="mt-1 w-16 truncate text-center text-[11px] font-medium text-slate-700">
                {uploadingStory ? "Posting..." : "Add story"}
              </span>
            </div>

            {groupedStories.map((group, idx) => (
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
                <div className="rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-indigo-600 p-[2px] transition group-hover:scale-105">
                  <div className="rounded-full bg-white p-[2px]">
                    <img
                      src={group.profileImg || "/image/logo.png"}
                      alt={group.username}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-full object-cover"
                    />
                  </div>
                </div>
                <span className="mt-1 w-16 truncate text-center text-[11px] text-slate-700">
                  {group.userId === currentUser.uid ? "Your story" : group.username}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* INBOX + ACTIVE CHAT */}
        <div className="grid h-[74vh] min-h-[480px] grid-cols-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-indigo-950/5 md:grid-cols-3">
          {/* CONVERSATIONS SIDEBAR */}
          <aside
            className={`flex flex-col border-r border-slate-100 ${
              activePeerId ? "hidden md:flex" : "flex"
            }`}
          >
            <div className="border-b border-slate-100 px-4 py-3.5">
              <h1 className="text-base font-bold text-indigo-950">Messages</h1>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {conversations.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-slate-400">
                  No conversations yet. Tap a story to reply or open a profile and
                  tap <span className="font-semibold text-slate-600">Message</span>.
                </div>
              ) : (
                conversations.map((conv) => {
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
                      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                        isSelected ? "bg-indigo-50/80" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={meta.profileImg || "/image/logo.png"}
                          alt={meta.username || "User"}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 rounded-full border border-slate-200 object-cover"
                        />
                        {hasUnread && (
                          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-indigo-950">
                            {meta.username || "User"}
                          </p>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {convTime && (
                              <span className="text-[10px] text-slate-400">
                                {convTime}
                              </span>
                            )}
                            {hasUnread && (
                              <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                New
                              </span>
                            )}
                          </div>
                        </div>
                        <p
                          className={`truncate text-xs ${
                            hasUnread
                              ? "font-semibold text-slate-800"
                              : "text-slate-500"
                          }`}
                        >
                          {conv.lastMessage || "Start a conversation"}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* ACTIVE CHAT PANEL */}
          <section
            className={`flex flex-col md:col-span-2 ${
              activePeerId ? "flex" : "hidden md:flex"
            }`}
          >
            {!activePeerId ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-slate-400">
                <ChatBubbleLeftRightIcon className="h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-600">
                  Your messages
                </p>
                <p className="text-xs">
                  Select a conversation, reply to a story above, or visit a profile.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                  <button
                    type="button"
                    aria-label="Back to conversations"
                    onClick={() => setActivePeerId(null)}
                    className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100 md:hidden"
                  >
                    <ArrowLeftIcon className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => router.push(`/profile/${activePeerId}`)}
                    className="flex items-center gap-3 text-left"
                  >
                    <img
                      src={peerAvatar}
                      alt={peerName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full border border-indigo-100 object-cover"
                    />
                    <div>
                      <p className="text-sm font-bold text-indigo-950 hover:underline">
                        {peerName}
                      </p>
                      <p className="text-[11px] text-slate-400">View profile</p>
                    </div>
                  </button>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#F9FAFD] p-4">
                  {messages.length === 0 ? (
                    <p className="pt-10 text-center text-xs text-slate-400">
                      Say hello to {peerName}!
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.senderId === currentUser.uid;
                      const msgTime = formatMessageTime(msg.timestamp);

                      return (
                        <div
                          key={msg.id}
                          className={`flex ${
                            isMine ? "justify-end" : "justify-start"
                          }`}
                        >
                          <div className="max-w-[78%]">
                            <div
                              className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-xs ${
                                isMine
                                  ? "bg-indigo-950 text-white"
                                  : "bg-white text-slate-800 ring-1 ring-slate-200/70"
                              }`}
                            >
                              {msg.storyContext && (
                                <div
                                  className={`mb-2 flex items-center gap-2 rounded-xl p-2 text-xs ${
                                    isMine
                                      ? "bg-white/10 text-indigo-100"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {msg.storyContext.image && (
                                    <img
                                      src={msg.storyContext.image}
                                      alt="Replied story"
                                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                                    />
                                  )}
                                  <span className="line-clamp-2 font-medium">
                                    Replied to story
                                    {msg.storyContext.caption
                                      ? `: "${msg.storyContext.caption}"`
                                      : ""}
                                  </span>
                                </div>
                              )}
                              <div>{msg.text}</div>
                            </div>
                            {msgTime && (
                              <p
                                className={`mt-1 px-1 text-[10px] text-slate-400 ${
                                  isMine ? "text-right" : "text-left"
                                }`}
                              >
                                {msgTime}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={handleSendMessage}
                  className="flex items-center gap-2 border-t border-slate-100 bg-white p-3"
                >
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={`Message ${peerName}...`}
                    className="min-h-[42px] flex-1 rounded-full bg-[#F3F4FA] px-4 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-200"
                  />
                  <button
                    type="submit"
                    disabled={!text.trim() || sending}
                    aria-label="Send message"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-950 text-white transition hover:bg-indigo-900 active:scale-95 disabled:opacity-40"
                  >
                    <PaperAirplaneIcon className="h-5 w-5" />
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      </main>

      {/* FULL-SCREEN STORY VIEWER WITH DIRECT MESSAGE INPUT */}
      {activeStory && activeGroup && (
        <div
          onClick={closeViewer}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-neutral-950 shadow-2xl"
          >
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

            {!isMyStory ? (
              <form
                onSubmit={handleSendStoryReply}
                className="relative z-20 flex items-center gap-2 bg-black/80 px-3 py-3 backdrop-blur-md"
              >
                <input
                  type="text"
                  value={storyReply}
                  onChange={(e) => setStoryReply(e.target.value)}
                  placeholder={`Send message to ${activeGroup.username}...`}
                  className="min-h-[42px] flex-1 rounded-full border border-white/20 bg-white/10 px-4 text-sm text-white outline-none placeholder:text-white/60 focus:border-white/40"
                />
                <button
                  type="submit"
                  disabled={!storyReply.trim() || sendingStoryReply}
                  aria-label="Send story reply"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-neutral-950 transition hover:bg-indigo-100 active:scale-95 disabled:opacity-40"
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
                      <li key={viewer.id} className="flex items-center gap-3">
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
        <div className="min-h-screen bg-[#F3F4FA]">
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