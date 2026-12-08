"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/firebase";
import { useTrackPresence } from "@/hooks/useTrackPresence";

export default function PresenceProvider({ children }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      console.log("[presence] Firebase auth:", u ? u.uid : "NOT SIGNED IN");
      setUser(u);
    });
    return () => unsub();
  }, []);

  useTrackPresence(user);

  return children;
}