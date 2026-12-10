import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  addDoc,
  collection,
  serverTimestamp,
  increment,
} from "firebase/firestore";
import { db } from "@/firebase";

/**
 * Follows `targetUser` as `currentUser` and creates a notification
 * in `users/{targetUser.uid}/notifications` (respecting user preferences).
 */
export async function followUser({ currentUser, targetUser }) {
  if (!currentUser?.uid || !targetUser?.uid) return;
  if (currentUser.uid === targetUser.uid) return;

  const currentUid = currentUser.uid;
  const targetUid = targetUser.uid;

  const followingRef = doc(db, "users", currentUid, "following", targetUid);
  const followerRef = doc(db, "users", targetUid, "followers", currentUid);

  // Prevent duplicate follow writes & duplicate notifications
  const existingFollow = await getDoc(followingRef);
  if (existingFollow.exists()) return;

  // Check if targetUser already follows currentUser (for mutual follow status)
  const reverseFollowSnap = await getDoc(
    doc(db, "users", targetUid, "following", currentUid)
  );
  const isMutual = reverseFollowSnap.exists();

  // 1. Save follower & following subcollection docs
  await Promise.all([
    setDoc(followingRef, {
      uid: targetUid,
      username: targetUser.username || targetUser.name || "Member",
      photoURL: targetUser.photoURL || targetUser.avatar || "",
      createdAt: serverTimestamp(),
    }),
    setDoc(followerRef, {
      uid: currentUid,
      username:
        currentUser.username ||
        currentUser.displayName ||
        currentUser.email?.split("@")[0] ||
        "Member",
      photoURL: currentUser.photoURL || "",
      createdAt: serverTimestamp(),
    }),
  ]);

  // 2. Update follower/following counters on user profiles
  await Promise.all([
    setDoc(
      doc(db, "users", currentUid),
      { followingCount: increment(1) },
      { merge: true }
    ),
    setDoc(
      doc(db, "users", targetUid),
      { followersCount: increment(1) },
      { merge: true }
    ),
  ]);

  // 3. Check target user's notification preference before creating notification
  const targetProfileSnap = await getDoc(doc(db, "users", targetUid));
  const targetProfile = targetProfileSnap.exists()
    ? targetProfileSnap.data()
    : {};
  const allowFollowerNotifs =
    targetProfile?.settings?.notifications?.newFollowers !== false;

  if (!allowFollowerNotifs) return;

  // Fetch latest sender profile info for accurate avatar/username
  const senderSnap = await getDoc(doc(db, "users", currentUid));
  const senderData = senderSnap.exists() ? senderSnap.data() : {};

  const actorName =
    senderData.username ||
    senderData.name ||
    currentUser.displayName ||
    currentUser.email?.split("@")[0] ||
    "Someone";

  const actorAvatar =
    senderData.photoURL ||
    senderData.avatar ||
    currentUser.photoURL ||
    "/image/logo.png";

  // 4. Write notification to target user's notifications subcollection
  await addDoc(collection(db, "users", targetUid, "notifications"), {
    type: isMutual ? "mutual_follow" : "new_follower",
    actorId: currentUid,
    actorName,
    actorAvatar,
    targetUserId: currentUid,
    read: false,
    createdAt: serverTimestamp(),
  });
}

/**
 * Unfollows `targetUid` as `currentUid`.
 */
export async function unfollowUser({ currentUid, targetUid }) {
  if (!currentUid || !targetUid || currentUid === targetUid) return;

  const followingRef = doc(db, "users", currentUid, "following", targetUid);
  const existingFollow = await getDoc(followingRef);
  if (!existingFollow.exists()) return;

  await Promise.all([
    deleteDoc(followingRef),
    deleteDoc(doc(db, "users", targetUid, "followers", currentUid)),
    setDoc(
      doc(db, "users", currentUid),
      { followingCount: increment(-1) },
      { merge: true }
    ),
    setDoc(
      doc(db, "users", targetUid),
      { followersCount: increment(-1) },
      { merge: true }
    ),
  ]);
}