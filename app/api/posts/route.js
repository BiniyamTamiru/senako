import { NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { v2 as cloudinary } from "cloudinary";
import { FieldValue } from "firebase-admin/firestore";

import { adminDb } from "../../../lib/firebaseAdmin";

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

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: "senako/posts",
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
    const authHeader = request.headers.get("authorization") || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const idToken = match?.[1];

    if (!idToken) {
      return NextResponse.json(
        { success: false, error: "Please sign in first." },
        { status: 401 }
      );
    }

    const decodedToken = await getAuth().verifyIdToken(idToken);
    const uid = decodedToken.uid;

    const userSnap = await adminDb.collection("users").doc(uid).get();
    const userData = userSnap.exists ? userSnap.data() : {};

    const username =
      userData.username ||
      userData.name ||
      decodedToken.name ||
      decodedToken.email?.split("@")[0] ||
      "Anonymous";

    const profileImg =
      userData.profileImage || decodedToken.picture || "";

    const formData = await request.formData();
    const file = formData.get("image");
    const caption = formData.get("caption") || "";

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

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadedImage = await uploadToCloudinary(buffer);

    const postRef = await adminDb.collection("posts").add({
      caption: String(caption).trim(),
      image: uploadedImage.secure_url,
      username,
      profileImg,
      userId: uid,
      timestamp: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      message: "Post shared successfully!",
      postId: postRef.id,
      image: uploadedImage.secure_url,
    });
  } catch (error) {
    console.error("Post creation error:", error);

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
        error: "Unable to share post. Check the server terminal.",
      },
      { status: 500 }
    );
  }
}