// Generates the Graphite app icon (build/appicon.png) and favicon (public/logo.svg)
// from a single deterministic vector source. Run with: npm run icon
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#30333a"/>
      <stop offset="0.55" stop-color="#1e2024"/>
      <stop offset="1" stop-color="#121316"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.28" cy="0.18" r="0.8">
      <stop offset="0" stop-color="#f1eadc" stop-opacity="0.10"/>
      <stop offset="1" stop-color="#f1eadc" stop-opacity="0"/>
    </radialGradient>
    <filter id="wobble" x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="2" seed="9" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="13" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <pattern id="dots" width="46" height="46" patternUnits="userSpaceOnUse">
      <circle cx="23" cy="23" r="2.2" fill="#f1eadc" fill-opacity="0.07"/>
    </pattern>
  </defs>
  <rect x="30" y="30" width="964" height="964" rx="218" fill="url(#bg)"/>
  <rect x="30" y="30" width="964" height="964" rx="218" fill="url(#glow)"/>
  <rect x="76" y="76" width="872" height="872" rx="180" fill="url(#dots)"/>
  <rect x="30" y="30" width="964" height="964" rx="218" fill="none" stroke="#545861" stroke-width="8"/>
  <g filter="url(#wobble)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M694 356 C 616 252 456 242 372 338 C 284 438 300 616 400 704 C 490 786 642 770 720 684 C 752 648 758 612 758 574 L 758 522 L 594 522" stroke="#f3ecdf" stroke-width="88"/>
    <path d="M384 316 C 494 222 666 252 726 372" stroke="#e2b25a" stroke-width="24" opacity="0.92"/>
    <path d="M286 818 C 420 864 630 866 782 808" stroke="#e2b25a" stroke-width="30" opacity="0.9"/>
    <path d="M322 862 C 452 896 632 896 746 852" stroke="#f3ecdf" stroke-width="10" opacity="0.35"/>
  </g>
</svg>`;

mkdirSync(resolve(root, "build"), { recursive: true });
mkdirSync(resolve(root, "frontend", "public"), { recursive: true });
writeFileSync(resolve(root, "frontend", "public", "logo.svg"), iconSvg.trim() + "\n", "utf8");
await sharp(Buffer.from(iconSvg)).resize(1024, 1024).png().toFile(resolve(root, "build", "appicon.png"));
// A 256px copy is handy for README/docs.
await sharp(Buffer.from(iconSvg)).resize(256, 256).png().toFile(resolve(root, "frontend", "public", "logo-256.png"));
console.log("icon generated");
