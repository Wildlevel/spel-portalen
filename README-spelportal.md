# Spelportalen (spelportal-web)

Live: https://spelportalen-sverige.netlify.app
Netlify site id: b4c62039-cf7c-4957-837f-59e6cedb0f18
Supabase: projekt "spelportal", ref iwiwtoxnfyzezwlfolxt, eu-north-1 (Stockholm), gratis

- src/games/games.tsx – de fyra spelen, kopierade från Canvas 7f6820d6 (källa: source/canvas-snapshot.tsx, 2026-12-17 ~12:44)
  Ändringar: grok/canvas -> react, App styrs av Portal (pick/gameKey/top), Fjäderflykt- och Rävstigen-rekord sparas i localStorage.
- src/lib/cloudSave.ts – localStorage <-> public.game_saves (debounce 1,5 s + visibilitychange/pagehide med keepalive)
- src/Account.tsx – kontorad + inloggnings-/registreringsmodal (svenska)

## Synka om Skördegården/spelen från Canvas
1. Läs Canvas igen till source/canvas-snapshot.tsx (ta bort de två första raderna med "Canvas ..."-rubriken).
2. Kör samma patch som skapade src/games/games.tsx (se byggloggen) – byt import till "react", lägg rekord-hjälparna,
   byt "export default function App()" mot den kontrollerade varianten, key={gameKey} på spelen och {top} i menyn.
3. npm run build && kör Netlify-deploy (npx -y @netlify/mcp@latest --site-id ... enligt Netlify-MCP:s deploy-site).
4. node verify/verify.mjs <url> verify/live  och  node verify/cloud.mjs <url> (kräver testkonton).

## 2026-12-17 13:20 – Lyktdalen v3 (texturer, grundade byggnader, detaljerade gubbar)
- Endast Lyktdalen-blocket i src/games/games.tsx bytt (från /workspace/aventyr-game/v2/lykt.tsx). Backup: source/games-pre-lykt-v3.tsx, Canvas-snapshot: source/canvas-snapshot-lykt-v3.tsx
- Verifiering: node verify/lykt-v3.mjs
