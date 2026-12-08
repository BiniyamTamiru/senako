"use client";

import { useEffect } from "react";
import { ref, onValue, set, onDisconnect, serverTimestamp } from "firebase/database";
import { doc, setDoc, serverTimestamp as fsServerTimestamp } from "firebase/firestore";
import { auth, db, rtdb } from "@/firebase";

export function useTrackPresence(user) {
  useEffect(() => {
    if (!user?.uid) return;

    const uid = user.uid;
    const rtdbStatusRef = ref(rtdb, `/status/${uid}`);
    const connectedRef = ref(rtdb, ".info/connected");
    const firestoreUserRef = doc(db, "users", uid);

    const offlinePayload = { state: "offline", lastChanged: serverTimestamp() };
    const onlinePayload = { state: "online", lastChanged: serverTimestamp() };

    const unsubscribeConnected = onValue(
      connectedRef,
      async (snap) => {
        console.log("[presence] .info/connected =", snap.val());

        if (snap.val() === false) return;

        try {
          await onDisconnect(rtdbStatusRef).set(offlinePayload);
          await set(rtdbStatusRef, onlinePayload);
          console.log("[presence] marked online:", uid);
          await setDoc(
            firestoreUserRef,
            { isOnline: true, lastSeen: fsServerTimestamp() },
            { merge: true }
          );
        } catch (err) {
          console.error("Online presence sync error:", err);
        }
      },
      (err) => console.error("Connection listener error:", err)
    );

    async function handleVisibilityChange() {
      if (!auth.currentUser) return;
      const hidden = document.visibilityState === "hidden";
      try {
        await set(rtdbStatusRef, {
          state: hidden ? "offline" : "online",
          lastChanged: serverTimestamp(),
        });
        await setDoc(
          firestoreUserRef,
          { isOnline: !hidden, lastSeen: fsServerTimestamp() },
          { merge: true }
        );
      } catch (err) {
        console.error("Visibility presence update error:", err);
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unsubscribeConnected();
      set(rtdbStatusRef, {
        state: "offline",
        lastChanged: serverTimestamp(),
      }).catch(() => {});
    };
  }, [user?.uid]);
}