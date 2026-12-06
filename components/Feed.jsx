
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
    <main className="mx-auto grid grid-cols-1 bg-[#F3F4FA] px-3 pb-24 pt-3 transition-colors duration-200 dark:bg-slate-950 sm:px-4 md:max-w-6xl md:grid-cols-3 md:gap-6">
      <section className="md:col-span-2">
        <Stories />

        {/* Mobile suggestions */}
        <Suggestion variant="mobile" />

        {/* Posts */}
        <Posts />
      </section>

      {/* Desktop sidebar */}
      <section className="hidden md:col-span-1 md:inline-grid">
        <div className="fixed w-[380px]">
          <MinProfile />
          <Suggestion variant="desktop" />
        </div>
      </section>
    </main>
  );
}
