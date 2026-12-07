import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Castlewood Club Tracker",
  description: "Family activities, shared tennis passes, and monthly spending.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
