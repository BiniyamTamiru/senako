"use client";

import { useEffect } from "react";
import { ref, onValue, set, onDisconnect, serverTimestamp } from "firebase/database";
import { doc, setDoc, serverTimestamp as fsServerTimestamp } from "firebase/firestore";
import { auth, db, rtdb } from "@/firebase";

export function useTrackPresence(user) {
  useEffect(() => {
    if (!user?.uid) return;

    const uid = user.uid;
    let cancelled = false;
    let lastFirestoreOnline = null;

    const rtdbStatusRef = ref(rtdb, `/status/${uid}`);
    const connectedRef = ref(rtdb, ".info/connected");
    const firestoreUserRef = doc(db, "users", uid);

    async function syncFirestoreOnline(isOnline) {
      if (cancelled || lastFirestoreOnline === isOnline) return;
      lastFirestoreOnline = isOnline;
      await setDoc(
        firestoreUserRef,
        { isOnline, lastSeen: fsServerTimestamp() },
        { merge: true }
      );
    }

    const unsubscribeConnected = onValue(
      connectedRef,
      async (snap) => {
        if (cancelled) return;
        const connected = snap.val() === true;
        console.log("[presence] .info/connected =", connected);
        if (!connected) return;

        try {
          await onDisconnect(rtdbStatusRef).set({
            state: "offline",
            lastChanged: serverTimestamp(),
          });
          if (cancelled) return;

          await set(rtdbStatusRef, {
            state: "online",
            lastChanged: serverTimestamp(),
          });
          console.log("[presence] marked online:", uid);

          await syncFirestoreOnline(true);
        } catch (err) {
          if (!cancelled) {
            console.error("Online presence sync error:", err);
          }
        }
      },
      (err) => {
        if (!cancelled) {
          console.error("Connection listener error:", err);
        }
      }
    );

    async function handleVisibilityChange() {
      if (cancelled || !auth.currentUser || auth.currentUser.uid !== uid) return;

      const isOnline = document.visibilityState === "visible";
      try {
        await set(rtdbStatusRef, {
          state: isOnline ? "online" : "offline",
          lastChanged: serverTimestamp(),
        });
        await syncFirestoreOnline(isOnline);
      } catch (err) {
        if (!cancelled) {
          console.error("Visibility presence update error:", err);
        }
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unsubscribeConnected();

      set(rtdbStatusRef, {
        state: "offline",
        lastChanged: serverTimestamp(),
      }).catch(() => {});

      setDoc(
        firestoreUserRef,
        { isOnline: false, lastSeen: fsServerTimestamp() },
        { merge: true }
      ).catch(() => {});
    };
  }, [user?.uid]);
}