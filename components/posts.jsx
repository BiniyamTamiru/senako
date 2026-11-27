"use client";
import React from 'react'
import Post from './post'


export default function Posts() {
  const posts = [
    {
      id: "1",
      username: "Biniyam",
      userImg: "https://i0.wp.com/www.cruciformcoc.com/wp-content/uploads/2019/05/Cross.jpg?resize=400%2C400&ssl=1",
      img: "https://images.unsplash.com/photo-1795653024710-8597fdf4da69?q=80&w=776&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      caption: "suuraa bareedadha"
    },
    {
      id: "2",
      username: "Destaw",
      userImg: "https://i0.wp.com/www.cruciformcoc.com/wp-content/uploads/2019/05/Cross.jpg?resize=400%2C400&ssl=1",
      img: "https://plus.unsplash.com/premium_photo-1794601838233-b5860708e0fa?q=80&w=717&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D",
      caption: "suuraa bareeda"
    }
  ]

  return (
    <div className="space-y-4">
      {
        posts.map((post) => (
          <Post
            key={post.id}
            id={post.id}
            username={post.username}
            userImg={post.userImg}
            img={post.img}
            caption={post.caption}
          />
        ))
      }
    </div>
  )
}