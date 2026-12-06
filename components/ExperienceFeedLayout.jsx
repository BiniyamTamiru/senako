"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  PlusIcon,
  ChevronRightIcon,
  PhotoIcon,
  VideoCameraIcon,
  FaceSmileIcon,
  UserPlusIcon,
  PaperAirplaneIcon,
  EllipsisHorizontalIcon,
  GlobeAmericasIcon,
  HandThumbUpIcon,
  ChatBubbleOvalLeftIcon,
  ShareIcon,
  BookmarkIcon,
  SparklesIcon,
  FireIcon,
} from "@heroicons/react/24/outline";
import { HandThumbUpIcon as ThumbUpSolid } from "@heroicons/react/24/solid";
import { auth, db } from "@/firebase";
import { useModalStore } from "@/store/modalStore";
import {
  notifyOnComment,
  notifyOnFollow,
  notifyOnReaction,
} from "@/lib/notifications";
import MentionInput from "./MentionInput";
import MentionText from "./MentionText";

const SUGGESTED_ITEMS = [
  {
    id: "dev-life",
    username: "Developer Life",
    subtitle: "New to Senako",
    profileImg: "/image/logo.png",
  },
  {
    id: "nature-lovers",
    username: "Nature Lovers",
    subtitle: "Share the beauty",
    profileImg: "/image/logo.png",
  },
  {
    id: "church-family",
    username: "Church Family",
    subtitle: "Faith & Love",
    profileImg: "/image/logo.png",
  },
];

const TRENDING_TOPICS = [
  { tag: "#SenakoLife", count: "12.5K posts" },
  { tag: "#GoodVibes", count: "8.9K posts" },
  { tag: "#MyJourney", count: "6.7K posts" },
];

export default function ExperienceFeedLayout({ onOpenStory }) {
  const router = useRouter();
  const openModal = useModalStore((state) => state.openModal);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [stories, setStories] = useState([]);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [likedPostIds, setLikedPostIds] = useState(new Set());
  const [openCommentsPostId, setOpenCommentsPostId] = useState(null);
  const [commentsByPost, setCommentsByPost] = useState({});
  const [commentDraft, setCommentDraft] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      setFollowingIds(new Set());
      return;
    }

    const unsubProfile = onSnapshot(
      doc(db, "users", currentUser.uid),
      (snap) => {
        setUserProfile(snap.exists() ? snap.data() : null);
      }
    );

    const unsubFollowing = onSnapshot(
      collection(db, "users", currentUser.uid, "following"),
      (snap) => setFollowingIds(new Set(snap.docs.map((d) => d.id)))
    );

    return () => {
      unsubProfile();
      unsubFollowing();
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    const qPosts = query(collection(db, "posts"), orderBy("timestamp", "desc"));
    const unsubPosts = onSnapshot(qPosts, (snap) => {
      setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const qStories = query(
      collection(db, "stories"),
      orderBy("createdAt", "desc")
    );
    const unsubStories = onSnapshot(qStories, (snap) => {
      setStories(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubPosts();
      unsubStories();
    };
  }, []);

  useEffect(() => {
    if (!openCommentsPostId) return;

    const qComments = query(
      collection(db, "posts", openCommentsPostId, "comments"),
      orderBy("createdAt", "asc")
    );

    const unsubComments = onSnapshot(qComments, (snap) => {
      setCommentsByPost((prev) => ({
        ...prev,
        [openCommentsPostId]: snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })),
      }));
    });

    return () => unsubComments();
  }, [openCommentsPostId]);

  function getAuthorPayload() {
    if (!currentUser) return null;
    return {
      uid: currentUser.uid,
      username:
        userProfile?.username ||
        userProfile?.name ||
        currentUser.displayName ||
        currentUser.email?.split("@")[0] ||
        "User",
      profileImg:
        userProfile?.profileImage ||
        userProfile?.photoURL ||
        currentUser.photoURL ||
        "/image/logo.png",
    };
  }

  async function handleFollowSuggested(person) {
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    if (person.id === currentUser.uid) return;

    const myFollowingRef = doc(
      db,
      "users",
      currentUser.uid,
      "following",
      person.id
    );
    const theirFollowersRef = doc(
      db,
      "users",
      person.id,
      "followers",
      currentUser.uid
    );

    const isAlreadyFollowing = followingIds.has(person.id);
    const author = getAuthorPayload();

    if (isAlreadyFollowing) {
      await Promise.all([
        deleteDoc(myFollowingRef),
        deleteDoc(theirFollowersRef),
      ]);
    } else {
      await Promise.all([
        setDoc(myFollowingRef, {
          userId: person.id,
          username: person.username,
          profileImg: person.profileImg,
          followedAt: serverTimestamp(),
        }),
        setDoc(theirFollowersRef, {
          userId: currentUser.uid,
          username: author.username,
          profileImg: author.profileImg,
          followedAt: serverTimestamp(),
        }),
      ]);

      await notifyOnFollow({
        actor: author,
        targetUserId: person.id,
      });
    }
  }

  async function handleToggleLike(post) {
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }

    const nextLiked = new Set(likedPostIds);
    const alreadyLiked = nextLiked.has(post.id);

    if (alreadyLiked) {
      nextLiked.delete(post.id);
    } else {
      nextLiked.add(post.id);
      await notifyOnReaction({
        postId: post.id,
        postOwnerId: post.userId,
        postImage: post.image || null,
        reactionType: "like",
        author: getAuthorPayload(),
      });
    }

    setLikedPostIds(nextLiked);
  }

  async function handleAddComment(e, post) {
    e.preventDefault();
    if (!currentUser?.uid) {
      router.push("/auth/signin");
      return;
    }
    const trimmed = commentDraft.trim();
    if (!trimmed || submittingComment) return;

    const author = getAuthorPayload();

    try {
      setSubmittingComment(true);
      await addDoc(collection(db, "posts", post.id, "comments"), {
        userId: currentUser.uid,
        username: author.username,
        profileImg: author.profileImg,
        comment: trimmed,
        createdAt: serverTimestamp(),
      });

      await notifyOnComment({
        postId: post.id,
        postOwnerId: post.userId,
        postImage: post.image || null,
        commentText: trimmed,
        author,
      });

      setCommentDraft("");
    } catch (err) {
      console.error("Failed to post comment:", err);
    } finally {
      setSubmittingComment(false);
    }
  }

  const myAvatar =
    userProfile?.profileImage || currentUser?.photoURL || "/image/logo.png";

  return (
    <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-6 px-3 py-5 sm:px-5 lg:grid-cols-[minmax(0,1fr)_310px]">
      {/* CENTER FEED COLUMN */}
      <div className="min-w-0 space-y-5">
        {/* STORIES ROW */}
        <section
          aria-label="Stories"
          className="flex items-center gap-3.5 overflow-x-auto rounded-3xl border border-indigo-950/5 bg-white/90 px-4 py-3.5 shadow-xs backdrop-blur-xs transition-colors dark:border-slate-800 dark:bg-slate-900/90"
        >
          <button
            type="button"
            onClick={() =>
              currentUser
                ? onOpenStory?.() || openModal()
                : router.push("/auth/signin")
            }
            className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-[#6D4AFF] bg-violet-50 text-[#5B32EA] transition hover:bg-violet-100 dark:border-violet-500 dark:bg-violet-950/50 dark:text-violet-300 dark:hover:bg-violet-950">
              <PlusIcon className="h-6 w-6 stroke-[2.5]" />
            </span>
            <span className="w-full truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Add Story
            </span>
          </button>

          {stories.slice(0, 7).map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => onOpenStory?.(story)}
              className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-tr from-amber-400 via-fuchsia-500 to-violet-600 p-[2.5px]">
                <img
                  src={story.image || story.profileImg || "/image/logo.png"}
                  alt={story.username || "Story"}
                  referrerPolicy="no-referrer"
                  className="h-full w-full rounded-full border-2 border-white object-cover dark:border-slate-900"
                />
              </span>
              <span className="w-full truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">
                {story.username || "Story"}
              </span>
            </button>
          ))}

          <button
            type="button"
            aria-label="More stories"
            onClick={() => router.push("/explore")}
            className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-violet-50 hover:text-[#5B32EA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </section>

        {/* LIFE EXPERIENCE COMPOSER */}
        <section className="rounded-3xl border border-indigo-950/5 bg-white/95 p-4 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <img
              src={myAvatar}
              alt="Your avatar"
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-violet-100 dark:ring-violet-900"
            />

            <button
              type="button"
              onClick={() =>
                currentUser ? openModal() : router.push("/auth/signin")
              }
              className="flex-1 rounded-full bg-gradient-to-r from-[#F4F2FF] to-[#EEF0FF] px-4 py-2.5 text-left text-sm text-slate-500 transition hover:from-violet-100/70 hover:to-indigo-100/70 dark:from-slate-800 dark:to-slate-800/90 dark:text-slate-400 dark:hover:from-slate-800/80 dark:hover:to-slate-700/80"
            >
              What&apos;s on your mind?
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
              <button
                type="button"
                onClick={() =>
                  currentUser ? openModal() : router.push("/auth/signin")
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-violet-50 hover:text-[#5B32EA] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-violet-300"
              >
                <PhotoIcon className="h-4 w-4 text-[#6D4AFF] dark:text-violet-400" />
                <span>Photo</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  currentUser ? openModal() : router.push("/auth/signin")
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-pink-50 hover:text-pink-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-pink-400"
              >
                <VideoCameraIcon className="h-4 w-4 text-pink-500" />
                <span>Video</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  currentUser ? openModal() : router.push("/auth/signin")
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-amber-50 hover:text-amber-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-amber-400"
              >
                <FaceSmileIcon className="h-4 w-4 text-amber-500" />
                <span>Feeling</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  currentUser ? openModal() : router.push("/auth/signin")
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
              >
                <UserPlusIcon className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                <span>Tag Friends</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                currentUser ? openModal() : router.push("/auth/signin")
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#5B32EA] to-[#7448FF] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <PaperAirplaneIcon className="h-3.5 w-3.5" />
              <span>Post</span>
            </button>
          </div>
        </section>

        {/* EXPERIENCE POSTS STREAM */}
        {posts.map((post) => {
          const isLiked = likedPostIds.has(post.id);
          const commentsOpen = openCommentsPostId === post.id;
          const postComments = commentsByPost[post.id] || [];

          return (
            <article
              key={post.id}
              id={`post-${post.id}`}
              className="overflow-hidden rounded-3xl border border-indigo-950/5 bg-white shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900"
            >
              {/* Post Header */}
              <div className="flex items-center justify-between px-4 pt-4 pb-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      router.push(
                        post.userId === currentUser?.uid
                          ? "/profile"
                          : `/profile/${post.userId}`
                      )
                    }
                    className="h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-violet-100 dark:ring-violet-900"
                  >
                    <img
                      src={post.profileImg || "/image/logo.png"}
                      alt={post.username || "Author"}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>

                  <div>
                    <p className="text-sm font-bold text-[#1E1648] dark:text-white">
                      {post.username || "Senako Member"}
                    </p>
                    <div className="flex items-center gap-1 text-[11px] text-slate-400">
                      <span>2h ago</span>
                      <span>•</span>
                      <GlobeAmericasIcon className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Post options"
                  className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <EllipsisHorizontalIcon className="h-5 w-5" />
                </button>
              </div>

              {/* Caption */}
              {post.caption && (
                <div className="px-4 pb-3 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  <MentionText text={post.caption} />
                </div>
              )}

              {/* Media */}
              {post.image && (
                <div className="w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
                  <img
                    src={post.image}
                    alt={post.caption || "Life experience"}
                    className="max-h-[430px] w-full object-cover"
                  />
                </div>
              )}

              {/* Reaction & Engagement Counts */}
              <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#5B32EA] text-white">
                    <HandThumbUpIcon className="h-2.5 w-2.5" />
                  </span>
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white">
                    <SparklesIcon className="h-2.5 w-2.5" />
                  </span>
                  <span>
                    {(post.likesCount || 0) + (isLiked ? 1 : 0)} reactions
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenCommentsPostId(commentsOpen ? null : post.id)
                    }
                    className="hover:underline"
                  >
                    {(post.commentsCount || 0) + postComments.length} comments
                  </button>
                  <span>•</span>
                  <span>{post.sharesCount || 0} shares</span>
                </div>
              </div>

              {/* Action Bar */}
              <div className="grid grid-cols-4 border-t border-slate-100 px-2 py-1 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleToggleLike(post)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition hover:bg-slate-50 dark:hover:bg-slate-800/80 ${
                    isLiked
                      ? "text-[#5B32EA] dark:text-violet-400"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {isLiked ? (
                    <ThumbUpSolid className="h-4 w-4 text-[#5B32EA] dark:text-violet-400" />
                  ) : (
                    <HandThumbUpIcon className="h-4 w-4" />
                  )}
                  <span>Like</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setOpenCommentsPostId(commentsOpen ? null : post.id)
                  }
                  className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/80"
                >
                  <ChatBubbleOvalLeftIcon className="h-4 w-4" />
                  <span>Comment</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (navigator?.clipboard && typeof window !== "undefined") {
                      navigator.clipboard.writeText(
                        `${window.location.origin}/?post=${post.id}`
                      );
                    }
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/80"
                >
                  <ShareIcon className="h-4 w-4" />
                  <span>Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => router.push("/profile?tab=saved")}
                  className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/80"
                >
                  <BookmarkIcon className="h-4 w-4" />
                  <span>Save</span>
                </button>
              </div>

              {/* Expandable Comments Section */}
              {commentsOpen && (
                <div className="space-y-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {postComments.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No comments yet. Be the first to share a thought.
                      </p>
                    ) : (
                      postComments.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-start gap-2.5 rounded-2xl bg-white p-2.5 shadow-2xs dark:bg-slate-900"
                        >
                          <img
                            src={c.profileImg || "/image/logo.png"}
                            alt={c.username || "User"}
                            referrerPolicy="no-referrer"
                            className="h-7 w-7 shrink-0 rounded-full object-cover"
                          />
                          <div className="min-w-0 flex-1 text-xs">
                            <p className="font-bold text-[#1E1648] dark:text-white">
                              {c.username || "User"}
                            </p>
                            <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                              <MentionText text={c.comment} />
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form
                    onSubmit={(e) => handleAddComment(e, post)}
                    className="flex items-center gap-2"
                  >
                    <MentionInput
                      value={commentDraft}
                      onChange={setCommentDraft}
                      placeholder="Write a comment... (@ to mention)"
                      className="w-full rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-[#6D4AFF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-violet-500"
                    />
                    <button
                      type="submit"
                      disabled={!commentDraft.trim() || submittingComment}
                      className="shrink-0 rounded-full bg-[#5B32EA] px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-700 disabled:opacity-50"
                    >
                      {submittingComment ? "..." : "Send"}
                    </button>
                  </form>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* RIGHT RAIL */}
      <aside className="hidden space-y-5 lg:block">
        <div className="sticky top-20 space-y-5">
          {/* Suggested for you */}
          <section className="rounded-3xl border border-indigo-950/5 bg-white p-4 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-1.5">
              <SparklesIcon className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-extrabold text-[#1E1648] dark:text-white">
                Suggested for you
              </h2>
            </div>

            <div className="space-y-3">
              {SUGGESTED_ITEMS.map((item) => {
                const isFollowing = followingIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={item.profileImg}
                        alt={item.username}
                        className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1E1648] dark:text-slate-100">
                          {item.username}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleFollowSuggested(item)}
                      className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                        isFollowing
                          ? "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                          : "border border-[#6D4AFF]/40 text-[#5B32EA] hover:bg-violet-50 dark:border-violet-500/50 dark:text-violet-300 dark:hover:bg-violet-950/50"
                      }`}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => router.push("/explore")}
              className="mt-3.5 inline-flex items-center gap-1 text-xs font-bold text-[#5B32EA] hover:underline dark:text-violet-400"
            >
              <span>See more</span>
              <span>→</span>
            </button>
          </section>

          {/* Trending Now */}
          <section className="rounded-3xl border border-indigo-950/5 bg-white p-4 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-1.5">
              <FireIcon className="h-4 w-4 text-orange-500" />
              <h2 className="text-sm font-extrabold text-[#1E1648] dark:text-white">
                Trending Now
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {TRENDING_TOPICS.map((topic) => (
                <button
                  key={topic.tag}
                  type="button"
                  onClick={() => router.push("/explore")}
                  className="flex w-full items-center justify-between py-2.5 text-left transition hover:opacity-80"
                >
                  <div>
                    <p className="text-xs font-bold text-[#5B32EA] dark:text-violet-400">
                      {topic.tag}
                    </p>
                    <p className="text-[11px] text-slate-400">{topic.count}</p>
                  </div>
                  <ChevronRightIcon className="h-4 w-4 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}