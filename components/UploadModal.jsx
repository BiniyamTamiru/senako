
"use client";

import { useRef, useState } from "react";
import Modal from "react-modal";
import { useModalStore } from "../store/modalStore";
import {
  XMarkIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";

export default function UploadModal() {
  const open = useModalStore((state) => state.isOpen);
  const closeModal = useModalStore((state) => state.closeModal);

  const filePickerRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      return;
    }

    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleClose = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

    setSelectedFile(null);
    setPreview(null);
    setCaption("");
    closeModal();
  };

  const handleShare = () => {
    if (!selectedFile) {
      alert("Please select an image first.");
      return;
    }

    console.log("Selected image:", selectedFile);
    console.log("Caption:", caption);

    // Next step: Upload image to Firebase Storage
    // and save post information in Firestore.

    handleClose();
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
          className="p-2 rounded-full hover:bg-gray-100 transition"
        >
          <XMarkIcon className="h-6 w-6 text-gray-600" />
        </button>
      </div>

      {/* Modal Content */}
      <div className="p-6 space-y-5">

        {/* Hidden File Input */}
        <input
          type="file"
          accept="image/*"
          ref={filePickerRef}
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Upload Area */}
        <div
          onClick={() => filePickerRef.current?.click()}
          className="flex flex-col items-center justify-center border-2 border-dashed border-indigo-300 rounded-xl p-6 bg-indigo-50/40 hover:bg-indigo-50 transition cursor-pointer"
        >
          {preview ? (
            <img
              src={preview}
              alt="Selected image preview"
              className="max-h-64 w-full object-contain rounded-lg"
            />
          ) : (
            <>
              <div className="bg-indigo-100 p-4 rounded-full mb-4">
                <PhotoIcon className="h-10 w-10 text-indigo-600" />
              </div>

              <h3 className="font-semibold text-gray-800">
                Share your moments
              </h3>

              <p className=" text-sm text-gray-500 mt-2 text-center">
                Choose a photo to share with the Senako community
              </p>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              filePickerRef.current?.click();
            }}
            className="cursor-pointer mt-5 px-6 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 transition"
          >
            {preview ? "Change photo" : "Select from computer"}
          </button>
        </div>

        {/* Caption */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            Write a caption
          </label>

          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="What's happening in your life?"
            className="w-full resize-none border rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent"
            rows={3}
          />
        </div>

        {/* Share Button */}
        <button
          onClick={handleShare}
          disabled={!selectedFile}
          className="w-full py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Share Post
        </button>
      </div>
    </Modal>
  );
}
