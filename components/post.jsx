"use client";

import React, { useRef, useState, useEffect } from "react";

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

import {
  addDoc,
  collection,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  doc,
  setDoc,
  deleteDoc,
} from "firebase/firestore";
 

import { db } from "../firebase";
import Moment from "react-moment";

/* ACTION PILL COMPONENT */
function ActionPill({
  icon,
  label,
  count,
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
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition active:scale-95 disabled:opacity-60 ${
        active
          ? activeClass
          : "bg-slate-100 text-slate-700 hover:bg-slate-200/70"
      }`}
    >
      <span className="h-5 w-5">{icon}</span>

      <span>{label}</span>

      {count > 0 && (
        <span className="tabular-nums opacity-70">
          {count}
        </span>
      )}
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

  const router = useRouter();
  const commentRef = useRef(null);

  // USER ID
  const userId =
    session?.user?.id ||
    session?.user?.email;

  // LOCAL STATES
  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);

  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);

  const [relateCount, setRelateCount] = useState(relates);
  const [supportCount, setSupportCount] = useState(supports);

  const [loading, setLoading] = useState({
    relates: false,
    supports: false,
    saves: false,
  });

  // FIRESTORE USER DOCUMENT ID
  const userDocId = userId
    ? encodeURIComponent(userId)
    : null;

  /* REAL-TIME FIRESTORE LISTENERS */
  useEffect(() => {
    if (!id) return;

    const postRef = collection(db, "posts", id, "comments");

    const unsubscribeComments = onSnapshot(
      query(postRef, orderBy("timestamp", "desc")),
      (snapshot) => {
        setComments(snapshot.docs);
      },
      (error) => {
        console.error("Comments error:", error);
      }
    );

    const relatesRef = collection(db, "posts", id, "relates");

    const unsubscribeRelates = onSnapshot(
      relatesRef,
      (snapshot) => {
        setRelateCount(snapshot.size);

        if (userDocId) {
          setRelated(snapshot.docs.some(
            (item) => item.id === userDocId
          ));
        } else {
          setRelated(false);
        }
      },
      (error) => console.error("Relates error:", error)
    );

    const supportsRef = collection(db, "posts", id, "supports");

    const unsubscribeSupports = onSnapshot(
      supportsRef,
      (snapshot) => {
        setSupportCount(snapshot.size);

        if (userDocId) {
          setSupported(snapshot.docs.some(
            (item) => item.id === userDocId
          ));
        } else {
          setSupported(false);
        }
      },
      (error) => console.error("Supports error:", error)
    );

    const savesRef = collection(db, "posts", id, "saves");

    const unsubscribeSaves = onSnapshot(
      savesRef,
      (snapshot) => {
        if (userDocId) {
          setSaved(snapshot.docs.some(
            (item) => item.id === userDocId
          ));
        } else {
          setSaved(false);
        }
      },
      (error) => console.error("Saves error:", error)
    );

    return () => {
      unsubscribeComments();
      unsubscribeRelates();
      unsubscribeSupports();
      unsubscribeSaves();
    };
  }, [id, userDocId]);

  /* TOGGLE RELATE, SUPPORT AND SAVE */
  async function toggleAction(type, active) {
    if (!id || !userDocId || !session?.user) {
      console.error("Please sign in to interact with posts.");
      return;
    }

    if (loading[type]) return;

    setLoading((prev) => ({
      ...prev,
      [type]: true,
    }));

    try {
      const actionRef = doc(
        db,
        "posts",
        id,
        type,
        userDocId
      );

      if (active) {
        await deleteDoc(actionRef);
      } else {
        await setDoc(actionRef, {
          userId,
          username:
            session.user.username ||
            session.user.name ||
            "Anonymous",
          timestamp: serverTimestamp(),
        });
      }
    } catch (error) {
      console.error(`Failed to update ${type}:`, error);
    } finally {
      setLoading((prev) => ({
        ...prev,
        [type]: false,
      }));
    }
  }

  /* SEND COMMENT */
  async function sendComment(e) {
    e.preventDefault();

    const commentToSend = comment.trim();

    if (!commentToSend || !id || !session?.user) return;

    setComment("");

    try {
      await addDoc(
        collection(db, "posts", id, "comments"),
        {
          comment: commentToSend,
          username:
            session.user.username ||
            session.user.name ||
            "Anonymous",
          userImage:
            session.user.image || "/image/logo.png",
          timestamp: serverTimestamp(),
        }
      );
    } catch (error) {
      console.error("Failed to post comment:", error);
      setComment(commentToSend);
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-[0_10px_30px_-18px_rgba(30,27,75,0.35)] ring-1 ring-indigo-950/5">

      {/* POST HEADER */}
      <div className="flex items-center gap-3 px-4 pb-1 pt-4">

        <img
          src={profileImg || "/image/logo.png"}
          alt={username}
          className="h-11 w-11 rounded-full border border-indigo-100 object-cover"
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-indigo-950">
            {username}
          </p>

          <p className="text-xs text-slate-500">
            shared a story
          </p>
        </div>

        <button
          type="button"
          aria-label="More options"
          className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
        >
          <EllipsisHorizontalIcon className="h-6 w-6" />
        </button>
      </div>

      {/* POST CAPTION */}
      <p className="px-5 pb-4 pt-2 font-serif text-[17px] leading-[1.7] text-slate-800">
        {caption}
      </p>

      {/* POST IMAGE */}
      {image && (
        <div className="px-3">
          <div className="aspect-[4/5] max-h-[540px] w-full overflow-hidden rounded-2xl bg-slate-950">
            <img
              className="h-full w-full cursor-pointer object-cover object-center"
              src={image}
              alt={`Photo shared by ${username}`}
              onClick={() => router.push("/")}
            />
          </div>
        </div>
      )}

      {/* COMMENTS BELOW PHOTO */}
      {comments.length > 0 && (
        <div className="mx-5 mt-4 max-h-40 overflow-y-auto scrollbar-none">

          <p className="mb-3 text-sm font-semibold text-indigo-950">
            Comments ({comments.length})
          </p>

          {comments.map((item) => {
            const data = item.data();

            return (
              <div
                key={item.id}
                className="mb-3 flex items-start gap-2"
              >
                <img
                  src={data.userImage || "/image/logo.png"}
                  alt={data.username || "User"}
                  className="h-8 w-8 shrink-0 rounded-full object-cover"
                />

                <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2">

                  <p className="text-sm font-semibold text-indigo-950">
                    {data.username || "Anonymous"}
                  </p>

                  <p className="break-words text-sm text-slate-700">
                    {data.comment}
                  </p>

                  {data.timestamp && (
                    <p className="mt-1 text-xs text-slate-400">
                      <Moment fromNow>
                        {data.timestamp.toDate()}
                      </Moment>
                    </p>
                  )}

                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ACTION BUTTONS */}
      {session && (
        <>
          <div className="flex items-center gap-2 overflow-x-auto px-4 pb-3 pt-4 scrollbar-none">

            {/* RELATE */}
            <ActionPill
              icon={
                related ? (
                  <HeartSolid className="h-5 w-5" />
                ) : (
                  <HeartIcon className="h-5 w-5" />
                )
              }
              label="Relate"
              count={relateCount}
              active={related}
              activeClass="bg-rose-100 text-rose-700"
              disabled={loading.relates}
              onClick={() => toggleAction("relates", related)}
            />

            {/* SUPPORT */}
            <ActionPill
              icon={
                supported ? (
                  <HandSolid className="h-5 w-5" />
                ) : (
                  <HandRaisedIcon className="h-5 w-5" />
                )
              }
              label="Support"
              count={supportCount}
              active={supported}
              activeClass="bg-teal-100 text-teal-800"
              disabled={loading.supports}
              onClick={() => toggleAction("supports", supported)}
            />

            {/* REFLECT */}
            <ActionPill
              icon={
                <ChatBubbleOvalLeftEllipsisIcon className="h-5 w-5" />
              }
              label="Reflect"
              count={comments.length}
              active={false}
              activeClass=""
              onClick={() => commentRef.current?.focus()}
            />

            {/* SAVE */}
            <button
              type="button"
              aria-label={saved ? "Remove from saved" : "Save story"}
              aria-pressed={saved}
              disabled={loading.saves}
              onClick={() => toggleAction("saves", saved)}
              className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-indigo-950 transition hover:bg-slate-100 active:scale-95 disabled:opacity-60"
            >
              {saved ? (
                <BookmarkSolid className="h-6 w-6 text-indigo-950" />
              ) : (
                <BookmarkIcon className="h-6 w-6" />
              )}
            </button>

          </div>

          {/* COMMENT INPUT */}
          <form
            onSubmit={sendComment}
            className="mx-3 mb-3 flex items-center gap-2 rounded-full bg-[#F3F4FA] pl-3 pr-1.5"
          >
            <FaceSmileIcon className="h-6 w-6 shrink-0 text-slate-400" />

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