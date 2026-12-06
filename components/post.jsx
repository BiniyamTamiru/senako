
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

import {
  notifyOnComment,
  notifyOnReaction,
} from "@/lib/notifications";

import Moment from "react-moment";
import UpdatePost from "./updatePost";

// --------------------------------------------------
// ACTION BUTTON
// --------------------------------------------------

function ActionPill({
  icon,
  label,
  count,
  active,
  activeClass,
  onClick,
  onCountClick,
  disabled,
}) {
  return (
    <div className="inline-flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={active}
        className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-medium transition active:scale-95 disabled:opacity-60 ${
          active
            ? activeClass
            : "bg-slate-100 text-slate-700 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700/80"
        }`}
      >
        <span className="h-5 w-5">{icon}</span>
        <span>{label}</span>
      </button>

      {count > 0 && (
        <button
          type="button"
          onClick={onCountClick}
          disabled={!onCountClick}
          aria-label={`See ${count} people who ${label.toLowerCase()}`}
          className="min-h-[40px] rounded-full px-2 text-sm font-semibold tabular-nums text-slate-500 transition hover:bg-slate-100 hover:text-indigo-700 disabled:cursor-default dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-violet-400"
        >
          {count}
        </button>
      )}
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
  timestamp = null,
}) {
  const router = useRouter();
  const commentRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [authorProfile, setAuthorProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [related, setRelated] = useState(false);
  const [supported, setSupported] = useState(false);
  const [saved, setSaved] = useState(false);

  const [relateCount, setRelateCount] = useState(relates);
  const [supportCount, setSupportCount] = useState(supports);

  const [comment, setComment] = useState("");
  const [comments, setComments] = useState([]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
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

          setUserProfile(
            snap.exists() ? snap.data() : null
          );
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
        setAuthorProfile(
          snap.exists() ? snap.data() : null
        );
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

  const isOwner = Boolean(
    uid && userId && uid === userId
  );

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
  // SCROLL TO TARGETED POST
  // --------------------------------------------------

  useEffect(() => {
    if (!id || typeof window === "undefined") return;

    const params = new URLSearchParams(
      window.location.search
    );

    if (params.get("post") === id) {
      setIsTargeted(true);

      const element = document.getElementById(`post-${id}`);

      element?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });

      const timer = setTimeout(
        () => setIsTargeted(false),
        2500
      );

      return () => clearTimeout(timer);
    }
  }, [id]);

  // --------------------------------------------------
  // LIVE COMMENTS AND REACTIONS
  // --------------------------------------------------

  useEffect(() => {
    if (!id) return;

    // Comments are publicly readable in your rules.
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

    // Wait until Firebase has finished checking authentication.
    if (authLoading) {
      return () => unsubscribeComments();
    }

    // Only signed-in users can read reaction collections.
    if (uid) {
      unsubscribeRelates = onSnapshot(
        collection(db, "posts", id, "relates"),
        (snapshot) => {
          setRelateCount(snapshot.size);

          setRelated(
            snapshot.docs.some((item) => item.id === uid)
          );
        },
        (error) => {
          console.error("Relates error:", error);
        }
      );

      unsubscribeSupports = onSnapshot(
        collection(db, "posts", id, "supports"),
        (snapshot) => {
          setSupportCount(snapshot.size);

          setSupported(
            snapshot.docs.some((item) => item.id === uid)
          );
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

    const saveDocRef = doc(
      db,
      "posts",
      id,
      "saves",
      uid
    );

    const unsubscribe = onSnapshot(
      saveDocRef,
      (snap) => setSaved(snap.exists()),
      (error) => console.error("Saves error:", error)
    );

    return () => unsubscribe();
  }, [id, uid, authLoading]);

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

    const reactionQuery = collection(
      db,
      "posts",
      id,
      selectedReaction
    );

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
    } catch (error) {
      console.error("Failed to delete post:", error);
      alert("Could not delete post. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  // --------------------------------------------------
  // RELATE, SUPPORT AND SAVE
  // --------------------------------------------------

  async function toggleAction(type, active) {
    if (!id || !uid || !currentUser || authLoading) return;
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
        uid
      );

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
      setLoading((prev) => ({
        ...prev,
        [type]: false,
      }));
    }
  }

  // --------------------------------------------------
  // SEND COMMENT
  // --------------------------------------------------

  async function sendComment(e) {
    e.preventDefault();

    const commentToSend = comment.trim();

    if (!commentToSend || !id || !uid || !currentUser) {
      return;
    }

    setComment("");

    try {
      await addDoc(
        collection(db, "posts", id, "comments"),
        {
          comment: commentToSend,
          userId: uid,
          username: actorUsername,
          userImage: actorImage,
          timestamp: serverTimestamp(),
        }
      );

      await notifyOnComment({
        postId: id,
        postOwnerId: userId,
        postImage: image || null,
        commentText: commentToSend,
        author: {
          uid,
          username: actorUsername,
          profileImg: actorImage,
        },
      });
    } catch (error) {
      console.error("Failed to post comment:", error);
      setComment(commentToSend);
    }
  }

  function closeReactionModal() {
    setSelectedReaction(null);
  }

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <article
      id={`post-${id}`}
      className={`overflow-hidden rounded-3xl bg-white shadow-[0_10px_30px_-18px_rgba(30,27,75,0.35)] ring-1 transition-colors dark:bg-slate-900 dark:shadow-none ${
        isTargeted
          ? "ring-2 ring-indigo-500"
          : "ring-indigo-950/5 dark:ring-slate-800"
      }`}
    >
      {/* POST HEADER */}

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
            onError={(e) => {
              e.currentTarget.src = "/image/logo.png";
            }}
            className="h-11 w-11 shrink-0 rounded-full border border-indigo-100 object-cover dark:border-slate-700"
          />

          <div className="min-w-0 flex-1">
            <p
              className={`truncate text-[15px] font-semibold text-indigo-950 dark:text-white ${
                userId ? "hover:underline" : ""
              }`}
            >
              {liveAuthorName}
            </p>

            <p className="flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <span>shared a story</span>
            </p>
          </div>
        </div>

        {/* POST MENU */}

        <div className="relative">
          <button
            type="button"
            aria-label="More options"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <EllipsisHorizontalIcon className="h-6 w-6" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-12 z-30 w-44 overflow-hidden rounded-2xl border border-slate-100 bg-white py-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-emerald-600" />
                    <span className="text-emerald-700">
                      Link copied!
                    </span>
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
                    className="flex w-full items-center px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Edit post
                  </button>

                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeletePost}
                    className="flex w-full items-center px-4 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    {deleting ? "Deleting..." : "Delete post"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* POST TIME */}

      {timestamp?.toDate && (
        <p className="px-5 pb-2 text-xs text-slate-400 dark:text-slate-500">
          <Moment fromNow>{timestamp.toDate()}</Moment>
        </p>
      )}

      {/* CAPTION */}

      {caption && (
        <p className="px-5 pb-4 pt-2 font-serif text-[17px] leading-[1.7] text-slate-800 dark:text-slate-200">
          {caption}
        </p>
      )}

      {/* IMAGE */}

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

      {/* COMMENTS */}

      {comments.length > 0 && (
        <div className="mx-5 mt-4 max-h-40 overflow-y-auto scrollbar-none">
          <p className="mb-3 text-sm font-semibold text-indigo-950 dark:text-slate-200">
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
                  referrerPolicy="no-referrer"
                  onClick={() => openUserProfile(data.userId)}
                  className={`h-8 w-8 shrink-0 rounded-full object-cover ${
                    data.userId ? "cursor-pointer" : ""
                  }`}
                />

                <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-800/90">
                  <p
                    onClick={() => openUserProfile(data.userId)}
                    className={`text-sm font-semibold text-indigo-950 dark:text-slate-100 ${
                      data.userId
                        ? "cursor-pointer hover:underline"
                        : ""
                    }`}
                  >
                    {data.username || "User"}
                  </p>

                  <p className="break-words text-sm text-slate-700 dark:text-slate-300">
                    {data.comment}
                  </p>

                  {data.timestamp?.toDate && (
                    <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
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

      {/* POST ACTIONS */}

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
              activeClass="bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300"
              disabled={loading.relates}
              onClick={() => toggleAction("relates", related)}
              onCountClick={() => setSelectedReaction("relates")}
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
              activeClass="bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-300"
              disabled={loading.supports}
              onClick={() => toggleAction("supports", supported)}
              onCountClick={() => setSelectedReaction("supports")}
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
              onCountClick={() => commentRef.current?.focus()}
            />

            <button
              type="button"
              aria-label={saved ? "Remove from saved" : "Save story"}
              aria-pressed={saved}
              disabled={loading.saves}
              onClick={() => toggleAction("saves", saved)}
              className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-indigo-950 transition hover:bg-slate-100 active:scale-95 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {saved ? (
                <BookmarkSolid className="h-6 w-6 text-indigo-950 dark:text-violet-400" />
              ) : (
                <BookmarkIcon className="h-6 w-6" />
              )}
            </button>
          </div>

          {/* COMMENT INPUT */}

          <form
            onSubmit={sendComment}
            className="mx-3 mb-3 flex items-center gap-2 rounded-full bg-[#F3F4FA] pl-3 pr-1.5 dark:bg-slate-800"
          >
            <FaceSmileIcon className="h-6 w-6 shrink-0 text-slate-400" />

            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              ref={commentRef}
              className="min-h-[44px] flex-1 border-none bg-transparent text-[15px] text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-400"
              type="text"
              placeholder="Reflect on this story..."
            />

            <button
              type="submit"
              disabled={!comment.trim()}
              className="min-h-[36px] rounded-full bg-indigo-950 px-4 text-sm font-semibold text-white transition hover:bg-indigo-900 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
            >
              Post
            </button>
          </form>
        </>
      )}

      {/* PEOPLE WHO REACTED MODAL */}

      {selectedReaction && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={closeReactionModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reaction-modal-title"
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h3
                  id="reaction-modal-title"
                  className="text-lg font-bold text-indigo-950 dark:text-white"
                >
                  {selectedReaction === "relates"
                    ? "People who related"
                    : "People who supported"}
                </h3>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {reactionUsers.length} people
                </p>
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

            <div className="max-h-[400px] overflow-y-auto p-4">
              {loadingReactionUsers ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Loading people...
                </p>
              ) : reactionUsers.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Nobody has reacted yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {reactionUsers.map((person) => (
                    <button
                      type="button"
                      key={person.id}
                      onClick={() => {
                        closeReactionModal();
                        openUserProfile(person.userId || person.id);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <img
                        src={
                          person.profileImg ||
                          person.userImage ||
                          "/image/logo.png"
                        }
                        alt={person.username || "User"}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-indigo-950 dark:text-white">
                          {person.username || "User"}
                        </p>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {selectedReaction === "relates"
                            ? "Related to this story"
                            : "Supported this story"}
                        </p>
                      </div>

                      <span className="text-lg">
                        {selectedReaction === "relates" ? "❤️" : "🙌"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
