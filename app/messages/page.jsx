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
  PaperClipIcon,
  FaceSmileIcon,
  DocumentIcon,
} from "@heroicons/react/24/outline";

import { auth, db } from "@/firebase";
import Header from "@/components/Header";
import OnlineIndicator, {
  AvatarWithStatus,
} from "@/components/OnlineIndicator";

/* -------------------------------------------------------------------------- */
/*  EMOJI PICKER (core emoji-mart, no React wrapper, works with React 19)     */
/* -------------------------------------------------------------------------- */

function EmojiPicker({ onEmojiSelect, theme }) {
  const containerRef = useRef(null);
  const callbackRef = useRef(onEmojiSelect);

  // Always call the latest handler without rebuilding the picker
  useEffect(() => {
    callbackRef.current = onEmojiSelect;
  }, [onEmojiSelect]);

  useEffect(() => {
    let picker = null;
    let cancelled = false;

    async function load() {
      const [{ Picker }, { default: data }] = await Promise.all([
        import("emoji-mart"),
        import("@emoji-mart/data"),
      ]);

      if (cancelled || !containerRef.current) return;

      picker = new Picker({
        data,
        set: "native",
        theme,
        onEmojiSelect: (emoji) => callbackRef.current?.(emoji),
        previewPosition: "none",
        skinTonePosition: "search",
        navPosition: "bottom",
        perLine: 8,
        maxFrequentRows: 2,
        emojiButtonSize: 38,
        emojiSize: 26,
        autoFocus: true,
      });

      containerRef.current.appendChild(picker);
    }

    load();

    return () => {
      cancelled = true;
      if (picker && picker.parentNode) {
        picker.parentNode.removeChild(picker);
      }
    };
  }, [theme]);

  return (
    <div
      ref={containerRef}
      className="flex min-h-[360px] min-w-[320px] items-center justify-center bg-white text-xs text-slate-400 dark:bg-slate-800"
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  APPLE / TELEGRAM STYLE EMOJI                                              */
/* -------------------------------------------------------------------------- */

const EMOJI_CDN =
  "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.0.1/img/apple/64";

// Matches flags, keycaps, and emoji (with skin tones and ZWJ sequences)
const EMOJI_SPLIT_RE =
  /(\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)*(?:\u200D\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F)*)*)/u;

function AppleEmoji({ char }) {
  const [stage, setStage] = useState(0);

  const codes = Array.from(char).map((c) =>
    c.codePointAt(0).toString(16).padStart(4, "0")
  );
  const names = Array.from(
    new Set([codes.join("-"), codes.filter((c) => c !== "fe0f").join("-")])
  );

  // If the image is missing, fall back to the phone's own emoji
  if (stage >= names.length) return <span>{char}</span>;

  return (
    <img
      src={`${EMOJI_CDN}/${names[stage]}.png`}
      alt={char}
      draggable={false}
      loading="lazy"
      onError={() => setStage((s) => s + 1)}
      className="inline-block h-[1.3em] w-[1.3em] select-none align-[-0.32em]"
    />
  );
}

function EmojiText({ text }) {
  if (!text) return null;

  return text
    .split(EMOJI_SPLIT_RE)
    .map((part, i) =>
      i % 2 === 1 ? <AppleEmoji key={i} char={part} /> : part
    );
}

// Returns the emoji count if the message is ONLY emojis (max 3), otherwise 0
function getEmojiOnlyCount(text) {
  if (!text) return 0;

  const parts = text.split(EMOJI_SPLIT_RE);
  let count = 0;

  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) count++;
    else if (parts[i].trim() !== "") return 0;
  }

  return count >= 1 && count <= 3 ? count : 0;
}

/* -------------------------------------------------------------------------- */
/*  HELPERS                                                                   */
/* -------------------------------------------------------------------------- */

function getConversationId(uidA, uidB) {
  return [uidA, uidB].sort().join("_");
}

function toDate(timestamp) {
  if (!timestamp) return null;

  const date =
    typeof timestamp?.toDate === "function"
      ? timestamp.toDate()
      : timestamp instanceof Date
      ? timestamp
      : new Date(timestamp);

  return Number.isNaN(date.getTime()) ? null : date;
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatClock(timestamp) {
  const date = toDate(timestamp);
  if (!date) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatListTime(timestamp) {
  const date = toDate(timestamp);
  if (!date) return "";

  if (isSameDay(date, new Date())) return formatClock(date);

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatDayLabel(timestamp) {
  const date = toDate(timestamp);
  if (!date) return "Today";

  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);

  if (isSameDay(date, now)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/* -------------------------------------------------------------------------- */
/*  PAGE                                                                      */
/* -------------------------------------------------------------------------- */

function MessagesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPeerId = searchParams.get("userId");

  const fileInputRef = useRef(null);
  const attachmentInputRef = useRef(null);
  const bottomRef = useRef(null);
  const messageInputRef = useRef(null);
  const emojiBoxRef = useRef(null);
  const emojiButtonRef = useRef(null);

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

  const [attachment, setAttachment] = useState(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const [groupedStories, setGroupedStories] = useState([]);
  const [uploadingStory, setUploadingStory] = useState(false);

  const [activeGroupIndex, setActiveGroupIndex] = useState(null);
  const [activeItemIndex, setActiveItemIndex] = useState(0);

  const [storyReply, setStoryReply] = useState("");
  const [sendingStoryReply, setSendingStoryReply] = useState(false);

  const [viewers, setViewers] = useState([]);
  const [showViewersList, setShowViewersList] = useState(false);

  useEffect(() => {
    if (initialPeerId) setActivePeerId(initialPeerId);
  }, [initialPeerId]);

  useEffect(() => {
    setShowEmojiPicker(false);
    setAttachment(null);
  }, [activePeerId]);

  // Close emoji picker when clicking outside (ignores the toggle button)
  useEffect(() => {
    if (!showEmojiPicker) return;

    function handleOutside(e) {
      const insidePicker = emojiBoxRef.current?.contains(e.target);
      const onButton = emojiButtonRef.current?.contains(e.target);

      if (!insidePicker && !onButton) setShowEmojiPicker(false);
    }

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showEmojiPicker]);

  // AUTHENTICATION
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      setAuthLoading(false);

      if (!user) router.push("/auth/signin");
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
  }, [messages.length, activePeerId]);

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
    if (!activeStory || showViewersList || storyReply.trim().length > 0) return;

    const timer = setTimeout(() => {
      handleNextStory();
    }, 5000);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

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

  // TEXTAREA AUTO-GROW
  useEffect(() => {
    const el = messageInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  // EMOJI SELECTION (picker stays open, like Telegram)
  function handleSelectEmoji(emoji) {
    const input = messageInputRef.current;

    if (!input) {
      setText((prev) => prev + emoji);
      return;
    }

    const start = input.selectionStart ?? text.length;
    const end = input.selectionEnd ?? text.length;
    const nextText = text.slice(0, start) + emoji + text.slice(end);

    setText(nextText);

    requestAnimationFrame(() => {
      const cursorPos = start + emoji.length;
      input.setSelectionRange(cursorPos, cursorPos);
    });
  }

  function toggleEmojiPicker() {
    setIsDark(document.documentElement.classList.contains("dark"));
    setShowEmojiPicker((prev) => !prev);
  }

  // ATTACHMENT SELECTION
  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 700 * 1024) {
      alert("Please select a file smaller than 700 KB.");
      e.target.value = "";
      return;
    }

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        setAttachment({
          name: file.name,
          size: file.size,
          type: file.type || "image/*",
          isImage: true,
          dataUrl: reader.result,
        });
      };
      reader.readAsDataURL(file);
    } else {
      setAttachment({
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        isImage: false,
        dataUrl: null,
      });
    }

    e.target.value = "";
  }

  // SEND DIRECT MESSAGE
  async function sendDirectMessage({
    recipientId,
    recipientName,
    recipientAvatar,
    messageText,
    storyContext = null,
    attachmentData = null,
  }) {
    const trimmed = messageText?.trim() || "";
    const hasContent = Boolean(trimmed) || Boolean(attachmentData);

    if (
      !hasContent ||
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

    const previewText =
      trimmed ||
      (attachmentData?.isImage
        ? "Sent an image"
        : `Sent a file: ${attachmentData?.name || "File"}`);

    // Keep the two participants in a consistent order.
    const participants = [currentUser.uid, recipientId].sort();

    try {
      // Create the conversation or update its metadata.
      await setDoc(
        convRef,
        {
          participants,
          participantMeta: {
            [currentUser.uid]: { username: myName, profileImg: myAvatar },
            [recipientId]: {
              username: recipientName || "User",
              profileImg: recipientAvatar || "/image/logo.png",
            },
          },
          lastMessage: previewText,
          lastSenderId: currentUser.uid,
          unreadBy: [recipientId],
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Create the message in the conversation's messages subcollection.
      await addDoc(collection(db, "conversations", convId, "messages"), {
        senderId: currentUser.uid,
        text: trimmed,
        ...(storyContext ? { storyContext } : {}),
        ...(attachmentData ? { attachment: attachmentData } : {}),
        timestamp: serverTimestamp(),
      });

      console.log("Message sent successfully.");
    } catch (error) {
      console.error("Conversation/message error:", {
        code: error.code,
        message: error.message,
        conversationId: convId,
        senderId: currentUser.uid,
        recipientId,
      });
      throw error;
    }
  }

  async function handleSendMessage(e) {
    e?.preventDefault();

    const trimmed = text.trim();

    if (
      (!trimmed && !attachment) ||
      !currentUser?.uid ||
      !activePeerId ||
      sending
    ) {
      return;
    }

    const pendingAttachment = attachment;
    setText("");
    setAttachment(null);
    setSending(true);

    const name =
      peerProfile?.username ||
      peerProfile?.name ||
      peerProfile?.email?.split("@")[0] ||
      "User";

    const avatar =
      peerProfile?.profileImage ||
      peerProfile?.photoURL ||
      peerProfile?.image ||
      "/image/logo.png";

    try {
      await sendDirectMessage({
        recipientId: activePeerId,
        recipientName: name,
        recipientAvatar: avatar,
        messageText: trimmed,
        attachmentData: pendingAttachment,
      });
    } catch (err) {
      console.error("Send message error:", err);
      setText(trimmed);
      setAttachment(pendingAttachment);
    } finally {
      setSending(false);
      messageInputRef.current?.focus();
    }
  }

  // Enter = send, Shift+Enter = new line
  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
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
    const otherId = conv.participants?.find((id) => id !== currentUser?.uid);
    const meta = conv.participantMeta?.[otherId] || {};
    const name = meta.username || "User";
    return name.toLowerCase().includes(searchText.toLowerCase());
  });

  if (authLoading || !currentUser) {
    return (
      <div className="min-h-screen bg-[#F6F7FB] dark:bg-slate-950">
        <Header />
        <div className="mx-auto max-w-5xl p-10 text-center text-sm text-slate-400 dark:text-slate-500">
          Loading your messages...
        </div>
      </div>
    );
  }

  const canSend = !sending && (text.trim() || attachment);

  return (
    <div className="min-h-screen bg-[#F6F7FB] pb-6 dark:bg-slate-950">
      <Header />

      <main className="mx-auto max-w-7xl px-3 pt-4 sm:px-6 lg:px-8">
        {/* STORIES */}
        <section
          className={`mb-4 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${
            activePeerId ? "hidden md:block" : ""
          }`}
        >
          <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Stories
          </h2>

          <div className="flex snap-x items-start gap-4 overflow-x-auto pb-1 scrollbar-none">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleStoryUpload}
              className="hidden"
            />

            <button
              type="button"
              disabled={uploadingStory}
              onClick={() => fileInputRef.current?.click()}
              className="group flex w-[68px] shrink-0 flex-col items-center gap-2 disabled:opacity-60"
            >
              <div className="relative rounded-full border-2 border-dashed border-indigo-300 p-1 transition group-hover:scale-105 group-hover:border-indigo-600 dark:border-indigo-500/60">
                <img
                  src={currentUser.photoURL || "/image/logo.png"}
                  alt="Your profile"
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-full object-cover"
                />
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white dark:border-slate-900">
                  <PlusIcon className="h-3.5 w-3.5" />
                </span>
              </div>
              <span className="w-full truncate text-center text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {uploadingStory ? "Posting..." : "Your story"}
              </span>
            </button>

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
                  <div className="rounded-full bg-white p-[2px] dark:bg-slate-900">
                    <AvatarWithStatus
                      userId={group.userId}
                      src={group.profileImg}
                      alt={group.username}
                      sizeClass="h-14 w-14"
                      dotSize="sm"
                    />
                  </div>
                </div>
                <span className="w-full truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {group.userId === currentUser.uid
                    ? "Your story"
                    : group.username}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* MESSAGING LAYOUT */}
        <div className="grid h-[calc(100dvh-150px)] min-h-[520px] grid-cols-1 overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 md:h-[76vh] md:grid-cols-[340px_minmax(0,1fr)]">
          {/* SIDEBAR */}
          <aside
            className={`min-h-0 flex-col border-r border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900 ${
              activePeerId ? "hidden md:flex" : "flex"
            }`}
          >
            <div className="p-4 pb-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Messages
                </h2>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                  <ChatBubbleLeftRightIcon className="h-5 w-5" />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2.5 transition focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:ring-indigo-500/40">
                <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search"
                  className="w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {filteredConversations.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-5 py-12 text-center">
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-400">
                    <ChatBubbleLeftRightIcon className="h-7 w-7" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {searchText
                      ? "No conversations found"
                      : "Your inbox is waiting"}
                  </h3>
                  <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-400 dark:text-slate-500">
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
                  const sentByMe = conv.lastSenderId === currentUser.uid;

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setActivePeerId(otherId)}
                      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                        isSelected
                          ? "bg-indigo-600 text-white"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <AvatarWithStatus
                        userId={otherId}
                        src={meta.profileImg}
                        alt={meta.username || "User"}
                        sizeClass="h-12 w-12"
                        dotSize="md"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-sm ${
                              isSelected
                                ? "font-bold text-white"
                                : hasUnread
                                ? "font-bold text-slate-900 dark:text-white"
                                : "font-semibold text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {meta.username || "User"}
                          </p>
                          <span
                            className={`shrink-0 text-[11px] ${
                              isSelected
                                ? "text-white/80"
                                : hasUnread
                                ? "font-semibold text-indigo-600 dark:text-indigo-400"
                                : "text-slate-400 dark:text-slate-500"
                            }`}
                          >
                            {formatListTime(conv.updatedAt)}
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-[13px] ${
                              isSelected
                                ? "text-white/85"
                                : hasUnread
                                ? "font-medium text-slate-700 dark:text-slate-200"
                                : "text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {sentByMe && <span>You: </span>}
                            <EmojiText
                              text={conv.lastMessage || "Start a conversation"}
                            />
                          </p>

                          {hasUnread && !isSelected && (
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600" />
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* CHAT */}
          <section
            className={`min-h-0 flex-col bg-[#EEF1F8] dark:bg-slate-950 ${
              activePeerId ? "flex" : "hidden md:flex"
            }`}
          >
            {!activePeerId ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-[28px] bg-white text-indigo-500 shadow-sm dark:bg-slate-900 dark:text-indigo-400">
                  <ChatBubbleLeftRightIcon className="h-11 w-11" />
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Select a chat to start messaging
                </h2>
                <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500 dark:text-slate-400">
                  Pick someone from your inbox, or reply to a story to start a
                  new conversation.
                </p>
              </div>
            ) : (
              <>
                {/* CHAT HEADER */}
                <div className="flex items-center justify-between border-b border-slate-100 bg-white/90 px-3 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      aria-label="Back to conversations"
                      onClick={() => setActivePeerId(null)}
                      className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 md:hidden"
                    >
                      <ArrowLeftIcon className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${activePeerId}`)}
                      className="flex min-w-0 items-center gap-3 text-left"
                    >
                      <AvatarWithStatus
                        userId={activePeerId}
                        src={peerAvatar}
                        alt={peerName}
                        sizeClass="h-10 w-10"
                        dotSize="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {peerName}
                        </p>
                        <OnlineIndicator
                          userId={activePeerId}
                          variant="text"
                        />
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => router.push(`/profile/${activePeerId}`)}
                    aria-label="View profile"
                    className="rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                  >
                    <EllipsisHorizontalIcon className="h-6 w-6" />
                  </button>
                </div>

                {/* MESSAGES */}
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4 sm:px-6">
                  {messages.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center text-center">
                      <AvatarWithStatus
                        userId={activePeerId}
                        src={peerAvatar}
                        alt={peerName}
                        sizeClass="mb-3 h-16 w-16"
                        dotSize="lg"
                        imgClassName="border-4 border-white shadow-sm dark:border-slate-800"
                      />
                      <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                        Say hello to {peerName}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Send the first message to start the conversation.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-auto">
                      {messages.map((msg, index) => {
                        const prev = messages[index - 1];
                        const next = messages[index + 1];

                        const isMine = msg.senderId === currentUser.uid;

                        const msgDate = toDate(msg.timestamp);
                        const prevDate = toDate(prev?.timestamp);
                        const nextDate = toDate(next?.timestamp);

                        const showDay =
                          !prev ||
                          (msgDate &&
                            prevDate &&
                            !isSameDay(msgDate, prevDate));

                        const sameAsPrev =
                          prev &&
                          prev.senderId === msg.senderId &&
                          !showDay &&
                          msgDate &&
                          prevDate &&
                          msgDate - prevDate < 5 * 60 * 1000;

                        const sameAsNext =
                          next &&
                          next.senderId === msg.senderId &&
                          msgDate &&
                          nextDate &&
                          isSameDay(msgDate, nextDate) &&
                          nextDate - msgDate < 5 * 60 * 1000;

                        const isLastInGroup = !sameAsNext;

                        const emojiOnly =
                          !msg.attachment && !msg.storyContext
                            ? getEmojiOnlyCount(msg.text)
                            : 0;

                        return (
                          <React.Fragment key={msg.id}>
                            {showDay && (
                              <div className="my-4 flex justify-center">
                                <span className="rounded-full bg-black/10 px-3 py-1 text-[11px] font-semibold text-slate-600 backdrop-blur dark:bg-white/10 dark:text-slate-300">
                                  {formatDayLabel(msg.timestamp)}
                                </span>
                              </div>
                            )}

                            <div
                              className={`flex items-end gap-2 ${
                                sameAsPrev ? "mt-0.5" : "mt-3"
                              } ${isMine ? "justify-end" : "justify-start"}`}
                            >
                              {!isMine && (
                                <div className="h-7 w-7 shrink-0">
                                  {isLastInGroup && (
                                    <AvatarWithStatus
                                      userId={activePeerId}
                                      src={peerAvatar}
                                      alt={peerName}
                                      sizeClass="h-7 w-7"
                                      dotSize="sm"
                                    />
                                  )}
                                </div>
                              )}

                              <div
                                className={`flex max-w-[82%] flex-col sm:max-w-[68%] ${
                                  isMine ? "items-end" : "items-start"
                                }`}
                              >
                                {emojiOnly ? (
                                  <div className="flex flex-col items-end">
                                    <p
                                      className={`leading-none ${
                                        emojiOnly === 1
                                          ? "text-[64px]"
                                          : emojiOnly === 2
                                          ? "text-[52px]"
                                          : "text-[42px]"
                                      }`}
                                    >
                                      <EmojiText text={msg.text} />
                                    </p>
                                    <span className="mt-1 text-[10px] text-slate-400">
                                      {formatClock(msg.timestamp) ||
                                        "Sending..."}
                                    </span>
                                  </div>
                                ) : (
                                  <div
                                    className={`px-3.5 py-2 text-[15px] leading-snug shadow-sm ${
                                      isMine
                                        ? "rounded-2xl rounded-br-md bg-indigo-600 text-white"
                                        : "rounded-2xl rounded-bl-md bg-white text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                                    }`}
                                  >
                                    {msg.storyContext && (
                                      <div
                                        className={`mb-2 flex items-center gap-2 rounded-xl border-l-4 p-2 ${
                                          isMine
                                            ? "border-white/70 bg-white/15"
                                            : "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/70"
                                        }`}
                                      >
                                        {msg.storyContext.image && (
                                          <img
                                            src={msg.storyContext.image}
                                            alt="Story reply"
                                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                                          />
                                        )}
                                        <p
                                          className={`line-clamp-2 text-xs ${
                                            isMine
                                              ? "text-white/90"
                                              : "text-slate-600 dark:text-slate-300"
                                          }`}
                                        >
                                          <EmojiText
                                            text={
                                              msg.storyContext.caption ||
                                              "Replied to story"
                                            }
                                          />
                                        </p>
                                      </div>
                                    )}

                                    {msg.attachment &&
                                      (msg.attachment.isImage &&
                                      msg.attachment.dataUrl ? (
                                        <img
                                          src={msg.attachment.dataUrl}
                                          alt={
                                            msg.attachment.name || "Attachment"
                                          }
                                          className="mb-1.5 max-h-64 rounded-xl object-cover"
                                        />
                                      ) : (
                                        <div
                                          className={`mb-1.5 flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
                                            isMine
                                              ? "bg-white/15 text-white"
                                              : "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                                          }`}
                                        >
                                          <DocumentIcon className="h-4 w-4 shrink-0" />
                                          <span className="truncate font-medium">
                                            {msg.attachment.name ||
                                              "Attached file"}
                                          </span>
                                        </div>
                                      ))}

                                    <div className="flex flex-wrap items-end justify-end gap-x-2">
                                      {msg.text && (
                                        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                                          <EmojiText text={msg.text} />
                                        </p>
                                      )}
                                      <span
                                        className={`ml-auto translate-y-0.5 text-[10px] ${
                                          isMine
                                            ? "text-white/70"
                                            : "text-slate-400 dark:text-slate-500"
                                        }`}
                                      >
                                        {formatClock(msg.timestamp) ||
                                          "Sending..."}
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      })}
                      <div ref={bottomRef} />
                    </div>
                  )}
                </div>

                {/* COMPOSER */}
                <div className="relative border-t border-slate-100 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-4">
                  {showEmojiPicker && (
                    <div
                      ref={emojiBoxRef}
                      className="absolute bottom-full left-3 z-30 mb-2 overflow-hidden rounded-2xl shadow-2xl ring-1 ring-black/5 sm:left-4"
                    >
                      <EmojiPicker
                        theme={isDark ? "dark" : "light"}
                        onEmojiSelect={(e) => handleSelectEmoji(e.native)}
                      />
                    </div>
                  )}

                  {attachment && (
                    <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex min-w-0 items-center gap-2">
                        {attachment.isImage && attachment.dataUrl ? (
                          <img
                            src={attachment.dataUrl}
                            alt={attachment.name}
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <DocumentIcon className="h-5 w-5 shrink-0 text-indigo-500" />
                        )}
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {attachment.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove attachment"
                        onClick={() => setAttachment(null)}
                        className="rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleSendMessage}
                    className="flex items-end gap-1.5"
                  >
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept="image/*,.pdf,.doc,.docx,.txt,.zip"
                      onChange={handleFileChange}
                      className="hidden"
                    />

                    <div className="flex min-w-0 flex-1 items-end gap-1 rounded-3xl bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      <button
                        ref={emojiButtonRef}
                        type="button"
                        aria-label="Insert emoji"
                        onClick={toggleEmojiPicker}
                        className={`mb-0.5 rounded-full p-2 transition hover:text-indigo-600 dark:hover:text-indigo-400 ${
                          showEmojiPicker
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <FaceSmileIcon className="h-6 w-6" />
                      </button>

                      <textarea
                        ref={messageInputRef}
                        rows={1}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Message"
                        className="max-h-[140px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />

                      <button
                        type="button"
                        aria-label="Attach file"
                        onClick={() => attachmentInputRef.current?.click()}
                        className="mb-0.5 rounded-full p-2 text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                      >
                        <PaperClipIcon className="h-6 w-6" />
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={!canSend}
                      aria-label="Send message"
                      className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white shadow-md transition hover:bg-indigo-500 active:scale-95 disabled:opacity-40"
                    >
                      <PaperAirplaneIcon className="h-5 w-5" />
                    </button>
                  </form>
                </div>
              </>
            )}
          </section>
        </div>

        {/* STORY VIEWER */}
        {activeStory && activeGroup && (
          <div
            onClick={closeViewer}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-slate-900 text-white shadow-2xl"
            >
              <div className="flex gap-1.5 p-3">
                {activeGroup.items.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/25"
                  >
                    <div
                      className={`h-full bg-white transition-all ${
                        idx <= activeItemIndex ? "w-full" : "w-0"
                      }`}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between px-4 py-2">
                <div className="flex items-center gap-2.5">
                  <AvatarWithStatus
                    userId={activeGroup.userId}
                    src={activeGroup.profileImg}
                    alt={activeGroup.username}
                    sizeClass="h-9 w-9"
                    dotSize="sm"
                  />
                  <span className="text-sm font-bold">
                    {isMyStory ? "Your story" : activeGroup.username}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {isMyStory && (
                    <button
                      type="button"
                      onClick={() => setShowViewersList((prev) => !prev)}
                      className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20"
                    >
                      <EyeIcon className="h-4 w-4" />
                      <span>{viewers.length}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label="Close story viewer"
                    className="rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
                {showViewersList && isMyStory ? (
                  <div className="h-full w-full overflow-y-auto bg-slate-900 p-4">
                    <h3 className="mb-3 text-sm font-bold">
                      Viewers ({viewers.length})
                    </h3>
                    {viewers.length === 0 ? (
                      <p className="text-xs text-slate-400">No views yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {viewers.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center gap-2.5 rounded-xl bg-slate-800 p-2.5"
                          >
                            <AvatarWithStatus
                              userId={v.userId || v.id}
                              src={v.profileImg}
                              alt={v.username || "Viewer"}
                              sizeClass="h-8 w-8"
                              dotSize="sm"
                            />
                            <span className="text-xs font-medium">
                              {v.username || "Viewer"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-label="Previous story"
                      onClick={handlePrevStory}
                      className="absolute inset-y-0 left-0 z-10 w-1/3"
                    />
                    <button
                      type="button"
                      aria-label="Next story"
                      onClick={handleNextStory}
                      className="absolute inset-y-0 right-0 z-10 w-1/3"
                    />

                    {activeStory.image && (
                      <img
                        src={activeStory.image}
                        alt={activeStory.caption || "Story"}
                        className="max-h-full max-w-full object-contain"
                      />
                    )}

                    {activeStory.caption && (
                      <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-2xl bg-black/60 px-3.5 py-2 text-center text-xs text-white backdrop-blur-xs">
                        <EmojiText text={activeStory.caption} />
                      </div>
                    )}
                  </>
                )}
              </div>

              {!isMyStory && (
                <form
                  onSubmit={handleSendStoryReply}
                  className="flex items-center gap-2 border-t border-white/10 bg-slate-900 p-3"
                >
                  <input
                    type="text"
                    value={storyReply}
                    onChange={(e) => setStoryReply(e.target.value)}
                    placeholder={`Reply to ${activeGroup.username}...`}
                    className="flex-1 rounded-full bg-white/10 px-4 py-2 text-xs text-white outline-none placeholder:text-white/50 focus:ring-2 focus:ring-indigo-400"
                  />
                  <button
                    type="submit"
                    disabled={sendingStoryReply || !storyReply.trim()}
                    aria-label="Send story reply"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <PaperAirplaneIcon className="h-4 w-4" />
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F6F7FB] p-10 text-center text-sm text-slate-400 dark:bg-slate-950 dark:text-slate-500">
          Loading messages...
        </div>
      }
    >
      <MessagesContent />
    </Suspense>
  );
}