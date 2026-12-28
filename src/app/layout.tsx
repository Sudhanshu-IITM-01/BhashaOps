import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "BhashaOps — Guardrailed, Self-Improving Vernacular Voice Ops",
  description:
    "Zero-login Indian quick-commerce & D2C voice support console with Indic spoken-numeral normalization, pre-inference PII & prompt-injection shield, Ed25519 receipts, and live evaluation benchmarks.",
  openGraph: {
    title: "BhashaOps — Vernacular Voice Ops & Policy Guardrail Engine",
    description:
      "Resolve Hinglish, Hindi, and Odia-mix support calls with item-level SLA grounding, PII redaction, and Ed25519 audit receipts.",
    type: "website",
    url: siteUrl,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
