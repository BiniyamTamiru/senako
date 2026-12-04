"use client";

import React, { useEffect, useState } from "react";
import Post from "./post";
import {
  onSnapshot,
  collection,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "@/firebase";

export default function Posts() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const postsQuery = query(
      collection(db, "posts"),
      orderBy("timestamp", "desc")
    );

    const unsubscribe = onSnapshot(
      postsQuery,
      (snapshot) => {
        setPosts(
          snapshot.docs.map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          }))
        );
        setLoading(false);
        setError("");
      },
      (err) => {
        console.error("Firestore error:", err);
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="py-10 text-center text-gray-500">
        Loading posts...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-red-50 p-4 text-red-600">
        Failed to load posts: {error}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center text-slate-500 ring-1 ring-indigo-950/5">
        No stories shared yet. Be the first to post!
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {posts.map((post) => (
        <Post
          key={post.id}
          id={post.id}
          username={post.username}
          profileImg={post.profileImg}
          image={post.image}
          caption={post.caption}
        />
      ))}
    </div>
  );
}