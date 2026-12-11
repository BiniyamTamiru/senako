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
  ClipboardDocumentIcon,
  ArrowUturnRightIcon,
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
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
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

// Mobile: icon + small count (always fits 5 buttons in one row)
// Desktop (sm and up): icon + text label
function ActionButton({
  icon,
  label,
  count = 0,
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
      aria-label={label}
      title={label}
      className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1 text-sm font-semibold transition active:scale-95 disabled:opacity-60 sm:gap-2 sm:px-2 ${
        active
          ? activeClass
          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      }`}
    >
      <span className="shrink-0">{icon}</span>

      {count > 0 && (
        <span className="text-xs font-semibold tabular-nums sm:hidden">
          {count}
        </span>
      )}

      <span className="hidden truncate sm:inline">{label}</span>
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
// SHARED POST CARD (the original post embedded inside a share)
// --------------------------------------------------
// Reads the original post live, so edits show up and a deleted
// original shows "isn't available" instead of breaking.

function SharedPostCard({ postId, interactive = true }) {
  const router = useRouter();
  const [original, setOriginal] = useState(undefined); // undefined = loading, null = gone

  useEffect(() => {
    if (!postId) return;

    setOriginal(undefined);

    const unsubscribe = onSnapshot(
      doc(db, "posts", postId),
      (snap) => setOriginal(snap.exists() ? snap.data() : null),
      (error) => {
        console.error("Shared post error:", error);
        setOriginal(null);
      }
    );

    return () => unsubscribe();
  }, [postId]);

  if (original === undefined) {
    return (
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
    );
  }

  if (original === null) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
        This story isn&apos;t available anymore.
      </div>
    );
  }

  const name = original.username?.trim() || "Anonymous";

  function open() {
    if (interactive) router.push(`/?post=${postId}`);
  }

  return (
    <div
      role={interactive ? "link" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter") open();
      }}
      className={`overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 ${
        interactive
          ? "cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
          : ""
      }`}
    >
      {original.image && (
        <img
          src={original.image}
          alt={`Photo shared by ${name}`}
          loading="lazy"
          className="max-h-72 w-full object-cover"
        />
      )}

      <div className="p-3">
        <div className="flex items-center gap-2.5">
          <AvatarWithStatus
            userId={original.userId}
            src={original.profileImg || "/image/logo.png"}
            alt={name}
            sizeClass="h-9 w-9"
            dotSize="sm"
          />

          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {name}
            </p>

            {original.timestamp?.toDate && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <Moment fromNow>{original.timestamp.toDate()}</Moment>
              </p>
            )}
          </div>
        </div>

        {original.caption && (
          <p className="mt-2 line-clamp-5 whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-slate-700 dark:text-slate-300">
            <EmojiText text={original.caption} />
          </p>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------
// SHARE MODAL (bottom sheet on mobile, centered dialog on desktop)
// --------------------------------------------------

// Change these to match the audience values your create-post form saves
const SHARE_AUDIENCES = [
  { value: "public", label: "Public" },
  { value: "followers", label: "Followers" },
  { value: "private", label: "Only me" },
];

function ShareModal({
  open,
  onClose,
  postId,
  actorImage,
  actorUsername,
  uid,
  onShare,
}) {
  const [caption, setCaption] = useState("");
  const [audience, setAudience] = useState("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false); // drives the slide-up animation

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Reset form, animate in, lock page scroll, close on Escape
  useEffect(() => {
    if (!open) {
      setVisible(false);
      return;
    }

    setCaption("");
    setAudience("public");
    setError("");

    const frame = requestAnimationFrame(() => setVisible(true));

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKey(e) {
      if (e.key === "Escape") onCloseRef.current?.();
    }

    document.addEventListener("keydown", handleKey);

    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (!open) return null;

  async function submit(e) {
    e.preventDefault();
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      await onShare({ caption, audience });
      onClose();
    } catch (err) {
      console.error("Failed to share post:", err);
      setError("Could not share this story. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-end justify-center backdrop-blur-sm transition-colors duration-200 sm:items-center sm:p-4 ${
        visible ? "bg-black/50" : "bg-black/0"
      }`}
      onClick={() => !busy && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl transition-all duration-300 ease-out dark:bg-slate-900 sm:max-h-[85vh] sm:rounded-3xl ${
          visible
            ? "translate-y-0 opacity-100"
            : "translate-y-full opacity-0 sm:translate-y-4 sm:scale-95"
        }`}
      >
        {/* Grab handle (mobile) */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 pb-3 pt-2 sm:border-b sm:border-slate-100 sm:py-4 sm:dark:border-slate-800">
          <h3
            id="share-modal-title"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            Share story
          </h3>

          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            disabled={busy}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 active:scale-95 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-4">
          <div className="flex items-center gap-3">
            <AvatarWithStatus
              userId={uid}
              src={actorImage}
              alt="You"
              sizeClass="h-11 w-11"
              dotSize="sm"
            />

            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold text-slate-900 dark:text-white">
                {actorUsername}
              </p>

              {/* Audience as pill buttons: easy to tap on a phone */}
              <div className="mt-1 flex flex-wrap gap-1.5">
                {SHARE_AUDIENCES.map((a) => (
                  <button
                    key={a.value}
                    type="button"
                    disabled={busy}
                    onClick={() => setAudience(a.value)}
                    aria-pressed={audience === a.value}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      audience === a.value
                        ? "bg-indigo-600 text-white dark:bg-[#5B32EA]"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* text-base (16px) stops iOS Safari from zooming on focus */}
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={3}
            maxLength={2200}
            disabled={busy}
            placeholder="Say something about this story..."
            className="w-full resize-none rounded-2xl border-none bg-slate-50 p-3.5 text-base leading-relaxed text-slate-800 outline-none ring-1 ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-300 dark:bg-slate-800/60 dark:text-slate-100 dark:ring-slate-700 dark:placeholder:text-slate-500 dark:focus:ring-indigo-500/50"
          />

          <SharedPostCard postId={postId} interactive={false} />

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
        </div>

        {/* Sticky footer, clear of the iPhone home bar */}
        <div className="border-t border-slate-100 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="submit"
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 text-[15px] font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-50 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
          >
            <ArrowUturnRightIcon className="h-5 w-5" />
            {busy ? "Sharing..." : "Share now"}
          </button>
        </div>
      </form>
    </div>
  );
}

// --------------------------------------------------
// COMMENTS: LIKES, MENU, ROW, THREAD
// --------------------------------------------------
// Data layout in Firestore:
//   posts/{postId}/comments/{commentId}
//   posts/{postId}/comments/{commentId}/likes/{uid}
//   posts/{postId}/comments/{commentId}/replies/{replyId}
//   posts/{postId}/comments/{commentId}/replies/{replyId}/likes/{uid}
//   posts/{originalPostId}/shares/{sharePostId}
//
// Edited comments get: { edited: true, editedAt: serverTimestamp() }

function useLikes(refSegments, uid) {
  const key = refSegments.join("/");
  const [likeIds, setLikeIds] = useState([]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, ...refSegments, "likes"),
      (snapshot) => setLikeIds(snapshot.docs.map((d) => d.id)),
      (error) => console.error("Likes error:", error)
    );

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    count: likeIds.length,
    liked: Boolean(uid) && likeIds.includes(uid),
  };
}

function CommentMenu({ canEdit, canDelete, onEdit, onDelete, onCopy }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function handleCopy() {
    await onCopy();
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 900);
  }

  const itemClass =
    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        aria-label="Comment options"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <EllipsisHorizontalIcon className="h-5 w-5" />
      </button>

      {open && (
        <div className="absolute left-0 top-8 z-30 w-40 overflow-hidden rounded-xl border border-slate-100 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={handleCopy} className={itemClass}>
            {copied ? (
              <>
                <CheckIcon className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-600">Copied</span>
              </>
            ) : (
              <>
                <ClipboardDocumentIcon className="h-4 w-4 text-slate-500" />
                <span>Copy text</span>
              </>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
              className={itemClass}
            >
              <PencilSquareIcon className="h-4 w-4 text-slate-500" />
              <span>Edit</span>
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <TrashIcon className="h-4 w-4" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// One row used for BOTH top-level comments and replies.
function CommentRow({
  refSegments, // e.g. ["posts", postId, "comments", commentId]
  data,
  uid,
  currentUser,
  canModerate, // true when the current user owns the post
  openUserProfile,
  small = false,
  onReply,
  onDelete, // async () => void, performs the actual delete
}) {
  const { count: likeCount, liked } = useLikes(refSegments, uid);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(data.comment || "");
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [error, setError] = useState("");

  const isAuthor = Boolean(uid && data.userId === uid);
  const canEdit = isAuthor;
  const canDelete = isAuthor || Boolean(canModerate);

  const editInputRef = useRef(null);

  function startEdit() {
    setEditText(data.comment || "");
    setError("");
    setEditing(true);
    setTimeout(() => editInputRef.current?.focus(), 50);
  }

  function cancelEdit() {
    setEditing(false);
    setEditText(data.comment || "");
    setError("");
  }

  async function saveEdit(e) {
    e?.preventDefault();

    const text = editText.trim();

    // A comment can only be empty if it still has an attachment
    if (!text && !data.attachment) {
      setError("A comment can't be empty.");
      return;
    }

    if (text === (data.comment || "").trim()) {
      cancelEdit();
      return;
    }

    setSaving(true);
    setError("");

    try {
      await updateDoc(doc(db, ...refSegments), {
        comment: text,
        edited: true,
        editedAt: serverTimestamp(),
      });
      setEditing(false);
    } catch (err) {
      console.error("Failed to edit comment:", err);
      setError("Could not save your changes. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setError("");

    try {
      await onDelete();
      // The row disappears through the live snapshot, nothing else to do
    } catch (err) {
      console.error("Failed to delete comment:", err);
      setError("Could not delete. Please try again.");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  async function toggleLike() {
    if (!uid || !currentUser || likeBusy) return;

    setLikeBusy(true);

    try {
      const likeRef = doc(db, ...refSegments, "likes", uid);

      if (liked) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, {
          userId: uid,
          timestamp: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error("Failed to update like:", err);
    } finally {
      setLikeBusy(false);
    }
  }

  async function copyText() {
    const text = data.comment || "";

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement("textarea");
      input.value = text;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
  }

  const avatarSize = small ? "h-7 w-7" : "h-8 w-8";
  const bubblePad = small ? "px-3 py-1.5" : "px-3.5 py-2";
  const nameSize = small ? "text-[12.5px]" : "text-[13px]";

  return (
    <div className={`flex items-start ${small ? "gap-2" : "gap-2.5"}`}>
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
          sizeClass={avatarSize}
          dotSize="sm"
        />
      </button>

      <div className="min-w-0 flex-1">
        {editing ? (
          /* ---------- EDIT MODE ---------- */
          <form onSubmit={saveEdit}>
            <div className="rounded-2xl bg-slate-100 px-3.5 py-2 ring-2 ring-indigo-300 dark:bg-slate-800 dark:ring-indigo-500/40">
              <textarea
                ref={editInputRef}
                value={editText}
                rows={Math.min(6, Math.max(2, editText.split("\n").length))}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelEdit();
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    saveEdit();
                  }
                }}
                className="w-full resize-none border-none bg-transparent text-sm leading-snug text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
                placeholder="Edit your comment..."
              />
            </div>

            <div className="mt-1.5 flex items-center gap-2 pl-2 text-xs">
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-indigo-600 px-3 py-1 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>

              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="rounded-full px-3 py-1 font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Cancel
              </button>

              <span className="hidden text-slate-400 sm:inline">
                Enter to save · Esc to cancel
              </span>
            </div>
          </form>
        ) : (
          /* ---------- VIEW MODE ---------- */
          <>
            <div className="flex items-center gap-1">
              <div
                className={`relative inline-block max-w-full rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 ${bubblePad}`}
              >
                <button
                  type="button"
                  onClick={() => openUserProfile(data.userId)}
                  className={`block text-left font-bold text-slate-900 hover:underline dark:text-slate-100 ${nameSize}`}
                >
                  {data.username || "User"}
                </button>

                {data.comment && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-snug text-slate-700 dark:text-slate-300">
                    <EmojiText text={data.comment} />
                  </p>
                )}

                <AttachmentView attachment={data.attachment} compact />

                {likeCount > 0 && (
                  <span className="absolute -bottom-2.5 right-2 inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-600">
                    <HeartSolid className="h-3 w-3 text-rose-500" />
                    {likeCount}
                  </span>
                )}
              </div>

              {currentUser && (
                <CommentMenu
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onEdit={startEdit}
                  onDelete={() => setConfirmingDelete(true)}
                  onCopy={copyText}
                />
              )}
            </div>

            {/* Time, Like, Reply */}
            <div
              className={`flex items-center gap-3 pl-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500 ${
                likeCount > 0 ? "mt-3" : "mt-1"
              }`}
            >
              {data.timestamp?.toDate && (
                <span className="font-normal">
                  <Moment fromNow>{data.timestamp.toDate()}</Moment>
                </span>
              )}

              {data.edited && <span className="font-normal">Edited</span>}

              {currentUser && (
                <button
                  type="button"
                  aria-pressed={liked}
                  disabled={likeBusy}
                  onClick={toggleLike}
                  className={
                    liked
                      ? "text-rose-600 dark:text-rose-400"
                      : "hover:text-rose-600 dark:hover:text-rose-400"
                  }
                >
                  {liked ? "Liked" : "Like"}
                </button>
              )}

              {currentUser && onReply && (
                <button
                  type="button"
                  onClick={onReply}
                  className="hover:text-indigo-600 dark:hover:text-violet-400"
                >
                  Reply
                </button>
              )}
            </div>
          </>
        )}

        {/* Inline delete confirmation (replaces window.confirm) */}
        {confirmingDelete && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs dark:bg-rose-950/40">
            <span className="font-medium text-rose-700 dark:text-rose-300">
              Delete this {small ? "reply" : "comment"}?
              {!small && " Its replies will be deleted too."}
            </span>

            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Delete"}
            </button>

            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="rounded-full px-3 py-1 font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        )}

        {error && (
          <p className="mt-1.5 pl-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------
// COMMENT THREAD (comment + replies + reply composer)
// --------------------------------------------------
// Threads are one level deep. Replying to a reply adds an @mention
// but keeps the new reply inside the same thread.

function CommentItem({
  postId,
  postImage,
  postOwnerId, // lets the post owner moderate comments
  commentDoc,
  uid,
  currentUser,
  actorUsername,
  actorImage,
  openUserProfile,
}) {
  const data = commentDoc.data();
  const commentId = commentDoc.id;

  const commentRefSegments = ["posts", postId, "comments", commentId];
  const isPostOwner = Boolean(uid && postOwnerId && uid === postOwnerId);

  const [replies, setReplies] = useState([]);
  const [showReplies, setShowReplies] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyTarget, setReplyTarget] = useState(null); // { userId, username }
  const [sending, setSending] = useState(false);

  const inputRef = useRef(null);

  // Live replies for this comment
  useEffect(() => {
    const repliesQuery = query(
      collection(db, "posts", postId, "comments", commentId, "replies"),
      orderBy("timestamp", "asc")
    );

    const unsubscribe = onSnapshot(
      repliesQuery,
      (snapshot) => setReplies(snapshot.docs),
      (error) => console.error("Replies error:", error)
    );

    return () => unsubscribe();
  }, [postId, commentId]);

  function startReply(target) {
    if (!currentUser) return;

    const t = target || {
      userId: data.userId,
      username: data.username || "User",
    };

    setReplyTarget(t);
    // Only prefill a mention when replying to someone inside the thread
    setReplyText(target ? `@${t.username} ` : "");
    setReplyOpen(true);
    setShowReplies(true);

    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function cancelReply() {
    setReplyOpen(false);
    setReplyText("");
    setReplyTarget(null);
  }

  async function sendReply(e) {
    e.preventDefault();

    const text = replyText.trim();
    if (!text || !uid || !currentUser || sending) return;

    const target = replyTarget || {
      userId: data.userId,
      username: data.username || "User",
    };

    setSending(true);

    try {
      await addDoc(
        collection(db, "posts", postId, "comments", commentId, "replies"),
        {
          comment: text,
          replyToUserId: target.userId || null,
          replyToUsername: target.username || null,
          userId: uid,
          username: actorUsername,
          userImage: actorImage,
          timestamp: serverTimestamp(),
        }
      );

      cancelReply();
      setShowReplies(true);

      // Notify the person being replied to (never yourself)
      if (target.userId && target.userId !== uid) {
        try {
          await notifyOnComment({
            postId,
            postOwnerId: target.userId,
            postImage: postImage || null,
            commentText: `Replied to your reflection: ${text}`,
            author: {
              uid,
              username: actorUsername,
              profileImg: actorImage,
            },
          });
        } catch (notifyError) {
          // The reply is already saved, so don't fail the whole action
          console.error("Failed to send reply notification:", notifyError);
        }
      }
    } catch (error) {
      console.error("Failed to send reply:", error);
    } finally {
      setSending(false);
    }
  }

  // Delete one reply (its likes subcollection is cleaned up too)
  async function deleteReply(replyId) {
    const replyRef = doc(
      db,
      "posts",
      postId,
      "comments",
      commentId,
      "replies",
      replyId
    );

    const likesSnap = await getDocs(collection(replyRef, "likes"));
    const batch = writeBatch(db);

    likesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(replyRef);

    await batch.commit();
  }

  // Delete the comment, all of its replies, and all their likes.
  // Firestore does not delete subcollections automatically.
  async function deleteComment() {
    const commentRef = doc(db, ...commentRefSegments);

    const refsToDelete = [];

    const [commentLikes, repliesSnap] = await Promise.all([
      getDocs(collection(commentRef, "likes")),
      getDocs(collection(commentRef, "replies")),
    ]);

    commentLikes.docs.forEach((d) => refsToDelete.push(d.ref));

    for (const replyDoc of repliesSnap.docs) {
      const replyLikes = await getDocs(collection(replyDoc.ref, "likes"));
      replyLikes.docs.forEach((d) => refsToDelete.push(d.ref));
      refsToDelete.push(replyDoc.ref);
    }

    // The comment itself goes last
    refsToDelete.push(commentRef);

    // A Firestore batch holds at most 500 writes
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      refsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }

  return (
    <div>
      <CommentRow
        refSegments={commentRefSegments}
        data={data}
        uid={uid}
        currentUser={currentUser}
        canModerate={isPostOwner}
        openUserProfile={openUserProfile}
        onReply={() => startReply(null)}
        onDelete={deleteComment}
      />

      {/* Everything below is indented under the comment's avatar */}
      <div className="ml-[42px]">
        {/* View / hide replies */}
        {replies.length > 0 && (
          <button
            type="button"
            onClick={() => setShowReplies((prev) => !prev)}
            className="mt-1.5 flex items-center gap-2 pl-2 text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-violet-400"
          >
            <span className="h-px w-6 bg-slate-300 dark:bg-slate-600" />
            {showReplies
              ? "Hide replies"
              : `View ${replies.length} ${
                  replies.length === 1 ? "reply" : "replies"
                }`}
          </button>
        )}

        {/* Replies list */}
        {showReplies && replies.length > 0 && (
          <div className="mt-2 space-y-3">
            {replies.map((replyDoc) => {
              const r = replyDoc.data();

              return (
                <CommentRow
                  key={replyDoc.id}
                  small
                  refSegments={[...commentRefSegments, "replies", replyDoc.id]}
                  data={r}
                  uid={uid}
                  currentUser={currentUser}
                  canModerate={isPostOwner}
                  openUserProfile={openUserProfile}
                  onReply={() =>
                    startReply({
                      userId: r.userId,
                      username: r.username || "User",
                    })
                  }
                  onDelete={() => deleteReply(replyDoc.id)}
                />
              );
            })}
          </div>
        )}

        {/* Reply composer */}
        {replyOpen && currentUser && (
          <form onSubmit={sendReply} className="mt-2 flex items-center gap-2">
            <AvatarWithStatus
              userId={uid}
              src={actorImage}
              alt="You"
              sizeClass="h-7 w-7"
              dotSize="sm"
            />

            <div className="flex min-w-0 flex-1 items-center rounded-full bg-slate-100 pl-3.5 pr-1 focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:ring-indigo-500/40">
              <input
                ref={inputRef}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelReply();
                }}
                type="text"
                placeholder={`Reply to ${
                  replyTarget?.username || data.username || "this reflection"
                }...`}
                className="min-h-[36px] min-w-0 flex-1 border-none bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
              />

              <button
                type="button"
                aria-label="Cancel reply"
                onClick={cancelReply}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </div>

            <button
              type="submit"
              aria-label="Send reply"
              disabled={!replyText.trim() || sending}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
            >
              <PaperAirplaneIcon className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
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
  sharedPostId = null, // set when this post is a share of another post
  timestamp = null,
}) {
  const router = useRouter();
  const commentRef = useRef(null);
  const commentFileRef = useRef(null);
  const menuRef = useRef(null);

  // Shares are always recorded on the ORIGINAL post
  const rootPostId = sharedPostId || id;

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authorProfile, setAuthorProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);

  const [relateCount, setRelateCount] = useState(relates);
  const [supportCount, setSupportCount] = useState(supports);
  const [shareCount, setShareCount] = useState(0);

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
  const [shareOpen, setShareOpen] = useState(false);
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

  // Only public posts can be shared by others (owners can share their own)
  const canShare =
    Boolean(currentUser) && (audience === "public" || isOwner);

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
  // LIVE SHARE COUNT (of the original post)
  // --------------------------------------------------

  useEffect(() => {
    if (!rootPostId) return;

    const unsubscribe = onSnapshot(
      collection(db, "posts", rootPostId, "shares"),
      (snapshot) => setShareCount(snapshot.size),
      (error) => console.error("Shares error:", error)
    );

    return () => unsubscribe();
  }, [rootPostId]);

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

      // If this was a share, remove its record from the original post
      if (sharedPostId) {
        try {
          await deleteDoc(doc(db, "posts", sharedPostId, "shares", id));
        } catch (err) {
          console.error("Failed to remove share record:", err);
        }
      }
    } catch (error) {
      console.error("Failed to delete post:", error);
      alert("Could not delete post. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  // --------------------------------------------------
  // SHARE POST
  // --------------------------------------------------
  // Creates a NEW post owned by the current user:
  //   { postType: "share", sharedPostId: <original id>, caption: <their words> }
  // plus a record in posts/{original}/shares/{newPostId} for the count.

  async function handleShare({ caption: shareCaption, audience: shareAudience }) {
    if (!id || !uid || !currentUser) {
      throw new Error("You must be signed in to share.");
    }

    const text = shareCaption.trim();

    // One batch so the share post and its record are created together
    const newPostRef = doc(collection(db, "posts"));
    const batch = writeBatch(db);

    batch.set(newPostRef, {
      userId: uid,
      username: actorUsername,
      profileImg: actorImage,
      caption: text,
      image: null,
      category: "",
      feeling: "",
      location: "",
      audience: shareAudience,
      postType: "share",
      sharedPostId: rootPostId,
      timestamp: serverTimestamp(),
    });

    batch.set(doc(db, "posts", rootPostId, "shares", newPostRef.id), {
      userId: uid,
      username: actorUsername,
      profileImg: actorImage,
      timestamp: serverTimestamp(),
    });

    await batch.commit();

    // Notify the owner of the post that was shared (never yourself)
    if (userId && userId !== uid) {
      try {
        await notifyOnComment({
          postId: id,
          postOwnerId: userId,
          postImage: image || null,
          commentText: text
            ? `Shared your story: ${text}`
            : "Shared your story",
          author: {
            uid,
            username: actorUsername,
            profileImg: actorImage,
          },
        });
      } catch (notifyError) {
        // The share is already saved, so don't fail the whole action
        console.error("Failed to send share notification:", notifyError);
      }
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
            {sharedPostId && (
              <>
                <span className="inline-flex items-center gap-1">
                  <ArrowUturnRightIcon className="h-3.5 w-3.5" />
                  shared a story
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}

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

      {/* SHARED (ORIGINAL) POST */}

      {sharedPostId && (
        <div className="px-4 pb-3 sm:px-5">
          <SharedPostCard postId={sharedPostId} />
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

      {(relateCount > 0 ||
        supportCount > 0 ||
        comments.length > 0 ||
        shareCount > 0) && (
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

          <div className="flex items-center gap-3">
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

            {shareCount > 0 && (
              <span className="font-medium">
                {shareCount} {shareCount === 1 ? "share" : "shares"}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ACTION BAR */}

      {currentUser && (
        <div className="mx-3 mt-3 flex items-center gap-0.5 border-y border-slate-100 py-1 dark:border-slate-800 sm:mx-5 sm:gap-1">
          <ActionButton
            icon={
              related ? (
                <HeartSolid className="h-6 w-6 sm:h-5 sm:w-5" />
              ) : (
                <HeartIcon className="h-6 w-6 sm:h-5 sm:w-5" />
              )
            }
            label="Relate"
            count={relateCount}
            active={related}
            activeClass="bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300"
            disabled={loading.relates}
            onClick={() => toggleAction("relates", related)}
          />

          <ActionButton
            icon={
              supported ? (
                <HandSolid className="h-6 w-6 sm:h-5 sm:w-5" />
              ) : (
                <HandRaisedIcon className="h-6 w-6 sm:h-5 sm:w-5" />
              )
            }
            label="Support"
            count={supportCount}
            active={supported}
            activeClass="bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"
            disabled={loading.supports}
            onClick={() => toggleAction("supports", supported)}
          />

          <ActionButton
            icon={
              <ChatBubbleOvalLeftEllipsisIcon className="h-6 w-6 sm:h-5 sm:w-5" />
            }
            label="Reflect"
            count={comments.length}
            active={false}
            activeClass=""
            onClick={() => commentRef.current?.focus()}
          />

          {canShare && (
            <ActionButton
              icon={<ArrowUturnRightIcon className="h-6 w-6 sm:h-5 sm:w-5" />}
              label="Share"
              count={shareCount}
              active={false}
              activeClass=""
              onClick={() => setShareOpen(true)}
            />
          )}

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
              <BookmarkSolid className="h-6 w-6 sm:h-5 sm:w-5" />
            ) : (
              <BookmarkIcon className="h-6 w-6 sm:h-5 sm:w-5" />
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
            className={`space-y-4 ${
              showAllComments
                ? "max-h-80 overflow-y-auto pr-1 scrollbar-none"
                : ""
            }`}
          >
            {visibleComments.map((item) => (
              <CommentItem
                key={item.id}
                commentDoc={item}
                postId={id}
                postImage={image}
                postOwnerId={userId}
                uid={uid}
                currentUser={currentUser}
                actorUsername={actorUsername}
                actorImage={actorImage}
                openUserProfile={openUserProfile}
              />
            ))}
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

      {/* SHARE MODAL */}

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        postId={rootPostId}
        actorImage={actorImage}
        actorUsername={actorUsername}
        uid={uid}
        onShare={handleShare}
      />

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