"use client";

import React, { useEffect, useState } from "react";
import { XMarkIcon, CameraIcon } from "@heroicons/react/24/outline";
import { updateProfile } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/firebase";

const DEFAULT_AVATAR = "/image/logo.png";

async function parseResponseSafely(response) {
  const rawText = await response.text();
  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error(
      rawText?.trim() ||
        `Server returned an invalid response (HTTP ${response.status}).`
    );
  }
}

export default function EditProfileModal({ isOpen, onClose, profile }) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [profileImage, setProfileImage] = useState(DEFAULT_AVATAR);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;

    const currentUser = auth.currentUser;
    const initialAvatar =
      profile?.profileImage || currentUser?.photoURL || DEFAULT_AVATAR;

    setUsername(
      profile?.username ||
        currentUser?.displayName ||
        currentUser?.email?.split("@")[0] ||
        ""
    );
    setName(profile?.name || currentUser?.displayName || "");
    setBio(profile?.bio || "");
    setWebsite(profile?.website || "");
    setProfileImage(initialAvatar);
    setPreviewUrl(initialAvatar);
    setImageFile(null);
    setError("");
  }, [isOpen, profile]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Please choose a JPG, PNG, WEBP, or GIF image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Profile image must be smaller than 5 MB.");
      return;
    }

    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }

    setError("");
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function uploadProfilePhoto(file, user, profileData) {
    const idToken = await user.getIdToken(true);

    const formData = new FormData();
    formData.append("image", file);
    formData.append("username", profileData.username);
    formData.append("name", profileData.name);
    formData.append("bio", profileData.bio);
    formData.append("website", profileData.website);

    const response = await fetch("/api/profile", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      body: formData,
    });

    const data = await parseResponseSafely(response);

    if (!response.ok || data?.success === false) {
      throw new Error(data?.error || "Failed to upload profile photo.");
    }

    return data.url || data.profileImage || profileData.currentImage;
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const currentUser = auth.currentUser;
    if (!currentUser?.uid || saving) return;

    const cleanUsername =
      username.trim() ||
      currentUser.displayName ||
      currentUser.email?.split("@")[0] ||
      "user";

    const profileData = {
      username: cleanUsername,
      name: name.trim(),
      bio: bio.trim(),
      website: website.trim(),
      currentImage: profileImage || DEFAULT_AVATAR,
    };

    setSaving(true);
    setError("");

    try {
      let finalPhotoUrl = profileData.currentImage;

      if (imageFile) {
        finalPhotoUrl = await uploadProfilePhoto(
          imageFile,
          currentUser,
          profileData
        );
      }

      await updateProfile(currentUser, {
        displayName: cleanUsername,
        photoURL: finalPhotoUrl,
      });

      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          uid: currentUser.uid,
          email: currentUser.email || "",
          username: cleanUsername,
          usernameLower: cleanUsername.toLowerCase(),
          name: profileData.name,
          bio: profileData.bio,
          website: profileData.website,
          profileImage: finalPhotoUrl,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // Update the user's existing posts and stories.
      const [postsSnap, storiesSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "posts"),
            where("userId", "==", currentUser.uid)
          )
        ),
        getDocs(
          query(
            collection(db, "stories"),
            where("userId", "==", currentUser.uid)
          )
        ),
      ]);

      const batch = writeBatch(db);

      postsSnap.docs.forEach((postDoc) => {
        batch.update(postDoc.ref, {
          username: cleanUsername,
          profileImg: finalPhotoUrl,
        });
      });

      storiesSnap.docs.forEach((storyDoc) => {
        batch.update(storyDoc.ref, {
          username: cleanUsername,
          profileImg: finalPhotoUrl,
        });
      });

      if (postsSnap.size + storiesSnap.size > 0) {
        await batch.commit();
      }

      setProfileImage(finalPhotoUrl);
      onClose();
    } catch (err) {
      console.error("Error saving profile:", err);
      setError(err.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-indigo-950/10 bg-white p-6 text-slate-900 shadow-2xl transition-colors dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-lg font-bold text-indigo-950 dark:text-white">
            Edit profile
          </h2>

          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col items-center gap-2">
            <label className="group relative cursor-pointer">
              <img
                src={previewUrl || DEFAULT_AVATAR}
                alt="Profile preview"
                referrerPolicy="no-referrer"
                className="h-24 w-24 rounded-full border-2 border-indigo-100 object-cover transition group-hover:brightness-90 dark:border-slate-700"
              />

              <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-indigo-950 text-white shadow ring-2 ring-white dark:bg-[#5B32EA] dark:ring-slate-900">
                <CameraIcon className="h-4 w-4" />
              </span>

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <span className="text-xs text-slate-400">
              Tap photo to change
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-violet-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-violet-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-violet-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Website
            </label>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-violet-500"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-full bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-indigo-950 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-900 disabled:opacity-50 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
            >
              {saving ? "Saving & syncing..." : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}