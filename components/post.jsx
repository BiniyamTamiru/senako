import React from 'react'
import {
  EllipsisHorizontalIcon,
  HeartIcon,
  ChatBubbleOvalLeftIcon,
  BookmarkIcon
} from "@heroicons/react/24/outline";

export default function Post({img, username, caption, userImg, id}) {
  return (
    <div className="bg-white my-7 border rounded-md">
        {/* post header */}
        <div className="flex items-center p-5">
            <img src={userImg} alt="username" className="h-12 rounded-full object-cover border p-1 mr-3"/>

            <p className="font-bold flex-1">{username}</p>
            <EllipsisHorizontalIcon className="h-5"/>
        </div>

        {/* post image */}
        <img className="w-full" src={img} alt="" />

        {/* post buttons */}
        <div className="flex justify-between px-4 pt-4">
          <div className="flex space-x-4">
             <HeartIcon className="btn"/>
             <ChatBubbleOvalLeftIcon className="btn"/>
          </div>

          <BookmarkIcon className="btn"/>
        </div>
    </div>
  )
}