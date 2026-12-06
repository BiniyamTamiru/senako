"use client";

import React, { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/firebase";
import Post from "./post";

export default function Posts() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, "posts"), orderBy("timestamp", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setPosts(snapshot.docs);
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
        <div className="h-72 animate-pulse rounded-3xl bg-white/80" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {posts.map((post) => {
        const data = post.data();

        return (
          <Post
            key={post.id}
            id={post.id}
            userId={data.userId}
            username={data.username}
            profileImg={data.profileImg}
            image={data.image}
            caption={data.caption}
          />
        );
      })}
    </div>
  );
}