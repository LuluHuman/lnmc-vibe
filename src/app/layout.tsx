import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "material-symbols/rounded.css";
import "./globals.css";

const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });

export const metadata: Metadata = {
    title: { default: "Navidrome", template: "%s · Navidrome" },
    description: "A Navidrome music client",
    icons: { icon: "/navidrome-logo.png" },
};

export const viewport: Viewport = {
    themeColor: "#0b0b0c",
    colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
    return (
        <html lang="en" className={inter.variable}>
            <body>{children}</body>
        </html>
    );
}
