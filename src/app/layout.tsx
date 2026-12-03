import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Student Commute Matcher — Smart Campus Carpool & Rebalancer",
  description:
    "Match student commutes by route proximity and time window, enforce seat and detour limits, rebalance cancellations automatically, and track gate congestion savings.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
