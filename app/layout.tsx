import "./globals.css";
export const metadata = { title: "OpenFinance AIO — playground, API e MCP", description: "Ferramenta all-in-one de Open Finance Brasil: dados, Pix, consentimento, mock bank, API REST e MCP." };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
