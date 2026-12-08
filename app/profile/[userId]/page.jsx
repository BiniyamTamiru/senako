"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import ProfileView from "@/components/ProfileView";

function OtherUserProfile() {
  const params = useParams();
  const targetUserId = Array.isArray(params?.userId)
    ? params.userId[0]
    : params?.userId;

  return <ProfileView targetUserId={targetUserId} />;
}

export default function OtherUserProfilePage() {
  return (
    <Suspense fallback={null}>
      <OtherUserProfile />
    </Suspense>
  );
}