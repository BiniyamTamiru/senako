"use client";

import { useEffect, useState } from "react";
import minifaker from "minifaker";
import "minifaker/locales/en";
import Story from "./Story";
import { useSession } from "next-auth/react";

export default function Stories() {
    const { data: session } = useSession();
    const [storyUsers, setStoryUsers] = useState([]);

    useEffect(() => {
        const storyUsers = minifaker.array(20, (i) => ({
            id: i,
            username: minifaker.username({ locale: "en" }),
            img: `https://i.pravatar.cc/150?img=${Math.ceil(Math.random() * 70)}`,
        }));

        setStoryUsers(storyUsers);
        console.log(storyUsers);
    }, []);

    return (
        <div className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-3 pt-1 scrollbar-none sm:mx-0 sm:px-0">
            {session && (
                <Story
                    key={session.user.id}
                    username={session.user.username}
                    img={session.user.image}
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