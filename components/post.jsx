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
import Moment from "react-moment";
import UpdatePost from "./updatePost";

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
        <span className="tabular-nums opacity-70">{count}</span>
      )}
    </button>
  );
}

export default function Post({
  id,
  userId,
  image,
  username,
  caption,
  profileImg,
  relates = 0,
  supports = 0,
}) {
  const router = useRouter();
  const commentRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authorProfile, setAuthorProfile] = useState(null);

  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);

  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);

  const [relateCount, setRelateCount] = useState(relates);
  const [supportCount, setSupportCount] = useState(supports);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isTargeted, setIsTargeted] = useState(false);

  const [loading, setLoading] = useState({
    relates: false,
    supports: false,
    saves: false,
  });

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);

      if (!user) {
        setUserProfile(null);
        return;
      }

      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists()) {
          setUserProfile(snap.data());
        }
      } catch (err) {
        console.error("Failed to load user profile:", err);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // Live listener for post author's profile so changes reflect immediately
  useEffect(() => {
    if (!userId) {
      setAuthorProfile(null);
      return;
    }

    const unsubAuthor = onSnapshot(doc(db, "users", userId), (snap) => {
      if (snap.exists()) {
        setAuthorProfile(snap.data());
      } else {
        setAuthorProfile(null);
      }
    });

    return () => unsubAuthor();
  }, [userId]);

  const uid = currentUser?.uid || null;
  const isOwner = Boolean(uid && userId && uid === userId);

  const liveAuthorAvatar =
    authorProfile?.profileImage ||
    authorProfile?.photoURL ||
    profileImg ||
    "/image/logo.png";

  const liveAuthorName = authorProfile?.username || username || "Anonymous";

  const actorUsername =
    userProfile?.username ||
    currentUser?.displayName ||
    currentUser?.email?.split("@")[0] ||
    "Anonymous";
  const actorImage =
    userProfile?.profileImage ||
    currentUser?.photoURL ||
    "/image/logo.png";

  function openUserProfile(targetId) {
    if (!targetId) return;
    if (uid && targetId === uid) {
      router.push("/profile");
    } else {
      router.push(`/profile/${targetId}`);
    }
  }

  useEffect(() => {
    if (!id || typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("post") === id) {
      setIsTargeted(true);
      const element = document.getElementById(`post-${id}`);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });

      const timer = setTimeout(() => setIsTargeted(false), 2500);
      return () => clearTimeout(timer);
    }
  }, [id]);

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

    const unsubscribeRelates = onSnapshot(
      collection(db, "posts", id, "relates"),
      (snapshot) => {
        setRelateCount(snapshot.size);
        setRelated(uid ? snapshot.docs.some((item) => item.id === uid) : false);
      },
      (error) => console.error("Relates error:", error)
    );

    const unsubscribeSupports = onSnapshot(
      collection(db, "posts", id, "supports"),
      (snapshot) => {
        setSupportCount(snapshot.size);
        setSupported(uid ? snapshot.docs.some((item) => item.id === uid) : false);
      },
      (error) => console.error("Supports error:", error)
    );

    return () => {
      unsubscribeComments();
      unsubscribeRelates();
      unsubscribeSupports();
    };
  }, [id, uid]);

  useEffect(() => {
    if (!id || !uid) {
      setSaved(false);
      return;
    }

    const saveDocRef = doc(db, "posts", id, "saves", uid);

    const unsubscribeSave = onSnapshot(
      saveDocRef,
      (docSnap) => {
        setSaved(docSnap.exists());
      },
      (error) => {
        console.error("Saves error:", error);
      }
    );

    return () => unsubscribeSave();
  }, [id, uid]);

  async function handleCopyLink() {
    if (!id || typeof window === "undefined") return;

    const postUrl = `${window.location.origin}/?post=${id}`;

    try {
      await navigator.clipboard.writeText(postUrl);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setMenuOpen(false);
      }, 1200);
    } catch {
      const input = document.createElement("input");
      input.value = postUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setMenuOpen(false);
      }, 1200);
    }
  }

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

  async function toggleAction(type, active) {
    if (!id || !uid || !currentUser) return;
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
          timestamp: serverTimestamp(),
        });
      }
    } catch (error) {
      console.error(`Failed to update ${type}:`, error);
    } finally {
      setLoading((prev) => ({ ...prev, [type]: false }));
    }
  }

  async function sendComment(e) {
    e.preventDefault();

    const commentToSend = comment.trim();
    if (!commentToSend || !id || !uid || !currentUser) return;

    setComment("");

    try {
      await addDoc(collection(db, "posts", id, "comments"), {
        comment: commentToSend,
        userId: uid,
        username: actorUsername,
        userImage: actorImage,
        timestamp: serverTimestamp(),
      });
    } catch (error) {
      console.error("Failed to post comment:", error);
      setComment(commentToSend);
    }
  }

  return (
    <article
      id={`post-${id}`}
      className={`overflow-hidden rounded-3xl bg-white shadow-[0_10px_30px_-18px_rgba(30,27,75,0.35)] ring-1 transition ${
        isTargeted ? "ring-2 ring-indigo-500" : "ring-indigo-950/5"
      }`}
    >
      <div className="flex items-center gap-3 px-4 pb-1 pt-4">
        <div
          onClick={() => openUserProfile(userId)}
          className={`flex min-w-0 flex-1 items-center gap-3 ${
            userId ? "cursor-pointer" : ""
          }`}
        >
          <img
            src={liveAuthorAvatar}
            alt={liveAuthorName}
            referrerPolicy="no-referrer"
            className="h-11 w-11 shrink-0 rounded-full border border-indigo-100 object-cover"
          />

          <div className="min-w-0 flex-1">
            <p
              className={`truncate text-[15px] font-semibold text-indigo-950 ${
                userId ? "hover:underline" : ""
              }`}
            >
              {liveAuthorName}
            </p>
            <p className="text-xs text-slate-500">shared a story</p>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label="More options"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
          >
            <EllipsisHorizontalIcon className="h-6 w-6" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-12 z-30 w-44 overflow-hidden rounded-2xl border border-slate-100 bg-white py-1.5 shadow-xl">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-700">Link copied!</span>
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
                    className="flex w-full items-center px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit post
                  </button>

                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeletePost}
                    className="flex w-full items-center px-4 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    {deleting ? "Deleting..." : "Delete post"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <p className="px-5 pb-4 pt-2 font-serif text-[17px] leading-[1.7] text-slate-800">
        {caption}
      </p>

      {image && (
        <div className="px-3">
          <div className="aspect-[4/5] max-h-[540px] w-full overflow-hidden rounded-2xl bg-slate-950">
            <img
              className="h-full w-full object-cover object-center"
              src={image}
              alt={`Photo shared by ${liveAuthorName}`}
            />
          </div>
        </div>
      )}

      {comments.length > 0 && (
        <div className="mx-5 mt-4 max-h-40 overflow-y-auto scrollbar-none">
          <p className="mb-3 text-sm font-semibold text-indigo-950">
            Comments ({comments.length})
          </p>

          {comments.map((item) => {
            const data = item.data();

            return (
              <div key={item.id} className="mb-3 flex items-start gap-2">
                <img
                  src={data.userImage || "/image/logo.png"}
                  alt={data.username || "User"}
                  referrerPolicy="no-referrer"
                  onClick={() => openUserProfile(data.userId)}
                  className={`h-8 w-8 shrink-0 rounded-full object-cover ${
                    data.userId ? "cursor-pointer" : ""
                  }`}
                />

                <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2">
                  <p
                    onClick={() => openUserProfile(data.userId)}
                    className={`text-sm font-semibold text-indigo-950 ${
                      data.userId ? "cursor-pointer hover:underline" : ""
                    }`}
                  >
                    {data.username || "Anonymous"}
                  </p>
                  <p className="break-words text-sm text-slate-700">
                    {data.comment}
                  </p>
                  {data.timestamp && (
                    <p className="mt-1 text-xs text-slate-400">
                      <Moment fromNow>{data.timestamp.toDate()}</Moment>
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {currentUser && (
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
              count={relateCount}
              active={related}
              activeClass="bg-rose-100 text-rose-700"
              disabled={loading.relates}
              onClick={() => toggleAction("relates", related)}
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
              count={supportCount}
              active={supported}
              activeClass="bg-teal-100 text-teal-800"
              disabled={loading.supports}
              onClick={() => toggleAction("supports", supported)}
            />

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