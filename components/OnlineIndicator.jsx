"use client";

import React, { useEffect, useState } from "react";
import { ref, onValue } from "firebase/database";
import { rtdb } from "@/firebase";

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFLINE = { state: "offline", lastChanged: null };

const DOT_SIZE = {
  sm: "h-2.5 w-2.5",
  md: "h-3.5 w-3.5",
  lg: "h-4 w-4",
};

function formatLastSeen(lastChanged) {
  if (!lastChanged) return "Offline";

  const diffMs = Math.max(0, Date.now() - Number(lastChanged));
  if (diffMs >= DAY_MS) return "Offline";

  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Active just now";
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  return `Active ${Math.floor(diffMin / 60)}h ago`;
}

/* ------------------------------------------------------------------ */
/* Shared presence store: ONE Realtime Database listener per user id,  */
/* no matter how many avatars for that user are on screen.             */
/* ------------------------------------------------------------------ */
const presenceStore = new Map();

function subscribePresence(userId, callback) {
  let entry = presenceStore.get(userId);

  if (!entry) {
    entry = { value: OFFLINE, subs: new Set(), unsub: null };
    const created = entry;

    created.unsub = onValue(
      ref(rtdb, `/status/${userId}`),
      (snap) => {
        created.value = snap.exists() ? snap.val() : OFFLINE;
        created.subs.forEach((fn) => fn(created.value));
      },
      (err) => console.error("Presence listener error:", err)
    );

    presenceStore.set(userId, created);
  }

  entry.subs.add(callback);
  callback(entry.value);

  return () => {
    entry.subs.delete(callback);
    if (entry.subs.size === 0) {
      entry.unsub();
      presenceStore.delete(userId);
    }
  };
}

// Live presence for one user from Realtime Database /status/{userId}
export function usePresence(userId) {
  const [status, setStatus] = useState(OFFLINE);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!userId) {
      setStatus(OFFLINE);
      return;
    }
    return subscribePresence(String(userId), setStatus);
  }, [userId]);

  // Refresh "Active 5m ago" labels once a minute
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const isOnline = status?.state === "online";

  return {
    isOnline,
    lastChanged: status?.lastChanged ?? null,
    label: isOnline ? "Active now" : formatLastSeen(status?.lastChanged),
  };
}

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */

// The dot itself: solid circle, ring, soft pulse while online
function StatusDot({ isOnline, size, label }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`relative inline-flex shrink-0 ${DOT_SIZE[size] || DOT_SIZE.md}`}
    >
      {isOnline && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping"
        />
      )}
      <span
        className={`relative inline-flex h-full w-full rounded-full ring-2 ring-white dark:ring-slate-900 ${
          isOnline ? "bg-emerald-500" : "bg-slate-400 dark:bg-slate-500"
        }`}
      />
    </span>
  );
}

/**
 * variant="dot"  -> just the dot (position it over an avatar). Hidden when offline.
 * variant="text" -> dot + "Active now" / "Active 5m ago"
 * variant="pill" -> same as text inside a rounded pill
 * showOffline    -> show the grey state too (default: false for dot, true otherwise)
 * showText       -> legacy prop, same as variant="text"
 */
export default function OnlineIndicator({
  userId,
  variant = "dot",
  size = "md",
  showOffline,
  showText = false,
  className = "",
}) {
  const { isOnline, label } = usePresence(userId);

  const resolvedVariant = showText ? "text" : variant;
  const displayOffline =
    showOffline !== undefined ? showOffline : resolvedVariant !== "dot";

  if (!userId) return null;
  if (!isOnline && !displayOffline) return null;

  if (resolvedVariant === "dot") {
    return (
      <span className={`inline-flex ${className}`}>
        <StatusDot isOnline={isOnline} size={size} label={label} />
      </span>
    );
  }

  if (resolvedVariant === "pill") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
          isOnline
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        } ${className}`}
      >
        <StatusDot isOnline={isOnline} size="sm" label={label} />
        {label}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <StatusDot isOnline={isOnline} size="sm" label={label} />
      <span
        className={`text-xs font-medium ${
          isOnline
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-slate-500 dark:text-slate-400"
        }`}
      >
        {label}
      </span>
    </span>
  );
}

/**
 * Drop-in avatar with the status dot on its bottom-right edge.
 * Use this everywhere a profile image appears.
 *
 * sizeClass : Tailwind size, e.g. "h-10 w-10"
 * dotSize   : "sm" | "md" | "lg"
 * showOffline: also show a grey dot for offline users
 */
export function AvatarWithStatus({
  userId,
  src,
  alt = "",
  sizeClass = "h-11 w-11",
  dotSize = "md",
  showOffline = false,
  imgClassName = "",
  className = "",
}) {
  return (
    <span className={`relative inline-block shrink-0 ${sizeClass} ${className}`}>
      <img
        src={src || "/image/logo.png"}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={(e) => {
          if (!e.currentTarget.src.endsWith("/image/logo.png")) {
            e.currentTarget.src = "/image/logo.png";
          }
        }}
        className={`h-full w-full rounded-full object-cover ${imgClassName}`}
      />
      <OnlineIndicator
        userId={userId}
        variant="dot"
        size={dotSize}
        showOffline={showOffline}
        className="absolute bottom-0 right-0"
      />
    </span>
  );
}