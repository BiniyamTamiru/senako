
"use client";

import { useEffect } from "react";
import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  type Firestore,
} from "firebase/firestore";

import { auth, db as firebaseDb } from "@/firebase";

const db: Firestore = firebaseDb as Firestore;

async function restoreUserProfile(user: User) {
  const userRef = doc(db, "users", user.uid);
  const snapshot = await getDoc(userRef);

  // Do not overwrite an existing user's profile.
  if (snapshot.exists()) return;

  const username = (
    user.displayName ||
    user.email?.split("@")[0] ||
    "user"
  )
    .replace(/\s+/g, "")
    .toLowerCase();

  const photo = user.photoURL || "";

  await setDoc(userRef, {
    uid: user.uid,
    email: user.email || "",
    name: user.displayName || "Senako User",
    username,
    profileImage: photo,
    profileImg: photo,
    photoURL: photo,
    bio: "",
    website: "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!user) return;

        try {
          await restoreUserProfile(user);
          console.log("Senako user profile verified.");
        } catch (error) {
          console.error(
            "Failed to restore user profile:",
            error
          );
        }
      }
    );

    return () => unsubscribe();
  }, []);

  return <>{children}</>;
}
