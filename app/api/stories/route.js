import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb, adminAuth } from "../../../lib/firebaseAdmin";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

function uploadStoryToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: "senako/stories",
          resource_type: "image",
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      )
      .end(buffer);
  });
}

export async function POST(request) {
  try {
    // 1. Verify Firebase ID token from Authorization header
    const authHeader = request.headers.get("authorization") || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = match?.[1];

    if (!idToken) {
      return NextResponse.json(
        { success: false, error: "Please sign in first." },
        { status: 401 }
      );
    }

    const decodedToken = await adminAuth.verifyIdToken(idToken);
    const uid = decodedToken.uid;

    // 2. Fetch profile info from Firestore if present
    const userSnap = await adminDb.collection("users").doc(uid).get();
    const userData = userSnap.exists ? userSnap.data() : {};

    const username = String(
      userData.username ||
        userData.name ||
        decodedToken.name ||
        decodedToken.email?.split("@")[0] ||
        "Anonymous"
    );

    const profileImg = String(
      userData.profileImage || decodedToken.picture || "/default-profile.png"
    );

    // 3. Parse and validate multipart form data
    const formData = await request.formData();
    const file = formData.get("image");
    const caption = String(formData.get("caption") || "").trim();

    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        { success: false, error: "Please select an image." },
        { status: 400 }
      );
    }

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { success: false, error: "Unsupported image format." },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: "Image must be smaller than 5 MB." },
        { status: 400 }
      );
    }

    // 4. Upload to Cloudinary
    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadedImage = await uploadStoryToCloudinary(buffer);

    if (!uploadedImage?.secure_url) {
      throw new Error("Cloudinary upload succeeded without a secure_url.");
    }

    // 5. Save story with 24-hour expiration
    const now = Timestamp.now();
    const expiresAt = Timestamp.fromMillis(
      now.toMillis() + 24 * 60 * 60 * 1000
    );

    const storyRef = await adminDb.collection("stories").add({
      userId: String(uid),
      username,
      userId: String(uid),
      profileImg,
      image: String(uploadedImage.secure_url),
      caption,
      createdAt: now,
      expiresAt,
      views: [],
    });

    return NextResponse.json({
      success: true,
      message: "Story shared successfully!",
      storyId: storyRef.id,
      image: uploadedImage.secure_url,
    });
  } catch (error) {
    console.error("Story creation error:", error);

    if (
      error?.code === "auth/id-token-expired" ||
      error?.code === "auth/argument-error" ||
      error?.code?.startsWith("auth/")
    ) {
      return NextResponse.json(
        { success: false, error: "Session expired. Please sign in again." },
        { status: 401 }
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