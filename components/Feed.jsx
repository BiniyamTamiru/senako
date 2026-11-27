// components/Feed.tsx
import Stories from "./Stories";
import Posts from "./posts";

export default function Feed() {
  return (
    <main className="mx-auto grid grid-cols-1 bg-[#F3F4FA] px-3 pb-24 pt-3 sm:px-4 md:max-w-6xl md:grid-cols-3 md:gap-6">
      <section className="md:col-span-2">
        <Stories />

        {/* posts */}
        <Posts />
      </section>

      <section className="hidden md:inline-grid md:col-span-1">
        {/* mini profile */}
        {/* suggestions */}
      </section>
    </main>
  );
}