import {
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/firebase";

/**
 * Follow a user AND send them a notification.
 *
 * me / target = { uid, username, profileImg }
 *
 * Assumed data layout (change the paths if yours differs):
 *   users/{targetUid}/followers/{myUid}
 *   users/{myUid}/following/{targetUid}
 *   users/{targetUid}/notifications/{notificationId}
 */
export async function followUser({ me, target }) {
  if (!me?.uid || !target?.uid || me.uid === target.uid) return;

  // Does the other person already follow me? Then this makes us mutual.
  const theyFollowMeSnap = await getDoc(
    doc(db, "users", me.uid, "followers", target.uid)
  );
  const isMutual = theyFollowMeSnap.exists();

  const batch = writeBatch(db);

  // 1. Follow relationship
  batch.set(doc(db, "users", target.uid, "followers", me.uid), {
    userId: me.uid,
    username: me.username || "User",
    profileImg: me.profileImg || "/image/logo.png",
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, "users", me.uid, "following", target.uid), {
    userId: target.uid,
    username: target.username || "User",
    profileImg: target.profileImg || "/image/logo.png",
    createdAt: serverTimestamp(),
  });

  // 2. Notification for the person who was followed.
  // The fixed ID means repeated follows can't create duplicates.
  batch.set(
    doc(
      db,
      "users",
      target.uid,
      "notifications",
      isMutual ? `mutual_${me.uid}` : `follow_${me.uid}`
    ),
    {
      type: isMutual ? "mutual_follow" : "new_follower",
      actorId: me.uid,
      actorName: me.username || "Someone",
      actorAvatar: me.profileImg || "/image/logo.png",
      targetUserId: me.uid, // the page opens this user's profile on tap
      read: false,
      createdAt: serverTimestamp(),
    }
  );

  // 3. If you are now mutual, tell the other side too.
  // (Your follow-back notification from them is replaced by "mutual friends".)
  if (isMutual) {
    batch.set(doc(db, "users", me.uid, "notifications", `mutual_${target.uid}`), {
      type: "mutual_follow",
      actorId: target.uid,
      actorName: target.username || "Someone",
      actorAvatar: target.profileImg || "/image/logo.png",
      targetUserId: target.uid,
      read: false,
      createdAt: serverTimestamp(),
    });

    // Remove the plain "started following you" notice, which is now outdated
    batch.delete(doc(db, "users", me.uid, "notifications", `follow_${target.uid}`));
  }

  await batch.commit();
}

/**
 * Unfollow a user and remove the notification you sent them.
 */
export async function unfollowUser({ me, target }) {
  if (!me?.uid || !target?.uid) return;

  const batch = writeBatch(db);

  batch.delete(doc(db, "users", target.uid, "followers", me.uid));
  batch.delete(doc(db, "users", me.uid, "following", target.uid));

  batch.delete(doc(db, "users", target.uid, "notifications", `follow_${me.uid}`));
  batch.delete(doc(db, "users", target.uid, "notifications", `mutual_${me.uid}`));
  batch.delete(doc(db, "users", me.uid, "notifications", `mutual_${target.uid}`));

  await batch.commit();
}