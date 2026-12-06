"use client";

import { useEffect, useRef, useState } from "react";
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
  FaceSmileIcon,
  SparklesIcon,
  GlobeAmericasIcon,
  UsersIcon,
  TrashIcon,
  ChatBubbleBottomCenterTextIcon,
} from "@heroicons/react/24/outline";

const EXPERIENCE_CATEGORIES = [
  "Milestone",
  "Gratitude",
  "Travel",
  "Growth",
  "Everyday",
];

const FEELING_OPTIONS = [
  "Grateful",
  "Inspired",
  "Peaceful",
  "Excited",
  "Reflective",
];

const STORY_PROMPTS = [
  "A small moment today that made me smile...",
  "Something I learned recently on my journey...",
  "A place or memory I want to hold onto...",
];

export default function UploadModal() {
  const open = useModalStore((state) => state.isOpen);
  const closeModal = useModalStore((state) => state.closeModal);

  const filePickerRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  const [postMode, setPostMode] = useState("media"); // "media" | "text"
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState("Milestone");
  const [feeling, setFeeling] = useState("");
  const [location, setLocation] = useState("");
  const [audience, setAudience] = useState("public");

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
      if (snap.exists()) {
        setUserProfile(snap.data());
      } else {
        setUserProfile(null);
      }
    });

    return () => unsub();
  }, [currentUser?.uid]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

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
      alert("Image size must be less than 5 MB.");
      e.target.value = "";
      return;
    }

    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setPostMode("media");
    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleRemoveImage = (e) => {
    e?.stopPropagation();
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    setSelectedFile(null);
    setPreview(null);
    if (filePickerRef.current) {
      filePickerRef.current.value = "";
    }
  };

  const handleSwitchMode = (nextMode) => {
    if (loading) return;
    setPostMode(nextMode);
    if (nextMode === "text" && selectedFile) {
      handleRemoveImage();
    }
  };

  const resetForm = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setPostMode("media");
    setSelectedFile(null);
    setPreview(null);
    setCaption("");
    setCategory("Milestone");
    setFeeling("");
    setLocation("");
    setAudience("public");

    if (filePickerRef.current) {
      filePickerRef.current.value = "";
    }
  };

  const handleClose = () => {
    if (loading) return;
    resetForm();
    closeModal();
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

  const trimmedCaption = caption.trim();
  const canSubmit =
    !loading &&
    (postMode === "text" ? trimmedCaption.length > 0 : Boolean(selectedFile || trimmedCaption.length > 0));

  const handleShare = async () => {
    if (loading) return;

    if (!currentUser) {
      alert("Please sign in to share a post.");
      return;
    }

    if (!selectedFile && !trimmedCaption) {
      alert("Please write a reflection or select a photo to share.");
      return;
    }

    try {
      setLoading(true);

      const idToken = await currentUser.getIdToken();

      const formData = new FormData();
      if (selectedFile) {
        formData.append("image", selectedFile);
      }
      formData.append("caption", trimmedCaption);
      formData.append("userId", currentUser.uid);
      formData.append("postType", selectedFile ? "photo" : "text");
      formData.append("category", category);
      formData.append("audience", audience);
      if (feeling) formData.append("feeling", feeling);
      if (location.trim()) formData.append("location", location.trim());

      const response = await fetch("/api/posts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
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
        throw new Error("Post could not be saved.");
      }

      const { postId, postImage } = await resolveCreatedPost(
        result,
        currentUser.uid
      );

      const authorName =
        userProfile?.username ||
        userProfile?.name ||
        currentUser.displayName ||
        currentUser.email?.split("@")[0] ||
        "User";

      const authorAvatar =
        userProfile?.profileImage ||
        userProfile?.photoURL ||
        currentUser.photoURL ||
        "/image/logo.png";

      if (postId) {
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
      } else {
        console.warn("Could not determine created postId for notifications.");
      }

      alert(
        selectedFile
          ? "Your life experience was shared successfully!"
          : "Your text reflection was shared successfully!"
      );
      resetForm();
      closeModal();
    } catch (error) {
      console.error("Error sharing post:", error);
      alert(error.message || "Failed to share your post. Please try again.");
    } finally {
      setLoading(false);
    }
  };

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

  return (
    <Modal
      isOpen={open}
      onRequestClose={handleClose}
      ariaHideApp={false}
      className="fixed left-1/2 top-1/2 max-h-[92vh] w-[95%] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-indigo-950/10 bg-white text-slate-900 shadow-2xl outline-none transition-colors dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
      overlayClassName="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-6 py-4 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-3">
          <img
            src={authorAvatar}
            alt={authorName}
            referrerPolicy="no-referrer"
            className="h-10 w-10 rounded-full object-cover ring-2 ring-violet-500/25"
          />
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1648] dark:text-white">
              Share a Life Experience
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Posting as{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                @{authorName}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          disabled={loading}
          aria-label="Close modal"
          className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <XMarkIcon className="h-6 w-6" />
        </button>
      </div>

      {/* Modal Content */}
      <div className="space-y-5 p-6">
        {/* Post Format Switcher: Photo + Story vs Text Only */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5 dark:bg-slate-800/90">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleSwitchMode("media")}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
              postMode === "media"
                ? "bg-white text-[#5B32EA] shadow-2xs dark:bg-slate-900 dark:text-violet-300"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <PhotoIcon className="h-4 w-4" />
            <span>Photo + Story</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleSwitchMode("text")}
            className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold transition ${
              postMode === "text"
                ? "bg-white text-[#5B32EA] shadow-2xs dark:bg-slate-900 dark:text-violet-300"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            <ChatBubbleBottomCenterTextIcon className="h-4 w-4" />
            <span>Text Only (No Photo)</span>
          </button>
        </div>

        {/* Experience Chapter / Category Pills */}
        <div>
          <label className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <SparklesIcon className="h-4 w-4 text-[#5B32EA] dark:text-violet-400" />
            <span>Experience Theme</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {EXPERIENCE_CATEGORIES.map((item) => {
              const active = category === item;
              return (
                <button
                  key={item}
                  type="button"
                  disabled={loading}
                  onClick={() => setCategory(item)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#5B32EA] text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-violet-50 hover:text-[#5B32EA] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* Hidden File Input */}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          ref={filePickerRef}
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Upload Area (shown when in Photo + Story mode) */}
        {postMode === "media" && (
          <div
            onClick={() => !loading && filePickerRef.current?.click()}
            className="group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-300/80 bg-violet-50/40 p-5 transition hover:border-[#5B32EA] hover:bg-violet-50/70 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-violet-500 dark:hover:bg-slate-800"
          >
            {preview ? (
              <div className="relative w-full">
                <div className="aspect-[4/3] max-h-64 w-full overflow-hidden rounded-xl bg-slate-950">
                  <img
                    src={preview}
                    alt="Selected experience preview"
                    className="h-full w-full object-cover object-center"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    {selectedFile?.name}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={(e) => {
                        e.stopPropagation();
                        filePickerRef.current?.click();
                      }}
                      className="rounded-lg bg-[#5B32EA] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
                    >
                      Change photo
                    </button>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleRemoveImage}
                      aria-label="Remove selected image"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-3 rounded-full bg-violet-100 p-4 text-[#5B32EA] transition group-hover:scale-105 dark:bg-violet-950/80 dark:text-violet-300">
                  <PhotoIcon className="h-8 w-8" />
                </div>

                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Upload a photo (optional)
                </h3>
                <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                  JPG, PNG, WEBP, or GIF up to 5 MB — or switch to Text Only
                  below
                </p>

                <button
                  type="button"
                  disabled={loading}
                  onClick={(e) => {
                    e.stopPropagation();
                    filePickerRef.current?.click();
                  }}
                  className="mt-4 cursor-pointer rounded-xl bg-[#5B32EA] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-50"
                >
                  Select from computer
                </button>
              </>
            )}
          </div>
        )}

        {/* Story Prompts */}
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Need a spark? Try a prompt
          </p>
          <div className="flex flex-wrap gap-1.5">
            {STORY_PROMPTS.map((promptText) => (
              <button
                key={promptText}
                type="button"
                disabled={loading}
                onClick={() =>
                  setCaption((prev) =>
                    prev ? `${prev}\n${promptText} ` : `${promptText} `
                  )
                }
                className="rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-left text-[11px] font-medium text-slate-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-[#5B32EA] dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-violet-600 dark:hover:bg-slate-800"
              >
                + {promptText}
              </button>
            ))}
          </div>
        </div>

        {/* Caption with @mention autocomplete */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {postMode === "text" ? "Your Text Reflection" : "Your Reflection"}
            </label>
            <span className="text-[11px] text-slate-400">
              {caption.length} / 2200
            </span>
          </div>

          <MentionInput
            multiline
            rows={postMode === "text" ? 5 : 3}
            value={caption}
            onChange={(val) => setCaption(val.slice(0, 2200))}
            placeholder={
              postMode === "text"
                ? "Share your thoughts, lesson, or life moment without needing a photo... Type @ to mention friends"
                : "What happened, how did it feel, and what did it teach you? Type @ to mention friends..."
            }
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#5B32EA] focus:bg-white focus:ring-2 focus:ring-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-violet-500 dark:focus:ring-violet-950"
          />
        </div>

        {/* Feeling, Location & Audience Metadata Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Feeling */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            <FaceSmileIcon className="h-4 w-4 shrink-0 text-amber-500" />
            <select
              aria-label="Feeling"
              value={feeling}
              onChange={(e) => setFeeling(e.target.value)}
              disabled={loading}
              className="w-full bg-transparent text-xs font-medium text-slate-700 outline-none dark:text-slate-200"
            >
              <option value="" className="dark:bg-slate-900">
                How are you feeling?
              </option>
              {FEELING_OPTIONS.map((f) => (
                <option key={f} value={f} className="dark:bg-slate-900">
                  Feeling {f}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            <MapPinIcon className="h-4 w-4 shrink-0 text-rose-500" />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              disabled={loading}
              placeholder="Add location..."
              aria-label="Add location"
              className="w-full bg-transparent text-xs font-medium text-slate-700 outline-none placeholder:text-slate-400 dark:text-slate-200"
            />
          </div>

          {/* Audience */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {audience === "public" ? (
              <GlobeAmericasIcon className="h-4 w-4 shrink-0 text-[#5B32EA] dark:text-violet-400" />
            ) : (
              <UsersIcon className="h-4 w-4 shrink-0 text-[#5B32EA] dark:text-violet-400" />
            )}
            <select
              aria-label="Audience"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              disabled={loading}
              className="w-full bg-transparent text-xs font-medium text-slate-700 outline-none dark:text-slate-200"
            >
              <option value="public" className="dark:bg-slate-900">
                Public (Everyone)
              </option>
              <option value="friends" className="dark:bg-slate-900">
                Mutual Friends
              </option>
            </select>
          </div>
        </div>

        {/* Share Button */}
        <button
          type="button"
          onClick={handleShare}
          disabled={!canSubmit}
          className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#5B32EA] to-[#7448FF] py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading
            ? "Sharing Experience..."
            : selectedFile
            ? "Share Photo Experience"
            : "Share Text Experience"}
        </button>
      </div>
    </Modal>
  );
}