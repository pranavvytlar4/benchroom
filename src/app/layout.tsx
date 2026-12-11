import "@fontsource-variable/fraunces";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import type { Metadata, Viewport } from "next";
import { StudioDialogProvider } from "@/components/ui/studio-dialog";
import "./globals.css";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Benchroom — Academic Workspace",
    template: "%s · Benchroom",
  },
  description:
    "An architectural academic platform organizing college notes, documents, PPTs, timetables, and student GitHub project teams by regulation, year, department, and section.",
  openGraph: {
    title: "Benchroom — Academic Workspace",
    description:
      "Organize notes, schedules, and student GitHub project teams by Regulation, Year, Department, and Section.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Benchroom — Academic Workspace",
    description:
      "Role-based academic collaboration built for degree colleges, faculty, CRs, and student teams.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f4" },
    { media: "(prefers-color-scheme: dark)", color: "#12131a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="dark h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("studenthub:theme");if(t==="light"){document.documentElement.classList.remove("dark");}else{document.documentElement.classList.add("dark");}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-bg text-ink selection:bg-accent/30">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <StudioDialogProvider>{children}</StudioDialogProvider>
      </body>
    </html>
  );
}
