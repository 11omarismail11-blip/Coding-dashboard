import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Liquid Glass · AI Command Center",
  description: "A Liquid Glass visual frontend for the Claude Code and Codex CLIs.",
};

export const viewport: Viewport = {
  themeColor: "#070814",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-preset="frosted" data-renderer="css" className="ink-light h-full antialiased" suppressHydrationWarning>
      <body className="h-full">{children}</body>
    </html>
  );
}
