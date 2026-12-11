"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "react-modal";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { useModalStore } from "../store/modalStore";
import { auth, db } from "@/firebase";
import { notifyOnNewPost } from "@/lib/notifications";
import MentionInput from "./MentionInput";

import {
  XMarkIcon,
  PhotoIcon,
  MapPinIcon,
  GlobeAmericasIcon,
  UsersIcon,
  ChatBubbleBottomCenterTextIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
} from "@heroicons/react/24/outline";

const MAX_CAPTION = 5000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

const EXPERIENCE_CATEGORIES = [
  "Milestone",
  "Gratitude",
  "Travel",
  "Growth",
  "Everyday",
];

const FEELING_OPTIONS = [
  { label: "Grateful", emoji: "🙏" },
  { label: "Inspired", emoji: "✨" },
  { label: "Peaceful", emoji: "😌" },
  { label: "Excited", emoji: "🎉" },
  { label: "Reflective", emoji: "💭" },
];

const AUDIENCES = [
  {
    value: "public",
    label: "Everyone",
    hint: "Anyone can see this",
    Icon: GlobeAmericasIcon,
  },
  {
    value: "friends",
    label: "Mutual friends",
    hint: "Only people you follow back",
    Icon: UsersIcon,
  },
];

export default function UploadModal() {
  const open = useModalStore((state) => state.isOpen);
  const closeModal = useModalStore((state) => state.closeModal);

  const filePickerRef = useRef(null);
  const previewRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [postMode, setPostMode] = useState("media"); // "media" | "text"
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState("Milestone");
  const [feeling, setFeeling] = useState("");
  const [location, setLocation] = useState("");
  const [audience, setAudience] = useState("public");

  /* ------------------------------ auth + profile ----------------------------- */

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      return;
    }

    const unsub = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
      setUserProfile(snap.exists() ? snap.data() : null);
    });

    return () => unsub();
  }, [currentUser?.uid]);

  // Keep a ref to the latest preview URL so we can free it on unmount
  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  /* --------------------------------- helpers -------------------------------- */

  const trimmedCaption = caption.trim();
  const isDirty = Boolean(
    selectedFile || trimmedCaption || feeling || location.trim()
  );

  const canSubmit =
    !loading &&
    !success &&
    (postMode === "text"
      ? trimmedCaption.length > 0
      : Boolean(selectedFile || trimmedCaption.length > 0));

  const applyFile = useCallback((file) => {
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Unsupported image format. Use JPG, PNG, WEBP, GIF or AVIF.");
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError("That image is larger than 15 MB. Choose a smaller image.");
      return;
    }

    setError("");
    setPostMode("media");
    setSelectedFile(file);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  }, []);

  const handleFileChange = (e) => {
    applyFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const handleRemoveImage = (e) => {
    e?.stopPropagation();
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSelectedFile(null);
    if (filePickerRef.current) filePickerRef.current.value = "";
  };

  const handleSwitchMode = (nextMode) => {
    if (loading || nextMode === postMode) return;
    setError("");
    setPostMode(nextMode);
    if (nextMode === "text" && selectedFile) handleRemoveImage();
  };

  // Drag & drop
  const handleDragOver = (e) => {
    e.preventDefault();
    if (!loading) setDragging(true);
  };
  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragging(false);
  };
  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (loading) return;
    applyFile(e.dataTransfer.files?.[0]);
  };

  // Paste an image straight from the clipboard
  const handlePaste = (e) => {
    const item = Array.from(e.clipboardData?.items || []).find((i) =>
      i.type.startsWith("image/")
    );
    if (!item) return;
    const file = item.getAsFile();
    if (file) {
      e.preventDefault();
      applyFile(file);
    }
  };

  const resetForm = () => {
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPostMode("media");
    setSelectedFile(null);
    setCaption("");
    setCategory("Milestone");
    setFeeling("");
    setLocation("");
    setAudience("public");
    setError("");
    setSuccess(false);
    setConfirmDiscard(false);
    setDragging(false);
    if (filePickerRef.current) filePickerRef.current.value = "";
  };

  const closeAndReset = () => {
    resetForm();
    closeModal();
  };

  // Asks before throwing away work
  const handleRequestClose = () => {
    if (loading) return;
    if (isDirty && !success && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    closeAndReset();
  };

  async function resolveCreatedPost(result, uid) {
    let postId =
      result?.id ||
      result?.postId ||
      result?.docId ||
      result?.post?.id ||
      result?.data?.id ||
      null;

    let postImage =
      result?.image ||
      result?.imageUrl ||
      result?.post?.image ||
      result?.data?.image ||
      null;

    if (!postId && uid) {
      const q = query(
        collection(db, "posts"),
        where("userId", "==", uid),
        limit(5)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const sorted = [...snap.docs].sort((a, b) => {
          const aTime =
            a.data()?.timestamp?.toMillis?.() ||
            a.data()?.createdAt?.toMillis?.() ||
            0;
          const bTime =
            b.data()?.timestamp?.toMillis?.() ||
            b.data()?.createdAt?.toMillis?.() ||
            0;
          return bTime - aTime;
        });
        postId = sorted[0].id;
        postImage = postImage || sorted[0].data()?.image || null;
      }
    }

    return { postId, postImage };
  }

  /* ---------------------------------- share --------------------------------- */

  const handleShare = async () => {
    if (loading || success) return;

    if (!currentUser) {
      setError("Sign in to share a post.");
      return;
    }

    if (!selectedFile && !trimmedCaption) {
      setError("Write something or add a photo to share.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      setConfirmDiscard(false);

      const idToken = await currentUser.getIdToken();

      const formData = new FormData();
      if (selectedFile) formData.append("image", selectedFile);
      formData.append("caption", trimmedCaption);
      formData.append("userId", currentUser.uid);
      formData.append("postType", selectedFile ? "photo" : "text");
      formData.append("category", category);
      formData.append("audience", audience);
      if (feeling) formData.append("feeling", feeling);
      if (location.trim()) formData.append("location", location.trim());

      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: formData,
      });

      const responseText = await response.text();

      let result;
      try {
        result = JSON.parse(responseText);
      } catch {
        console.error("Server returned a non-JSON response:", responseText);
        throw new Error(
          `Unexpected server response (HTTP ${response.status}). Check your Next.js terminal.`
        );
      }

      if (!response.ok) {
        throw new Error(result.error || "Failed to share your post.");
      }

      if (!result.success) {
        throw new Error("Your post couldn't be saved. Try again.");
      }

      const { postId, postImage } = await resolveCreatedPost(
        result,
        currentUser.uid
      );

      if (postId) {
        try {
          await notifyOnNewPost({
            postId,
            caption: trimmedCaption,
            postImage,
            author: {
              uid: currentUser.uid,
              username: authorName,
              profileImg: authorAvatar,
            },
          });
        } catch (notifyError) {
          // The post is already live — don't tell the user it failed
          console.error("Notification error:", notifyError);
        }
      } else {
        console.warn("Could not determine created postId for notifications.");
      }

      setSuccess(true);
      setTimeout(closeAndReset, 1300);
    } catch (err) {
      console.error("Error sharing post:", err);
      setError(err.message || "Couldn't share your post. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // Ctrl/Cmd + Enter to share
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSubmit) {
      e.preventDefault();
      handleShare();
    }
  };

  /* --------------------------------- derived -------------------------------- */

  const authorName =
    userProfile?.username ||
    userProfile?.name ||
    currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "Senako Member";

  const authorAvatar =
    userProfile?.profileImage ||
    userProfile?.photoURL ||
    currentUser?.photoURL ||
    "/image/logo.png";

  const activeAudience = AUDIENCES.find((a) => a.value === audience);
  const remaining = MAX_CAPTION - caption.length;

  /* ----------------------------------- UI ----------------------------------- */

  return (
    <Modal
      isOpen={open}
      onRequestClose={handleRequestClose}
      ariaHideApp={false}
      bodyOpenClassName="overflow-hidden"
      className="fixed inset-x-0 bottom-0 flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200/70 bg-white text-slate-900 shadow-2xl outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90vh] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
      overlayClassName="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm"
    >
      {/* ------------------------------- Header ------------------------------- */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={authorAvatar}
            alt=""
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-violet-500/20"
          />
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-[#1E1648] dark:text-white">
              Share a life experience
            </h2>
            <p className="flex items-center gap-1 truncate text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">@{authorName}</span>
              {activeAudience && (
                <>
                  <span aria-hidden="true">•</span>
                  <activeAudience.Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="shrink-0">{activeAudience.label}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRequestClose}
          disabled={loading}
          aria-label="Close"
          className="shrink-0 rounded-full p-2 text-slate-500 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      {/* ------------------------------ Success view ------------------------------ */}
      {success ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-20 text-center">
          <CheckCircleIcon className="h-16 w-16 text-emerald-500" />
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Shared
          </h3>
          <p className="max-w-xs text-sm text-slate-500 dark:text-slate-400">
            {selectedFile
              ? "Your photo experience is now on your profile."
              : "Your reflection is now on your profile."}
          </p>
        </div>
      ) : (
        <>
          {/* ------------------------------ Body ------------------------------ */}
          <div
            className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5"
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          >
            {/* Discard confirmation */}
            {confirmDiscard && (
              <div
                role="alertdialog"
                aria-label="Discard post"
                className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/30 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  Discard this post? Your changes will be lost.
                </p>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={closeAndReset}
                    className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-rose-700"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            {/* Mode switcher */}
            <div
              role="tablist"
              aria-label="Post type"
              className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800"
            >
              {[
                { value: "media", label: "Photo and text", Icon: PhotoIcon },
                {
                  value: "text",
                  label: "Text only",
                  Icon: ChatBubbleBottomCenterTextIcon,
                },
              ].map(({ value, label, Icon }) => {
                const active = postMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    disabled={loading}
                    onClick={() => handleSwitchMode(value)}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                      active
                        ? "bg-white text-[#5B32EA] shadow-sm dark:bg-slate-900 dark:text-violet-300"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Hidden file input */}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              ref={filePickerRef}
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Photo area */}
            {postMode === "media" &&
              (preview ? (
                <div className="group relative overflow-hidden rounded-2xl bg-slate-950">
                  <img
                    src={preview}
                    alt="Selected photo preview"
                    className="max-h-80 w-full object-contain"
                  />

                  <div className="absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/60 to-transparent p-3">
                    <span className="max-w-[60%] truncate rounded-full bg-black/40 px-3 py-1 text-xs font-medium text-white backdrop-blur">
                      {selectedFile?.name}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => filePickerRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-white disabled:opacity-50"
                      >
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                        Replace
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleRemoveImage}
                        aria-label="Remove photo"
                        className="rounded-full bg-black/55 p-1.5 text-white transition hover:bg-rose-600 disabled:opacity-50"
                      >
                        <XMarkIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => filePickerRef.current?.click()}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-9 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                    dragging
                      ? "border-[#5B32EA] bg-violet-50 dark:border-violet-400 dark:bg-violet-950/40"
                      : "border-slate-300 bg-slate-50 hover:border-[#5B32EA] hover:bg-violet-50/60 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-violet-500"
                  }`}
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-100 text-[#5B32EA] dark:bg-violet-950 dark:text-violet-300">
                    <ArrowUpTrayIcon className="h-6 w-6" />
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {dragging ? "Drop to add" : "Add a photo"}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Drag one here, paste it, or tap to browse. JPG, PNG, WEBP, GIF or
                    AVIF up to 15 MB. Photos are optional.
                  </span>
                </button>
              ))}

            {/* Caption */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {postMode === "text" ? "Your reflection" : "Caption"}
                </label>
                <span
                  className={`text-xs tabular-nums ${
                    remaining < 100
                      ? "font-semibold text-amber-600 dark:text-amber-400"
                      : "text-slate-400"
                  }`}
                >
                  {remaining < 100
                    ? `${remaining} left`
                    : `${caption.length} / ${MAX_CAPTION}`}
                </span>
              </div>

              <MentionInput
                multiline
                rows={postMode === "text" ? 6 : 3}
                value={caption}
                onChange={(val) => setCaption(val.slice(0, MAX_CAPTION))}
                placeholder={
                  postMode === "text"
                    ? "What's on your mind? Share a lesson or a moment. Type @ to mention someone."
                    : "What happened, and what did it mean to you? Type @ to mention someone."
                }
                className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-[15px] leading-relaxed text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#5B32EA] focus:bg-white focus:ring-4 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-500 dark:focus:bg-slate-800 dark:focus:ring-violet-950"
              />
            </div>

            {/* Theme */}
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                Theme
              </legend>
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 scrollbar-none">
                {EXPERIENCE_CATEGORIES.map((item) => {
                  const active = category === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      disabled={loading}
                      aria-pressed={active}
                      onClick={() => setCategory(item)}
                      className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                        active
                          ? "bg-[#5B32EA] text-white shadow-sm"
                          : "bg-slate-100 text-slate-700 hover:bg-violet-50 hover:text-[#5B32EA] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Feeling */}
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                How are you feeling?{" "}
                <span className="font-normal text-slate-400">Optional</span>
              </legend>
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 scrollbar-none">
                {FEELING_OPTIONS.map(({ label, emoji }) => {
                  const active = feeling === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={loading}
                      aria-pressed={active}
                      onClick={() => setFeeling(active ? "" : label)}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                        active
                          ? "border-[#5B32EA] bg-violet-50 text-[#5B32EA] dark:border-violet-400 dark:bg-violet-950/60 dark:text-violet-200"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600"
                      }`}
                    >
                      <span aria-hidden="true">{emoji}</span>
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Location */}
            <div>
              <label
                htmlFor="post-location"
                className="mb-2 block text-sm font-bold text-slate-800 dark:text-slate-100"
              >
                Location{" "}
                <span className="font-normal text-slate-400">Optional</span>
              </label>
              <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 transition focus-within:border-[#5B32EA] focus-within:bg-white focus-within:ring-4 focus-within:ring-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:focus-within:border-violet-500 dark:focus-within:bg-slate-800 dark:focus-within:ring-violet-950">
                <MapPinIcon className="h-5 w-5 shrink-0 text-rose-500" />
                <input
                  id="post-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value.slice(0, 80))}
                  disabled={loading}
                  placeholder="Where did this happen?"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
                />
                {location && (
                  <button
                    type="button"
                    onClick={() => setLocation("")}
                    aria-label="Clear location"
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <XMarkIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Audience */}
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                Who can see this?
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {AUDIENCES.map(({ value, label, hint, Icon }) => {
                  const active = audience === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={loading}
                      aria-pressed={active}
                      onClick={() => setAudience(value)}
                      className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                        active
                          ? "border-[#5B32EA] bg-violet-50 dark:border-violet-400 dark:bg-violet-950/50"
                          : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          active
                            ? "bg-[#5B32EA] text-white"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-900 dark:text-white">
                          {label}
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* ------------------------------ Footer ------------------------------ */}
          <div className="shrink-0 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
            {error && (
              <div
                role="alert"
                className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <ExclamationCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
                <span className="flex-1">{error}</span>
                <button
                  type="button"
                  onClick={() => setError("")}
                  aria-label="Dismiss message"
                  className="rounded-full p-0.5 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="hidden text-xs text-slate-400 sm:block">
                Press Ctrl + Enter to share
              </span>

              <button
                type="button"
                onClick={handleShare}
                disabled={!canSubmit}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5B32EA] to-[#7448FF] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[160px]"
              >
                {loading ? (
                  <>
                    <ArrowPathIcon className="h-4 w-4 animate-spin" />
                    Sharing...
                  </>
                ) : selectedFile ? (
                  "Share photo"
                ) : (
                  "Share post"
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}