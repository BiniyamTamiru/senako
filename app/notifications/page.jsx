"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  ArrowLeftIcon,
  BellIcon,
  AtSymbolIcon,
  SparklesIcon,
  ChatBubbleLeftIcon,
  UserPlusIcon,
  UsersIcon,
  HeartIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";

export default function NotificationsPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (!user) router.push("/auth/signin");
    });
    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!currentUser?.uid) return;

    const q = query(
      collection(db, "users", currentUser.uid, "notifications"),
      orderBy("createdAt", "desc")
    );

    const unsub = onSnapshot(q, (snap) => {
      setNotifications(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });

    return () => unsub();
  }, [currentUser?.uid]);

  async function handleOpenNotification(notif) {
    if (!currentUser?.uid) return;

    if (!notif.read) {
      await updateDoc(
        doc(db, "users", currentUser.uid, "notifications", notif.id),
        { read: true }
      );
    }

    if (notif.postId) {
      router.push(`/?post=${notif.postId}`);
    } else if (notif.targetUserId) {
      router.push(`/profile/${notif.targetUserId}`);
    }
  }

  async function handleMarkAllRead() {
    if (!currentUser?.uid) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;

    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(
        doc(db, "users", currentUser.uid, "notifications", n.id),
        { read: true }
      );
    });
    await batch.commit();
  }

  function formatLabel(notif) {
    switch (notif.type) {
      case "new_follower":
        return "started following you";
      case "mutual_follow":
        return "and you are now mutual friends";
      case "mutual_post":
        return "shared a new post (mutual friend)";
      case "comment_post":
        return "commented on your post";
      case "reaction_post":
        return `reacted (${notif.reactionType || "like"}) to your post`;
      case "mention_post":
        return "mentioned you in a post";
      case "mention_comment":
        return "mentioned you in a comment";
      default:
        return "sent you an update";
    }
  }

  function renderBadgeIcon(type) {
    switch (type) {
      case "comment_post":
        return <ChatBubbleLeftIcon className="h-3 w-3" />;
      case "mention_post":
      case "mention_comment":
        return <AtSymbolIcon className="h-3 w-3" />;
      case "mutual_follow":
        return <UsersIcon className="h-3 w-3" />;
      case "new_follower":
        return <UserPlusIcon className="h-3 w-3" />;
      case "reaction_post":
        return <HeartIcon className="h-3 w-3" />;
      default:
        return <SparklesIcon className="h-3 w-3" />;
    }
  }

  function badgeColor(type) {
    switch (type) {
      case "comment_post":
        return "bg-sky-500";
      case "mention_post":
      case "mention_comment":
        return "bg-[#4F26E2]";
      case "mutual_follow":
        return "bg-violet-600";
      case "new_follower":
        return "bg-amber-500";
      case "reaction_post":
        return "bg-rose-500";
      default:
        return "bg-emerald-500";
    }
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 pb-24">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/")}
            aria-label="Back to Home"
            className="group inline-flex min-h-[38px] items-center gap-2 rounded-full border border-indigo-200/80 bg-white/90 pl-2 pr-3.5 py-1.5 text-xs font-bold text-indigo-950 shadow-xs backdrop-blur-xs transition-all duration-200 hover:-translate-x-0.5 hover:border-[#5B32EA]/40 hover:bg-gradient-to-r hover:from-violet-50 hover:to-indigo-50 hover:text-[#4F26E2] hover:shadow-sm active:scale-95 dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-100 dark:hover:border-violet-500/40 dark:hover:from-violet-950/70 dark:hover:to-indigo-950/70 dark:hover:text-violet-300"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet-100/90 text-[#5B32EA] transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:bg-[#5B32EA] group-hover:text-white dark:bg-violet-950 dark:text-violet-300 dark:group-hover:bg-violet-600 dark:group-hover:text-white">
              <ArrowLeftIcon className="h-3.5 w-3.5 stroke-[2.5]" />
            </span>
            <span>Home</span>
          </button>

          <h1 className="text-xl font-extrabold text-indigo-950">
            Notifications
          </h1>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3.5 py-1.5 text-xs font-semibold text-violet-900 transition hover:bg-violet-200"
          >
            <CheckIcon className="h-3.5 w-3.5" />
            <span>Mark all read ({unreadCount})</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white p-8 text-center text-sm text-slate-400 shadow-xs">
          Loading notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="flex flex-col items-center rounded-3xl bg-white p-12 text-center shadow-xs">
          <BellIcon className="mb-2 h-10 w-10 text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Mutual follows, friend posts, comments, and @mentions will show up
            here.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {notifications.map((notif) => (
            <button
              key={notif.id}
              type="button"
              onClick={() => handleOpenNotification(notif)}
              className={`flex w-full items-center gap-3.5 rounded-2xl p-3.5 text-left transition ${
                notif.read
                  ? "bg-white/80 hover:bg-white"
                  : "bg-violet-50/95 ring-1 ring-violet-200 hover:bg-violet-100/70"
              }`}
            >
              <div className="relative shrink-0">
                <img
                  src={notif.actorAvatar || "/image/logo.png"}
                  alt={notif.actorName || "User"}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-full border border-slate-200 object-cover"
                />
                <span
                  className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full text-white ring-2 ring-white ${badgeColor(
                    notif.type
                  )}`}
                >
                  {renderBadgeIcon(notif.type)}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-800">
                  <span className="font-bold text-indigo-950">
                    {notif.actorName || "Someone"}
                  </span>{" "}
                  {formatLabel(notif)}
                </p>
                {notif.snippet && (
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    &ldquo;{notif.snippet}&rdquo;
                  </p>
                )}
              </div>

              {notif.postImage && (
                <img
                  src={notif.postImage}
                  alt="Post preview"
                  className="h-11 w-11 shrink-0 rounded-xl object-cover"
                />
              )}

              {!notif.read && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#4F26E2]" />
              )}
            </button>
          ))}
        </div>
      )}
    </main>
  );
}