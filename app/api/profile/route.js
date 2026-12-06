import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function POST(req) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7)
      : null;

    if (!idToken) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;

    const formData = await req.formData();
    const file = formData.get("image");
    const username = (formData.get("username") || "").toString().trim();
    const name = (formData.get("name") || "").toString().trim();
    const bio = (formData.get("bio") || "").toString().trim();
    const website = (formData.get("website") || "").toString().trim();

    let uploadedImageUrl = null;

    if (file && typeof file !== "string" && file.size > 0) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        return NextResponse.json(
          { success: false, error: "Only JPG, PNG, or WEBP images are allowed." },
          { status: 400 }
        );
      }

      if (file.size > 5 * 1024 * 1024) {
        return NextResponse.json(
          { success: false, error: "Profile image must be under 5 MB." },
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
            transformation: [
              { width: 400, height: 400, crop: "fill", gravity: "face" },
            ],
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        stream.end(buffer);
      });

      uploadedImageUrl = uploadResult.secure_url;
    }

    const updatePayload = {
      uid,
      email: decoded.email || "",
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (username) updatePayload.username = username;
    if (name !== undefined) updatePayload.name = name;
    if (bio !== undefined) updatePayload.bio = bio;
    if (website !== undefined) updatePayload.website = website;
    if (uploadedImageUrl) {
      updatePayload.profileImage = uploadedImageUrl;
      updatePayload.photoURL = uploadedImageUrl;
    }

    await adminDb
      .collection("users")
      .doc(uid)
      .set(updatePayload, { merge: true });

    const authUpdates = {};
    if (username) authUpdates.displayName = username;
    if (uploadedImageUrl) authUpdates.photoURL = uploadedImageUrl;
    if (Object.keys(authUpdates).length > 0) {
      await adminAuth.updateUser(uid, authUpdates);
    }

    return NextResponse.json({
      success: true,
      profileImage: uploadedImageUrl,
    });
  } catch (error) {
    console.error("Profile update error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to update profile." },
      { status: 500 }
    );
  }
}