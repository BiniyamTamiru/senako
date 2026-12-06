"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from "firebase/auth";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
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
  XMarkIcon,
  SparklesIcon,
  CodeBracketIcon,
  ArrowUturnLeftIcon,
} from "@heroicons/react/24/outline";
import { auth, db } from "@/firebase";
import { useTheme } from "./ThemeProvider";

const DEFAULT_SETTINGS = {
  privacy: {
    privateAccount: false,
    allowMentions: true,
    allowDirectMessages: true,
    showActivityStatus: true,
  },
  notifications: {
    mutualPosts: true,
    mentions: true,
    comments: true,
    reactions: true,
    newFollowers: true,
  },
};

function ToggleRow({ title, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </p>
        {description && (
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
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

export default function SettingsPanel({ isModal = false, onClose }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState("appearance");
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  // Profile fields
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [jobTitle, setJobTitle] = useState("");

  // Privacy & Notification settings
  const [privacy, setPrivacy] = useState(DEFAULT_SETTINGS.privacy);
  const [notifications, setNotifications] = useState(
    DEFAULT_SETTINGS.notifications
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) return;

    const unsub = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
      const data = snap.exists() ? snap.data() : {};
      setUsername(
        data.username ||
          data.name ||
          currentUser.displayName ||
          currentUser.email?.split("@")[0] ||
          ""
      );
      setBio(data.bio || "");
      setJobTitle(data.jobTitle || "");

      if (data.settings?.privacy) {
        setPrivacy({ ...DEFAULT_SETTINGS.privacy, ...data.settings.privacy });
      }
      if (data.settings?.notifications) {
        setNotifications({
          ...DEFAULT_SETTINGS.notifications,
          ...data.settings.notifications,
        });
      }
    });

    return () => unsub();
  }, [currentUser]);

  function showToast(type, text) {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 3500);
  }

  function handleResetDefaults() {
    setPrivacy(DEFAULT_SETTINGS.privacy);
    setNotifications(DEFAULT_SETTINGS.notifications);
    setTheme("light");
    showToast("success", "Reset preferences to default. Click Save Changes to sync.");
  }

  async function handleSaveAll(e) {
    if (e) e.preventDefault();
    if (!currentUser?.uid || saving) return;

    const cleanUsername = username.trim().replace(/\s+/g, "");
    if (!cleanUsername) {
      showToast("error", "Username cannot be empty.");
      return;
    }

    try {
      setSaving(true);

      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          uid: currentUser.uid,
          username: cleanUsername,
          bio: bio.trim(),
          jobTitle: jobTitle.trim(),
          settings: {
            theme,
            privacy,
            notifications,
          },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (currentUser.displayName !== cleanUsername) {
        await updateProfile(currentUser, { displayName: cleanUsername });
      }

      showToast("success", "Settings saved successfully!");
    } catch (err) {
      console.error("Failed to save settings:", err);
      showToast("error", err.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleThemeChange(nextTheme) {
    setTheme(nextTheme);
    if (!currentUser?.uid) return;
    try {
      await setDoc(
        doc(db, "users", currentUser.uid),
        {
          settings: { theme: nextTheme },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.error("Theme sync error:", err);
    }
  }

  async function handlePasswordReset() {
    if (!currentUser?.email) {
      showToast("error", "No email address associated with this account.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      showToast("success", `Password reset link sent to ${currentUser.email}`);
    } catch (err) {
      console.error("Password reset error:", err);
      showToast("error", err.message || "Failed to send reset email.");
    }
  }

  async function handleLogout() {
    await signOut(auth);
    onClose?.();
    router.push("/auth/signin");
  }

  const tabs = [
    { id: "appearance", label: "Display & Theme", icon: SunIcon },
    { id: "account", label: "Edit Profile", icon: UserCircleIcon },
    { id: "privacy", label: "Privacy & Safety", icon: ShieldCheckIcon },
    { id: "notifications", label: "Notifications", icon: BellIcon },
    { id: "security", label: "Security & Account", icon: KeyIcon },
    { id: "about", label: "About Senako", icon: InformationCircleIcon },
  ];

  const content = (
    <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-indigo-950/10 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-extrabold text-[#1E1648] dark:text-white">
            Settings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Customize your Senako appearance, privacy, notifications, and app info
          </p>
        </div>

        {isModal && (
          <button
            type="button"
            aria-label="Close Settings"
            onClick={onClose}
            className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Toast Feedback */}
      {statusMessage && (
        <div
          className={`mx-6 mt-4 flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold ${
            statusMessage.type === "success"
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          }`}
        >
          <CheckCircleIcon className="h-4 w-4 shrink-0" />
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Body Grid */}
      <div className="grid grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)]">
        {/* Settings Navigation */}
        <nav className="flex gap-1.5 overflow-x-auto border-b border-slate-100 p-4 md:flex-col md:border-r md:border-b-0 dark:border-slate-800">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "bg-[#E4DEFF] text-[#4F26E2] dark:bg-violet-950/80 dark:text-violet-300"
                    : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Settings Form Content */}
        <form onSubmit={handleSaveAll} className="p-6 space-y-6">
          {/* 1. APPEARANCE (BRIGHT / DARK / SYSTEM) */}
          {activeTab === "appearance" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1E1648] dark:text-white">
                  Appearance & Brightness
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Switch between Bright mode, Dark mode, or match your device
                  automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    id: "light",
                    label: "Bright Mode",
                    desc: "Crisp lavender & white daytime view",
                    icon: SunIcon,
                  },
                  {
                    id: "dark",
                    label: "Dark Mode",
                    desc: "Low-glare slate theme for night",
                    icon: MoonIcon,
                  },
                  {
                    id: "system",
                    label: "System Default",
                    desc: "Follows your OS display setting",
                    icon: ComputerDesktopIcon,
                  },
                ].map((option) => {
                  const Icon = option.icon;
                  const selected = theme === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => handleThemeChange(option.id)}
                      className={`flex flex-col items-start rounded-2xl border-2 p-4 text-left transition ${
                        selected
                          ? "border-[#5B32EA] bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/40"
                          : "border-slate-200/80 hover:border-violet-300 dark:border-slate-800 dark:hover:border-slate-700"
                      }`}
                    >
                      <span
                        className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${
                          selected
                            ? "bg-[#5B32EA] text-white"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {option.label}
                      </span>
                      <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {option.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. ACCOUNT & PROFILE */}
          {activeTab === "account" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1E1648] dark:text-white">
                  Profile Information
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Update how your name and story bio appear across Senako.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Username (@handle)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="BiniyamTamiru"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#5B32EA] focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Tagline / Role
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Software Engineer • Life Explorer"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#5B32EA] focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Life Experience Bio
                </label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Share a little about your journey..."
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 outline-none focus:border-[#5B32EA] focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          )}

          {/* 3. PRIVACY & SAFETY */}
          {activeTab === "privacy" && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="pb-3">
                <h2 className="text-base font-bold text-[#1E1648] dark:text-white">
                  Privacy & Interactions
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Control who can view your experiences and interact with you.
                </p>
              </div>

              <ToggleRow
                title="Private Experience Account"
                description="Only approved followers can see your posts and stories."
                checked={privacy.privateAccount}
                onChange={(val) =>
                  setPrivacy((p) => ({ ...p, privateAccount: val }))
                }
              />

              <ToggleRow
                title="Allow @mentions"
                description="Let other members tag you in posts and comments."
                checked={privacy.allowMentions}
                onChange={(val) =>
                  setPrivacy((p) => ({ ...p, allowMentions: val }))
                }
              />

              <ToggleRow
                title="Direct Messages"
                description="Allow people you follow to start direct conversations."
                checked={privacy.allowDirectMessages}
                onChange={(val) =>
                  setPrivacy((p) => ({ ...p, allowDirectMessages: val }))
                }
              />

              <ToggleRow
                title="Show Active Status"
                description="Let mutual friends see when you were recently active."
                checked={privacy.showActivityStatus}
                onChange={(val) =>
                  setPrivacy((p) => ({ ...p, showActivityStatus: val }))
                }
              />
            </div>
          )}

          {/* 4. NOTIFICATION PREFERENCES */}
          {activeTab === "notifications" && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="pb-3">
                <h2 className="text-base font-bold text-[#1E1648] dark:text-white">
                  Notification Preferences
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choose which social triggers appear in your Notifications
                  feed.
                </p>
              </div>

              <ToggleRow
                title="Mutual Friend New Posts"
                description="Notify me when a mutual friend shares a new experience."
                checked={notifications.mutualPosts}
                onChange={(val) =>
                  setNotifications((n) => ({ ...n, mutualPosts: val }))
                }
              />

              <ToggleRow
                title="@Mentions"
                description="Notify me when someone mentions my @username."
                checked={notifications.mentions}
                onChange={(val) =>
                  setNotifications((n) => ({ ...n, mentions: val }))
                }
              />

              <ToggleRow
                title="Comments on My Posts"
                description="Notify me when someone comments on my experience."
                checked={notifications.comments}
                onChange={(val) =>
                  setNotifications((n) => ({ ...n, comments: val }))
                }
              />

              <ToggleRow
                title="Reactions & Likes"
                description="Notify me when people react to my posts."
                checked={notifications.reactions}
                onChange={(val) =>
                  setNotifications((n) => ({ ...n, reactions: val }))
                }
              />

              <ToggleRow
                title="New & Mutual Followers"
                description="Notify me when someone follows me or follows back."
                checked={notifications.newFollowers}
                onChange={(val) =>
                  setNotifications((n) => ({ ...n, newFollowers: val }))
                }
              />
            </div>
          )}

          {/* 5. SECURITY & SIGN OUT */}
          {activeTab === "security" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1E1648] dark:text-white">
                  Account Security
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signed in as{" "}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {currentUser?.email || "Member"}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 dark:border-slate-800">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Reset Password
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Send a password reset link to your email address.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePasswordReset}
                  className="rounded-xl border border-[#5B32EA]/40 px-4 py-2 text-xs font-bold text-[#5B32EA] transition hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/50"
                >
                  Send Reset Email
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                <div>
                  <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                    Sign Out of Senako
                  </p>
                  <p className="text-xs text-rose-600/80 dark:text-rose-400">
                    End your current session on this browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700"
                >
                  <ArrowRightOnRectangleIcon className="h-4 w-4" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}

          {/* 6. ABOUT SENAKO & DEVELOPER */}
          {activeTab === "about" && (
            <div className="space-y-5">
              {/* About the App */}
              <div className="rounded-2xl border border-indigo-950/10 bg-gradient-to-br from-violet-50/80 via-white to-indigo-50/60 p-4 dark:border-slate-800 dark:from-violet-950/40 dark:via-slate-900 dark:to-indigo-950/30">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6D4AFF] to-[#4F26E2] text-lg font-black text-white shadow-sm">
                      S
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-[#1E1648] dark:text-white">
                        About Senako
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Life Experience & Story Sharing Community
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#E4DEFF] px-3 py-1 text-[11px] font-bold text-[#4F26E2] dark:bg-violet-950 dark:text-violet-300">
                    v1.0 • Web
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300 sm:text-sm">
                  Senako is a community platform designed for sharing real life
                  experiences, daily milestones, stories, and reflections with
                  friends and mutual connections—complete with real-time
                  reactions, comments, @mentions, and activity alerts.
                </p>
              </div>

              {/* About the Developer */}
              <div className="rounded-2xl border border-slate-200/80 p-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-sm font-bold text-[#1E1648] dark:text-white">
                  <CodeBracketIcon className="h-5 w-5 text-[#5B32EA] dark:text-violet-400" />
                  <span>About the Developer</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
                  Created and engineered by{" "}
                  <span className="font-bold text-slate-900 dark:text-white">
                    Biniyam Tamiru
                  </span>
                  , a full-stack developer focused on building clean,
                  responsive, and human-centered web applications with modern
                  frontend and cloud tools.
                </p>

               <div className="mt-3 flex flex-wrap gap-2">
  {[
    "For responses and feedback: Phone 0994883863",
    "Email: biniamtamiru020@gmail.com",
  ].map((tech) => (
    <span
      key={tech}
      className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      {tech}
    </span>
  ))}
</div>
              </div>

              {/* Community Guidelines & Support */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200/80 p-4 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E1648] dark:text-white">
                    <SparklesIcon className="h-4 w-4 text-amber-500" />
                    <span>Community Spirit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Share authentic stories, respect others&apos; privacy, and
                    keep conversations encouraging across posts and comments.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 p-4 dark:border-slate-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1E1648] dark:text-white">
                    <ShieldCheckIcon className="h-4 w-4 text-[#5B32EA] dark:text-violet-400" />
                    <span>Data & Privacy</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Your profile preferences, privacy toggles, and notification
                    settings are stored securely per account.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Save & Reset Footer */}
          {activeTab !== "security" && activeTab !== "about" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <ArrowUturnLeftIcon className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex items-center gap-3">
                {isModal && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gradient-to-r from-[#5B32EA] to-[#7448FF] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-h-[90vh] w-full max-w-4xl overflow-y-auto"
        >
          {content}
        </div>
      </div>
    );
  }

  return <div className="px-3 py-6 sm:px-6">{content}</div>;
}