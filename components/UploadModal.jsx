"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "react-modal";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { useModalStore } from "../store/modalStore";
import { auth, db } from "@/firebase";
import { notifyOnNewPost } from "@/lib/notifications";
import MentionInput from "./MentionInput";

import {
  XMarkIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";

export default function UploadModal() {
  const open = useModalStore((state) => state.isOpen);
  const closeModal = useModalStore((state) => state.closeModal);

  const filePickerRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserProfile(null);
      return;
    }

    const unsub = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
      if (snap.exists()) {
        setUserProfile(snap.data());
      } else {
        setUserProfile(null);
      }
    });

    return () => unsub();
  }, [currentUser?.uid]);

  // Select image
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.type)) {
      alert("Please select a JPG, PNG, WEBP, or GIF image.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image size must be less than 5 MB.");
      e.target.value = "";
      return;
    }

    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
  };

  // Reset form
  const resetForm = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setSelectedFile(null);
    setPreview(null);
    setCaption("");

    if (filePickerRef.current) {
      filePickerRef.current.value = "";
    }
  };

  // Close modal
  const handleClose = () => {
    if (loading) return;

    resetForm();
    closeModal();
  };

  // Resolve created post ID & image from API response or latest user post
  async function resolveCreatedPost(result, uid) {
    let postId =
      result?.id ||
      result?.postId ||
      result?.docId ||
      result?.post?.id ||
      result?.data?.id ||
      null;

    let postImage =
      result?.image ||
      result?.imageUrl ||
      result?.post?.image ||
      result?.data?.image ||
      null;

    if (!postId && uid) {
      const q = query(
        collection(db, "posts"),
        where("userId", "==", uid),
        limit(5)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const sorted = [...snap.docs].sort((a, b) => {
          const aTime =
            a.data()?.timestamp?.toMillis?.() ||
            a.data()?.createdAt?.toMillis?.() ||
            0;
          const bTime =
            b.data()?.timestamp?.toMillis?.() ||
            b.data()?.createdAt?.toMillis?.() ||
            0;
          return bTime - aTime;
        });
        postId = sorted[0].id;
        postImage = postImage || sorted[0].data()?.image || null;
      }
    }

    return { postId, postImage };
  }

  // Upload and share post
  const handleShare = async () => {
    if (loading) return;

    if (!selectedFile) {
      alert("Please select an image first.");
      return;
    }

    if (!currentUser) {
      alert("Please sign in to share a post.");
      return;
    }

    const trimmedCaption = caption.trim();

    try {
      setLoading(true);

      const idToken = await currentUser.getIdToken();

      // Prepare form data
      const formData = new FormData();

      formData.append("image", selectedFile);
      formData.append("caption", trimmedCaption);
      formData.append("userId", currentUser.uid);

      // Send request to Next.js API
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      // Read response safely
      const responseText = await response.text();

      let result;

      try {
        result = JSON.parse(responseText);
      } catch {
        console.error(
          "Server returned a non-JSON response:",
          responseText
        );

        throw new Error(
          `Unexpected server response (HTTP ${response.status}). Check your Next.js terminal.`
        );
      }

      // Check response status
      if (!response.ok) {
        throw new Error(
          result.error || "Failed to share your post."
        );
      }

      if (!result.success) {
        throw new Error("Post could not be saved.");
      }

      const { postId, postImage } = await resolveCreatedPost(
        result,
        currentUser.uid
      );

      const authorName =
        userProfile?.username ||
        userProfile?.name ||
        currentUser.displayName ||
        currentUser.email?.split("@")[0] ||
        "User";

      const authorAvatar =
        userProfile?.profileImage ||
        userProfile?.photoURL ||
        currentUser.photoURL ||
        "/image/logo.png";

      if (postId) {
        await notifyOnNewPost({
          postId,
          caption: trimmedCaption,
          postImage,
          author: {
            uid: currentUser.uid,
            username: authorName,
            profileImg: authorAvatar,
          },
        });
      } else {
        console.warn("Could not determine created postId for notifications.");
      }

      alert("Your post was shared successfully!");

      // Reset after successful upload
      resetForm();
      closeModal();

    } catch (error) {
      console.error("Error sharing post:", error);

      alert(
        error.message || "Failed to share your post. Please try again."
      );

    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onRequestClose={handleClose}
      ariaHideApp={false}
      className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[95%] max-w-xl bg-white rounded-2xl shadow-2xl outline-none overflow-hidden"
      overlayClassName="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <h2 className="text-xl font-bold text-gray-900">
          Create a post
        </h2>

        <button
          onClick={handleClose}
          disabled={loading}
          className="p-2 rounded-full hover:bg-gray-100 transition disabled:opacity-50"
        >
          <XMarkIcon className="h-6 w-6 text-gray-600" />
        </button>
      </div>

      {/* Modal Content */}
      <div className="p-6 space-y-5">

        {/* Hidden File Input */}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          ref={filePickerRef}
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Upload Area */}
        <div
          onClick={() =>
            !loading && filePickerRef.current?.click()
          }
          className="flex flex-col items-center justify-center border-2 border-dashed border-indigo-300 rounded-xl p-6 bg-indigo-50/40 hover:bg-indigo-50 transition cursor-pointer"
        >
          {preview ? (
            <div className="w-full aspect-[4/5] max-h-64 overflow-hidden rounded-lg bg-black">
              <img
                src={preview}
                alt="Selected image preview"
                className="w-full h-full object-cover object-center"
              />
            </div>
          ) : (
            <>
              <div className="bg-indigo-100 p-4 rounded-full mb-4">
                <PhotoIcon className="h-10 w-10 text-indigo-600" />
              </div>

              <h3 className="font-semibold text-gray-800">
                Share your moments
              </h3>

              <p className="text-sm text-gray-500 mt-2 text-center">
                Choose a photo to share with the Senako community
              </p>
            </>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={(e) => {
              e.stopPropagation();
              filePickerRef.current?.click();
            }}
            className="cursor-pointer mt-5 px-6 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 transition disabled:opacity-50"
          >
            {preview ? "Change photo" : "Select from computer"}
          </button>
        </div>

        {/* Caption with @mention autocomplete */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            Write a caption
          </label>

          <MentionInput
            multiline
            rows={3}
            value={caption}
            onChange={(val) => setCaption(val.slice(0, 2200))}
            placeholder="What's happening in your life? Type @ to mention someone"
            className="w-full resize-none border rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent"
          />
        </div>

        {/* Share Button */}
        <button
          onClick={handleShare}
          disabled={!selectedFile || loading}
          className="w-full py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "Uploading..." : "Share Post"}
        </button>
      </div>
    </Modal>
  );
}