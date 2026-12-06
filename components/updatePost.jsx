"use client";

import React, { useEffect, useState } from "react";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { db } from "@/firebase";

export default function UpdatePost({
  isOpen,
  onClose,
  postId,
  initialCaption = "",
  image,
}) {
  const [caption, setCaption] = useState(initialCaption);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCaption(initialCaption || "");
  }, [initialCaption, isOpen]);

  if (!isOpen) return null;

  async function handleSave(e) {
    e.preventDefault();
    if (!postId || saving) return;

    try {
      setSaving(true);
      await updateDoc(doc(db, "posts", postId), {
        caption: caption.trim(),
        updatedAt: serverTimestamp(),
      });
      onClose();
    } catch (error) {
      console.error("Failed to update post:", error);
      alert("Could not update post. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <h3 className="text-base font-bold text-slate-900">Edit post</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          {image && (
            <div className="h-44 w-full overflow-hidden rounded-xl bg-slate-950">
              <img
                src={image}
                alt="Post preview"
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Caption
            </label>
            <textarea
              rows={3}
              maxLength={2200}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={saving}
              className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              placeholder="Write a caption..."
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-950 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-900 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}