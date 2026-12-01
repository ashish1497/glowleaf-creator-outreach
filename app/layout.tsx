import "./globals.css";

export const metadata = { title: "Glowleaf Creator Outreach", description: "Upload a creator roster, lock deals within approved fees." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
