"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { db } from "@/firebase";

export default function ExplorePage() {
  const router = useRouter();
  const [posts, setPosts] = useState([]);
  const [filter, setFilter] = useState("all"); // all | photos | notes
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, "posts"), orderBy("timestamp", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const filteredPosts = posts.filter((post) => {
    if (filter === "photos" && !post.image) return false;
    if (filter === "notes" && post.image) return false;
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      post.caption?.toLowerCase().includes(term) ||
      post.username?.toLowerCase().includes(term)
    );
  });

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 pb-24">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-indigo-950">Explore</h1>
          <p className="text-xs text-slate-500">
            Discover stories and moments shared across Senako
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter stories..."
              className="w-full rounded-full border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-violet-400"
            />
          </div>

          <div className="flex rounded-full bg-white p-1 shadow-2xs ring-1 ring-slate-200/70">
            {[
              { id: "all", label: "All" },
              { id: "photos", label: "Photos" },
              { id: "notes", label: "Notes" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === tab.id
                    ? "bg-[#4F26E2] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="aspect-square animate-pulse rounded-2xl bg-white/80"
            />
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-3xl bg-white p-12 text-center text-sm text-slate-400 shadow-xs">
          No stories match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {filteredPosts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => router.push(`/?post=${post.id}`)}
              className="group relative aspect-square overflow-hidden rounded-2xl bg-indigo-950 text-left shadow-xs"
            >
              {post.image ? (
                <img
                  src={post.image}
                  alt={post.caption || "Story"}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-950 to-violet-900 p-4 text-center text-xs font-medium text-white">
                  <p className="line-clamp-5">{post.caption}</p>
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-3 text-white">
                <p className="truncate text-xs font-bold">
                  {post.username || "Anonymous"}
                </p>
                {post.caption && (
                  <p className="truncate text-[11px] text-white/80">
                    {post.caption}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}