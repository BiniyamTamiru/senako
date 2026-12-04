"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/firebase";

export default function MinProfile() {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return <p className="mt-14 ml-10 text-sm text-gray-400">Loading profile...</p>;
  }

  if (!currentUser) {
    return null;
  }

  const displayName =
    currentUser.displayName?.split(" ")[0]?.toLowerCase() ||
    currentUser.displayName ||
    currentUser.email?.split("@")[0];

  const handleSignOut = async () => {
    await signOut(auth);
    router.push("/");
  };

  return (
    <div className="flex items-center justify-between mt-14 ml-10">
      <img
        className="h-16 w-16 rounded-full border p-[2px] object-cover"
        src={currentUser.photoURL || "/default-profile.png"}
        alt="profile-picture"
        referrerPolicy="no-referrer"
      />

      <div className="flex-1 ml-4">
        <h2 className="font-bold">
          {displayName}
        </h2>

        <h3 className="text-sm text-gray-400">
          Welcome to Senako
        </h3>
      </div>

      <button
        className="font-semibold text-blue-500 text-sm cursor-pointer"
        onClick={handleSignOut}
      >
        Sign out
      </button>
    </div>
  );
}