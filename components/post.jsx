"use client";

import React, { useRef, useState } from "react";
import {
  EllipsisHorizontalIcon,
  HeartIcon,
  HandRaisedIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  BookmarkIcon,
  FaceSmileIcon,
} from "@heroicons/react/24/outline";
import {
  HeartIcon as HeartSolid,
  HandRaisedIcon as HandSolid,
  BookmarkIcon as BookmarkSolid,
} from "@heroicons/react/24/solid";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

/* Pill-shaped action: icon + label + optional count */
function ActionPill({ icon, label, count, active, activeClass, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-medium transition active:scale-95 ${
        active ? activeClass : "bg-slate-100 text-slate-700 hover:bg-slate-200/70"
      }`}
    >
      <span className="h-5 w-5">{icon}</span>
      <span>{label}</span>
      {count > 0 && <span className="tabular-nums opacity-70">{count}</span>}
    </button>
  );
}

export default function Post({
  id,
  image,
  username,
  caption,
  profileImg,
  relates = 0,
  supports = 0,
  reflections = 0,
}) {
  const { data: session } = useSession();
  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comment, setComment] = useState("");
  const commentRef = useRef(null);
  const router = useRouter();

  async function sendComment(e) {
    e.preventDefault();
    const commentToSend = comment.trim();
    if (!commentToSend || !id || !session?.user) return;

    setComment("");

    try {
      await addDoc(collection(db, "posts", id, "comments"), {
        comment: commentToSend,
        username:
          session.user.username || session.user.name || "Anonymous",
        userImage: session.user.image || "/image/logo.png",
        timestamp: serverTimestamp(),
      });
    } catch (err) {
      console.error("Failed to post comment:", err);
      setComment(commentToSend);
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-[0_10px_30px_-18px_rgba(30,27,75,0.35)] ring-1 ring-indigo-950/5">
      {/* post header */}
      <div className="flex items-center gap-3 px-4 pb-1 pt-4">
        <img
          src={profileImg}
          alt={username}
          className="h-11 w-11 rounded-full border border-indigo-100 object-cover"
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-indigo-950">
            {username}
          </p>
          <p className="text-xs text-slate-500">shared a story</p>
        </div>

        <button
          type="button"
          aria-label="More options"
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
        >
          <EllipsisHorizontalIcon className="h-6 w-6 cursor-pointer" />
        </button>
      </div>

      {/* story text comes first: the words are the main content */}
      <p className="px-5 pb-4 pt-2 font-serif text-[17px] leading-[1.7] text-slate-800">
        {caption}
      </p>

      {/* post image supports the story */}
      {image && (
        <div className="px-3">
          <img
            className="max-h-[480px] w-full rounded-2xl object-cover"
            src={image}
            alt={`Photo shared by ${username}`}
            onClick={() => router.push("/")}
          />
        </div>
      )}

      {/* Action bar & comment input — hidden when signed out */}
      {session && (
        <>
          <div className="flex items-center gap-2 overflow-x-auto px-4 pb-3 pt-4 scrollbar-none">
            <ActionPill
              icon={
                related ? (
                  <HeartSolid className="h-5 w-5" />
                ) : (
                  <HeartIcon className="h-5 w-5" />
                )
              }
              label="Relate"
              count={relates + (related ? 1 : 0)}
              active={related}
              activeClass="bg-rose-100 text-rose-700"
              onClick={() => setRelated(!related)}
            />
            <ActionPill
              icon={
                supported ? (
                  <HandSolid className="h-5 w-5" />
                ) : (
                  <HandRaisedIcon className="h-5 w-5" />
                )
              }
              label="Support"
              count={supports + (supported ? 1 : 0)}
              active={supported}
              activeClass="bg-teal-100 text-teal-800"
              onClick={() => setSupported(!supported)}
            />
            <ActionPill
              icon={<ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />}
              label="Reflect"
              count={reflections}
              active={false}
              onClick={() => commentRef.current && commentRef.current.focus()}
            />

            <button
              type="button"
              aria-label={saved ? "Remove from saved" : "Save story"}
              aria-pressed={saved}
              onClick={() => setSaved(!saved)}
              className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-indigo-950 transition hover:bg-slate-100 active:scale-95"
            >
              {saved ? (
                <BookmarkSolid className="h-6 w-6" />
              ) : (
                <BookmarkIcon className="h-6 w-6" />
              )}
            </button>
          </div>

          <form
            onSubmit={sendComment}
            className="mx-3 mb-3 flex items-center gap-2 rounded-full bg-[#F3F4FA] pl-3 pr-1.5"
          >
            <FaceSmileIcon className="h-6 w-6 shrink-0 cursor-pointer text-slate-400" />

            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              ref={commentRef}
              className="min-h-[44px] flex-1 border-none bg-transparent text-[15px] text-slate-800 outline-none placeholder:text-slate-400"
              type="text"
              placeholder="Reflect on this story..."
            />

            <button
              type="submit"
              disabled={!comment.trim()}
              className="min-h-[36px] rounded-full bg-indigo-950 px-4 text-sm font-semibold text-white transition hover:bg-indigo-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Post
            </button>
          </form>
        </>
      )}
    </article>
  );
}