import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import "./globals.css";
import Providers from "@/components/Providers";

export const metadata = {
  title: "Apna E-School — Padho kahi bhi, kabhi bhi",
  description: "Apna E-School is a learning platform for schools and students: CBSE, ICSE and State Board courses, video lessons, quizzes and progress tracking.",
  icons: { icon: "/logo-mark.png" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
