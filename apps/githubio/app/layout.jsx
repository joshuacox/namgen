import './globals.css';

export const metadata = {
  title: 'namgen — Zero-Allocation C++17 Name Generator (917 Modules) & Namespace Naming Oracle',
  description: 'A high-performance C++17 name generator with 917 zero-allocation procedural generators and a private Namespace Naming Oracle for live domain, package registry, store, and USPTO trademark availability sweeps.',
  keywords: 'name generator, naming oracle, namespace oracle, domain availability checker, brand name generator, fantasy names, sci-fi names, procedural generation, C++17, zero allocation, CLI tool, open source',
  authors: [{ name: 'Joshua Cox' }],
};

export default function RootLayout({ children }) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
  return (
    <html lang="en" className="scroll-smooth">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="manifest" href={`${basePath}/manifest.json`} />
        <meta name="theme-color" content="#10b981" />
        <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>⚡</text></svg>" />
      </head>
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-300">
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.register('${basePath}/sw.js').catch(() => {});
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
