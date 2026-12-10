"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  arrayRemove,
  collection,
  deleteDoc,
  deleteField,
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
  EllipsisVerticalIcon,
  PaperClipIcon,
  FaceSmileIcon,
  DocumentIcon,
  PencilSquareIcon,
  TrashIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  ArrowUturnLeftIcon,
  MapPinIcon,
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

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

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

// Group a { uid: emoji } map into [{ emoji, count, mine }]
function groupReactions(reactions, myUid) {
  if (!reactions) return [];
  const map = new Map();

  Object.entries(reactions).forEach(([uid, emoji]) => {
    if (!emoji) return;
    const entry = map.get(emoji) || { emoji, count: 0, mine: false };
    entry.count += 1;
    if (uid === myUid) entry.mine = true;
    map.set(emoji, entry);
  });

  return Array.from(map.values());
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
  const longPressTimer = useRef(null);
  const highlightTimer = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [conversations, setConversations] = useState([]);
  const [activePeerId, setActivePeerId] = useState(initialPeerId || null);
  const [peerProfile, setPeerProfile] = useState(null);
  const [messages, setMessages] = useState([]);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editText, setEditText] = useState("");
  const [messageActionBusy, setMessageActionBusy] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [pinnedMessage, setPinnedMessage] = useState(null);

  // Telegram-style context menu: { msg, x, y }
  const [menu, setMenu] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const [toast, setToast] = useState("");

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
    setEditingMessageId(null);
    setEditText("");
    setMenu(null);
    setDeleteTarget(null);
    setReplyingTo(null);
    setMessageSearch("");
    setShowMessageSearch(false);
    setPinnedMessage(null);
  }, [activePeerId]);

  // Auto-hide small toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  // Close context menu with Escape / scroll / resize
  useEffect(() => {
    if (!menu) return;

    const close = () => setMenu(null);
    const onKey = (e) => e.key === "Escape" && close();

    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);

    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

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

  // LOAD PINNED MESSAGE METADATA
  useEffect(() => {
    if (!currentUser?.uid || !activePeerId) {
      setPinnedMessage(null);
      return;
    }
    const convId = getConversationId(currentUser.uid, activePeerId);
    return onSnapshot(
      doc(db, "conversations", convId),
      (snap) => {
        setPinnedMessage(
          snap.exists() ? snap.data().pinnedMessage || null : null
        );
      },
      (err) => console.error("Pinned message listener error:", err)
    );
  }, [currentUser?.uid, activePeerId]);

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
    replyTo = null,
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

    await setDoc(
      convRef,
      {
        participants: [currentUser.uid, recipientId].sort(),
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

    await addDoc(collection(db, "conversations", convId, "messages"), {
      senderId: currentUser.uid,
      text: trimmed,
      ...(storyContext ? { storyContext } : {}),
      ...(attachmentData ? { attachment: attachmentData } : {}),
      ...(replyTo ? { replyTo } : {}),
      timestamp: serverTimestamp(),
    });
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
        replyTo: replyingTo
          ? {
              id: replyingTo.id,
              text:
                replyingTo.text ||
                (replyingTo.attachment?.isImage ? "Photo" : "Attachment"),
              senderId: replyingTo.senderId,
            }
          : null,
      });
      setReplyingTo(null);
    } catch (err) {
      console.error("Send message error:", err);
      setText(trimmed);
      setAttachment(pendingAttachment);
    } finally {
      setSending(false);
      messageInputRef.current?.focus();
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  MESSAGE MENU (Telegram style)                                           */
  /* ------------------------------------------------------------------------ */

  function openMenuAt(msg, x, y) {
    setShowEmojiPicker(false);
    setMenu({ msg, x, y });
  }

  function handleContextMenu(e, msg) {
    if (editingMessageId === msg.id) return;
    e.preventDefault();
    openMenuAt(msg, e.clientX, e.clientY);
  }

  function handleDotsClick(e, msg) {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    openMenuAt(msg, rect.left, rect.bottom + 6);
  }

  function handleTouchStart(e, msg) {
    if (editingMessageId === msg.id) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    const { clientX, clientY } = touch;

    clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      if (navigator.vibrate) navigator.vibrate(12);
      openMenuAt(msg, clientX, clientY);
    }, 450);
  }

  function cancelLongPress() {
    clearTimeout(longPressTimer.current);
  }

  // REPLY TO A MESSAGE
  function handleReplyToMessage(message) {
    setReplyingTo(message);
    setMenu(null);
    messageInputRef.current?.focus();
  }

  function scrollToMessage(id) {
    const el = document.getElementById(`message-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(id);
    clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 1600);
  }

  // PIN / UNPIN A MESSAGE FOR THIS CONVERSATION
  async function handleTogglePin(message) {
    if (!currentUser?.uid || !activePeerId) return;
    const convId = getConversationId(currentUser.uid, activePeerId);
    const convRef = doc(db, "conversations", convId);
    setMenu(null);

    try {
      setMessageActionBusy(true);
      if (pinnedMessage?.id === message.id) {
        await updateDoc(convRef, { pinnedMessage: null });
        setToast("Message unpinned");
      } else {
        await updateDoc(convRef, {
          pinnedMessage: {
            id: message.id,
            text:
              message.text ||
              (message.attachment?.isImage ? "Photo" : "Attachment"),
            senderId: message.senderId,
          },
        });
        setToast("Message pinned");
      }
    } catch (err) {
      console.error("Pin message error:", err);
      alert(
        err.message || "Could not pin this message. Check your Firestore rules."
      );
    } finally {
      setMessageActionBusy(false);
    }
  }

  // REACT TO A MESSAGE (tap same emoji again to remove)
  async function handleReact(message, emoji) {
    if (!currentUser?.uid || !activePeerId) return;

    const convId = getConversationId(currentUser.uid, activePeerId);
    const messageRef = doc(db, "conversations", convId, "messages", message.id);
    const already = message.reactions?.[currentUser.uid] === emoji;

    setMenu(null);

    try {
      await updateDoc(messageRef, {
        [`reactions.${currentUser.uid}`]: already ? deleteField() : emoji,
      });
    } catch (err) {
      console.error("Reaction error:", err);
      alert(
        err.message ||
          "Could not add reaction. Check your Firestore rules for messages."
      );
    }
  }

  // EDIT A MESSAGE (only the original sender can edit)
  async function handleSaveMessageEdit(message) {
    const trimmed = editText.trim();

    if (!trimmed || !currentUser?.uid || message.senderId !== currentUser.uid) {
      return;
    }

    if (trimmed === (message.text || "").trim()) {
      setEditingMessageId(null);
      setEditText("");
      return;
    }

    const convId = getConversationId(currentUser.uid, activePeerId);
    const messageRef = doc(db, "conversations", convId, "messages", message.id);

    try {
      setMessageActionBusy(true);
      await updateDoc(messageRef, {
        text: trimmed,
        edited: true,
        editedAt: serverTimestamp(),
      });

      const latestMessage = messages[messages.length - 1];
      if (latestMessage?.id === message.id) {
        await updateDoc(doc(db, "conversations", convId), {
          lastMessage: trimmed,
          updatedAt: serverTimestamp(),
        });
      }

      setEditingMessageId(null);
      setEditText("");
    } catch (err) {
      console.error("Edit message error:", err);
      alert(err.message || "Could not edit this message.");
    } finally {
      setMessageActionBusy(false);
    }
  }

  // DELETE A MESSAGE (only the original sender can delete)
  async function confirmDeleteMessage() {
    const message = deleteTarget;
    if (!message || !currentUser?.uid || message.senderId !== currentUser.uid) {
      setDeleteTarget(null);
      return;
    }

    const convId = getConversationId(currentUser.uid, activePeerId);
    const messageRef = doc(db, "conversations", convId, "messages", message.id);
    const remainingMessages = messages.filter((item) => item.id !== message.id);
    const wasLatestMessage = messages[messages.length - 1]?.id === message.id;

    try {
      setMessageActionBusy(true);
      await deleteDoc(messageRef);

      if (wasLatestMessage) {
        const previousMessage = remainingMessages[remainingMessages.length - 1];
        let preview = "Start a conversation";

        if (previousMessage) {
          preview =
            previousMessage.text ||
            (previousMessage.attachment?.isImage
              ? "Sent an image"
              : previousMessage.attachment
              ? `Sent a file: ${previousMessage.attachment.name || "File"}`
              : "Start a conversation");
        }

        await updateDoc(doc(db, "conversations", convId), {
          lastMessage: preview,
          lastSenderId: previousMessage?.senderId || null,
          updatedAt: serverTimestamp(),
        });
      }

      if (pinnedMessage?.id === message.id) {
        await updateDoc(doc(db, "conversations", convId), {
          pinnedMessage: null,
        }).catch(() => {});
      }

      if (editingMessageId === message.id) {
        setEditingMessageId(null);
        setEditText("");
      }
      if (replyingTo?.id === message.id) setReplyingTo(null);

      setDeleteTarget(null);
      setToast("Message deleted");
    } catch (err) {
      console.error("Delete message error:", err);
      alert(err.message || "Could not delete this message.");
    } finally {
      setMessageActionBusy(false);
    }
  }

  async function handleCopyMessage(message) {
    if (!message.text) return;
    setMenu(null);

    try {
      await navigator.clipboard.writeText(message.text);
      setToast("Text copied");
    } catch (err) {
      console.error("Copy message error:", err);
      alert(
        "Could not copy the message. Check your browser clipboard permission."
      );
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
      <div className="min-h-screen bg-[#F4F6FB] dark:bg-slate-950">
        <Header />
        <div className="mx-auto max-w-5xl p-10 text-center text-sm text-slate-400 dark:text-slate-500">
          Loading your messages...
        </div>
      </div>
    );
  }

  const canSend = !sending && (text.trim() || attachment);

  // Menu position (clamped inside the viewport)
  const MENU_W = 236;
  const MENU_H = 372;
  const menuLeft =
    menu && typeof window !== "undefined"
      ? Math.max(8, Math.min(menu.x, window.innerWidth - MENU_W - 8))
      : 0;
  const menuTop =
    menu && typeof window !== "undefined"
      ? Math.max(8, Math.min(menu.y, window.innerHeight - MENU_H - 8))
      : 0;
  const menuMsg = menu?.msg || null;
  const menuIsMine = menuMsg?.senderId === currentUser.uid;

  const menuItemClass =
    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-medium text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50 dark:text-slate-200 dark:hover:bg-white/10";

  return (
    <div className="min-h-screen bg-[#F4F6FB] pb-6 dark:bg-slate-950">
      <Header />

      <main className="mx-auto max-w-7xl px-3 pt-4 sm:px-6 lg:px-8">
        {/* STORIES */}
        <section
          className={`mb-4 rounded-[28px] border border-slate-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/5 dark:bg-slate-900 ${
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
        <div className="grid h-[calc(100dvh-150px)] min-h-[520px] grid-cols-1 overflow-hidden rounded-[28px] border border-slate-200/70 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-white/5 dark:bg-slate-900 md:h-[78vh] md:grid-cols-[360px_minmax(0,1fr)]">
          {/* SIDEBAR */}
          <aside
            className={`min-h-0 flex-col border-r border-slate-100 bg-white dark:border-white/5 dark:bg-slate-900 ${
              activePeerId ? "hidden md:flex" : "flex"
            }`}
          >
            <div className="p-4 pb-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Messages
                </h2>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                  <ChatBubbleLeftRightIcon className="h-5 w-5" />
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2.5 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:bg-slate-800 dark:focus-within:ring-indigo-500/40">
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
                  <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 dark:bg-indigo-500/15 dark:text-indigo-400">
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
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                          : "hover:bg-slate-50 dark:hover:bg-white/5"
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
                            {sentByMe && (
                              <span
                                className={
                                  isSelected
                                    ? "text-white"
                                    : "text-indigo-600 dark:text-indigo-400"
                                }
                              >
                                You:{" "}
                              </span>
                            )}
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
            className={`relative min-h-0 flex-col bg-[#E6EBF5] dark:bg-slate-950 ${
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
                <div className="z-10 flex items-center justify-between border-b border-slate-200/70 bg-white/85 px-3 py-2.5 backdrop-blur-xl dark:border-white/5 dark:bg-slate-900/85 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      aria-label="Back to conversations"
                      onClick={() => setActivePeerId(null)}
                      className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10 md:hidden"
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
                        <OnlineIndicator userId={activePeerId} variant="text" />
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Search in conversation"
                      onClick={() => {
                        setShowMessageSearch((v) => !v);
                        if (showMessageSearch) setMessageSearch("");
                      }}
                      className={`rounded-full p-2 transition hover:bg-slate-100 dark:hover:bg-white/10 ${
                        showMessageSearch
                          ? "text-indigo-600 dark:text-indigo-400"
                          : "text-slate-400"
                      }`}
                    >
                      <MagnifyingGlassIcon className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push(`/profile/${activePeerId}`)}
                      aria-label="View profile"
                      className="rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-white/10 dark:hover:text-indigo-400"
                    >
                      <EllipsisVerticalIcon className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* CHAT SEARCH */}
                {showMessageSearch && (
                  <div className="z-10 flex items-center gap-2 border-b border-slate-200/70 bg-white/90 px-4 py-2 backdrop-blur dark:border-white/5 dark:bg-slate-900/90">
                    <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-slate-400" />
                    <input
                      autoFocus
                      value={messageSearch}
                      onChange={(e) => setMessageSearch(e.target.value)}
                      placeholder="Search in this conversation..."
                      className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400 dark:text-slate-200"
                    />
                    {messageSearch && (
                      <button
                        type="button"
                        onClick={() => setMessageSearch("")}
                        className="text-xs font-semibold text-indigo-600 dark:text-indigo-400"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {/* PINNED MESSAGE */}
                {pinnedMessage && (
                  <div className="z-10 flex items-center gap-3 border-b border-slate-200/70 bg-white/90 px-4 py-2 backdrop-blur dark:border-white/5 dark:bg-slate-900/90">
                    <button
                      type="button"
                      onClick={() => scrollToMessage(pinnedMessage.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="h-8 w-[3px] shrink-0 rounded-full bg-indigo-500" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          <MapPinIcon className="h-3 w-3" />
                          Pinned message
                        </span>
                        <span className="block truncate text-xs text-slate-600 dark:text-slate-300">
                          <EmojiText text={pinnedMessage.text} />
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Unpin message"
                      onClick={() =>
                        updateDoc(
                          doc(
                            db,
                            "conversations",
                            getConversationId(currentUser.uid, activePeerId)
                          ),
                          { pinnedMessage: null }
                        ).catch(() => {})
                      }
                      className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* MESSAGES */}
                <div
                  className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4 sm:px-6"
                  style={{
                    backgroundImage:
                      "radial-gradient(rgba(99,102,241,0.10) 1.4px, transparent 1.4px)",
                    backgroundSize: "24px 24px",
                  }}
                >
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
                      {messages
                        .filter(
                          (item) =>
                            !messageSearch.trim() ||
                            (item.text || "")
                              .toLowerCase()
                              .includes(messageSearch.trim().toLowerCase())
                        )
                        .map((msg, index, visibleMessages) => {
                          const prev = visibleMessages[index - 1];
                          const next = visibleMessages[index + 1];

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

                          const reactionGroups = groupReactions(
                            msg.reactions,
                            currentUser.uid
                          );
                          const isMenuOpen = menu?.msg?.id === msg.id;

                          return (
                            <React.Fragment key={msg.id}>
                              {showDay && (
                                <div className="sticky top-1 z-[5] my-4 flex justify-center">
                                  <span className="rounded-full bg-slate-900/35 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md dark:bg-white/15">
                                    {formatDayLabel(msg.timestamp)}
                                  </span>
                                </div>
                              )}

                              <div
                                id={`message-${msg.id}`}
                                className={`group flex items-end gap-2 rounded-2xl transition-colors duration-500 ${
                                  sameAsPrev ? "mt-0.5" : "mt-3"
                                } ${isMine ? "justify-end" : "justify-start"} ${
                                  highlightId === msg.id || isMenuOpen
                                    ? "bg-indigo-500/15"
                                    : ""
                                }`}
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

                                {/* Three-dot button (left of my bubbles) */}
                                {isMine && editingMessageId !== msg.id && (
                                  <button
                                    type="button"
                                    aria-label="Message actions"
                                    onClick={(e) => handleDotsClick(e, msg)}
                                    className="mb-1 shrink-0 rounded-full p-1.5 text-slate-400 opacity-100 transition hover:bg-black/5 hover:text-slate-700 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-slate-200"
                                  >
                                    <EllipsisHorizontalIcon className="h-5 w-5" />
                                  </button>
                                )}

                                <div
                                  className={`flex max-w-[82%] flex-col sm:max-w-[68%] ${
                                    isMine ? "items-end" : "items-start"
                                  }`}
                                >
                                  {editingMessageId === msg.id ? (
                                    <div className="w-full min-w-[260px] rounded-2xl border border-indigo-200 bg-white p-3 shadow-lg dark:border-indigo-500/30 dark:bg-slate-800">
                                      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                        <PencilSquareIcon className="h-3.5 w-3.5" />
                                        Edit message
                                      </p>
                                      <textarea
                                        autoFocus
                                        rows={3}
                                        value={editText}
                                        onChange={(e) =>
                                          setEditText(e.target.value)
                                        }
                                        className="w-full resize-y rounded-xl bg-slate-50 p-2.5 text-sm text-slate-800 outline-none ring-1 ring-slate-200 focus:ring-2 focus:ring-indigo-400 dark:bg-slate-900 dark:text-white dark:ring-slate-700"
                                        onKeyDown={(e) => {
                                          if (e.key === "Escape") {
                                            setEditingMessageId(null);
                                            setEditText("");
                                          }
                                          if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSaveMessageEdit(msg);
                                          }
                                        }}
                                      />
                                      <div className="mt-2 flex justify-end gap-2">
                                        <button
                                          type="button"
                                          disabled={messageActionBusy}
                                          onClick={() => {
                                            setEditingMessageId(null);
                                            setEditText("");
                                          }}
                                          className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          disabled={
                                            messageActionBusy || !editText.trim()
                                          }
                                          onClick={() =>
                                            handleSaveMessageEdit(msg)
                                          }
                                          className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                                        >
                                          <CheckIcon className="h-3.5 w-3.5" />
                                          {messageActionBusy
                                            ? "Saving..."
                                            : "Save"}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      onContextMenu={(e) =>
                                        handleContextMenu(e, msg)
                                      }
                                      onTouchStart={(e) =>
                                        handleTouchStart(e, msg)
                                      }
                                      onTouchEnd={cancelLongPress}
                                      onTouchMove={cancelLongPress}
                                      onTouchCancel={cancelLongPress}
                                      className="select-text [-webkit-touch-callout:none]"
                                    >
                                      {emojiOnly ? (
                                        <div
                                          className={`flex flex-col ${
                                            isMine ? "items-end" : "items-start"
                                          }`}
                                        >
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
                                          <span className="mt-1 flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                                            {msg.edited && <span>Edited</span>}
                                            {formatClock(msg.timestamp) ||
                                              "Sending..."}
                                          </span>
                                        </div>
                                      ) : (
                                        <div
                                          className={`px-3.5 py-2 text-[15px] leading-snug shadow-[0_1px_1px_rgba(15,23,42,0.12)] ${
                                            isMine
                                              ? "rounded-[20px] rounded-br-[6px] bg-gradient-to-br from-indigo-500 to-indigo-600 text-white"
                                              : "rounded-[20px] rounded-bl-[6px] bg-white text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                                          }`}
                                        >
                                          {msg.replyTo && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                scrollToMessage(msg.replyTo.id)
                                              }
                                              className={`mb-1.5 block w-full rounded-lg border-l-[3px] px-2.5 py-1 text-left text-xs ${
                                                isMine
                                                  ? "border-white/80 bg-white/15 text-white/90"
                                                  : "border-indigo-500 bg-indigo-50 text-slate-600 dark:bg-indigo-500/10 dark:text-slate-300"
                                              }`}
                                            >
                                              <span
                                                className={`block font-bold ${
                                                  isMine
                                                    ? "text-white"
                                                    : "text-indigo-600 dark:text-indigo-400"
                                                }`}
                                              >
                                                {msg.replyTo.senderId ===
                                                currentUser.uid
                                                  ? "You"
                                                  : peerName}
                                              </span>
                                              <span className="line-clamp-2">
                                                <EmojiText
                                                  text={msg.replyTo.text}
                                                />
                                              </span>
                                            </button>
                                          )}

                                          {msg.storyContext && (
                                            <div
                                              className={`mb-2 flex items-center gap-2 rounded-xl border-l-4 p-2 ${
                                                isMine
                                                  ? "border-white/70 bg-white/15"
                                                  : "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10"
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
                                                  msg.attachment.name ||
                                                  "Attachment"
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
                                              className={`ml-auto flex translate-y-0.5 items-center gap-1 text-[10px] ${
                                                isMine
                                                  ? "text-white/70"
                                                  : "text-slate-400 dark:text-slate-500"
                                              }`}
                                            >
                                              {pinnedMessage?.id === msg.id && (
                                                <MapPinIcon className="h-3 w-3" />
                                              )}
                                              {msg.edited && (
                                                <span className="italic">
                                                  Edited
                                                </span>
                                              )}
                                              {formatClock(msg.timestamp) ||
                                                "Sending..."}
                                            </span>
                                          </div>
                                        </div>
                                      )}

                                      {/* Reactions */}
                                      {reactionGroups.length > 0 && (
                                        <div
                                          className={`mt-1 flex flex-wrap gap-1 ${
                                            isMine
                                              ? "justify-end"
                                              : "justify-start"
                                          }`}
                                        >
                                          {reactionGroups.map((r) => (
                                            <button
                                              key={r.emoji}
                                              type="button"
                                              onClick={() =>
                                                handleReact(msg, r.emoji)
                                              }
                                              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold shadow-sm transition active:scale-95 ${
                                                r.mine
                                                  ? "bg-indigo-600 text-white"
                                                  : "bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                              }`}
                                            >
                                              <EmojiText text={r.emoji} />
                                              {r.count > 1 && (
                                                <span>{r.count}</span>
                                              )}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Three-dot button (right of their bubbles) */}
                                {!isMine && editingMessageId !== msg.id && (
                                  <button
                                    type="button"
                                    aria-label="Message actions"
                                    onClick={(e) => handleDotsClick(e, msg)}
                                    className="mb-1 shrink-0 rounded-full p-1.5 text-slate-400 opacity-100 transition hover:bg-black/5 hover:text-slate-700 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-slate-200"
                                  >
                                    <EllipsisHorizontalIcon className="h-5 w-5" />
                                  </button>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })}
                      <div ref={bottomRef} />
                    </div>
                  )}
                </div>

                {/* COMPOSER */}
                <div className="relative border-t border-slate-200/70 bg-white/90 px-3 py-3 backdrop-blur-xl dark:border-white/5 dark:bg-slate-900/90 sm:px-4">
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

                  {replyingTo && (
                    <div className="mb-2 flex items-center gap-3 rounded-2xl bg-indigo-50 px-3 py-2 dark:bg-indigo-500/10">
                      <ArrowUturnLeftIcon className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <span className="h-8 w-[3px] shrink-0 rounded-full bg-indigo-500" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                          Reply to{" "}
                          {replyingTo.senderId === currentUser.uid
                            ? "yourself"
                            : peerName}
                        </p>
                        <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                          <EmojiText
                            text={
                              replyingTo.text ||
                              (replyingTo.attachment?.isImage
                                ? "Photo"
                                : "Attachment")
                            }
                          />
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        aria-label="Cancel reply"
                        className="rounded-full p-1.5 text-slate-500 hover:bg-white dark:hover:bg-slate-800"
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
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
                    className="flex items-end gap-2"
                  >
                    <input
                      ref={attachmentInputRef}
                      type="file"
                      accept="image/*,.pdf,.doc,.docx,.txt,.zip"
                      onChange={handleFileChange}
                      className="hidden"
                    />

                    <div className="flex min-w-0 flex-1 items-end gap-1 rounded-[26px] bg-slate-100 px-2 py-1 transition focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:ring-indigo-500/40">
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
                      className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:shadow-none"
                    >
                      <PaperAirplaneIcon className="h-5 w-5" />
                    </button>
                  </form>
                </div>
              </>
            )}

            {/* TOAST */}
            {toast && (
              <div className="pointer-events-none absolute bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur dark:bg-white/90 dark:text-slate-900">
                {toast}
              </div>
            )}
          </section>
        </div>

        {/* TELEGRAM-STYLE MESSAGE MENU */}
        {menu && menuMsg && (
          <div
            className="fixed inset-0 z-[60]"
            onClick={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ left: menuLeft, top: menuTop, width: MENU_W }}
              className="absolute origin-top-left animate-[menuIn_140ms_ease-out] space-y-1.5"
            >
              {/* Quick reactions */}
              <div className="flex items-center justify-between rounded-full bg-white/95 px-2 py-1.5 shadow-xl ring-1 ring-black/5 backdrop-blur-xl dark:bg-slate-800/95 dark:ring-white/10">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleReact(menuMsg, emoji)}
                    className={`rounded-full p-1 text-[22px] transition hover:scale-125 active:scale-95 ${
                      menuMsg.reactions?.[currentUser.uid] === emoji
                        ? "bg-indigo-100 dark:bg-indigo-500/30"
                        : ""
                    }`}
                  >
                    <EmojiText text={emoji} />
                  </button>
                ))}
              </div>

              {/* Actions */}
              <div className="rounded-2xl bg-white/95 p-1.5 shadow-xl ring-1 ring-black/5 backdrop-blur-xl dark:bg-slate-800/95 dark:ring-white/10">
                <button
                  type="button"
                  onClick={() => handleReplyToMessage(menuMsg)}
                  className={menuItemClass}
                >
                  <ArrowUturnLeftIcon className="h-5 w-5 text-slate-400" />
                  Reply
                </button>

                {menuMsg.text?.trim() && (
                  <button
                    type="button"
                    onClick={() => handleCopyMessage(menuMsg)}
                    className={menuItemClass}
                  >
                    <ClipboardDocumentIcon className="h-5 w-5 text-slate-400" />
                    Copy text
                  </button>
                )}

                <button
                  type="button"
                  disabled={messageActionBusy}
                  onClick={() => handleTogglePin(menuMsg)}
                  className={menuItemClass}
                >
                  <MapPinIcon className="h-5 w-5 text-slate-400" />
                  {pinnedMessage?.id === menuMsg.id ? "Unpin" : "Pin"}
                </button>

                {menuIsMine && menuMsg.text?.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMessageId(menuMsg.id);
                      setEditText(menuMsg.text || "");
                      setMenu(null);
                    }}
                    className={menuItemClass}
                  >
                    <PencilSquareIcon className="h-5 w-5 text-slate-400" />
                    Edit
                  </button>
                )}

                {menuIsMine && (
                  <>
                    <div className="mx-2 my-1 h-px bg-slate-100 dark:bg-white/10" />
                    <button
                      type="button"
                      disabled={messageActionBusy}
                      onClick={() => {
                        setDeleteTarget(menuMsg);
                        setMenu(null);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98] disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-500/10"
                    >
                      <TrashIcon className="h-5 w-5" />
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DELETE CONFIRM MODAL */}
        {deleteTarget && (
          <div
            onClick={() => !messageActionBusy && setDeleteTarget(null)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900"
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400">
                <TrashIcon className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Delete message?
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                This message will be deleted for everyone in this chat. This
                can&apos;t be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={messageActionBusy}
                  onClick={() => setDeleteTarget(null)}
                  className="rounded-full px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={messageActionBusy}
                  onClick={confirmDeleteMessage}
                  className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-red-600/25 hover:bg-red-500 disabled:opacity-60"
                >
                  {messageActionBusy ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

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
                      <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-2xl bg-black/60 px-3.5 py-2 text-center text-xs text-white backdrop-blur-sm">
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

      {/* Menu pop-in animation */}
      <style jsx global>{`
        @keyframes menuIn {
          from {
            opacity: 0;
            transform: scale(0.92);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          * {
            animation-duration: 0.01ms !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F6FB] p-10 text-center text-sm text-slate-400 dark:bg-slate-950 dark:text-slate-500">
          Loading messages...
        </div>
      }
    >
      <MessagesContent />
    </Suspense>
  );
}