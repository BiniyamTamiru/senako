"use client";

import { useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import Header from "@/components/Header";
import { auth, db } from "@/firebase";

export default function SignIn() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function syncUserAndRedirect(user) {
      try {
        const docRef = doc(db, "users", user.uid);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
          await setDoc(docRef, {
            name: user.displayName || "Senako User",
            email: user.email || "",
            profileImage: user.photoURL || "",
            createdAt: serverTimestamp(),
            uid: user.uid,
            username: (
              user.displayName ||
              user.email?.split("@")[0] ||
              "user"
            )
              .replace(/\s+/g, "")
              .toLowerCase(),
          });
        }
      } catch (err) {
        console.error("User doc sync error:", err);
      } finally {
        if (active) {
          window.location.href = "/";
        }
      }
    }

    getRedirectResult(auth).catch((err) => {
      if (!active) return;
      console.error("Redirect result error:", err);
      setLoading(false);
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      if (user) {
        syncUserAndRedirect(user);
      } else {
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function onGoogleClick() {
    setLoading(true);
    setError("");
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    try {
      await signInWithPopup(auth, provider);
      // onAuthStateChanged above handles syncing /users/{uid} and navigating to "/"
    } catch (err) {
      if (err?.code === "auth/popup-blocked") {
        await signInWithRedirect(auth, provider);
        return;
      }
      if (err?.code === "auth/popup-closed-by-user") {
        setError("Sign-in window was closed. Please try again.");
      } else {
        console.error("Google sign-in error:", err);
        setError(err?.message || "Failed to sign in with Google.");
      }
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="flex flex-col lg:flex-row items-center justify-center gap-10 mt-20 px-6">
        <img
          className="w-full max-w-[650px] h-auto object-contain"
          src="/image/signin.png"
          alt="Join the Senako community"
        />

        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">
          <div className="flex justify-center mb-6">
            <img
              src="/image/logo.png"
              alt="Senako Logo"
              className="w-20 h-20 object-contain"
            />
          </div>

          <h1 className="text-3xl font-bold text-center text-gray-800">
            Welcome to Senako
          </h1>

          <p className="text-center text-gray-500 mt-3 mb-8">
            Share your story with the Senako community.
          </p>

          {error && (
            <p className="text-center text-sm text-red-500 mb-4">{error}</p>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={onGoogleClick}
            className="cursor-pointer w-full flex items-center justify-center gap-3 rounded-xl bg-red-500 py-3 px-4 font-semibold text-white transition hover:bg-red-600 disabled:opacity-50"
          >
            <span>{loading ? "Signing in..." : "Continue with Google"}</span>
          </button>

          <p className="text-center text-sm text-gray-400 mt-8">
            By continuing, you agree to Senako&apos;s Terms and Privacy Policy.
          </p>
        </div>
      </div>
    </div>
  );
}