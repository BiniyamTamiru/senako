import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

export const dynamic = "force-dynamic";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

export async function POST(req) {
  try {
    // 1. Verify Firebase user
    const authHeader = req.headers.get("authorization") || "";

    const idToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null;

    if (!idToken) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Please sign in again." },
        { status: 401 }
      );
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;

    // 2. Read submitted profile data
    const formData = await req.formData();

    const file = formData.get("image");

    const rawUsername = (formData.get("username") || "").toString().trim();
    const username =
      rawUsername ||
      decoded.name ||
      decoded.email?.split("@")[0] ||
      "user";
    const name = (formData.get("name") || "").toString().trim();
    const bio = (formData.get("bio") || "").toString().trim();
    const website = (formData.get("website") || "").toString().trim();

    let uploadedImageUrl = null;

    // 3. Upload image only when a new image was selected
    if (file && typeof file !== "string" && file.size > 0) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        return NextResponse.json(
          {
            success: false,
            error: "Only JPG, PNG, WEBP, or GIF images are allowed.",
          },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          {
            success: false,
            error: "Profile image must be smaller than 5 MB.",
          },
          { status: 400 }
        );
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      const uploadResult = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "senako/profiles",
            public_id: `avatar_${uid}`,
            overwrite: true,
            resource_type: "image",
            transformation: [
              {
                width: 400,
                height: 400,
                crop: "fill",
                gravity: "face",
              },
            ],
          },
          (error, result) => {
            if (error) {
              reject(error);
            } else if (!result?.secure_url) {
              reject(new Error("Cloudinary did not return an image URL."));
            } else {
              resolve(result);
            }
          }
        );

        stream.end(buffer);
      });

      uploadedImageUrl = uploadResult.secure_url;
    }

    // 4. Update Firestore user profile
    const updatePayload = {
      uid,
      email: decoded.email || "",
      username,
      name,
      bio,
      website,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (uploadedImageUrl) {
      updatePayload.profileImage = uploadedImageUrl;
      updatePayload.photoURL = uploadedImageUrl;
    }

    await adminDb
      .collection("users")
      .doc(uid)
      .set(updatePayload, { merge: true });

    // 5. Update Firebase Authentication profile
    const authUpdates = {
      displayName: username,
    };

    if (uploadedImageUrl) {
      authUpdates.photoURL = uploadedImageUrl;
    }

    await adminAuth.updateUser(uid, authUpdates);

    // 6. Return consistent response for the frontend
    return NextResponse.json({
      success: true,
      message: "Profile updated successfully.",
      url: uploadedImageUrl,
      profileImage: uploadedImageUrl,
    });
  } catch (error) {
    console.error("Profile update error:", error);

    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to update profile.",
      },
      { status: 500 }
    );
  }
}