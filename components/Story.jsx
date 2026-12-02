import React from "react";
import { PlusIcon } from "@heroicons/react/24/solid";

export default function Story({ username, img, isUser }) {
  return (
    <div className="relative group">
      <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-cyan-400 via-indigo-500 to-indigo-800 transition-transform duration-200 group-hover:scale-110">
        <div className="p-[2px] bg-white rounded-full">
          <img
            className="h-16 w-16 rounded-full object-cover border border-gray-200"
            src={img}
            alt={username}
          />
        </div>
      </div>

      <p className="text-xs text-gray-700 w-16 truncate text-center mt-1">
        {username}
      </p>

      {isUser && (
         <PlusIcon className="h-6 w-6 absolute top-5 left-5 text-white opacity-90" />
      )}
    </div>
  );
}