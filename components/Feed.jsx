// components/Feed.tsx
import Stories from "./Stories";
import Posts from "./posts";

export default function Feed() {
  return (
    <main>
      <section>
        <Stories />

        {/* posts */}
        <Posts />
      </section>

      <section>
        {/* mini profile */}
        {/* suggestions */}
      </section>
    </main>
  );
}