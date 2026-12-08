"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import ProfileView from "@/components/ProfileView";

export default function OtherUserProfilePage() {
  const params = useParams();
  const targetUserId = Array.isArray(params?.userId)
    ? params.userId[0]
    : params?.userId;

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl p-6 text-center text-sm text-slate-400">
          Loading profile...
        </div>
      }
    >
      <ProfileView targetUserId={targetUserId} />
    </Suspense>
  );
}