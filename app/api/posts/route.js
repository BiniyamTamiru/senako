
import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { FieldValue } from "firebase-admin/firestore";

import {
  adminDb,
  adminAuth,
} from "../../../lib/firebaseAdmin";

// --------------------------------------------------
// VALIDATION
// --------------------------------------------------

const MAX_CAPTION_LENGTH = 2200;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

// --------------------------------------------------
// CLOUDINARY CONFIGURATION
// --------------------------------------------------

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  timeout: 60000,
});

// --------------------------------------------------
// GET A VALID USERNAME
// --------------------------------------------------

function getUsername(userData, decodedToken) {
  const possibleNames = [
    userData?.username,
    userData?.displayName,
    userData?.name,
    userData?.fullName,
    decodedToken?.name,
    decodedToken?.email?.split("@")[0],
  ];

  const username = possibleNames.find(
    (value) =>
      typeof value === "string" && value.trim().length > 0
  );

  return username ? username.trim() : "User";
}

// --------------------------------------------------
// GET PROFILE IMAGE
// --------------------------------------------------

function getProfileImage(userData, decodedToken) {
  const possibleImages = [
    userData?.profileImage,
    userData?.photoURL,
    userData?.image,
    decodedToken?.picture,
  ];

  const image = possibleImages.find(
    (value) =>
      typeof value === "string" && value.trim().length > 0
  );

  return image ? image.trim() : "";
}

// --------------------------------------------------
// CLOUDINARY UPLOAD
// --------------------------------------------------

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "senako/posts",
        resource_type: "image",
      },
      (error, result) => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        if (error) {
          reject(error);
          return;
        }

        resolve(result);
      }
    );

    timer = setTimeout(() => {
      if (settled) return;

      settled = true;

      const error = new Error(
        "Cloudinary upload timed out. Please check your internet connection and try again."
      );

      uploadStream.destroy(error);
      reject(error);
    }, 60000);

    uploadStream.end(buffer);
  });
}

// --------------------------------------------------
// CREATE POST
// --------------------------------------------------

export async function POST(request) {
  try {
    // 1. VERIFY FIREBASE AUTHENTICATION

    const authHeader =
      request.headers.get("authorization") || "";

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = match?.[1];

    if (!idToken) {
      return NextResponse.json(
        {
          success: false,
          error: "Please sign in first.",
        },
        { status: 401 }
      );
    }

    const decodedToken =
      await adminAuth.verifyIdToken(idToken);

    const uid = decodedToken.uid;

    // 2. GET USER PROFILE

    const userSnap = await adminDb
      .collection("users")
      .doc(uid)
      .get();

    const userData = userSnap.exists
      ? userSnap.data()
      : {};

    const username = getUsername(
      userData,
      decodedToken
    );

    const profileImg = getProfileImage(
      userData,
      decodedToken
    );

    // 3. READ FORM DATA

    const formData = await request.formData();

    const file = formData.get("image");

    const caption = String(
      formData.get("caption") || ""
    ).trim();

    const category = String(
      formData.get("category") || "Milestone"
    ).trim();

    const feeling = String(
      formData.get("feeling") || ""
    ).trim();

    const location = String(
      formData.get("location") || ""
    ).trim();

    const audience = String(
      formData.get("audience") || "public"
    ).trim();

    // 4. VALIDATE POST

    if (!caption && !file) {
      return NextResponse.json(
        {
          success: false,
          error: "Please write something or select an image.",
        },
        { status: 400 }
      );
    }

    if (caption.length > MAX_CAPTION_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: `Caption must not exceed ${MAX_CAPTION_LENGTH} characters.`,
        },
        { status: 400 }
      );
    }

    if (!["public", "friends"].includes(audience)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid audience selection.",
        },
        { status: 400 }
      );
    }

    // 5. UPLOAD IMAGE IF PROVIDED

    let imageUrl = null;

    if (file && typeof file.arrayBuffer === "function") {
      if (!allowedTypes.includes(file.type)) {
        return NextResponse.json(
          {
            success: false,
            error: "Unsupported image format.",
          },
          { status: 400 }
        );
      }

      if (
        file.size === 0 ||
        file.size > MAX_FILE_SIZE
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Image must be greater than 0 and no larger than 5 MB.",
          },
          { status: 400 }
        );
      }

      if (
        !process.env.CLOUDINARY_CLOUD_NAME ||
        !process.env.CLOUDINARY_API_KEY ||
        !process.env.CLOUDINARY_API_SECRET
      ) {
        throw new Error(
          "Cloudinary environment variables are missing."
        );
      }

      console.log("Starting Cloudinary upload...");

      const buffer = Buffer.from(
        await file.arrayBuffer()
      );

      const uploadedImage =
        await uploadToCloudinary(buffer);

      if (!uploadedImage?.secure_url) {
        throw new Error(
          "Cloudinary did not return an image URL."
        );
      }

      imageUrl = uploadedImage.secure_url;

      console.log("Cloudinary upload completed.");
    } else if (file) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid image file.",
        },
        { status: 400 }
      );
    }

    // 6. SAVE POST TO FIRESTORE

    console.log("Saving post to Firestore...");

    const postRef = await adminDb
      .collection("posts")
      .add({
        userId: uid,

        // AUTHOR INFORMATION
        username,
        profileImg,

        // POST CONTENT
        caption,
        image: imageUrl,

        // POST DETAILS
        postType: imageUrl ? "photo" : "text",
        category,
        feeling,
        location,
        audience,

        // CREATION DATE
        timestamp: FieldValue.serverTimestamp(),
      });

    console.log(
      "Post created successfully:",
      postRef.id
    );

    // 7. RETURN RESPONSE

    return NextResponse.json(
      {
        success: true,
        message: "Post shared successfully!",
        postId: postRef.id,
        username,
        image: imageUrl,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("Post creation error:", error);

    if (error?.code?.startsWith?.("auth/")) {
      return NextResponse.json(
        {
          success: false,
          error: "Session expired. Please sign in again.",
        },
        { status: 401 }
      );
    }

    if (
      error?.name === "TimeoutError" ||
      error?.http_code === 499 ||
      error?.message?.includes("timed out")
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Image upload timed out. Please check your internet connection and try again.",
        },
        { status: 504 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Unable to share post.",
        code: error?.code || null,
      },
      { status: 500 }
    );
  }
}
