import { notFound } from "next/navigation";
import Link from "next/link";
import { AuthForm } from "@/components/forms";
export default function Entry({
  params,
  searchParams,
}: {
  params: { entry: string };
  searchParams: { firm?: string; token?: string };
}) {
  if (!["login", "signup", "join"].includes(params.entry)) notFound();
  return (
    <main className="auth">
      <div className="brand">
        <b>CB</b> ChaseBoard
      </div>
      <section className="panel">
        <h1>
          {params.entry === "login"
            ? "Welcome back"
            : params.entry === "join"
              ? "Join your firm"
              : "Create your firm"}
        </h1>
        <AuthForm
          mode={params.entry}
          firm={searchParams.firm}
          token={searchParams.token}
        />
        <Link href={params.entry === "login" ? "/signup" : "/login"}>
          {params.entry === "login"
            ? "Create a firm workspace"
            : "Return to sign in"}
        </Link>
      </section>
    </main>
  );
}
