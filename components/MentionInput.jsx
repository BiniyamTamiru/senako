"use client";

import React, { useEffect, useRef, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase";

export default function MentionInput({
  value,
  onChange,
  placeholder = "Write something... type @ to mention",
  multiline = false,
  rows = 3,
  className = "",
}) {
  const [users, setUsers] = useState([]);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionStartIndex, setMentionStartIndex] = useState(-1);
  const inputRef = useRef(null);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setUsers(
        snap.docs.map((d) => {
          const data = d.data();
          const rawHandle =
            data.username || data.name || data.email?.split("@")[0] || "user";
          return {
            id: data.uid || d.id,
            handle: rawHandle.replace(/\s+/g, ""),
            displayName: data.name || rawHandle,
            avatar:
              data.profileImage ||
              data.photoURL ||
              data.image ||
              "/image/logo.png",
          };
        })
      );
    });
    return () => unsub();
  }, []);

  function handleChange(e) {
    const newValue = e.target.value;
    const cursorPos = e.target.selectionStart ?? newValue.length;
    onChange(newValue);

    const textBeforeCursor = newValue.slice(0, cursorPos);
    const match = textBeforeCursor.match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);

    if (match) {
      setMentionQuery(match[1].toLowerCase());
      setMentionStartIndex(cursorPos - match[1].length - 1);
    } else {
      setMentionQuery(null);
      setMentionStartIndex(-1);
    }
  }

  function handleSelectUser(user) {
    if (mentionStartIndex < 0) return;
    const before = value.slice(0, mentionStartIndex);
    const afterMatch = value
      .slice(mentionStartIndex)
      .replace(/^@[a-zA-Z0-9_.-]*/, "");
    const updated = `${before}@${user.handle} ${afterMatch.trimStart()}`;

    onChange(updated);
    setMentionQuery(null);
    setMentionStartIndex(-1);

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }

  const suggestions =
    mentionQuery !== null
      ? users
          .filter(
            (u) =>
              u.handle.toLowerCase().includes(mentionQuery) ||
              u.displayName.toLowerCase().includes(mentionQuery)
          )
          .slice(0, 5)
      : [];

  return (
    <div className="relative w-full">
      {multiline ? (
        <textarea
          ref={inputRef}
          rows={rows}
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          className={className}
        />
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          className={className}
        />
      )}

      {suggestions.length > 0 && (
        <div className="absolute bottom-full left-0 z-50 mb-1.5 max-h-52 w-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Mention someone
          </p>
          {suggestions.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => handleSelectUser(user)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-violet-50"
            >
              <img
                src={user.avatar}
                alt={user.handle}
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">
                  @{user.handle}
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  {user.displayName}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}