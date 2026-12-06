import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/firebase";

export function extractMentions(text = "") {
  const matches = text.match(/@([a-zA-Z0-9_.-]+)/g) || [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

function getUserHandle(data = {}, fallbackId = "") {
  const raw =
    data.username ||
    data.name ||
    data.email?.split("@")[0] ||
    fallbackId ||
    "";
  return raw.toLowerCase().replace(/\s+/g, "");
}

function getUserAvatar(data = {}) {
  return (
    data.profileImage ||
    data.photoURL ||
    data.profileImg ||
    data.image ||
    "/image/logo.png"
  );
}

async function createNotification(recipientUid, payload) {
  if (!recipientUid || !payload?.actorId || recipientUid === payload.actorId) {
    return;
  }
  const notifRef = doc(collection(db, "users", recipientUid, "notifications"));
  const batch = writeBatch(db);
  batch.set(notifRef, {
    ...payload,
    read: false,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

/**
 * Call when user A follows user B.
 * Checks if user B already follows user A; if so, notifies both as mutual friends,
 * otherwise notifies user B of the new follower.
 */
export async function notifyOnFollow({ actor, targetUserId }) {
  if (!actor?.uid || !targetUserId || actor.uid === targetUserId) return;

  try {
    const reverseFollowSnap = await getDoc(
      doc(db, "users", targetUserId, "following", actor.uid)
    );
    const isMutual = reverseFollowSnap.exists();

    const batch = writeBatch(db);

    const targetNotifRef = doc(
      collection(db, "users", targetUserId, "notifications")
    );
    batch.set(targetNotifRef, {
      type: isMutual ? "mutual_follow" : "new_follower",
      actorId: actor.uid,
      actorName: actor.username || "Someone",
      actorAvatar: actor.profileImg || "/image/logo.png",
      targetUserId: actor.uid,
      read: false,
      createdAt: serverTimestamp(),
    });

    if (isMutual) {
      const targetUserSnap = await getDoc(doc(db, "users", targetUserId));
      const targetData = targetUserSnap.exists() ? targetUserSnap.data() : {};
      const targetName =
        targetData.username ||
        targetData.name ||
        targetData.email?.split("@")[0] ||
        "User";

      const actorNotifRef = doc(
        collection(db, "users", actor.uid, "notifications")
      );
      batch.set(actorNotifRef, {
        type: "mutual_follow",
        actorId: targetUserId,
        actorName: targetName,
        actorAvatar: getUserAvatar(targetData),
        targetUserId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    console.error("notifyOnFollow failed:", err);
  }
}

/**
 * Notifies mutual friends when a user posts, and notifies @mentioned users.
 */
export async function notifyOnNewPost({
  postId,
  caption = "",
  postImage = null,
  author,
}) {
  if (!author?.uid || !postId) {
    console.warn("notifyOnNewPost skipped: missing author.uid or postId", {
      author,
      postId,
    });
    return;
  }

  try {
    const [followingSnap, followersSnap, usersSnap] = await Promise.all([
      getDocs(collection(db, "users", author.uid, "following")),
      getDocs(collection(db, "users", author.uid, "followers")),
      getDocs(collection(db, "users")),
    ]);

    const followingIds = new Set(
      followingSnap.docs
        .map((d) => d.data()?.userId || d.id)
        .filter(Boolean)
    );
    const followerIds = new Set(
      followersSnap.docs
        .map((d) => d.data()?.userId || d.id)
        .filter(Boolean)
    );

    const mutualIds = [...followingIds].filter(
      (uid) => followerIds.has(uid) && uid !== author.uid
    );

    const mentionedHandles = extractMentions(caption);
    const mentionedUserIds = new Set();

    if (mentionedHandles.length > 0) {
      usersSnap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const uid = data.uid || docSnap.id;
        if (!uid || uid === author.uid) return;

        const handle = getUserHandle(data, uid);
        if (handle && mentionedHandles.includes(handle)) {
          mentionedUserIds.add(uid);
        }
      });
    }

    const batch = writeBatch(db);
    const notifiedUsers = new Set();

    mentionedUserIds.forEach((targetUid) => {
      notifiedUsers.add(targetUid);
      const notifRef = doc(collection(db, "users", targetUid, "notifications"));
      batch.set(notifRef, {
        type: "mention_post",
        actorId: author.uid,
        actorName: author.username || "Someone",
        actorAvatar: author.profileImg || "/image/logo.png",
        postId,
        postImage: postImage || null,
        snippet: caption.slice(0, 100),
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    mutualIds.forEach((mutualUid) => {
      if (notifiedUsers.has(mutualUid)) return;
      notifiedUsers.add(mutualUid);
      const notifRef = doc(collection(db, "users", mutualUid, "notifications"));
      batch.set(notifRef, {
        type: "mutual_post",
        actorId: author.uid,
        actorName: author.username || "Someone",
        actorAvatar: author.profileImg || "/image/logo.png",
        postId,
        postImage: postImage || null,
        snippet: caption.slice(0, 100),
        read: false,
        createdAt: serverTimestamp(),
      });
    });

    if (notifiedUsers.size > 0) {
      await batch.commit();
      console.log("Notified users for new post:", [...notifiedUsers]);
    } else {
      console.log("No mutual friends or @mentions found for post:", {
        authorUid: author.uid,
        followingCount: followingIds.size,
        followersCount: followerIds.size,
      });
    }
  } catch (err) {
    console.error("notifyOnNewPost failed:", err);
  }
}

/**
 * Notifies the post owner when someone comments on their post/photo,
 * and notifies any users @mentioned in the comment.
 */
export async function notifyOnComment({
  postId,
  postOwnerId,
  postImage = null,
  commentText = "",
  author,
}) {
  if (!author?.uid || !postId) return;

  try {
    const mentionedHandles = extractMentions(commentText);
    const mentionedUserIds = new Set();

    if (mentionedHandles.length > 0) {
      const usersSnap = await getDocs(collection(db, "users"));
      usersSnap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const uid = data.uid || docSnap.id;
        if (!uid || uid === author.uid) return;

        const handle = getUserHandle(data, uid);
        if (handle && mentionedHandles.includes(handle)) {
          mentionedUserIds.add(uid);
        }
      });
    }

    const batch = writeBatch(db);
    let writes = 0;

    if (postOwnerId && postOwnerId !== author.uid) {
      const ownerNotifRef = doc(
        collection(db, "users", postOwnerId, "notifications")
      );
      batch.set(ownerNotifRef, {
        type: "comment_post",
        actorId: author.uid,
        actorName: author.username || "Someone",
        actorAvatar: author.profileImg || "/image/logo.png",
        postId,
        postImage: postImage || null,
        snippet: commentText.slice(0, 100),
        read: false,
        createdAt: serverTimestamp(),
      });
      writes += 1;
    }

    mentionedUserIds.forEach((uid) => {
      if (uid === postOwnerId) return;
      const mentionRef = doc(collection(db, "users", uid, "notifications"));
      batch.set(mentionRef, {
        type: "mention_comment",
        actorId: author.uid,
        actorName: author.username || "Someone",
        actorAvatar: author.profileImg || "/image/logo.png",
        postId,
        postImage: postImage || null,
        snippet: commentText.slice(0, 100),
        read: false,
        createdAt: serverTimestamp(),
      });
      writes += 1;
    });

    if (writes > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.error("notifyOnComment failed:", err);
  }
}

/**
 * Notifies the post owner when someone reacts (like / relate / support).
 */
export async function notifyOnReaction({
  postId,
  postOwnerId,
  postImage = null,
  reactionType = "like",
  author,
}) {
  if (!author?.uid || !postId || !postOwnerId || postOwnerId === author.uid) {
    return;
  }
  try {
    await createNotification(postOwnerId, {
      type: "reaction_post",
      reactionType,
      actorId: author.uid,
      actorName: author.username || "Someone",
      actorAvatar: author.profileImg || "/image/logo.png",
      postId,
      postImage: postImage || null,
    });
  } catch (err) {
    console.error("notifyOnReaction failed:", err);
  }
}