"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import minifaker from "minifaker";
import "minifaker/locales/en";
import Story from "./Story";
import { auth } from "@/firebase";

export default function Stories() {
  const [currentUser, setCurrentUser] = useState(null);
  const [storyUsers, setStoryUsers] = useState([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const generatedUsers = minifaker.array(20, (i) => ({
      id: i,
      username: minifaker.username({ locale: "en" }),
      img: `https://i.pravatar.cc/150?img=${Math.ceil(Math.random() * 70)}`,
    }));

    setStoryUsers(generatedUsers);
  }, []);

  const currentUsername =
    currentUser?.displayName?.split(" ")[0]?.toLowerCase() ||
    currentUser?.email?.split("@")[0] ||
    "user";

  return (
    <div className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-3 pt-1 scrollbar-none sm:mx-0 sm:px-0">
      {currentUser && (
        <Story
          key={currentUser.uid}
          username={currentUsername}
          img={currentUser.photoURL || "/default-profile.png"}
          isUser={true}
        />
      )}
      {storyUsers.map((user) => (
        <Story
          key={user.id}
          username={user.username}
          img={user.img}
        />
      ))}
    </div>
  );
}