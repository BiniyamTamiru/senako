"use client";

import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "@/firebase";

export default function AuthProfileSync() {
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user?.uid) return;

      try {
        const userRef = doc(db, "users", user.uid);
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const rawHandle = (
            user.displayName ||
            user.email?.split("@")[0] ||
            "user"
          )
            .trim()
            .replace(/\s+/g, "");

          const username = rawHandle || "user";

          await setDoc(
            userRef,
            {
              uid: user.uid,
              email: user.email || "",
              username,
              usernameLower: username.toLowerCase(),
              name:
                user.displayName ||
                user.email?.split("@")[0] ||
                "Senako Member",
              bio: "",
              website: "",
              profileImage: user.photoURL || "/image/logo.png",
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch (err) {
        console.error("AuthProfileSync error:", err);
      }
    });

    return () => unsub();
  }, []);

  return null;
}