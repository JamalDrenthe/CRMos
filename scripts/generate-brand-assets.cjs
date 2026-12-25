const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ICON_SRC = path.join(PUBLIC_DIR, 'crmos-logo-icon.png');
const WORDMARK_LIGHT_SRC = path.join(PUBLIC_DIR, 'crmos-logo-wordmark-light.png');
const WORDMARK_DARK_SRC = path.join(PUBLIC_DIR, 'crmos-logo-wordmark-dark.png');

// Frisse lichte achtergrond (#F8FAFC) voor niet-transparante iconen (apple-touch-icon, social-avatar, square jpg)
const FRESH_LIGHT_BG = { r: 248, g: 250, b: 252, alpha: 1 };

/**
 * Packs multiple PNG buffers into a valid Windows/Browser ICO file
 */
function createIcoFromPngs(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const headerSize = 6;
  const directorySize = 16 * count;
  let currentOffset = headerSize + directorySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = icon
  header.writeUInt16LE(count, 4); // number of images

  const directories = [];
  const imageBuffers = [];

  for (const { width, height, buffer } of pngBuffersWithSizes) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(width >= 256 ? 0 : width, 0);
    dir.writeUInt8(height >= 256 ? 0 : height, 1);
    dir.writeUInt8(0, 2);
    dir.writeUInt8(0, 3);
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(buffer.length, 8);
    dir.writeUInt32LE(currentOffset, 12);

    directories.push(dir);
    imageBuffers.push(buffer);
    currentOffset += buffer.length;
  }

  return Buffer.concat([header, ...directories, ...imageBuffers]);
}

async function generateAllAssets() {
  console.log('LogoAnywhere: Brand Asset Generator gestart...');
  console.log('Doelmap:', PUBLIC_DIR);

  if (!fs.existsSync(ICON_SRC)) {
    throw new Error(`Bronbestand niet gevonden: ${ICON_SRC}`);
  }

  const iconBuffer = fs.readFileSync(ICON_SRC);
  const wmLightBuffer = fs.readFileSync(WORDMARK_LIGHT_SRC);
  const wmDarkBuffer = fs.readFileSync(WORDMARK_DARK_SRC);

  const wmMeta = await sharp(wmLightBuffer).metadata();
  const wmAspect = (wmMeta.width || 1011) / (wmMeta.height || 147);

  // 1. Schaalbare transparante SVG-favicon van Deel 1 (Beeldmerk)
  const svgIcon128 = await sharp(iconBuffer)
    .resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" fill="none">
  <image width="128" height="128" href="data:image/png;base64,${svgIcon128.toString('base64')}" />
</svg>\n`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg);
  console.log('  [ok] public/favicon.svg (Deel 1 beeldmerk, 100% transparant)');

  // 2. Master Transparant Beeldmerk (1024x1024 met subtiele ademruimte)
  const masterInner = await sharp(iconBuffer)
    .resize(900, 900, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const masterPngBuffer = await sharp({
    create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: masterInner, top: 62, left: 62 }])
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'crmos-logo.png'), masterPngBuffer);
  console.log('  [ok] public/crmos-logo.png (1024x1024 master beeldmerk, transparant)');

  // 3. Klassieke Multi-Size Favicon (favicon.ico: 16x16, 32x32, 48x48 - alleen Deel 1, geen tekst)
  const icoPng16 = await sharp(iconBuffer).resize(16, 16, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const icoPng32 = await sharp(iconBuffer).resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const icoPng48 = await sharp(iconBuffer).resize(48, 48, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const icoPng64 = await sharp(iconBuffer).resize(64, 64, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-16.png'), icoPng16);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-32.png'), icoPng32);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-48.png'), icoPng48);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-64.png'), icoPng64);

  const icoBuffer = createIcoFromPngs([
    { width: 16, height: 16, buffer: icoPng16 },
    { width: 32, height: 32, buffer: icoPng32 },
    { width: 48, height: 48, buffer: icoPng48 },
  ]);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.ico'), icoBuffer);
  console.log('  [ok] public/favicon.ico & favicon-{16,32,48,64}.png (transparant)');

  // 4. Apple Touch Icon (180x180 - dekkende frisse #F8FAFC achtergrond, Deel 1 binnen 140x140 safe-box)
  const appleInner = await sharp(iconBuffer)
    .resize(140, 140, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const appleCanvas = await sharp({
    create: { width: 180, height: 180, channels: 4, background: FRESH_LIGHT_BG },
  })
    .composite([{ input: appleInner, top: 20, left: 20 }])
    .flatten({ background: { r: 248, g: 250, b: 252 } })
    .removeAlpha()
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), appleCanvas);
  console.log('  [ok] public/apple-touch-icon.png (180x180, dekkend #f8fafc, 140x140 safe-zone)');

  // 5. Android Chrome / PWA Icons (192x192 & 512x512 - transparant met 80% maskable safe-zone)
  for (const size of [192, 512]) {
    const innerSize = Math.round(size * 0.8);
    const offset = Math.round((size - innerSize) / 2);
    const pwaInner = await sharp(iconBuffer)
      .resize(innerSize, innerSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    const pwaCanvas = await sharp({
      create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: pwaInner, top: offset, left: offset }])
      .png()
      .toBuffer();

    fs.writeFileSync(path.join(PUBLIC_DIR, `android-chrome-${size}x${size}.png`), pwaCanvas);
    fs.writeFileSync(path.join(PUBLIC_DIR, `favicon-${size}.png`), pwaCanvas);
    console.log(`  [ok] public/android-chrome-${size}x${size}.png & favicon-${size}.png (80% safe-zone)`);
  }

  // 6. Social Avatar (1000x1000 - frisse #F8FAFC achtergrond met 680x680 / >=20% cirkel-safe-zone)
  const avatarInner = await sharp(iconBuffer)
    .resize(680, 680, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const avatarCanvas = await sharp({
    create: { width: 1000, height: 1000, channels: 4, background: FRESH_LIGHT_BG },
  })
    .composite([{ input: avatarInner, top: 160, left: 160 }])
    .flatten({ background: { r: 248, g: 250, b: 252 } })
    .removeAlpha()
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'social-avatar.png'), avatarCanvas);
  console.log('  [ok] public/social-avatar.png (1000x1000, dekkend #f8fafc, cirkel-safe-zone)');

  // 7. Open Graph Preview (1200x630 - Deel 1 + Deel 2 binnen centrale 600x320 WhatsApp/LinkedIn safe-zone)
  const ogSvg = `<svg width="1200" height="630" viewBox="0 0 1200 630" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="og-bg" cx="50%" cy="50%" r="72%">
      <stop offset="0%" stop-color="#13151f"/>
      <stop offset="100%" stop-color="#09090b"/>
    </radialGradient>
    <radialGradient id="og-glow" cx="50%" cy="44%" r="42%">
      <stop offset="0%" stop-color="#2563eb" stop-opacity="0.26"/>
      <stop offset="55%" stop-color="#7c3aed" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#09090b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#og-bg)"/>
  <rect width="1200" height="630" fill="url(#og-glow)"/>
  <line x1="0" y1="1" x2="1200" y2="1" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
  <text x="600" y="396" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif" font-size="22" font-weight="600" fill="#e2e8f0" letter-spacing="-0.01em">
    One Platform. Three Disciplines.
  </text>
  <text x="600" y="432" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif" font-size="15" font-weight="500" fill="#94a3b8" letter-spacing="0.06em">
    Field Sales &#8226; Contact Center &#8226; Recruitment ATS
  </text>
</svg>`;

  const ogIconSize = 124;
  const ogWmHeight = Math.round(ogIconSize * 0.45); // 56px
  const ogWmWidth = Math.round(ogWmHeight * wmAspect); // ~385px
  const ogGap = Math.round(ogIconSize * 0.175); // 22px
  const ogLockupWidth = ogIconSize + ogGap + ogWmWidth; // ~531px <= 600px centrale safe-zone!
  const ogLeft = Math.round((1200 - ogLockupWidth) / 2);
  const ogIconTop = 216;
  const ogWmTop = ogIconTop + Math.round((ogIconSize - ogWmHeight) / 2);

  const ogIconBuf = await sharp(iconBuffer)
    .resize(ogIconSize, ogIconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const ogWmBuf = await sharp(wmDarkBuffer)
    .resize(ogWmWidth, ogWmHeight, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const ogCanvas = await sharp(Buffer.from(ogSvg))
    .composite([
      { input: ogIconBuf, top: ogIconTop, left: ogLeft },
      { input: ogWmBuf, top: ogWmTop, left: ogLeft + ogIconSize + ogGap },
    ])
    .flatten({ background: { r: 9, g: 9, b: 11 } })
    .removeAlpha()
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'og-image.png'), ogCanvas);
  console.log('  [ok] public/og-image.png (1200x630, WhatsApp/LinkedIn 600x320 safe-zone)');

  // 8. E-mail Handtekening PNG (LogoAnywhere: 2x retina 440x104 -> weergave 220x52, Outlook-safe transparante PNG)
  const sigIconSize = 100;
  const sigWmHeight = Math.round(sigIconSize * 0.45); // 45px
  const sigWmWidth = Math.round(sigWmHeight * wmAspect); // ~310px
  const sigGap = Math.round(sigIconSize * 0.175); // 18px
  const sigTotalW = sigIconSize + sigGap + sigWmWidth + 4;
  const sigTotalH = 104;

  const sigIconBuf = await sharp(iconBuffer)
    .resize(sigIconSize, sigIconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const sigWmBuf = await sharp(wmLightBuffer)
    .resize(sigWmWidth, sigWmHeight, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  const sigCanvas = await sharp({
    create: { width: sigTotalW, height: sigTotalH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      { input: sigIconBuf, top: 2, left: 2 },
      { input: sigWmBuf, top: Math.round((sigTotalH - sigWmHeight) / 2), left: 2 + sigIconSize + sigGap },
    ])
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'email-signature-logo.png'), sigCanvas);
  console.log(`  [ok] public/email-signature-logo.png (${sigTotalW}x${sigTotalH} 2x retina PNG)`);

  // 9. Vierkante en volledige JPEG merkexports
  const squareJpg = await sharp(masterPngBuffer)
    .flatten({ background: { r: 248, g: 250, b: 252 } })
    .jpeg({ quality: 95 })
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'crmos-logo-square.jpg'), squareJpg);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'crmos-logo.jpg'), squareJpg);

  const fullIconSize = 260;
  const fullWmH = Math.round(fullIconSize * 0.45);
  const fullWmW = Math.round(fullWmH * wmAspect);
  const fullGap = Math.round(fullIconSize * 0.175);
  const fullTotalW = fullIconSize + fullGap + fullWmW;
  const fullLeft = Math.round((1600 - fullTotalW) / 2);
  const fullIconBuf = await sharp(iconBuffer).resize(fullIconSize, fullIconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const fullWmBuf = await sharp(wmLightBuffer).resize(fullWmW, fullWmH, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();

  const fullJpg = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .composite([
      { input: fullIconBuf, top: Math.round((900 - fullIconSize) / 2), left: fullLeft },
      { input: fullWmBuf, top: Math.round((900 - fullWmH) / 2), left: fullLeft + fullIconSize + fullGap },
    ])
    .jpeg({ quality: 95 })
    .toBuffer();
  fs.writeFileSync(path.join(PUBLIC_DIR, 'crmos-logo-full.jpg'), fullJpg);
  console.log('  [ok] public/crmos-logo-square.jpg, crmos-logo.jpg & crmos-logo-full.jpg');

  // 10. Web App Manifests (`site.webmanifest` & `manifest.json`)
  const manifestData = {
    name: 'CRMos.one — One Platform. Three Disciplines.',
    short_name: 'CRMos',
    description: 'Hybride CRM voor Field Sales, Contact Centers en Recruitment.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#f8fafc',
    theme_color: '#09090b',
    icons: [
      {
        src: '/favicon-16.png',
        sizes: '16x16',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/favicon-32.png',
        sizes: '32x32',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/apple-touch-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };

  const manifestJson = JSON.stringify(manifestData, null, 2) + '\n';
  fs.writeFileSync(path.join(PUBLIC_DIR, 'site.webmanifest'), manifestJson);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'manifest.json'), manifestJson);
  console.log('  [ok] public/site.webmanifest & public/manifest.json');

  console.log('\nLogoAnywhere: Complete Digital Asset Pack succesvol gegenereerd.');
}

generateAllAssets().catch((err) => {
  console.error('Fout bij het genereren van assets:', err);
  process.exit(1);
});
