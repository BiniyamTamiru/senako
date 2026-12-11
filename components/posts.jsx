"use client";

import React, { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";

import { db } from "@/firebase";
import Post from "./post";

export default function Posts() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const postsQuery = query(
      collection(db, "posts"),
      orderBy("timestamp", "desc")
    );

    const unsubscribe = onSnapshot(
      postsQuery,
      (snapshot) => {
        const postList = snapshot.docs.map((postDoc) => ({
          id: postDoc.id,
          ...postDoc.data(),
        }));

        setPosts(postList);
        setLoading(false);
      },
      (error) => {
        console.error("Failed to fetch posts:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-72 animate-pulse rounded-3xl bg-white/80 dark:bg-slate-900" />
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center shadow-sm dark:bg-slate-900">
        <p className="text-lg font-semibold text-slate-800 dark:text-white">
          No posts yet
        </p>

        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Be the first to share a life experience!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {posts.map((post) => (
        <Post
          key={post.id}
          id={post.id}
          userId={post.userId}
          image={post.image || ""}
          username={post.username || "Anonymous"}
          caption={post.caption || ""}
          profileImg={post.profileImg || ""}
          relates={post.relates || 0}
          supports={post.supports || 0}
          category={post.category || ""}
          feeling={post.feeling || ""}
          location={post.location || ""}
          audience={post.audience || "public"}
          postType={post.postType || "text"}
          sharedPostId={post.sharedPostId || null}
          timestamp={post.timestamp || null}
        />
      ))}
    </div>
  );
}