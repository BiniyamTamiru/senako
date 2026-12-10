"use client";

import React, { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";

import {
  EllipsisHorizontalIcon,
  HeartIcon,
  HandRaisedIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  BookmarkIcon,
  FaceSmileIcon,
  LinkIcon,
  CheckIcon,
  XMarkIcon,
  PaperClipIcon,
  DocumentIcon,
  PaperAirplaneIcon,
  PencilSquareIcon,
  TrashIcon,
  MapPinIcon,
} from "@heroicons/react/24/outline";

import {
  HeartIcon as HeartSolid,
  HandRaisedIcon as HandSolid,
  BookmarkIcon as BookmarkSolid,
} from "@heroicons/react/24/solid";

import { onAuthStateChanged } from "firebase/auth";

import {
  addDoc,
  collection,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
} from "firebase/firestore";

import { auth, db } from "@/firebase";

import {
  notifyOnComment,
  notifyOnReaction,
} from "@/lib/notifications";

import Moment from "react-moment";
import UpdatePost from "./updatePost";
import { AvatarWithStatus } from "@/components/OnlineIndicator";

// --------------------------------------------------
// EMOJI HELPERS
// --------------------------------------------------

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
        emojiButtonSize: 36,
        emojiSize: 24,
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

  return <div ref={containerRef} className="min-h-[300px]" />;
}

// --------------------------------------------------
// SMALL UI PIECES
// --------------------------------------------------

function ActionButton({
  icon,
  label,
  active,
  activeClass,
  onClick,
  disabled,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold transition active:scale-95 disabled:opacity-60 ${
        active
          ? activeClass
          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      }`}
    >
      <span className="h-5 w-5 shrink-0">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function AttachmentView({ attachment, compact = false }) {
  if (!attachment) return null;

  if (attachment.isImage && attachment.dataUrl) {
    return (
      <img
        src={attachment.dataUrl}
        alt={attachment.name || "Attachment"}
        className={`mt-1.5 rounded-xl object-cover ${
          compact ? "max-h-40" : "max-h-64"
        }`}
      />
    );
  }

  return (
    <div className="mt-1.5 flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-600">
      <DocumentIcon className="h-4 w-4 shrink-0 text-indigo-500" />
      <span className="truncate font-medium">
        {attachment.name || "Attached file"}
      </span>
    </div>
  );
}

// --------------------------------------------------
// MAIN POST COMPONENT
// --------------------------------------------------

export default function Post({
  id,
  userId,
  image,
  username,
  caption,
  profileImg,
  relates = 0,
  supports = 0,
  category = "",
  feeling = "",
  location = "",
  audience = "public",
  postType = "text",
  timestamp = null,
}) {
  const router = useRouter();
  const commentRef = useRef(null);
  const commentFileRef = useRef(null);
  const menuRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authorProfile, setAuthorProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);

  const [relateCount, setRelateCount] = useState(relates);
  const [supportCount, setSupportCount] = useState(supports);

  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);
  const [showAllComments, setShowAllComments] = useState(false);

  const [attachment, setAttachment] = useState(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);

  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [lightbox, setLightbox] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isTargeted, setIsTargeted] = useState(false);

  const [selectedReaction, setSelectedReaction] = useState(null);
  const [reactionUsers, setReactionUsers] = useState([]);
  const [loadingReactionUsers, setLoadingReactionUsers] =
    useState(false);

  const [loading, setLoading] = useState({
    relates: false,
    supports: false,
    saves: false,
  });

  // --------------------------------------------------
  // AUTHENTICATION AND CURRENT USER PROFILE
  // --------------------------------------------------

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(
      auth,
      async (user) => {
        setCurrentUser(user);
        setAuthLoading(false);

        if (!user) {
          setUserProfile(null);
          return;
        }

        try {
          const snap = await getDoc(doc(db, "users", user.uid));
          setUserProfile(snap.exists() ? snap.data() : null);
        } catch (error) {
          console.error("Failed to load user profile:", error);
        }
      }
    );

    return () => unsubscribeAuth();
  }, []);

  // --------------------------------------------------
  // LIVE POST AUTHOR PROFILE
  // --------------------------------------------------

  useEffect(() => {
    if (!userId) {
      setAuthorProfile(null);
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, "users", userId),
      (snap) => {
        setAuthorProfile(snap.exists() ? snap.data() : null);
      },
      (error) => {
        console.error("Author profile error:", error);
      }
    );

    return () => unsubscribe();
  }, [userId]);

  // --------------------------------------------------
  // USER INFORMATION
  // --------------------------------------------------

  const uid = currentUser?.uid || null;

  const isOwner = Boolean(uid && userId && uid === userId);

  const liveAuthorName =
    authorProfile?.username?.trim() ||
    authorProfile?.displayName?.trim() ||
    authorProfile?.name?.trim() ||
    username?.trim() ||
    (isOwner
      ? userProfile?.username?.trim() ||
        currentUser?.displayName?.trim() ||
        currentUser?.email?.split("@")[0]
      : "") ||
    "Anonymous";

  const liveAuthorAvatar =
    authorProfile?.profileImage ||
    authorProfile?.photoURL ||
    authorProfile?.image ||
    profileImg ||
    "/image/logo.png";

  const actorUsername =
    userProfile?.username?.trim() ||
    userProfile?.displayName?.trim() ||
    userProfile?.name?.trim() ||
    currentUser?.displayName?.trim() ||
    currentUser?.email?.split("@")[0] ||
    "User";

  const actorImage =
    userProfile?.profileImage ||
    userProfile?.photoURL ||
    userProfile?.image ||
    currentUser?.photoURL ||
    "/image/logo.png";

  // --------------------------------------------------
  // OPEN USER PROFILE
  // --------------------------------------------------

  function openUserProfile(targetId) {
    if (!targetId) return;

    if (uid && targetId === uid) {
      router.push("/profile");
    } else {
      router.push(`/profile/${targetId}`);
    }
  }

  // --------------------------------------------------
  // CLOSE MENU WHEN CLICKING OUTSIDE
  // --------------------------------------------------

  useEffect(() => {
    if (!menuOpen) return;

    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutside);
    return () =>
      document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  // --------------------------------------------------
  // CLOSE LIGHTBOX WITH ESCAPE
  // --------------------------------------------------

  useEffect(() => {
    if (!lightbox) return;

    function handleKey(e) {
      if (e.key === "Escape") setLightbox(false);
    }

    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [lightbox]);

  // --------------------------------------------------
  // SCROLL TO TARGETED POST
  // --------------------------------------------------

  useEffect(() => {
    if (!id || typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);

    if (params.get("post") === id) {
      setIsTargeted(true);

      const element = document.getElementById(`post-${id}`);

      element?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });

      const timer = setTimeout(() => setIsTargeted(false), 2500);

      return () => clearTimeout(timer);
    }
  }, [id]);

  // --------------------------------------------------
  // LIVE COMMENTS AND REACTIONS
  // --------------------------------------------------

  useEffect(() => {
    if (!id) return;

    const commentsQuery = query(
      collection(db, "posts", id, "comments"),
      orderBy("timestamp", "desc")
    );

    const unsubscribeComments = onSnapshot(
      commentsQuery,
      (snapshot) => {
        setComments(snapshot.docs);
      },
      (error) => {
        console.error("Comments error:", error);
      }
    );

    let unsubscribeRelates = () => {};
    let unsubscribeSupports = () => {};

    if (authLoading) {
      return () => unsubscribeComments();
    }

    if (uid) {
      unsubscribeRelates = onSnapshot(
        collection(db, "posts", id, "relates"),
        (snapshot) => {
          setRelateCount(snapshot.size);
          setRelated(snapshot.docs.some((item) => item.id === uid));
        },
        (error) => {
          console.error("Relates error:", error);
        }
      );

      unsubscribeSupports = onSnapshot(
        collection(db, "posts", id, "supports"),
        (snapshot) => {
          setSupportCount(snapshot.size);
          setSupported(snapshot.docs.some((item) => item.id === uid));
        },
        (error) => {
          console.error("Supports error:", error);
        }
      );
    } else {
      setRelated(false);
      setSupported(false);
    }

    return () => {
      unsubscribeComments();
      unsubscribeRelates();
      unsubscribeSupports();
    };
  }, [id, uid, authLoading]);

  // --------------------------------------------------
  // LIVE SAVED POST STATUS
  // --------------------------------------------------

  useEffect(() => {
    if (authLoading) return;

    if (!id || !uid) {
      setSaved(false);
      return;
    }

    const saveDocRef = doc(db, "posts", id, "saves", uid);

    const unsubscribe = onSnapshot(
      saveDocRef,
      (snap) => setSaved(snap.exists()),
      (error) => console.error("Saves error:", error)
    );

    return () => unsubscribe();
  }, [id, uid, authLoading]);

  // --------------------------------------------------
  // LIVE LIST OF PEOPLE WHO REACTED
  // --------------------------------------------------

  useEffect(() => {
    if (!id || !selectedReaction || !uid || authLoading) {
      setReactionUsers([]);
      setLoadingReactionUsers(false);
      return;
    }

    setLoadingReactionUsers(true);

    const reactionQuery = collection(db, "posts", id, selectedReaction);

    const unsubscribe = onSnapshot(
      reactionQuery,
      (snapshot) => {
        setReactionUsers(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );

        setLoadingReactionUsers(false);
      },
      (error) => {
        console.error("Failed to load reaction users:", error);
        setLoadingReactionUsers(false);
      }
    );

    return () => unsubscribe();
  }, [id, selectedReaction, uid, authLoading]);

  // --------------------------------------------------
  // COPY POST LINK
  // --------------------------------------------------

  async function handleCopyLink() {
    if (!id || typeof window === "undefined") return;

    const postUrl = `${window.location.origin}/?post=${id}`;

    try {
      await navigator.clipboard.writeText(postUrl);
    } catch {
      const input = document.createElement("input");
      input.value = postUrl;

      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }

    setCopied(true);

    setTimeout(() => {
      setCopied(false);
      setMenuOpen(false);
    }, 1200);
  }

  // --------------------------------------------------
  // DELETE POST
  // --------------------------------------------------

  async function handleDeletePost() {
    if (!id || !isOwner || deleting) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this post?"
    );

    if (!confirmed) return;

    try {
      setDeleting(true);
      setMenuOpen(false);

      await deleteDoc(doc(db, "posts", id));
    } catch (error) {
      console.error("Failed to delete post:", error);
      alert("Could not delete post. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  // --------------------------------------------------
  // RELATE, SUPPORT AND SAVE
  // --------------------------------------------------

  async function toggleAction(type, active) {
    if (!id || !uid || !currentUser || authLoading) return;
    if (loading[type]) return;

    setLoading((prev) => ({ ...prev, [type]: true }));

    try {
      const actionRef = doc(db, "posts", id, type, uid);

      if (active) {
        await deleteDoc(actionRef);
      } else {
        await setDoc(actionRef, {
          userId: uid,
          username: actorUsername,
          profileImg: actorImage,
          timestamp: serverTimestamp(),
        });

        if (type === "relates" || type === "supports") {
          await notifyOnReaction({
            postId: id,
            postOwnerId: userId,
            postImage: image || null,
            reactionType: type,
            author: {
              uid,
              username: actorUsername,
              profileImg: actorImage,
            },
          });
        }
      }
    } catch (error) {
      console.error(`Failed to update ${type}:`, error);
    } finally {
      setLoading((prev) => ({ ...prev, [type]: false }));
    }
  }

  // --------------------------------------------------
  // EMOJI AND FILE HANDLERS FOR COMMENTS
  // --------------------------------------------------

  function handleSelectEmoji(emoji) {
    const input = commentRef.current;

    if (!input) {
      setComment((prev) => prev + emoji);
      return;
    }

    const start = input.selectionStart ?? comment.length;
    const end = input.selectionEnd ?? comment.length;

    setComment(comment.slice(0, start) + emoji + comment.slice(end));

    requestAnimationFrame(() => {
      const pos = start + emoji.length;
      input.setSelectionRange(pos, pos);
    });
  }

  function toggleEmoji() {
    setIsDark(document.documentElement.classList.contains("dark"));
    setShowEmoji((prev) => !prev);
  }

  function handleCommentFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 500 * 1024) {
      alert("Please select a file smaller than 500 KB.");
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

  // --------------------------------------------------
  // SEND COMMENT
  // --------------------------------------------------

  async function sendComment(e) {
    e.preventDefault();

    const commentToSend = comment.trim();
    const pendingAttachment = attachment;

    if (
      (!commentToSend && !pendingAttachment) ||
      !id ||
      !uid ||
      !currentUser ||
      sendingComment
    ) {
      return;
    }

    setComment("");
    setAttachment(null);
    setShowEmoji(false);
    setSendingComment(true);

    try {
      await addDoc(collection(db, "posts", id, "comments"), {
        comment: commentToSend,
        ...(pendingAttachment ? { attachment: pendingAttachment } : {}),
        userId: uid,
        username: actorUsername,
        userImage: actorImage,
        timestamp: serverTimestamp(),
      });

      await notifyOnComment({
        postId: id,
        postOwnerId: userId,
        postImage: image || null,
        commentText:
          commentToSend ||
          (pendingAttachment?.isImage
            ? "Sent an image"
            : `Sent a file: ${pendingAttachment?.name || "File"}`),
        author: {
          uid,
          username: actorUsername,
          profileImg: actorImage,
        },
      });
    } catch (error) {
      console.error("Failed to post comment:", error);
      setComment(commentToSend);
      setAttachment(pendingAttachment);
    } finally {
      setSendingComment(false);
    }
  }

  function closeReactionModal() {
    setSelectedReaction(null);
  }

  // --------------------------------------------------
  // DERIVED VALUES
  // --------------------------------------------------

  const isLongCaption =
    Boolean(caption) &&
    (caption.length > 240 || caption.split("\n").length > 4);

  const visibleComments = showAllComments ? comments : comments.slice(0, 2);
  const hiddenCount = comments.length - visibleComments.length;

  const hasMeta = Boolean(feeling || location);

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <article
      id={`post-${id}`}
      className={`rounded-3xl bg-white shadow-sm ring-1 transition-colors dark:bg-slate-900 ${
        isTargeted
          ? "ring-2 ring-indigo-500"
          : "ring-slate-200/70 dark:ring-slate-800"
      }`}
    >
      {/* HEADER */}

      <header className="flex items-start gap-3 px-4 pb-2 pt-4 sm:px-5">
        <button
          type="button"
          onClick={() => openUserProfile(userId)}
          className="shrink-0"
          aria-label={`Open ${liveAuthorName}'s profile`}
        >
          <AvatarWithStatus
            userId={userId}
            src={liveAuthorAvatar}
            alt={liveAuthorName}
            sizeClass="h-11 w-11"
            dotSize="md"
            imgClassName="ring-2 ring-indigo-100 dark:ring-slate-700"
          />
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openUserProfile(userId)}
            className="block max-w-full truncate text-left text-[15px] font-bold text-slate-900 hover:underline dark:text-white"
          >
            {liveAuthorName}
          </button>

          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
            {timestamp?.toDate ? (
              <Moment fromNow>{timestamp.toDate()}</Moment>
            ) : (
              <span>Just now</span>
            )}

            {feeling && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  feeling <EmojiText text={feeling} />
                </span>
              </>
            )}

            {location && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  <MapPinIcon className="h-3.5 w-3.5" />
                  {location}
                </span>
              </>
            )}
          </p>
        </div>

        {/* MENU */}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="More options"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <EllipsisHorizontalIcon className="h-6 w-6" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 z-30 w-48 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-600">Link copied!</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="h-4 w-4 text-slate-500" />
                    <span>Copy link</span>
                  </>
                )}
              </button>

              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setEditOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <PencilSquareIcon className="h-4 w-4 text-slate-500" />
                    <span>Edit post</span>
                  </button>

                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeletePost}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <TrashIcon className="h-4 w-4" />
                    <span>{deleting ? "Deleting..." : "Delete post"}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* CAPTION */}

      {(category || caption) && (
        <div className="px-4 pb-3 sm:px-5">
          {category && (
            <span className="mb-2 inline-block rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              {category}
            </span>
          )}

          {caption && (
            <>
              <p
                className={`whitespace-pre-wrap break-words text-[15.5px] leading-relaxed text-slate-800 dark:text-slate-200 ${
                  isLongCaption && !captionExpanded ? "line-clamp-4" : ""
                }`}
              >
                <EmojiText text={caption} />
              </p>

              {isLongCaption && (
                <button
                  type="button"
                  onClick={() => setCaptionExpanded((prev) => !prev)}
                  className="mt-1 text-sm font-semibold text-indigo-600 hover:underline dark:text-violet-400"
                >
                  {captionExpanded ? "See less" : "See more"}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* IMAGE (full photo, never cropped) */}

      {image && (
        <button
          type="button"
          onClick={() => setLightbox(true)}
          aria-label="View photo full screen"
          className="relative block w-full cursor-zoom-in overflow-hidden bg-slate-900"
        >
          {/* Blurred copy of the photo fills the empty space */}
          <img
            src={image}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl"
          />

          {/* The photo itself: object-contain shows all of it */}
          <img
            src={image}
            alt={`Photo shared by ${liveAuthorName}`}
            loading="lazy"
            className="relative mx-auto block max-h-[75vh] w-full object-contain"
          />
        </button>
      )}

      {/* STATS ROW */}

      {(relateCount > 0 || supportCount > 0 || comments.length > 0) && (
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[13px] text-slate-500 dark:text-slate-400 sm:px-5">
          <div className="flex items-center gap-3">
            {relateCount > 0 && (
              <button
                type="button"
                onClick={() => currentUser && setSelectedReaction("relates")}
                className="inline-flex items-center gap-1.5 hover:underline"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white">
                  <HeartSolid className="h-3 w-3" />
                </span>
                <span className="font-semibold tabular-nums">
                  {relateCount}
                </span>
              </button>
            )}

            {supportCount > 0 && (
              <button
                type="button"
                onClick={() => currentUser && setSelectedReaction("supports")}
                className="inline-flex items-center gap-1.5 hover:underline"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-teal-500 text-white">
                  <HandSolid className="h-3 w-3" />
                </span>
                <span className="font-semibold tabular-nums">
                  {supportCount}
                </span>
              </button>
            )}
          </div>

          {comments.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllComments((prev) => !prev)}
              className="font-medium hover:underline"
            >
              {comments.length}{" "}
              {comments.length === 1 ? "reflection" : "reflections"}
            </button>
          )}
        </div>
      )}

      {/* ACTION BAR */}

      {currentUser && (
        <div className="mx-4 mt-3 flex items-center gap-1 border-y border-slate-100 py-1 dark:border-slate-800 sm:mx-5">
          <ActionButton
            icon={
              related ? (
                <HeartSolid className="h-5 w-5" />
              ) : (
                <HeartIcon className="h-5 w-5" />
              )
            }
            label="Relate"
            active={related}
            activeClass="bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300"
            disabled={loading.relates}
            onClick={() => toggleAction("relates", related)}
          />

          <ActionButton
            icon={
              supported ? (
                <HandSolid className="h-5 w-5" />
              ) : (
                <HandRaisedIcon className="h-5 w-5" />
              )
            }
            label="Support"
            active={supported}
            activeClass="bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"
            disabled={loading.supports}
            onClick={() => toggleAction("supports", supported)}
          />

          <ActionButton
            icon={<ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />}
            label="Reflect"
            active={false}
            activeClass=""
            onClick={() => commentRef.current?.focus()}
          />

          <button
            type="button"
            aria-label={saved ? "Remove from saved" : "Save story"}
            aria-pressed={saved}
            disabled={loading.saves}
            onClick={() => toggleAction("saves", saved)}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition active:scale-95 disabled:opacity-60 ${
              saved
                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-violet-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            {saved ? (
              <BookmarkSolid className="h-5 w-5" />
            ) : (
              <BookmarkIcon className="h-5 w-5" />
            )}
          </button>
        </div>
      )}

      {/* COMMENTS */}

      {comments.length > 0 && (
        <div className="px-4 pt-3 sm:px-5">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllComments(true)}
              className="mb-3 text-sm font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-violet-400"
            >
              View all {comments.length} reflections
            </button>
          )}

          <div
            className={`space-y-3 ${
              showAllComments
                ? "max-h-80 overflow-y-auto pr-1 scrollbar-none"
                : ""
            }`}
          >
            {visibleComments.map((item) => {
              const data = item.data();

              return (
                <div key={item.id} className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => openUserProfile(data.userId)}
                    className="shrink-0"
                    aria-label={`Open ${data.username || "user"}'s profile`}
                  >
                    <AvatarWithStatus
                      userId={data.userId}
                      src={data.userImage}
                      alt={data.username || "User"}
                      sizeClass="h-8 w-8"
                      dotSize="sm"
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="inline-block max-w-full rounded-2xl rounded-tl-md bg-slate-100 px-3.5 py-2 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => openUserProfile(data.userId)}
                        className="block text-left text-[13px] font-bold text-slate-900 hover:underline dark:text-slate-100"
                      >
                        {data.username || "User"}
                      </button>

                      {data.comment && (
                        <p className="whitespace-pre-wrap break-words text-sm leading-snug text-slate-700 dark:text-slate-300">
                          <EmojiText text={data.comment} />
                        </p>
                      )}

                      <AttachmentView attachment={data.attachment} compact />
                    </div>

                    {data.timestamp?.toDate && (
                      <p className="mt-1 pl-2 text-[11px] text-slate-400 dark:text-slate-500">
                        <Moment fromNow>{data.timestamp.toDate()}</Moment>
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {showAllComments && comments.length > 2 && (
            <button
              type="button"
              onClick={() => setShowAllComments(false)}
              className="mt-3 text-sm font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-violet-400"
            >
              Show fewer
            </button>
          )}
        </div>
      )}

      {/* COMPOSER */}

      {currentUser && (
        <div className="px-4 pb-4 pt-3 sm:px-5">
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

          <form onSubmit={sendComment} className="flex items-center gap-2.5">
            <AvatarWithStatus
              userId={uid}
              src={actorImage}
              alt="You"
              sizeClass="h-9 w-9"
              dotSize="sm"
            />

            <input
              ref={commentFileRef}
              type="file"
              accept="image/*,.pdf,.doc,.docx,.txt,.zip"
              onChange={handleCommentFile}
              className="hidden"
            />

            <div className="flex min-w-0 flex-1 items-center rounded-full bg-slate-100 pl-4 pr-1 transition focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:ring-indigo-500/40">
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                ref={commentRef}
                className="min-h-[42px] min-w-0 flex-1 border-none bg-transparent text-[15px] text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
                type="text"
                placeholder="Write a reflection..."
              />

              <button
                type="button"
                aria-label="Insert emoji"
                aria-expanded={showEmoji}
                onClick={toggleEmoji}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:text-indigo-600 dark:hover:text-violet-400 ${
                  showEmoji
                    ? "text-indigo-600 dark:text-violet-400"
                    : "text-slate-400"
                }`}
              >
                <FaceSmileIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                aria-label="Attach file"
                onClick={() => commentFileRef.current?.click()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:text-indigo-600 dark:hover:text-violet-400"
              >
                <PaperClipIcon className="h-5 w-5" />
              </button>
            </div>

            <button
              type="submit"
              aria-label="Post reflection"
              disabled={(!comment.trim() && !attachment) || sendingComment}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
            >
              <PaperAirplaneIcon className="h-5 w-5" />
            </button>
          </form>

          {showEmoji && (
            <div className="mt-2 overflow-hidden rounded-2xl ring-1 ring-black/5 dark:ring-white/10">
              <EmojiPicker
                theme={isDark ? "dark" : "light"}
                onEmojiSelect={(e) => handleSelectEmoji(e.native)}
              />
            </div>
          )}
        </div>
      )}

      {!currentUser && !authLoading && <div className="pb-4" />}

      {/* PHOTO LIGHTBOX */}

      {lightbox && image && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightbox(false)}
        >
          <button
            type="button"
            aria-label="Close photo"
            onClick={() => setLightbox(false)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>

          <img
            src={image}
            alt={`Photo shared by ${liveAuthorName}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full rounded-xl object-contain"
          />
        </div>
      )}

      {/* PEOPLE WHO REACTED MODAL */}

      {selectedReaction && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={closeReactionModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reaction-modal-title"
            className="w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-white ${
                    selectedReaction === "relates"
                      ? "bg-rose-500"
                      : "bg-teal-500"
                  }`}
                >
                  {selectedReaction === "relates" ? (
                    <HeartSolid className="h-5 w-5" />
                  ) : (
                    <HandSolid className="h-5 w-5" />
                  )}
                </span>

                <div>
                  <h3
                    id="reaction-modal-title"
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    {selectedReaction === "relates"
                      ? "People who related"
                      : "People who supported"}
                  </h3>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {reactionUsers.length}{" "}
                    {reactionUsers.length === 1 ? "person" : "people"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close"
                onClick={closeReactionModal}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-3">
              {loadingReactionUsers ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Loading people...
                </p>
              ) : reactionUsers.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Nobody has reacted yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {reactionUsers.map((person) => (
                    <button
                      type="button"
                      key={person.id}
                      onClick={() => {
                        closeReactionModal();
                        openUserProfile(person.userId || person.id);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <AvatarWithStatus
                        userId={person.userId || person.id}
                        src={person.profileImg || person.userImage}
                        alt={person.username || "User"}
                        sizeClass="h-11 w-11"
                        dotSize="md"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {person.username || "User"}
                        </p>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {selectedReaction === "relates"
                            ? "Related to this story"
                            : "Supported this story"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDIT POST MODAL */}

      <UpdatePost
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        postId={id}
        initialCaption={caption}
        image={image}
      />
    </article>
  );
}