import React from 'react'

export default function MinProfile() {
  return (
    <div className="flex items-center justify-between mt-14 ml-10">
        <img className="h-16 rounded-full border p-[2px] " src="https://i0.wp.com/www.cruciformcoc.com/wp-content/uploads/2019/05/Cross.jpg?resize=400%2C400&ssl=1" alt="profile-picture"/>
        <div className="flex-1 ml-4">
            <h2 className="font-bold">Biniyam</h2>
            <h3 className="text-sm text-gray-400">welcome to senako</h3>

        </div>
        <button className="font-semibold text-blue-500 text-sm">Sign out</button>

    </div>
  )
}
