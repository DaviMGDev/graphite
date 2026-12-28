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
      <stop offset="0" stop-color="#1E1E1E"/>
      <stop offset="1" stop-color="#0E0E0E"/>
    </linearGradient>
    <linearGradient id="facetA" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6B6B6B"/>
      <stop offset="1" stop-color="#3F3F3F"/>
    </linearGradient>
    <linearGradient id="facetB" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#4A4A4A"/>
      <stop offset="1" stop-color="#262626"/>
    </linearGradient>
    <linearGradient id="facetC" x1="1" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#383838"/>
      <stop offset="1" stop-color="#191919"/>
    </linearGradient>
    <linearGradient id="facetD" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8A8A8A"/>
      <stop offset="1" stop-color="#525252"/>
    </linearGradient>
    <linearGradient id="facetE" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#2B2B2B"/>
      <stop offset="1" stop-color="#141414"/>
    </linearGradient>
  </defs>
  <rect x="28" y="28" width="968" height="968" rx="220" fill="url(#bg)" stroke="#333333" stroke-width="8"/>
  <!-- Obsidian-inspired faceted dark graphite stone -->
  <g stroke="#0C0C0C" stroke-width="6" stroke-linejoin="round">
    <!-- Top-left bright facet -->
    <polygon points="562,148 346,272 288,520 518,430" fill="url(#facetD)"/>
    <!-- Top-right upper facet -->
    <polygon points="562,148 518,430 734,376 680,224" fill="url(#facetA)"/>
    <!-- Mid-left dark facet -->
    <polygon points="288,520 264,704 446,876 518,430" fill="url(#facetB)"/>
    <!-- Center-right shadow facet -->
    <polygon points="518,430 446,876 708,768 734,376" fill="url(#facetC)"/>
    <!-- Far-right steep facet -->
    <polygon points="734,376 708,768 784,598" fill="url(#facetE)"/>
  </g>
  <!-- Crisp silver ridge highlight -->
  <polyline points="346,272 562,148 518,430 446,876" fill="none" stroke="#B8B8B8" stroke-width="5" stroke-linejoin="round" opacity="0.55"/>
  <line x1="288" y1="520" x2="518" y2="430" stroke="#9A9A9A" stroke-width="4" opacity="0.45"/>
</svg>`;

mkdirSync(resolve(root, "build"), { recursive: true });
mkdirSync(resolve(root, "frontend", "public"), { recursive: true });
writeFileSync(resolve(root, "frontend", "public", "logo.svg"), iconSvg.trim() + "\n", "utf8");
await sharp(Buffer.from(iconSvg)).resize(1024, 1024).png().toFile(resolve(root, "build", "appicon.png"));
await sharp(Buffer.from(iconSvg)).resize(256, 256).png().toFile(resolve(root, "frontend", "public", "logo-256.png"));
console.log("icon generated");
