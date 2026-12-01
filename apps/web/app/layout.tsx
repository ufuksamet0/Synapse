import AccessBar from "./_product/AccessBar";
import "./_product/product.css";
import type { ReactNode } from "react";
import "./globals.css";
import Nav from "./components/nav";
export const metadata = { title: "Synapse — collaborative canvas", description: "Offline-first collaborative workspace with Yjs" };
const NAV = [
  { href: "/", label: "Workspace" },
  { href: "/boards", label: "Boards" },
  { href: "/docs", label: "Documents" },
  { href: "/settings", label: "Settings" },
];
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <div className="shell">
          <aside className="side">
            <div className="brand"><span className="dot" aria-hidden />Synapse</div>
            <Nav items={NAV} />
          </aside>
          <main id="main" className="main"><AccessBar />{children}</main>
        </div>
      </body>
    </html>
  );
}
