"use client";

import { useEffect, useState } from "react";
import {
  XMarkIcon,
  PhotoIcon,
  MapPinIcon,
} from "@heroicons/react/24/outline";

/* -------------------------------------------------------------------------- */
/*  HELPERS                                                                   */
/* -------------------------------------------------------------------------- */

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

function timeAgo(timestamp) {
  const date = toDate(timestamp);
  if (!date) return "Just now";

  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (seconds < 10) return "Just now";
  if (seconds < 60) return "A few seconds ago";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

/* -------------------------------------------------------------------------- */
/*  FULL PHOTO (never cropped)                                                */
/* -------------------------------------------------------------------------- */

function PostImage({ src, alt = "Post photo" }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  // Esc closes the full-screen viewer; page scroll is locked while it's open
  useEffect(() => {
    if (!zoomed) return;

    const onKey = (e) => {
      if (e.key === "Escape") setZoomed(false);
    };

    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [zoomed]);

  if (!src) return null;

  if (failed) {
    return (
      <div className="flex h-48 w-full flex-col items-center justify-center gap-2 bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <PhotoIcon className="h-8 w-8" />
        <span className="text-xs font-medium">This photo couldn't load.</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setZoomed(true)}
        aria-label="View photo full screen"
        className="relative block w-full cursor-zoom-in overflow-hidden bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      >
        {!loaded && (
          <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
        )}

        {/* Blurred copy fills the empty space */}
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl"
        />

        {/* The photo itself: object-contain means nothing is cut off */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`relative mx-auto block max-h-[75vh] min-h-[200px] w-full object-contain transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      </button>

      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-2 sm:p-6"
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="Close photo viewer"
            className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>

          <img
            src={src}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  POST CARD                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Props
 *  - post:    the post document ({ id, caption, image, category, feeling,
 *             location, timestamp, username, profileImg, ... })
 *  - author:  optional live profile ({ username, profileImage }) that
 *             overrides the name and avatar saved on the post
 *  - menu:    optional node shown at the top right (e.g. your "..." button)
 *  - footer:  optional node shown under the photo. Put your existing
 *             like, comment and share buttons here so nothing is lost.
 */
export default function PostCard({ post, author, menu = null, footer = null }) {
  if (!post) return null;

  const name =
    author?.username ||
    post.username ||
    post.authorName ||
    post.author?.username ||
    "User";

  const avatar =
    author?.profileImage ||
    author?.photoURL ||
    post.profileImg ||
    post.authorImage ||
    post.author?.profileImg ||
    "/image/logo.png";

  const when = timeAgo(post.timestamp || post.createdAt);

  return (
    <article className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <header className="flex items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={avatar}
            alt=""
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-violet-500/20"
          />

          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {name}
            </p>

            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span>{when}</span>

              {post.feeling && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>feeling {post.feeling}</span>
                </>
              )}

              {post.location && (
                <>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex items-center gap-0.5">
                    <MapPinIcon className="h-3.5 w-3.5" />
                    {post.location}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        {menu}
      </header>

      {/* Theme + caption */}
      <div className="space-y-2.5 px-4 pb-3 sm:px-5">
        {post.category && (
          <span className="inline-block rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-[#5B32EA] dark:bg-violet-950/60 dark:text-violet-300">
            {post.category}
          </span>
        )}

        {post.caption && (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">
            {post.caption}
          </p>
        )}
      </div>

      {/* Photo (full, never cropped) */}
      {post.image && (
        <PostImage src={post.image} alt={post.caption || `Photo by ${name}`} />
      )}

      {/* Your like / comment / share buttons go here */}
      {footer && <div className="px-4 py-3 sm:px-5">{footer}</div>}
    </article>
  );
}