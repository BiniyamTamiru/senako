"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/firebase";

export default function MentionText({ text = "", className = "" }) {
  const router = useRouter();
  const [userMap, setUserMap] = useState({});

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        const uid = data.uid || d.id;
        const handle = (
          data.username ||
          data.name ||
          data.email?.split("@")[0] ||
          ""
        )
          .toLowerCase()
          .replace(/\s+/g, "");
        if (handle) map[handle] = uid;
      });
      setUserMap(map);
    });
    return () => unsub();
  }, []);

  if (!text) return null;

  const parts = text.split(/(@[a-zA-Z0-9_.-]+)/g);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith("@")) {
          const handle = part.slice(1).toLowerCase();
          const targetUid = userMap[handle];

          if (targetUid) {
            return (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (targetUid === auth.currentUser?.uid) {
                    router.push("/profile");
                  } else {
                    router.push(`/profile/${targetUid}`);
                  }
                }}
                className="font-semibold text-[#4F26E2] hover:underline"
              >
                {part}
              </button>
            );
          }
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}