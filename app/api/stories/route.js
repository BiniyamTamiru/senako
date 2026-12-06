
import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb, adminAuth } from "../../../lib/firebaseAdmin";

// Image configuration
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_CAPTION_LENGTH = 500;

const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

// Cloudinary configuration
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  timeout: 120000,
});

// Upload image to Cloudinary
function uploadStoryToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "senako/stories",
        resource_type: "image",
      },
      (error, result) => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        if (error) {
          return reject(error);
        }

        if (!result?.secure_url) {
          return reject(
            new Error("Cloudinary did not return an image URL.")
          );
        }

        resolve(result);
      }
    );

    // Safety timeout: allow the upload up to 130 seconds.
    timer = setTimeout(() => {
      if (settled) return;

      settled = true;

      const error = new Error(
        "Image upload timed out. Please check your internet connection and try again."
      );

      uploadStream.destroy(error);
      reject(error);
    }, 130000);

    uploadStream.on("error", (error) => {
      if (settled) return;

      settled = true;
      clearTimeout(timer);
      reject(error);
    });

    uploadStream.end(buffer);
  });
}

export async function POST(request) {
  try {
    // 1. Check Cloudinary environment variables
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      console.error("Missing Cloudinary environment variables.");

      return NextResponse.json(
        {
          success: false,
          error: "Image upload service is not configured.",
        },
        { status: 500 }
      );
    }

    // 2. Verify Firebase authentication
    const authHeader = request.headers.get("authorization") || "";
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

    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const uid = decodedToken.uid;

    // 3. Get user profile
    const userSnap = await adminDb
      .collection("users")
      .doc(uid)
      .get();

    const userData = userSnap.exists ? userSnap.data() : {};

    const username = String(
      userData?.username ||
        userData?.name ||
        decodedToken.name ||
        decodedToken.email?.split("@")[0] ||
        "Anonymous"
    );

    const profileImg = String(
      userData?.profileImage ||
        decodedToken.picture ||
        "/default-profile.png"
    );

    // 4. Read form data
    const formData = await request.formData();

    const file = formData.get("image");
    const caption = String(
      formData.get("caption") || ""
    ).trim();

    // 5. Validate image
    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        {
          success: false,
          error: "Please select an image.",
        },
        { status: 400 }
      );
    }

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: "Unsupported image format.",
        },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "The selected image is empty.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: "Story image must be smaller than 5 MB.",
        },
        { status: 400 }
      );
    }

    if (caption.length > MAX_CAPTION_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          error: "Story caption cannot exceed 500 characters.",
        },
        { status: 400 }
      );
    }

    // 6. Convert image to buffer
    const buffer = Buffer.from(await file.arrayBuffer());

    // 7. Upload to Cloudinary
    console.log("Uploading story image to Cloudinary...");

    const uploadedImage = await uploadStoryToCloudinary(buffer);

    console.log("Story image uploaded successfully.");

    const imageUrl = uploadedImage.secure_url;

    // 8. Set story expiration to 24 hours
    const now = Timestamp.now();

    const expiresAt = Timestamp.fromMillis(
      now.toMillis() + 24 * 60 * 60 * 1000
    );

    // 9. Save story to Firestore
    console.log("Saving story to Firestore...");

    const storyRef = await adminDb
      .collection("stories")
      .add({
        userId: uid,
        username,
        profileImg,
        image: imageUrl,
        caption,
        createdAt: now,
        expiresAt,
        views: [],
      });

    console.log("Story created successfully:", storyRef.id);

    // 10. Return success response
    return NextResponse.json(
      {
        success: true,
        message: "Story shared successfully!",
        storyId: storyRef.id,
        image: imageUrl,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Story creation error:", error);

    // Firebase authentication errors
    if (
      error?.code === "auth/id-token-expired" ||
      error?.code === "auth/argument-error" ||
      error?.code?.startsWith("auth/")
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Session expired. Please sign in again.",
        },
        { status: 401 }
      );
    }

    // Cloudinary timeout errors
    if (
      error?.name === "TimeoutError" ||
      error?.message?.toLowerCase().includes("timed out") ||
      error?.message?.toLowerCase().includes("timeout")
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Image upload is taking too long. Please check your internet connection and try again.",
        },
        { status: 504 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Unable to share story.",
      },
      { status: 500 }
    );
  }
}
