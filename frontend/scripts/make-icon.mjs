// Generates the Graphite app icon (build/appicon.png) and favicon (public/logo.svg)
// from the user's metallic graphite stone vector source. Run with: npm run icon
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1254 1254" width="1254" height="1254">
<defs><linearGradient id="g0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14161a"/><stop offset="1" stop-color="#3a3f48"/></linearGradient><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d2025"/><stop offset="1" stop-color="#4d535e"/></linearGradient><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2f36"/><stop offset="1" stop-color="#777f8c"/></linearGradient><linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a929f"/><stop offset="1" stop-color="#353a43"/></linearGradient><linearGradient id="g4" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4bcc8"/><stop offset="1" stop-color="#4a505b"/></linearGradient><linearGradient id="g5" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef1f5"/><stop offset="1" stop-color="#6f7784"/></linearGradient><filter id="grao" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="4" result="n"/><feColorMatrix in="n" type="saturate" values="0"/><feComposite in2="SourceAlpha" operator="in" result="t"/><feBlend in="t" in2="SourceGraphic" mode="soft-light"/><feComposite in2="SourceAlpha" operator="in"/></filter></defs>
<rect x="69" y="76" width="1115" height="1092" rx="232" fill="#141413"/>
<g transform="translate(626.5 622) scale(0.79) translate(-600 -600)" filter="url(#grao)">
<path fill="url(#g0)" d="M150 634L156 619L379 337L813 204L1050 596L1040 836L891 977L864 990L340 996L199 894Z"/>
<path fill="url(#g4)" d="M379 337L813 204L716 474L432 621Z"/>
<path fill="url(#g5)" d="M813 204L1050 596L844 605L716 474Z"/>
<path fill="url(#g2)" d="M156 619L379 337L432 621L393 846Z"/>
<path fill="url(#g3)" d="M432 621L716 474L844 605L682 885L393 846Z"/>
<path fill="url(#g4)" d="M844 605L1050 596L1040 836L682 885Z"/>
<path fill="url(#g1)" d="M156 619L393 846L278 951L199 894L150 634Z"/>
<path fill="url(#g2)" d="M682 885L1040 836L891 977Z"/>
</g>
</svg>`;

mkdirSync(resolve(root, "build"), { recursive: true });
mkdirSync(resolve(root, "frontend", "public"), { recursive: true });
writeFileSync(resolve(root, "frontend", "public", "logo.svg"), iconSvg.trim() + "\n", "utf8");
await sharp(Buffer.from(iconSvg)).resize(1024, 1024).png().toFile(resolve(root, "build", "appicon.png"));
await sharp(Buffer.from(iconSvg)).resize(256, 256).png().toFile(resolve(root, "frontend", "public", "logo-256.png"));
console.log("icon generated");
