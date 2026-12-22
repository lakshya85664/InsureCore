import "./style.css";
export const metadata = { title: "InsureCore • Motor cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
