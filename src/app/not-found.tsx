import Link from "next/link";
export default function Missing() {
  return (
    <main className="panel">
      <h1>Page unavailable</h1>
      <Link href="/board">Return to chase board</Link>
    </main>
  );
}
