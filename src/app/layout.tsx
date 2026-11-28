import "./style.css";
export const metadata = {
  title: "ChaseBoard | Firm workspace",
  description: "Document collection and purchase reconciliation for CA teams.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
