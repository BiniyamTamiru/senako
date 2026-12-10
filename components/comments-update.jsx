// ==================================================
// STEP 1 — IMPORTS (merge into your existing imports)
// ==================================================
//
// Heroicons outline: add ClipboardDocumentIcon
//
//   import {
//     ...existing icons,
//     ClipboardDocumentIcon,
//   } from "@heroicons/react/24/outline";
//
// Firestore: add updateDoc, writeBatch, getDocs
//
//   import {
//     ...existing imports,
//     updateDoc,
//     writeBatch,
//     getDocs,
//   } from "firebase/firestore";

// ==================================================
// STEP 2 — REPLACE the whole "COMMENT WITH REPLIES"
// section (everything from `function CommentItem` down
// to the line before `export default function Post`)
// with the code below.
// ==================================================

// --------------------------------------------------
// COMMENTS: LIKES, MENU, ROW, THREAD
// --------------------------------------------------
// Data layout in Firestore:
//   posts/{postId}/comments/{commentId}
//   posts/{postId}/comments/{commentId}/likes/{uid}
//   posts/{postId}/comments/{commentId}/replies/{replyId}
//   posts/{postId}/comments/{commentId}/replies/{replyId}/likes/{uid}
//
// Edited comments get: { edited: true, editedAt: serverTimestamp() }

function useLikes(refSegments, uid) {
  const key = refSegments.join("/");
  const [likeIds, setLikeIds] = useState([]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, ...refSegments, "likes"),
      (snapshot) => setLikeIds(snapshot.docs.map((d) => d.id)),
      (error) => console.error("Likes error:", error)
    );

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return {
    count: likeIds.length,
    liked: Boolean(uid) && likeIds.includes(uid),
  };
}

function CommentMenu({ canEdit, canDelete, onEdit, onDelete, onCopy }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }

    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function handleCopy() {
    await onCopy();
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 900);
  }

  const itemClass =
    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        aria-label="Comment options"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <EllipsisHorizontalIcon className="h-5 w-5" />
      </button>

      {open && (
        <div className="absolute left-0 top-8 z-30 w-40 overflow-hidden rounded-xl border border-slate-100 bg-white p-1 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={handleCopy} className={itemClass}>
            {copied ? (
              <>
                <CheckIcon className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-600">Copied</span>
              </>
            ) : (
              <>
                <ClipboardDocumentIcon className="h-4 w-4 text-slate-500" />
                <span>Copy text</span>
              </>
            )}
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onEdit();
              }}
              className={itemClass}
            >
              <PencilSquareIcon className="h-4 w-4 text-slate-500" />
              <span>Edit</span>
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onDelete();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <TrashIcon className="h-4 w-4" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// One row used for BOTH top-level comments and replies.
function CommentRow({
  refSegments, // e.g. ["posts", postId, "comments", commentId]
  data,
  uid,
  currentUser,
  canModerate, // true when the current user owns the post
  openUserProfile,
  small = false,
  onReply,
  onDelete, // async () => void, performs the actual delete
}) {
  const { count: likeCount, liked } = useLikes(refSegments, uid);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(data.comment || "");
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [error, setError] = useState("");

  const isAuthor = Boolean(uid && data.userId === uid);
  const canEdit = isAuthor;
  const canDelete = isAuthor || Boolean(canModerate);

  const editInputRef = useRef(null);

  function startEdit() {
    setEditText(data.comment || "");
    setError("");
    setEditing(true);
    setTimeout(() => editInputRef.current?.focus(), 50);
  }

  function cancelEdit() {
    setEditing(false);
    setEditText(data.comment || "");
    setError("");
  }

  async function saveEdit(e) {
    e?.preventDefault();

    const text = editText.trim();

    // A comment can only be empty if it still has an attachment
    if (!text && !data.attachment) {
      setError("A comment can't be empty.");
      return;
    }

    if (text === (data.comment || "").trim()) {
      cancelEdit();
      return;
    }

    setSaving(true);
    setError("");

    try {
      await updateDoc(doc(db, ...refSegments), {
        comment: text,
        edited: true,
        editedAt: serverTimestamp(),
      });
      setEditing(false);
    } catch (err) {
      console.error("Failed to edit comment:", err);
      setError("Could not save your changes. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setError("");

    try {
      await onDelete();
      // The row disappears through the live snapshot, nothing else to do
    } catch (err) {
      console.error("Failed to delete comment:", err);
      setError("Could not delete. Please try again.");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  async function toggleLike() {
    if (!uid || !currentUser || likeBusy) return;

    setLikeBusy(true);

    try {
      const likeRef = doc(db, ...refSegments, "likes", uid);

      if (liked) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, {
          userId: uid,
          timestamp: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error("Failed to update like:", err);
    } finally {
      setLikeBusy(false);
    }
  }

  async function copyText() {
    const text = data.comment || "";

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement("textarea");
      input.value = text;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
  }

  const avatarSize = small ? "h-7 w-7" : "h-8 w-8";
  const bubblePad = small ? "px-3 py-1.5" : "px-3.5 py-2";
  const nameSize = small ? "text-[12.5px]" : "text-[13px]";

  return (
    <div className={`flex items-start ${small ? "gap-2" : "gap-2.5"}`}>
      <button
        type="button"
        onClick={() => openUserProfile(data.userId)}
        className="shrink-0"
        aria-label={`Open ${data.username || "user"}'s profile`}
      >
        <AvatarWithStatus
          userId={data.userId}
          src={data.userImage}
          alt={data.username || "User"}
          sizeClass={avatarSize}
          dotSize="sm"
        />
      </button>

      <div className="min-w-0 flex-1">
        {editing ? (
          /* ---------- EDIT MODE ---------- */
          <form onSubmit={saveEdit}>
            <div className="rounded-2xl bg-slate-100 px-3.5 py-2 ring-2 ring-indigo-300 dark:bg-slate-800 dark:ring-indigo-500/40">
              <textarea
                ref={editInputRef}
                value={editText}
                rows={Math.min(6, Math.max(2, editText.split("\n").length))}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelEdit();
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    saveEdit();
                  }
                }}
                className="w-full resize-none border-none bg-transparent text-sm leading-snug text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
                placeholder="Edit your comment..."
              />
            </div>

            <div className="mt-1.5 flex items-center gap-2 pl-2 text-xs">
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-indigo-600 px-3 py-1 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>

              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="rounded-full px-3 py-1 font-semibold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                Cancel
              </button>

              <span className="hidden text-slate-400 sm:inline">
                Enter to save · Esc to cancel
              </span>
            </div>
          </form>
        ) : (
          /* ---------- VIEW MODE ---------- */
          <>
            <div className="flex items-center gap-1">
              <div
                className={`relative inline-block max-w-full rounded-2xl rounded-tl-md bg-slate-100 dark:bg-slate-800 ${bubblePad}`}
              >
                <button
                  type="button"
                  onClick={() => openUserProfile(data.userId)}
                  className={`block text-left font-bold text-slate-900 hover:underline dark:text-slate-100 ${nameSize}`}
                >
                  {data.username || "User"}
                </button>

                {data.comment && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-snug text-slate-700 dark:text-slate-300">
                    <EmojiText text={data.comment} />
                  </p>
                )}

                <AttachmentView attachment={data.attachment} compact />

                {likeCount > 0 && (
                  <span className="absolute -bottom-2.5 right-2 inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 shadow-sm ring-1 ring-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-600">
                    <HeartSolid className="h-3 w-3 text-rose-500" />
                    {likeCount}
                  </span>
                )}
              </div>

              {currentUser && (
                <CommentMenu
                  canEdit={canEdit}
                  canDelete={canDelete}
                  onEdit={startEdit}
                  onDelete={() => setConfirmingDelete(true)}
                  onCopy={copyText}
                />
              )}
            </div>

            {/* Time, Like, Reply */}
            <div
              className={`flex items-center gap-3 pl-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500 ${
                likeCount > 0 ? "mt-3" : "mt-1"
              }`}
            >
              {data.timestamp?.toDate && (
                <span className="font-normal">
                  <Moment fromNow>{data.timestamp.toDate()}</Moment>
                </span>
              )}

              {data.edited && <span className="font-normal">Edited</span>}

              {currentUser && (
                <button
                  type="button"
                  aria-pressed={liked}
                  disabled={likeBusy}
                  onClick={toggleLike}
                  className={
                    liked
                      ? "text-rose-600 dark:text-rose-400"
                      : "hover:text-rose-600 dark:hover:text-rose-400"
                  }
                >
                  {liked ? "Liked" : "Like"}
                </button>
              )}

              {currentUser && onReply && (
                <button
                  type="button"
                  onClick={onReply}
                  className="hover:text-indigo-600 dark:hover:text-violet-400"
                >
                  Reply
                </button>
              )}
            </div>
          </>
        )}

        {/* Inline delete confirmation (replaces window.confirm) */}
        {confirmingDelete && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs dark:bg-rose-950/40">
            <span className="font-medium text-rose-700 dark:text-rose-300">
              Delete this {small ? "reply" : "comment"}?
              {!small && " Its replies will be deleted too."}
            </span>

            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Delete"}
            </button>

            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="rounded-full px-3 py-1 font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        )}

        {error && (
          <p className="mt-1.5 pl-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------
// COMMENT THREAD (comment + replies + reply composer)
// --------------------------------------------------
// Threads are one level deep. Replying to a reply adds an @mention
// but keeps the new reply inside the same thread.

function CommentItem({
  postId,
  postImage,
  postOwnerId, // NEW: lets the post owner moderate comments
  commentDoc,
  uid,
  currentUser,
  actorUsername,
  actorImage,
  openUserProfile,
}) {
  const data = commentDoc.data();
  const commentId = commentDoc.id;

  const commentRefSegments = ["posts", postId, "comments", commentId];
  const isPostOwner = Boolean(uid && postOwnerId && uid === postOwnerId);

  const [replies, setReplies] = useState([]);
  const [showReplies, setShowReplies] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyTarget, setReplyTarget] = useState(null); // { userId, username }
  const [sending, setSending] = useState(false);

  const inputRef = useRef(null);

  // Live replies for this comment
  useEffect(() => {
    const repliesQuery = query(
      collection(db, "posts", postId, "comments", commentId, "replies"),
      orderBy("timestamp", "asc")
    );

    const unsubscribe = onSnapshot(
      repliesQuery,
      (snapshot) => setReplies(snapshot.docs),
      (error) => console.error("Replies error:", error)
    );

    return () => unsubscribe();
  }, [postId, commentId]);

  function startReply(target) {
    if (!currentUser) return;

    const t = target || {
      userId: data.userId,
      username: data.username || "User",
    };

    setReplyTarget(t);
    // Only prefill a mention when replying to someone inside the thread
    setReplyText(target ? `@${t.username} ` : "");
    setReplyOpen(true);
    setShowReplies(true);

    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function cancelReply() {
    setReplyOpen(false);
    setReplyText("");
    setReplyTarget(null);
  }

  async function sendReply(e) {
    e.preventDefault();

    const text = replyText.trim();
    if (!text || !uid || !currentUser || sending) return;

    const target = replyTarget || {
      userId: data.userId,
      username: data.username || "User",
    };

    setSending(true);

    try {
      await addDoc(
        collection(db, "posts", postId, "comments", commentId, "replies"),
        {
          comment: text,
          replyToUserId: target.userId || null,
          replyToUsername: target.username || null,
          userId: uid,
          username: actorUsername,
          userImage: actorImage,
          timestamp: serverTimestamp(),
        }
      );

      cancelReply();
      setShowReplies(true);

      // Notify the person being replied to (never yourself)
      if (target.userId && target.userId !== uid) {
        try {
          await notifyOnComment({
            postId,
            postOwnerId: target.userId,
            postImage: postImage || null,
            commentText: `Replied to your reflection: ${text}`,
            author: {
              uid,
              username: actorUsername,
              profileImg: actorImage,
            },
          });
        } catch (notifyError) {
          // The reply is already saved, so don't fail the whole action
          console.error("Failed to send reply notification:", notifyError);
        }
      }
    } catch (error) {
      console.error("Failed to send reply:", error);
    } finally {
      setSending(false);
    }
  }

  // Delete one reply (its likes subcollection is cleaned up too)
  async function deleteReply(replyId) {
    const replyRef = doc(
      db,
      "posts",
      postId,
      "comments",
      commentId,
      "replies",
      replyId
    );

    const likesSnap = await getDocs(collection(replyRef, "likes"));
    const batch = writeBatch(db);

    likesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(replyRef);

    await batch.commit();
  }

  // Delete the comment, all of its replies, and all their likes.
  // Firestore does not delete subcollections automatically.
  async function deleteComment() {
    const commentRef = doc(db, ...commentRefSegments);

    const refsToDelete = [];

    const [commentLikes, repliesSnap] = await Promise.all([
      getDocs(collection(commentRef, "likes")),
      getDocs(collection(commentRef, "replies")),
    ]);

    commentLikes.docs.forEach((d) => refsToDelete.push(d.ref));

    for (const replyDoc of repliesSnap.docs) {
      const replyLikes = await getDocs(collection(replyDoc.ref, "likes"));
      replyLikes.docs.forEach((d) => refsToDelete.push(d.ref));
      refsToDelete.push(replyDoc.ref);
    }

    // The comment itself goes last
    refsToDelete.push(commentRef);

    // A Firestore batch holds at most 500 writes
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      refsToDelete.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }

  return (
    <div>
      <CommentRow
        refSegments={commentRefSegments}
        data={data}
        uid={uid}
        currentUser={currentUser}
        canModerate={isPostOwner}
        openUserProfile={openUserProfile}
        onReply={() => startReply(null)}
        onDelete={deleteComment}
      />

      {/* Everything below is indented under the comment's avatar */}
      <div className="ml-[42px]">
        {/* View / hide replies */}
        {replies.length > 0 && (
          <button
            type="button"
            onClick={() => setShowReplies((prev) => !prev)}
            className="mt-1.5 flex items-center gap-2 pl-2 text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-violet-400"
          >
            <span className="h-px w-6 bg-slate-300 dark:bg-slate-600" />
            {showReplies
              ? "Hide replies"
              : `View ${replies.length} ${
                  replies.length === 1 ? "reply" : "replies"
                }`}
          </button>
        )}

        {/* Replies list */}
        {showReplies && replies.length > 0 && (
          <div className="mt-2 space-y-3">
            {replies.map((replyDoc) => {
              const r = replyDoc.data();

              return (
                <CommentRow
                  key={replyDoc.id}
                  small
                  refSegments={[...commentRefSegments, "replies", replyDoc.id]}
                  data={r}
                  uid={uid}
                  currentUser={currentUser}
                  canModerate={isPostOwner}
                  openUserProfile={openUserProfile}
                  onReply={() =>
                    startReply({
                      userId: r.userId,
                      username: r.username || "User",
                    })
                  }
                  onDelete={() => deleteReply(replyDoc.id)}
                />
              );
            })}
          </div>
        )}

        {/* Reply composer */}
        {replyOpen && currentUser && (
          <form onSubmit={sendReply} className="mt-2 flex items-center gap-2">
            <AvatarWithStatus
              userId={uid}
              src={actorImage}
              alt="You"
              sizeClass="h-7 w-7"
              dotSize="sm"
            />

            <div className="flex min-w-0 flex-1 items-center rounded-full bg-slate-100 pl-3.5 pr-1 focus-within:ring-2 focus-within:ring-indigo-300 dark:bg-slate-800 dark:focus-within:ring-indigo-500/40">
              <input
                ref={inputRef}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelReply();
                }}
                type="text"
                placeholder={`Reply to ${
                  replyTarget?.username || data.username || "this reflection"
                }...`}
                className="min-h-[36px] min-w-0 flex-1 border-none bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
              />

              <button
                type="button"
                aria-label="Cancel reply"
                onClick={cancelReply}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <XMarkIcon className="h-4 w-4" />
              </button>
            </div>

            <button
              type="submit"
              aria-label="Send reply"
              disabled={!replyText.trim() || sending}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#5B32EA] dark:hover:bg-violet-600"
            >
              <PaperAirplaneIcon className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// ==================================================
// STEP 3 — In the main Post component, pass the post
// owner to each CommentItem (one new line):
// ==================================================
//
//   <CommentItem
//     key={item.id}
//     commentDoc={item}
//     postId={id}
//     postImage={image}
//     postOwnerId={userId}        // <-- add this
//     uid={uid}
//     currentUser={currentUser}
//     actorUsername={actorUsername}
//     actorImage={actorImage}
//     openUserProfile={openUserProfile}
//   />

// ==================================================
// STEP 4 — Firestore rules (needed or edits/deletes fail)
// ==================================================
//
// match /posts/{postId}/comments/{commentId} {
//   allow read: if true;
//   allow create: if request.auth != null;
//   // Author can edit their own text, nobody can change the owner
//   allow update: if request.auth != null
//     && resource.data.userId == request.auth.uid
//     && request.resource.data.userId == resource.data.userId;
//   // Author OR the post owner can delete
//   allow delete: if request.auth != null && (
//     resource.data.userId == request.auth.uid ||
//     get(/databases/$(database)/documents/posts/$(postId)).data.userId == request.auth.uid
//   );
//
//   match /likes/{likeId} {
//     allow read: if true;
//     allow create, delete: if request.auth != null && likeId == request.auth.uid;
//   }
//
//   match /replies/{replyId} {
//     allow read: if true;
//     allow create: if request.auth != null;
//     allow update: if request.auth != null
//       && resource.data.userId == request.auth.uid
//       && request.resource.data.userId == resource.data.userId;
//     allow delete: if request.auth != null && (
//       resource.data.userId == request.auth.uid ||
//       get(/databases/$(database)/documents/posts/$(postId)).data.userId == request.auth.uid
//     );
//
//     match /likes/{likeId} {
//       allow read: if true;
//       allow create, delete: if request.auth != null && likeId == request.auth.uid;
//     }
//   }
// }
//
// Note: when a post owner or comment author deletes the likes of other
// users inside a batch, the likes "delete" rule above must also allow
// them. Add this to both likes blocks if you see permission errors:
//   allow delete: if request.auth != null && (
//     likeId == request.auth.uid ||
//     get(/databases/$(database)/documents/posts/$(postId)).data.userId == request.auth.uid ||
//     get(/databases/$(database)/documents/posts/$(postId)/comments/$(commentId)).data.userId == request.auth.uid
//   );