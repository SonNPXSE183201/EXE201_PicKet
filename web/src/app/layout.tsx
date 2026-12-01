import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
import "./compact.css";
import "./user-workspace.css";
import "./forecast.css";

export const metadata: Metadata = {
  title: "PicKet — Quản lý tài chính thông minh",
  description: "Theo dõi chi tiêu, quét hóa đơn và lập kế hoạch tài chính.",
  icons: {
    icon: "/picket-logo-192.png?v=picket-3",
    shortcut: "/picket-logo-192.png?v=picket-3",
    apple: "/picket-logo-192.png?v=picket-3",
  },
};

// Applies the theme chosen in Cài đặt › Giao diện before first paint, so a
// saved light/dark choice never flashes the other theme. Kept tiny and inline.
const themeBootScript = `try{var t=localStorage.getItem("picket-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
