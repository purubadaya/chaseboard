"use client";
import { useState, useEffect, useId, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut } from "next-auth/react";
import { Button } from "./ui/button";
export function Form({
  action,
  children,
  label = "Save",
  compact = false,
}: {
  action: string;
  children?: ReactNode;
  label?: string;
  compact?: boolean;
}) {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [error, setError] = useState(false);
  useEffect(() => {
    if (action !== "import") return;
    const receipt = sessionStorage.getItem("chaseboard:client-import");
    if (receipt !== null) {
      sessionStorage.removeItem("chaseboard:client-import");
      setMsg(receipt);
    }
  }, [action]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/work/" + action, {
        method: "POST",
        body: new FormData(e.currentTarget),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Request failed");
      setError(false);
      if (action === "import") {
        // Re-read the server-rendered client list and show the receipt once.
        sessionStorage.setItem("chaseboard:client-import", d.notice);
        location.reload();
        return;
      }
      setMsg(d.notice);
      if (d.url) {
        if (d.url.startsWith("/")) router.push(d.url);
        else location.assign(d.url);
      } else if (action !== "simulate") {
        router.refresh();
      }
    } catch (err) {
      setError(true);
      setMsg(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className={compact ? "compact" : "form"}>
      {children}
      <Button disabled={busy}>{busy ? "Saving…" : label}</Button>
      {msg && (
        <output role="status" className={error ? "error" : "notice"}>
          {msg}
        </output>
      )}
    </form>
  );
}
export function AuthForm({
  mode,
  firm = "",
  token = "",
}: {
  mode: string;
  firm?: string;
  token?: string;
}) {
  const [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const raw = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (mode !== "login") {
        const r = await fetch("/api/public/" + mode, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...raw, firm, token }),
        });
        if (!r.ok) throw Error((await r.json()).error);
        if (mode === "join") {
          location.assign("/login");
          return;
        }
      }
      const r = await signIn("credentials", { ...raw, redirect: false });
      if (r?.error) throw Error("Check firm slug, email and password");
      location.assign("/board");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form">
      {mode === "signup" && (
        <label>
          Firm name
          <input name="name" required />
        </label>
      )}
      {mode !== "join" && (
        <>
          <label>
            Firm slug
            <input
              name="slug"
              placeholder="aravali-ca"
              required
              pattern="[a-z0-9-]{2,60}"
            />
          </label>
          <label>
            Email
            <input type="email" name="email" autoComplete="email" required />
          </label>
        </>
      )}
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength={10}
          maxLength={72}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
        />
      </label>
      <Button disabled={busy}>
        {busy
          ? "Please wait…"
          : mode === "login"
            ? "Sign in"
            : mode === "join"
              ? "Accept invitation"
              : "Create firm"}
      </Button>
      <output role="alert">{msg}</output>
    </form>
  );
}
export function SignOut() {
  return (
    <button
      className="quiet"
      onClick={() => signOut({ callbackUrl: "/login" })}
    >
      Sign out
    </button>
  );
}
export function Refresh({ active = true }: { active?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      if (
        !document.hidden &&
        !document.querySelector("input:focus, textarea:focus,select:focus")
      )
        router.refresh();
    }, 4500);
    return () => clearInterval(t);
  }, [router, active]);
  return null;
}
export function ClientPicker({
  multi = false,
  name = "clientId",
  initial = [],
}: {
  multi?: boolean;
  name?: string;
  initial?: { id: string; name: string }[];
}) {
  const pickerId = useId();
  const [rows, setRows] = useState(initial),
    [q, setQ] = useState(""),
    [selected, setSelected] = useState<string[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/clients?q=" + encodeURIComponent(q), { signal: ctl.signal })
        .then((r) => r.json())
        .then((v) => {
          if (Array.isArray(v)) setRows(v);
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);
  return (
    <>
      <label>
        Find client
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name"
        />
      </label>
      <div>
        <label htmlFor={pickerId}>{multi ? "Clients" : "Client"}</label>
        <select
          id={pickerId}
          multiple={multi}
          size={multi ? 5 : 1}
          required
          name={multi ? undefined : name}
          value={multi ? selected : undefined}
          onChange={(e) => {
            if (multi)
              setSelected([
                ...selected.filter((id) => !rows.some((r) => r.id === id)),
                ...Array.from(e.target.selectedOptions, (o) => o.value),
              ]);
          }}
        >
          {!multi && <option value="">Choose a client</option>}
          {rows.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {multi &&
        selected.map((id) => (
          <input key={id} type="hidden" name={name} value={id} />
        ))}
    </>
  );
}
export function Mapping({ initial }: { initial: Record<string, string> }) {
  const [m, setM] = useState(initial);
  return (
    <details>
      <summary>Purchase register column mapping</summary>
      <div className="grid2">
        {[
          "gstin",
          "supplier",
          "number",
          "date",
          "taxable",
          "cgst",
          "sgst",
          "igst",
        ].map((k) => (
          <label key={k}>
            {k}
            <input
              value={m[k] ?? k}
              onChange={(e) => setM({ ...m, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <input type="hidden" name="mapping" value={JSON.stringify(m)} />
    </details>
  );
}
export function ReviewFields({
  initial,
  threshold,
}: {
  initial: string;
  threshold: number;
}) {
  const [value, setValue] = useState(initial);
  type Field = { value: string | number; confidence: number };
  const data = JSON.parse(value) as {
    type: string;
    confidence: number;
    fields?: Record<string, Field>;
    transactions?: Record<string, Field>[];
  };
  const groups = data.fields ? [data.fields] : (data.transactions ?? []);
  return (
    <>
      <input name="data" type="hidden" value={value} />
      {groups.length ? (
        groups.map((g, i) => (
          <fieldset key={i}>
            <legend>
              {data.fields ? "Invoice fields" : "Transaction " + (i + 1)}
            </legend>
            {Object.entries(g).map(([k, f]) => (
              <label
                className={f.confidence < threshold ? "flagged" : ""}
                key={k}
              >
                {k} · {Math.round(f.confidence * 100)}%
                <input
                  required
                  value={f.value}
                  type={typeof f.value === "number" ? "number" : "text"}
                  step="any"
                  onChange={(e) => {
                    f.value =
                      typeof f.value === "number"
                        ? Number(e.target.value)
                        : e.target.value;
                    setValue(JSON.stringify(data));
                  }}
                />
              </label>
            ))}
          </fieldset>
        ))
      ) : (
        <label>
          Correct extracted JSON
          <textarea
            rows={10}
            defaultValue={initial}
            onBlur={(e) => {
              try {
                const v = JSON.parse(e.target.value);
                if (v && typeof v === "object") setValue(JSON.stringify(v));
              } catch {
                e.target.setCustomValidity("Invalid JSON");
              }
            }}
          />
        </label>
      )}
    </>
  );
}
