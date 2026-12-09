"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  EmailAuthProvider,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  ref as rtdbRef,
  set as rtdbSet,
  remove as rtdbRemove,
  onDisconnect as rtdbOnDisconnect,
  serverTimestamp as rtdbServerTimestamp,
} from "firebase/database";
import {
  SunIcon,
  MoonIcon,
  ComputerDesktopIcon,
  UserCircleIcon,
  ShieldCheckIcon,
  BellIcon,
  KeyIcon,
  InformationCircleIcon,
  ArrowRightOnRectangleIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  XMarkIcon,
  CodeBracketIcon,
  ArrowUturnLeftIcon,
  LinkIcon,
  ArrowDownTrayIcon,
  ChatBubbleLeftRightIcon,
  PaintBrushIcon,
  NoSymbolIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TrashIcon,
  PlusIcon,
  EyeSlashIcon,
} from "@heroicons/react/24/outline";
import { auth, db, rtdb } from "@/firebase";
import { useTheme } from "./ThemeProvider";

/* -------------------------------------------------------------------------- */
/*  Defaults                                                                   */
/* -------------------------------------------------------------------------- */

const DEFAULT_SETTINGS = {
  privacy: {
    privateAccount: false,
    showInSearch: true,
    allowMentions: true,
    allowDirectMessages: true,
    showActivityStatus: true,
  },
  experience: {
    defaultVisibility: "public", // "public" | "mutuals"
    allowStoryReplies: true,
    showRelateSupportBadges: true,
    compactFeedCards: false,
    fontScale: "default", // "small" | "default" | "large"
  },
  notifications: {
    mutualPosts: true,
    mentions: true,
    comments: true,
    reactions: true,
    newFollowers: true,
    weeklyDigest: false,
    quietHoursEnabled: false,
    quietStart: "22:00",
    quietEnd: "07:00",
  },
  safety: {
    blurSensitive: true,
    mutedWords: [],
  },
};

const FONT_SIZES = { small: "15px", default: "16px", large: "18px" };
const USERNAME_RE = /^[a-zA-Z0-9_.]{3,24}$/;
const MAX_MUTED_WORDS = 30;

const NAV_GROUPS = [
  {
    label: "Account",
    items: [
      { id: "profile", label: "Profile", icon: UserCircleIcon },
      { id: "security", label: "Security & data", icon: KeyIcon },
    ],
  },
  {
    label: "Preferences",
    items: [
      { id: "appearance", label: "Appearance", icon: PaintBrushIcon },
      { id: "feed", label: "Stories & feed", icon: ChatBubbleLeftRightIcon },
      { id: "notifications", label: "Notifications", icon: BellIcon },
    ],
  },
  {
    label: "Privacy & safety",
    items: [
      { id: "privacy", label: "Privacy", icon: ShieldCheckIcon },
      { id: "safety", label: "Blocked & muted", icon: NoSymbolIcon },
    ],
  },
  {
    label: "Help",
    items: [{ id: "about", label: "About Senako", icon: InformationCircleIcon }],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const SECTION_INFO = {
  profile: ["Profile", "How you appear across Senako."],
  security: ["Security & data", "Protect your account and manage your data."],
  appearance: ["Appearance", "Theme and text size for this device."],
  feed: ["Stories & feed", "Who sees your stories and how your feed looks."],
  notifications: ["Notifications", "Choose what is worth interrupting you for."],
  privacy: ["Privacy", "Control who can find and reach you."],
  safety: ["Blocked & muted", "Filter what you see and who can reach you."],
  about: ["About Senako", "What Senako is and who builds it."],
};

/* -------------------------------------------------------------------------- */
/*  Small UI pieces                                                            */
/* -------------------------------------------------------------------------- */

function Card({ children, tone = "default", className = "" }) {
  const tones = {
    default: "border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900",
    danger:
      "border-rose-200 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/20",
  };
  return (
    <div className={`rounded-2xl border ${tones[tone]} ${className}`}>
      {children}
    </div>
  );
}

function RowGroup({ children }) {
  return (
    <Card className="divide-y divide-slate-100 px-4 dark:divide-slate-800">
      {children}
    </Card>
  );
}

function ToggleRow({ title, description, checked, onChange, badge, disabled }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </p>
          {badge && (
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-[#4F26E2] dark:bg-violet-950 dark:text-violet-300">
              {badge}
            </span>
          )}
        </div>
        {description && (
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA]/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-slate-900 ${
          checked ? "bg-[#5B32EA]" : "bg-slate-200 dark:bg-slate-700"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.id)}
            className={`rounded-xl border-2 px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA]/50 ${
              selected
                ? "border-[#5B32EA] bg-violet-50 dark:border-violet-500 dark:bg-violet-950/40"
                : "border-slate-200 hover:border-violet-300 dark:border-slate-800 dark:hover:border-slate-700"
            }`}
          >
            <span className="block text-sm font-semibold text-slate-900 dark:text-white">
              {opt.label}
            </span>
            {opt.desc && (
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                {opt.desc}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Field({ label, hint, error, children, counter }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          {label}
        </label>
        {counter && (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {counter}
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : (
        hint && (
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#5B32EA] focus:bg-white focus:ring-2 focus:ring-[#5B32EA]/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800";

/* -------------------------------------------------------------------------- */
/*  Main component                                                             */
/* -------------------------------------------------------------------------- */

export default function SettingsPanel({ isModal = false, onClose }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const [currentUser, setCurrentUser] = useState(null);
  const [userDocData, setUserDocData] = useState(null);

  const [activeTab, setActiveTab] = useState("profile");
  const [mobileView, setMobileView] = useState("menu"); // "menu" | "section"

  const [draft, setDraft] = useState(null);
  const [initialSnapshot, setInitialSnapshot] = useState("");
  const hydratedRef = useRef(false);
  const savedFontScaleRef = useRef("default");

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const [mutedInput, setMutedInput] = useState("");
  const [blocked, setBlocked] = useState([]);
  const [blockedLoaded, setBlockedLoaded] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  /* ------------------------------ Auth + data ----------------------------- */

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => setCurrentUser(user));
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) return;
    hydratedRef.current = false;

    const unsub = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
      const data = snap.exists() ? snap.data() : {};
      setUserDocData(data);

      // Hydrate the form once. Later snapshots (e.g. after a theme change)
      // must not overwrite what the person is typing.
      if (hydratedRef.current) return;
      hydratedRef.current = true;

      const next = {
        username:
          data.username ||
          data.name ||
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          "",
        bio: data.bio || "",
        jobTitle: data.jobTitle || "",
        privacy: { ...DEFAULT_SETTINGS.privacy, ...(data.settings?.privacy || {}) },
        experience: {
          ...DEFAULT_SETTINGS.experience,
          ...(data.settings?.experience || {}),
        },
        notifications: {
          ...DEFAULT_SETTINGS.notifications,
          ...(data.settings?.notifications || {}),
        },
        safety: { ...DEFAULT_SETTINGS.safety, ...(data.settings?.safety || {}) },
      };
      savedFontScaleRef.current = next.experience.fontScale;
      setDraft(next);
      setInitialSnapshot(JSON.stringify(next));
    });

    return () => unsub();
  }, [currentUser]);

  // Blocked accounts: users/{uid}/blocked/{blockedUid} -> { username, blockedAt }
  useEffect(() => {
    if (!currentUser?.uid || activeTab !== "safety") return;
    const unsub = onSnapshot(
      collection(db, "users", currentUser.uid, "blocked"),
      (snap) => {
        setBlocked(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setBlockedLoaded(true);
      },
      () => setBlockedLoaded(true)
    );
    return () => unsub();
  }, [currentUser, activeTab]);

  // Live text-size preview; restore the saved size when the panel closes.
  useEffect(() => {
    if (!draft || typeof document === "undefined") return;
    document.documentElement.style.fontSize =
      FONT_SIZES[draft.experience.fontScale] || FONT_SIZES.default;
  }, [draft?.experience.fontScale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (typeof document === "undefined") return;
      document.documentElement.style.fontSize =
        FONT_SIZES[savedFontScaleRef.current] || FONT_SIZES.default;
    };
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* ------------------------------- Derived -------------------------------- */

  const hasUnsavedChanges = useMemo(
    () => !!draft && initialSnapshot !== "" && JSON.stringify(draft) !== initialSnapshot,
    [draft, initialSnapshot]
  );

  const usernameError = useMemo(() => {
    if (!draft) return "";
    const u = draft.username.trim();
    if (!u) return "Choose a username.";
    if (!USERNAME_RE.test(u))
      return "Use 3–24 letters, numbers, dots or underscores. No spaces.";
    return "";
  }, [draft]);

  /* -------------------------------- Helpers ------------------------------- */

  function showToast(type, text) {
    clearTimeout(toastTimer.current);
    setToast({ type, text });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }

  function patch(section, key, value) {
    setDraft((d) => ({ ...d, [section]: { ...d[section], [key]: value } }));
  }

  function setField(key, value) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function openTab(id) {
    setActiveTab(id);
    setMobileView("section");
  }

  /* -------------------------------- Actions ------------------------------- */

  async function syncActivityStatusVisibility(allowStatus) {
    if (!currentUser?.uid) return;
    const uid = currentUser.uid;
    try {
      await setDoc(
        doc(db, "users", uid),
        { isOnline: allowStatus, lastSeen: serverTimestamp() },
        { merge: true }
      );

      if (rtdb) {
        const statusRef = rtdbRef(rtdb, `/status/${uid}`);
        if (!allowStatus) {
          await rtdbOnDisconnect(statusRef).cancel();
          await rtdbSet(statusRef, {
            state: "offline",
            hidden: true,
            lastChanged: rtdbServerTimestamp(),
          });
        } else {
          await rtdbOnDisconnect(statusRef).set({
            state: "offline",
            hidden: false,
            lastChanged: rtdbServerTimestamp(),
          });
          await rtdbSet(statusRef, {
            state: "online",
            hidden: false,
            lastChanged: rtdbServerTimestamp(),
          });
        }
      }
    } catch (err) {
      console.error("Activity status sync warning:", err);
    }
  }

  async function handleSaveAll(e) {
    if (e) e.preventDefault();
    if (!currentUser?.uid || !draft || saving) return;

    if (usernameError) {
      setActiveTab("profile");
      setMobileView("section");
      showToast("error", usernameError);
      return;
    }

    const cleanUsername = draft.username.trim();
    const cleanDraft = {
      ...draft,
      username: cleanUsername,
      bio: draft.bio.trim(),
      jobTitle: draft.jobTitle.trim(),
    };

    try {
      setSaving(true);

      // Username must be unique (case-insensitive).
      const initial = JSON.parse(initialSnapshot);
      if (cleanUsername.toLowerCase() !== (initial.username || "").toLowerCase()) {
        const q = query(
          collection(db, "users"),
          where("usernameLower", "==", cleanUsername.toLowerCase()),
          limit(2)
        );
        const res = await getDocs(q);
        const taken = res.docs.some((d) => d.id !== currentUser.uid);
        if (taken) {
          setActiveTab("profile");
          setMobileView("section");
          showToast("error", `@${cleanUsername} is already taken. Try another.`);
          return;
        }
      }

      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          uid: currentUser.uid,
          username: cleanUsername,
          usernameLower: cleanUsername.toLowerCase(),
          bio: cleanDraft.bio,
          jobTitle: cleanDraft.jobTitle,
          settings: {
            theme,
            privacy: cleanDraft.privacy,
            experience: cleanDraft.experience,
            notifications: cleanDraft.notifications,
            safety: cleanDraft.safety,
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (currentUser.displayName !== cleanUsername) {
        await updateProfile(currentUser, { displayName: cleanUsername });
      }

      if (cleanDraft.privacy.showActivityStatus !== initial.privacy?.showActivityStatus) {
        await syncActivityStatusVisibility(cleanDraft.privacy.showActivityStatus);
      }

      savedFontScaleRef.current = cleanDraft.experience.fontScale;
      setDraft(cleanDraft);
      setInitialSnapshot(JSON.stringify(cleanDraft));
      showToast("success", "Changes saved.");
    } catch (err) {
      console.error("Failed to save settings:", err);
      showToast("error", err.message || "Could not save changes. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleDiscard() {
    if (!initialSnapshot) return;
    setDraft(JSON.parse(initialSnapshot));
  }

  function handleResetDefaults() {
    setDraft((d) => ({
      ...d,
      privacy: DEFAULT_SETTINGS.privacy,
      experience: DEFAULT_SETTINGS.experience,
      notifications: DEFAULT_SETTINGS.notifications,
      safety: DEFAULT_SETTINGS.safety,
    }));
    setTheme("light");
    showToast("success", "Preferences reset. Save changes to keep them.");
  }

  async function handleThemeChange(nextTheme) {
    setTheme(nextTheme);
    if (!currentUser?.uid) return;
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        { settings: { theme: nextTheme }, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } catch (err) {
      console.error("Theme sync error:", err);
    }
  }

  async function handleCopyProfileLink() {
    if (!currentUser?.uid || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/profile/${currentUser.uid}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("success", "Profile link copied.");
    } catch {
      showToast("error", "Could not copy the link. Copy it from your browser instead.");
    }
  }

  function handleDownloadAccountSummary() {
    if (!currentUser || !draft || typeof window === "undefined") return;
    const payload = {
      exportedAt: new Date().toISOString(),
      uid: currentUser.uid,
      email: currentUser.email || "",
      username: draft.username || currentUser.displayName || "",
      bio: draft.bio,
      jobTitle: draft.jobTitle,
      settings: {
        theme,
        privacy: draft.privacy,
        experience: draft.experience,
        notifications: draft.notifications,
        safety: draft.safety,
      },
      profileMetadata: {
        createdAt: userDocData?.createdAt?.toDate?.()?.toISOString?.() || null,
        updatedAt: userDocData?.updatedAt?.toDate?.()?.toISOString?.() || null,
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `senako-account-${currentUser.uid.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("success", "Backup downloaded.");
  }

  async function handlePasswordReset() {
    if (!currentUser?.email) {
      showToast("error", "This account has no email address.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      showToast("success", `Reset link sent to ${currentUser.email}.`);
    } catch (err) {
      console.error("Password reset error:", err);
      showToast("error", err.message || "Could not send the reset email.");
    }
  }

  async function handleLogout() {
    await signOut(auth);
    onClose?.();
    router.push("/auth/signin");
  }

  function addMutedWord() {
    const word = mutedInput.trim().toLowerCase();
    if (!word) return;
    const list = draft.safety.mutedWords;
    if (list.includes(word)) {
      setMutedInput("");
      return;
    }
    if (list.length >= MAX_MUTED_WORDS) {
      showToast("error", `You can mute up to ${MAX_MUTED_WORDS} words.`);
      return;
    }
    patch("safety", "mutedWords", [...list, word]);
    setMutedInput("");
  }

  function removeMutedWord(word) {
    patch(
      "safety",
      "mutedWords",
      draft.safety.mutedWords.filter((w) => w !== word)
    );
  }

  async function handleUnblock(id, name) {
    if (!currentUser?.uid) return;
    try {
      await deleteDoc(doc(db, "users", currentUser.uid, "blocked", id));
      showToast("success", `${name ? "@" + name : "Account"} unblocked.`);
    } catch (err) {
      console.error("Unblock error:", err);
      showToast("error", "Could not unblock. Try again.");
    }
  }

  async function handleDeleteAccount() {
    const user = auth.currentUser;
    if (!user || deleteConfirm !== "DELETE" || deleting) return;
    setDeleting(true);
    setDeleteError("");
    const uid = user.uid;
    const usesPassword = user.providerData.some((p) => p.providerId === "password");

    try {
      if (usesPassword) {
        const cred = EmailAuthProvider.credential(user.email, deletePassword);
        await reauthenticateWithCredential(user, cred);
        await deleteDoc(doc(db, "users", uid));
        if (rtdb) await rtdbRemove(rtdbRef(rtdb, `/status/${uid}`)).catch(() => {});
        await deleteUser(user);
      } else {
        await deleteUser(user);
        await deleteDoc(doc(db, "users", uid)).catch(() => {});
        if (rtdb) await rtdbRemove(rtdbRef(rtdb, `/status/${uid}`)).catch(() => {});
      }
      onClose?.();
      router.push("/auth/signin");
    } catch (err) {
      console.error("Delete account error:", err);
      if (
        err.code === "auth/wrong-password" ||
        err.code === "auth/invalid-credential"
      ) {
        setDeleteError("That password is incorrect.");
      } else if (err.code === "auth/requires-recent-login") {
        setDeleteError("For security, sign out and sign in again, then retry.");
      } else {
        setDeleteError(err.message || "Could not delete the account.");
      }
    } finally {
      setDeleting(false);
    }
  }

  /* -------------------------------- Sections ------------------------------ */

  function renderProfile() {
    return (
      <div className="space-y-5">
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <Avatar name={draft.username} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                @{draft.username || "username"}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {currentUser?.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyProfileLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-violet-50 hover:text-[#4F26E2] dark:border-slate-700 dark:text-slate-200 dark:hover:bg-violet-950/50 dark:hover:text-violet-300"
          >
            <LinkIcon className="h-4 w-4" />
            Copy profile link
          </button>
        </Card>

        <Field
          label="Username"
          error={usernameError}
          hint="This is how people find and mention you."
        >
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400">
              @
            </span>
            <input
              type="text"
              value={draft.username}
              onChange={(e) => setField("username", e.target.value.replace(/\s+/g, ""))}
              maxLength={24}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="yourname"
              className={`${inputClass} pl-8`}
            />
          </div>
        </Field>

        <Field label="Tagline" hint="A short line under your name, like your role or what you care about.">
          <input
            type="text"
            value={draft.jobTitle}
            onChange={(e) => setField("jobTitle", e.target.value)}
            maxLength={60}
            placeholder="Software engineer, storyteller"
            className={inputClass}
          />
        </Field>

        <Field label="Bio" counter={`${draft.bio.length}/240`}>
          <textarea
            rows={4}
            maxLength={240}
            value={draft.bio}
            onChange={(e) => setField("bio", e.target.value)}
            placeholder="Tell people what kind of stories you share."
            className={`${inputClass} resize-none`}
          />
        </Field>
      </div>
    );
  }

  function renderAppearance() {
    const themes = [
      { id: "light", label: "Light", icon: SunIcon },
      { id: "dark", label: "Dark", icon: MoonIcon },
      { id: "system", label: "System", icon: ComputerDesktopIcon },
    ];
    return (
      <div className="space-y-6">
        <div>
          <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            Theme
          </h3>
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2.5">
            {themes.map((t) => {
              const Icon = t.icon;
              const selected = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleThemeChange(t.id)}
                  className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-3 py-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA]/50 ${
                    selected
                      ? "border-[#5B32EA] bg-violet-50 text-[#4F26E2] dark:border-violet-500 dark:bg-violet-950/40 dark:text-violet-300"
                      : "border-slate-200 text-slate-600 hover:border-violet-300 dark:border-slate-800 dark:text-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <Icon className="h-6 w-6" />
                  <span className="text-sm font-semibold">{t.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Theme applies right away. System follows your device setting.
          </p>
        </div>

        <div>
          <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            Text size
          </h3>
          <Segmented
            label="Text size"
            value={draft.experience.fontScale}
            onChange={(v) => patch("experience", "fontScale", v)}
            options={[
              { id: "small", label: "Small" },
              { id: "default", label: "Default" },
              { id: "large", label: "Large" },
            ]}
          />
          <Card className="mt-3 p-4">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              This is how stories and comments will read. Pick the size that is
              comfortable for long reading.
            </p>
          </Card>
        </div>
      </div>
    );
  }

  function renderFeed() {
    return (
      <div className="space-y-6">
        <div>
          <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">
            Who sees new stories
          </h3>
          <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">
            This is the default audience. You can still change it on each story.
          </p>
          <Segmented
            label="Default story audience"
            value={draft.experience.defaultVisibility}
            onChange={(v) => patch("experience", "defaultVisibility", v)}
            options={[
              { id: "public", label: "Everyone", desc: "Anyone on Senako" },
              { id: "mutuals", label: "Mutual friends", desc: "People who follow you back" },
            ]}
          />
        </div>

        <RowGroup>
          <ToggleRow
            title="Allow story replies"
            description="Friends can reply to your 24-hour stories."
            checked={draft.experience.allowStoryReplies}
            onChange={(v) => patch("experience", "allowStoryReplies", v)}
          />
          <ToggleRow
            title="Show Relate and Support counts"
            description="Display the counts on posts in your feed."
            checked={draft.experience.showRelateSupportBadges}
            onChange={(v) => patch("experience", "showRelateSupportBadges", v)}
          />
          <ToggleRow
            title="Compact feed"
            description="Less spacing between posts, so you see more at once."
            checked={draft.experience.compactFeedCards}
            onChange={(v) => patch("experience", "compactFeedCards", v)}
          />
        </RowGroup>
      </div>
    );
  }

  function renderNotifications() {
    const n = draft.notifications;
    return (
      <div className="space-y-6">
        <RowGroup>
          <ToggleRow
            title="New posts from mutual friends"
            description="When a mutual friend shares a new story."
            checked={n.mutualPosts}
            onChange={(v) => patch("notifications", "mutualPosts", v)}
          />
          <ToggleRow
            title="Mentions"
            description="When someone mentions your @username."
            checked={n.mentions}
            onChange={(v) => patch("notifications", "mentions", v)}
          />
          <ToggleRow
            title="Comments"
            description="When someone comments on your story."
            checked={n.comments}
            onChange={(v) => patch("notifications", "comments", v)}
          />
          <ToggleRow
            title="Reactions"
            description="When people react to your posts."
            checked={n.reactions}
            onChange={(v) => patch("notifications", "reactions", v)}
          />
          <ToggleRow
            title="New followers"
            description="When someone follows you or follows back."
            checked={n.newFollowers}
            onChange={(v) => patch("notifications", "newFollowers", v)}
          />
        </RowGroup>

        <RowGroup>
          <ToggleRow
            title="Weekly email digest"
            description="One email a week with the best stories from people you follow."
            checked={n.weeklyDigest}
            onChange={(v) => patch("notifications", "weeklyDigest", v)}
          />
          <div className="py-3.5">
            <ToggleRow
              title="Quiet hours"
              description="Pause notifications during these hours."
              checked={n.quietHoursEnabled}
              onChange={(v) => patch("notifications", "quietHoursEnabled", v)}
            />
            {n.quietHoursEnabled && (
              <div className="mt-1 grid grid-cols-2 gap-3 pb-1">
                <Field label="From">
                  <input
                    type="time"
                    value={n.quietStart}
                    onChange={(e) => patch("notifications", "quietStart", e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Until">
                  <input
                    type="time"
                    value={n.quietEnd}
                    onChange={(e) => patch("notifications", "quietEnd", e.target.value)}
                    className={inputClass}
                  />
                </Field>
              </div>
            )}
          </div>
        </RowGroup>
      </div>
    );
  }

  function renderPrivacy() {
    return (
      <RowGroup>
        <ToggleRow
          title="Private account"
          description="Only approved followers can see your posts and stories."
          checked={draft.privacy.privateAccount}
          onChange={(v) => patch("privacy", "privateAccount", v)}
        />
        <ToggleRow
          title="Appear in search and suggestions"
          description="Let people find you by username."
          checked={draft.privacy.showInSearch}
          onChange={(v) => patch("privacy", "showInSearch", v)}
        />
        <ToggleRow
          title="Allow @mentions"
          description="Let other members tag you in posts and comments."
          checked={draft.privacy.allowMentions}
          onChange={(v) => patch("privacy", "allowMentions", v)}
        />
        <ToggleRow
          title="Allow direct messages"
          description="People you follow can start a conversation with you."
          checked={draft.privacy.allowDirectMessages}
          onChange={(v) => patch("privacy", "allowDirectMessages", v)}
        />
        <ToggleRow
          title="Show active status"
          badge="Live"
          description="Let others see when you are online or recently active."
          checked={draft.privacy.showActivityStatus}
          onChange={(v) => patch("privacy", "showActivityStatus", v)}
        />
      </RowGroup>
    );
  }

  function renderSafety() {
    const words = draft.safety.mutedWords;
    return (
      <div className="space-y-6">
        <RowGroup>
          <ToggleRow
            title="Blur sensitive stories"
            description="Stories marked sensitive stay blurred until you tap to view."
            checked={draft.safety.blurSensitive}
            onChange={(v) => patch("safety", "blurSensitive", v)}
          />
        </RowGroup>

        <div>
          <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">
            Muted words
          </h3>
          <p className="mb-2.5 text-xs text-slate-500 dark:text-slate-400">
            Posts and comments containing these words are hidden from your feed.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={mutedInput}
              onChange={(e) => setMutedInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addMutedWord();
                }
              }}
              maxLength={40}
              placeholder="Add a word or phrase"
              className={inputClass}
            />
            <button
              type="button"
              onClick={addMutedWord}
              disabled={!mutedInput.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#5B32EA] px-4 text-sm font-semibold text-white transition hover:bg-[#4F26E2] disabled:opacity-40"
            >
              <PlusIcon className="h-4 w-4" />
              Add
            </button>
          </div>

          {words.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <EyeSlashIcon className="h-4 w-4" />
              No muted words yet.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {words.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {w}
                  <button
                    type="button"
                    aria-label={`Remove ${w}`}
                    onClick={() => removeMutedWord(w)}
                    className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <XMarkIcon className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-white">
            Blocked accounts
          </h3>
          {!blockedLoaded ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading…</p>
          ) : blocked.length === 0 ? (
            <Card className="p-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                You have not blocked anyone. Block someone from their profile
                and they will show up here.
              </p>
            </Card>
          ) : (
            <Card className="divide-y divide-slate-100 dark:divide-slate-800">
              {blocked.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={b.username} />
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      @{b.username || "unknown"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock(b.id, b.username)}
                    className="shrink-0 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    );
  }

  function renderSecurity() {
    const usesPassword = currentUser?.providerData?.some((p) => p.providerId === "password");
    return (
      <div className="space-y-4">
        <ActionCard
          title="Reset password"
          description={`We will email a reset link to ${currentUser?.email || "your address"}.`}
          action={
            <button
              type="button"
              onClick={handlePasswordReset}
              className="rounded-xl border border-[#5B32EA]/40 px-4 py-2 text-xs font-semibold text-[#5B32EA] transition hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/50"
            >
              Send reset email
            </button>
          }
        />

        <ActionCard
          title="Download your data"
          description="Get a JSON copy of your profile and preferences."
          action={
            <button
              type="button"
              onClick={handleDownloadAccountSummary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <ArrowDownTrayIcon className="h-4 w-4" />
              Export JSON
            </button>
          }
        />

        <ActionCard
          title="Reset preferences"
          description="Return privacy, feed, notification and safety settings to their defaults. Your profile is not changed."
          action={
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <ArrowUturnLeftIcon className="h-4 w-4" />
              Reset to defaults
            </button>
          }
        />

        <ActionCard
          title="Sign out"
          description="End your session on this browser."
          action={
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <ArrowRightOnRectangleIcon className="h-4 w-4" />
              Sign out
            </button>
          }
        />

        <Card tone="danger" className="p-4">
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
            Delete account
          </p>
          <p className="mt-0.5 text-xs text-rose-700/80 dark:text-rose-300/80">
            Permanently removes your account and profile. This cannot be undone.
          </p>

          {!deleteOpen ? (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
            >
              <TrashIcon className="h-4 w-4" />
              Delete my account
            </button>
          ) : (
            <div className="mt-3 space-y-3">
              {usesPassword && (
                <Field label="Your password">
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    autoComplete="current-password"
                    className={inputClass}
                  />
                </Field>
              )}
              <Field label="Type DELETE to confirm" error={deleteError}>
                <input
                  type="text"
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  autoCapitalize="characters"
                  className={inputClass}
                />
              </Field>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={
                    deleting ||
                    deleteConfirm !== "DELETE" ||
                    (usesPassword && !deletePassword)
                  }
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-40"
                >
                  {deleting ? "Deleting…" : "Delete permanently"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(false);
                    setDeleteConfirm("");
                    setDeletePassword("");
                    setDeleteError("");
                  }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </Card>
      </div>
    );
  }

  function renderAbout() {
    return (
      <div className="space-y-4">
        <Card className="bg-gradient-to-br from-violet-50 via-white to-indigo-50/60 p-5 dark:from-violet-950/40 dark:via-slate-900 dark:to-indigo-950/30">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6D4AFF] to-[#4F26E2] text-lg font-black text-white shadow-sm">
                S
              </span>
              <div>
                <h3 className="text-base font-extrabold text-[#1E1648] dark:text-white">
                  Senako
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Share real life experiences
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#E4DEFF] px-3 py-1 text-xs font-semibold text-[#4F26E2] dark:bg-violet-950 dark:text-violet-300">
              v1.0 Web
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            Senako is a community for sharing real experiences, milestones and
            reflections with friends and mutual connections, with real-time
            reactions, comments, mentions and activity alerts.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1E1648] dark:text-white">
            <CodeBracketIcon className="h-5 w-5 text-[#5B32EA] dark:text-violet-400" />
            About the developer
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Created and engineered by{" "}
            <span className="font-bold text-slate-900 dark:text-white">Biniyam Tamiru</span>
            , a full-stack developer focused on clean, responsive and
            human-centered applications.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href="tel:0994883863"
              className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-violet-100 hover:text-[#4F26E2] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-violet-950"
            >
              Call 0994883863
            </a>
            <a
              href="mailto:biniamtamiru020@gmail.com?subject=Senako%20feedback"
              className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-violet-100 hover:text-[#4F26E2] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-violet-950"
            >
              Send feedback
            </a>
          </div>
        </Card>

        <Card className="p-5">
          <p className="text-sm font-bold text-[#1E1648] dark:text-white">
            Community guidelines
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Share honest stories, respect other people&apos;s privacy and keep
            comments encouraging.
          </p>
        </Card>
      </div>
    );
  }

  const sectionRenderers = {
    profile: renderProfile,
    appearance: renderAppearance,
    feed: renderFeed,
    notifications: renderNotifications,
    privacy: renderPrivacy,
    safety: renderSafety,
    security: renderSecurity,
    about: renderAbout,
  };

  /* --------------------------------- Layout ------------------------------- */

  const [title, subtitle] = SECTION_INFO[activeTab];

  const content = (
    <div className="relative mx-auto flex h-[min(88vh,780px)] w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200/70 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
      {/* Sidebar */}
      <aside
        className={`${
          mobileView === "menu" ? "flex" : "hidden"
        } w-full shrink-0 flex-col border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40 md:flex md:w-64 md:border-r`}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h1 className="text-xl font-extrabold tracking-tight text-[#1E1648] dark:text-white">
            Settings
          </h1>
          {isModal && (
            <button
              type="button"
              aria-label="Close settings"
              onClick={onClose}
              className="rounded-full p-2 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white md:hidden"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          )}
        </div>

        {draft && (
          <button
            type="button"
            onClick={() => openTab("profile")}
            className="mx-3 mb-2 flex items-center gap-3 rounded-2xl p-2.5 text-left transition hover:bg-white dark:hover:bg-slate-800/60"
          >
            <Avatar name={draft.username} size="lg" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">
                @{draft.username || "username"}
              </span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                Edit profile
              </span>
            </span>
          </button>
        )}

        <nav
          aria-label="Settings sections"
          className="flex-1 space-y-4 overflow-y-auto px-3 pb-4 pt-1"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1 px-3 text-xs font-medium text-slate-400 dark:text-slate-500">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => openTab(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B32EA]/50 ${
                          active
                            ? "bg-[#E4DEFF] font-semibold text-[#4F26E2] dark:bg-violet-950/80 dark:text-violet-300"
                            : "font-medium text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="flex-1 text-left">{item.label}</span>
                        <ChevronRightIcon className="h-4 w-4 text-slate-300 dark:text-slate-600 md:hidden" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-100 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main pane */}
      <main
        className={`${
          mobileView === "section" ? "flex" : "hidden"
        } min-w-0 flex-1 flex-col md:flex`}
      >
        <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-4 dark:border-slate-800 md:px-8">
          <button
            type="button"
            aria-label="Back to settings menu"
            onClick={() => setMobileView("menu")}
            className="-ml-1 rounded-full p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 md:hidden"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-bold text-[#1E1648] dark:text-white">
              {title}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          </div>
          {isModal && (
            <button
              type="button"
              aria-label="Close settings"
              onClick={onClose}
              className="hidden rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white md:block"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          )}
        </header>

        <form
          onSubmit={handleSaveAll}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
            {draft ? (
              sectionRenderers[activeTab]()
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Loading your settings…
              </p>
            )}
          </div>

          {/* Save bar: only shown when something changed */}
          {hasUnsavedChanges && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 md:px-8">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                You have unsaved changes
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDiscard}
                  disabled={saving}
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gradient-to-r from-[#5B32EA] to-[#7448FF] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </div>
          )}
        </form>
      </main>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute bottom-20 left-1/2 z-10 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold shadow-lg ring-1 ${
            toast.type === "success"
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800"
              : "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-800"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircleIcon className="h-4 w-4 shrink-0" />
          ) : (
            <ExclamationCircleIcon className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 backdrop-blur-sm sm:p-4"
      >
        <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl">
          {content}
        </div>
      </div>
    );
  }

  return <div className="px-3 py-6 sm:px-6">{content}</div>;
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function Avatar({ name = "", size = "md" }) {
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const dims = size === "lg" ? "h-11 w-11 text-base" : "h-9 w-9 text-sm";
  return (
    <span
      aria-hidden="true"
      className={`flex ${dims} shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D4AFF] to-[#4F26E2] font-bold text-white`}
    >
      {letter}
    </span>
  );
}

function ActionCard({ title, description, action }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900 dark:text-white">{title}</p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
      {action}
    </Card>
  );
}