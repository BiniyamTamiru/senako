"use client";

import React from "react";
import { useSession, signOut } from "next-auth/react";

export default function MinProfile() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return <p className="mt-14 ml-10 text-sm text-gray-400">Loading profile...</p>;
  }

  if (!session) {
    return null;
  }

  return (
    <div className="flex items-center justify-between mt-14 ml-10">
      <img
        className="h-16 w-16 rounded-full border p-[2px] object-cover"
        src={session.user?.image || "/default-profile.png"}
        alt="profile-picture"
      />

      <div className="flex-1 ml-4">
        <h2 className="font-bold">
          {session.user?.username || session.user?.name}
        </h2>

        <h3 className="text-sm text-gray-400">
          Welcome to Senako
        </h3>
      </div>

      <button
        className="font-semibold text-blue-500 text-sm"
        onClick={() => signOut({ callbackUrl: "/" })}
      >
        Sign out
      </button>
    </div>
  );
}