"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/firebase";
import Stories from "./Stories";
import Posts from "./posts";
import MinProfile from "./miniProfile";
import Suggestion from "./Suggestion";

export default function Feed() {
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  return (
    <main
      className={
        currentUser
          ? "mx-auto grid grid-cols-1 bg-[#F3F4FA] px-3 pb-24 pt-3 sm:px-4 md:max-w-6xl md:grid-cols-3 md:gap-6"
          : "mx-auto grid grid-cols-1 bg-[#F3F4FA] px-3 pb-24 pt-3 sm:px-4 md:max-w-6xl md:grid-cols-3 md:gap-6"
      }
    >
      <section className="md:col-span-2">
        <Stories />

        {/* mobile suggestions */}
        <Suggestion variant="mobile" />

        {/* posts */}
        <Posts />
      </section>

      <section className="hidden md:inline-grid md:col-span-1">
        <div className="fixed w-[380px]">
          {/* mini profile */}
          <MinProfile />

          {/* desktop suggestions */}
          <Suggestion variant="desktop" />
        </div>
      </section>
    </main>
  );
}