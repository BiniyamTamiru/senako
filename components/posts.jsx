"use client";

import React, { useEffect, useState } from "react";
import Post from "./post";
import {
  onSnapshot,
  collection,
  orderBy,
  query,
} from "firebase/firestore";
import { db } from "../firebase";

export default function Posts() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    console.log("Firebase Project:", db.app.options.projectId);

    const postsQuery = query(
      collection(db, "posts"),
      orderBy("timestamp", "desc")
    );

    const unsubscribe = onSnapshot(
      postsQuery,
      (snapshot) => {
        console.log("Posts fetched:", snapshot.size);

        setPosts(
          snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
          }))
        );

        setLoading(false);
        setError("");
      },
      (error) => {
        console.error("Firestore error:", error);
        setError(error.message);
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
      <div className="rounded-xl bg-white p-6 text-center text-gray-500">
        No posts available yet.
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