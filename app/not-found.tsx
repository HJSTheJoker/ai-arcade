import Link from "next/link";

export default function NotFound() {
  return (
    <section className="card stack-md">
      <h1>Game Not Found</h1>
      <p>That route does not match a published game yet.</p>
      <div className="inline-actions">
        <Link href="/">Back to arcade</Link>
      </div>
    </section>
  );
}
