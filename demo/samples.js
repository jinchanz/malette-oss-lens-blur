function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function writeDepthGrid(dw, dh, fn) {
  const canvas = makeCanvas(dw, dh);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(dw, dh);
  const d = img.data;
  for (let y = 0; y < dh; y++) {
    const ny = y / (dh - 1);
    for (let x = 0; x < dw; x++) {
      const nx = x / (dw - 1);
      const z = Math.max(0, Math.min(1, fn(nx, ny)));
      const byte = Math.round(z * 255);
      const p = (y * dw + x) * 4;
      d[p] = byte;
      d[p + 1] = byte;
      d[p + 2] = byte;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

function paintBokehLamp(ctx, x, y, r, coreColor, haloColor) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  halo.addColorStop(0, coreColor);
  halo.addColorStop(0.28, haloColor);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(2, r * 0.44), 0, Math.PI * 2);
  ctx.fill();
}

function paintNightPortraitScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  // Deep twilight sky gradient
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a1020');
  sky.addColorStop(0.45, '#152038');
  sky.addColorStop(0.75, '#1e2433');
  sky.addColorStop(1, '#10131c');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);

  // Distant dark city roofline silhouette & glowing windows
  c.fillStyle = '#0e1424';
  const blocks = [
    [0, 290, 96, 510],
    [90, 210, 88, 590],
    [172, 260, 74, 540],
    [390, 240, 84, 560],
    [468, 175, 96, 625],
    [556, 265, 84, 535],
  ];
  for (const [bx, by, bw, bh] of blocks) {
    c.fillRect(bx, by, bw, bh);
  }

  // Crisp distant grid signage & point-light streetlamps (blooms into round bokeh discs)
  const lamps = [
    [68, 148, 8.5, '#ffefc8', 'rgba(255, 184, 92, 0.72)'],
    [128, 118, 6.5, '#d9f4ff', 'rgba(104, 210, 255, 0.7)'],
    [186, 176, 7.5, '#ffe8ba', 'rgba(255, 166, 74, 0.72)'],
    [108, 258, 5.5, '#ffd7a8', 'rgba(255, 128, 72, 0.65)'],
    [54, 336, 7.0, '#d8f6ff', 'rgba(84, 214, 255, 0.72)'],
    [164, 314, 6.0, '#fff3cf', 'rgba(255, 206, 110, 0.72)'],
    [462, 134, 7.5, '#fff0cc', 'rgba(255, 186, 86, 0.75)'],
    [536, 112, 8.0, '#d6f5ff', 'rgba(116, 216, 255, 0.72)'],
    [584, 198, 6.5, '#ffe0b2', 'rgba(255, 148, 72, 0.72)'],
    [496, 264, 6.0, '#fff2cb', 'rgba(255, 214, 108, 0.7)'],
    [572, 326, 7.5, '#ffd1dc', 'rgba(255, 116, 152, 0.68)'],
    [452, 354, 5.5, '#d7f4ff', 'rgba(92, 205, 255, 0.68)'],
    [118, 434, 6.0, '#ffe8be', 'rgba(255, 174, 78, 0.68)'],
    [544, 428, 6.5, '#fff3d4', 'rgba(255, 204, 118, 0.68)'],
  ];
  for (const [lx, ly, lr, core, halo] of lamps) {
    paintBokehLamp(c, lx, ly, lr, core, halo);
  }

  // Crisp tiny architectural window lights to amplify edge-sharpness measurement on refocus
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      c.fillStyle = (row + col) % 2 === 0 ? '#ffe1a8' : '#bceeff';
      c.fillRect(102 + col * 20, 232 + row * 24, 9, 13);
      c.fillRect(486 + col * 22, 198 + row * 24, 9, 13);
    }
  }

  // Wet street perspective reflections
  const road = c.createLinearGradient(0, 480, 0, h);
  road.addColorStop(0, '#171d2c');
  road.addColorStop(1, '#090c14');
  c.fillStyle = road;
  c.fillRect(0, 500, w, 300);

  // Mid-ground tack-sharp studio portrait subject (depth ~0.64)
  const coat = c.createLinearGradient(w * 0.25, 455, w * 0.75, h);
  coat.addColorStop(0, '#2a3449');
  coat.addColorStop(0.5, '#1d2433');
  coat.addColorStop(1, '#121722');
  c.fillStyle = coat;
  c.beginPath();
  c.moveTo(w * 0.19, h);
  c.quadraticCurveTo(w * 0.25, 496, w * 0.52, 474);
  c.quadraticCurveTo(w * 0.79, 496, w * 0.85, h);
  c.closePath();
  c.fill();

  // Crisp foreground architectural signage/frames inside focal plane (high edge density)
  c.strokeStyle = 'rgba(245, 224, 178, 0.55)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(w * 0.44, 495);
  c.lineTo(w * 0.52, 598);
  c.lineTo(w * 0.60, 495);
  c.stroke();

  c.fillStyle = '#dce2f0';
  c.beginPath();
  c.moveTo(w * 0.46, 482);
  c.lineTo(w * 0.52, 578);
  c.lineTo(w * 0.58, 482);
  c.closePath();
  c.fill();

  // Neck
  c.fillStyle = '#c89276';
  c.beginPath();
  c.roundRect(w * 0.46, 392, w * 0.12, 108, 18);
  c.fill();

  // Hair volume behind head with subtle cyan/amber rim light
  c.fillStyle = '#211c1d';
  c.beginPath();
  c.ellipse(w * 0.52, 272, 118, 128, 0, 0, Math.PI * 2);
  c.fill();

  // Warm key rim on left cheek edge, cool rim on right edge
  const faceRimL = c.createRadialGradient(w * 0.42, 304, 16, w * 0.52, 306, 112);
  faceRimL.addColorStop(0, '#f3c6a6');
  faceRimL.addColorStop(0.62, '#d59a7a');
  faceRimL.addColorStop(1, '#9c6852');
  c.fillStyle = faceRimL;
  c.beginPath();
  c.ellipse(w * 0.52, 306, 94, 112, 0, 0, Math.PI * 2);
  c.fill();

  // Crisp facial features & specular eye catchlights
  c.strokeStyle = 'rgba(46, 28, 24, 0.85)';
  c.lineWidth = 4.5;
  c.lineCap = 'round';
  for (const dir of [-1, 1]) {
    c.beginPath();
    c.moveTo(w * (0.52 + dir * 0.032), 278);
    c.quadraticCurveTo(w * (0.52 + dir * 0.068), 266, w * (0.52 + dir * 0.098), 280);
    c.stroke();

    c.fillStyle = '#f8f9fc';
    c.beginPath();
    c.ellipse(w * (0.52 + dir * 0.065), 298, 13, 7, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#252126';
    c.beginPath();
    c.arc(w * (0.52 + dir * 0.065), 298, 6.2, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(w * (0.52 + dir * 0.065) - 2, 295.5, 2.2, 0, Math.PI * 2);
    c.fill();
  }

  // Eyeglass rim (high-contrast optical plane indicator)
  c.strokeStyle = '#f2c879';
  c.lineWidth = 3.2;
  c.beginPath();
  c.roundRect(w * 0.52 - 64, 283, 46, 30, 8);
  c.roundRect(w * 0.52 + 18, 283, 46, 30, 8);
  c.moveTo(w * 0.52 - 18, 296);
  c.lineTo(w * 0.52 + 18, 296);
  c.stroke();

  c.strokeStyle = 'rgba(130, 74, 58, 0.52)';
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(w * 0.52, 304);
  c.lineTo(w * 0.52 - 4, 344);
  c.lineTo(w * 0.52 + 7, 348);
  c.stroke();

  c.fillStyle = '#b96963';
  c.beginPath();
  c.ellipse(w * 0.52, 376, 22, 8.5, 0, 0, Math.PI * 2);
  c.fill();

  // Near-field foreground occluder (warm lantern & leaf corner, depth ~0.94)
  const leafGrad = c.createLinearGradient(0, 560, 190, h);
  leafGrad.addColorStop(0, '#2a4a3d');
  leafGrad.addColorStop(1, '#12211d');
  c.fillStyle = leafGrad;
  c.beginPath();
  c.moveTo(-10, h + 10);
  c.quadraticCurveTo(32, 608, 178, 636);
  c.quadraticCurveTo(106, 738, 134, h + 10);
  c.closePath();
  c.fill();

  paintBokehLamp(c, 584, 650, 26, '#ffe5a3', 'rgba(255, 168, 72, 0.85)');
  c.strokeStyle = '#ffcf7d';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(584, 650, 28, 0, Math.PI * 2);
  c.stroke();

  // Matched smooth multi-plane depth map (white = near, black = far)
  const depthSrc = writeDepthGrid(160, 200, (nx, ny) => {
    let z = 0.08 + 0.14 * Math.max(0, (ny - 0.56) / 0.44);

    // Distant buildings slightly closer than sky
    if (
      (nx < 0.27 && ny > 0.26) ||
      (nx > 0.72 && ny > 0.22)
    ) {
      z = Math.max(z, 0.19);
    }

    // Mid-ground portrait torso
    if (ny > 0.58) {
      const tx = (nx - 0.52) / 0.33;
      const ty = (ny - 0.96) / 0.38;
      const tr2 = tx * tx + ty * ty;
      if (tr2 < 1) {
        z = Math.max(z, 0.62 + 0.06 * Math.sqrt(1 - tr2));
      }
    }

    // Mid-ground portrait head & neck
    const hx = (nx - 0.52) / 0.18;
    const hy = (ny - 0.36) / 0.185;
    const hr2 = hx * hx + hy * hy;
    if (hr2 < 1) {
      z = Math.max(z, 0.63 + 0.06 * Math.sqrt(1 - hr2));
    }
    if (ny > 0.47 && ny < 0.64 && Math.abs(nx - 0.52) < 0.08) {
      z = Math.max(z, 0.62);
    }

    // Near-field foreground foliage (left lower corner)
    const lx = nx / 0.29;
    const ly = (ny - 0.78) / 0.26;
    if (lx < 1 && ly > 0 && lx * lx + (1 - ly) * (1 - ly) < 0.92) {
      z = Math.max(z, 0.94);
    }

    // Near-field foreground warm lantern (right lower corner)
    const gx = (nx - 0.912) / 0.095;
    const gy = (ny - 0.812) / 0.085;
    if (gx * gx + gy * gy < 1) {
      z = Math.max(z, 0.96);
    }
    return z;
  });

  return {
    id: 'night-portrait',
    label: 'Night Bokeh',
    aspect: '4:5',
    focusX: 0.52,
    focusY: 0.37,
    aperture: 1.8,
    highlightBoost: 0.75,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

function paintDioramaScene() {
  const w = 800;
  const h = 500;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  // Sunset harbor sky
  const sky = c.createLinearGradient(0, 0, 0, h * 0.48);
  sky.addColorStop(0, '#1f314d');
  sky.addColorStop(0.65, '#4c5f7d');
  sky.addColorStop(1, '#c89b7e');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h * 0.48);

  // Harbor water & sunlit pier plane
  const water = c.createLinearGradient(0, h * 0.45, 0, h);
  water.addColorStop(0, '#2c4c63');
  water.addColorStop(0.35, '#2b4454');
  water.addColorStop(1, '#3b3c41');
  c.fillStyle = water;
  c.fillRect(0, h * 0.45, w, h * 0.55);

  // Distant harbor lighthouse beacons
  for (const [bx, by, br] of [[118, 178, 5], [220, 198, 4], [588, 168, 5.5], [692, 188, 4.5]]) {
    paintBokehLamp(c, bx, by, br, '#fff6da', 'rgba(255, 200, 118, 0.75)');
  }

  // Midground terracotta viaduct & brass miniature tram
  c.fillStyle = '#a8644c';
  c.fillRect(0, h * 0.42, w, 64);
  for (let i = 0; i < 8; i++) {
    c.fillStyle = '#253c4d';
    c.beginPath();
    c.arc(54 + i * 100, h * 0.55, 28, Math.PI, 0);
    c.fill();
  }

  c.fillStyle = '#e2b561';
  c.beginPath();
  c.roundRect(268, h * 0.34, 240, 44, 8);
  c.fill();
  c.fillStyle = '#fff5cf';
  for (let i = 0; i < 6; i++) {
    c.fillRect(284 + i * 36, h * 0.365, 24, 18);
  }

  // Foreground timber deck slats
  for (let y = h * 0.62; y < h; y += 22) {
    c.fillStyle = y % 44 === 0 ? '#5b4c42' : '#4a3d35';
    c.fillRect(0, y, w, 20);
  }
  c.fillStyle = '#2d241f';
  for (let i = 0; i < 10; i++) {
    c.fillRect(i * 88, h * 0.68, 8, h * 0.32);
  }

  const depthSrc = writeDepthGrid(200, 125, (_nx, ny) => {
    // Continuous tilt-shift ground plane ramp (far top -> near bottom)
    if (ny < 0.34) return 0.10;
    return 0.12 + 0.84 * Math.pow((ny - 0.34) / 0.66, 1.08);
  });

  return {
    id: 'tilt-shift-pier',
    label: 'Tilt-Shift Pier',
    aspect: '16:10',
    focusX: 0.49,
    focusY: 0.41,
    aperture: 1.6,
    highlightBoost: 0.65,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

function paintBotanicalMacroScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  // Deep mossy forest canopy background
  const bg = c.createRadialGradient(w * 0.42, h * 0.34, 40, w * 0.5, h * 0.5, h * 0.72);
  bg.addColorStop(0, '#2a4a38');
  bg.addColorStop(0.55, '#182f25');
  bg.addColorStop(1, '#0c1814');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);

  // Sun-speck highlight dots behind canopy
  const specks = [
    [94, 146, 9], [186, 114, 7], [488, 138, 10], [568, 224, 8],
    [130, 294, 8], [520, 342, 7], [78, 430, 6], [566, 466, 8],
    [252, 168, 6], [408, 198, 7],
  ];
  for (const [sx, sy, sr] of specks) {
    paintBokehLamp(c, sx, sy, sr, '#f2ffd9', 'rgba(170, 232, 130, 0.7)');
  }

  // Stem & midground focal flower petals
  c.strokeStyle = '#3d6e4c';
  c.lineWidth = 10;
  c.beginPath();
  c.moveTo(w * 0.5, h);
  c.quadraticCurveTo(w * 0.47, 560, w * 0.5, 420);
  c.stroke();

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.2;
    c.save();
    c.translate(w * 0.5, 370);
    c.rotate(ang);
    const pg = c.createLinearGradient(0, -14, 0, -140);
    pg.addColorStop(0, '#ffd485');
    pg.addColorStop(0.28, '#f7f3ea');
    pg.addColorStop(1, '#e6dcd4');
    c.fillStyle = pg;
    c.beginPath();
    c.ellipse(0, -76, 38, 68, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // Bright central stamen + crisp dewdrop highlights
  c.fillStyle = '#e59d34';
  c.beginPath();
  c.arc(w * 0.5, 370, 32, 0, Math.PI * 2);
  c.fill();
  for (const [dx, dy, dr] of [[w * 0.46, 336, 7], [w * 0.55, 392, 6], [w * 0.43, 392, 5.5]]) {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(dx, dy, dr, 0, Math.PI * 2);
    c.fill();
  }

  // Near-field foreground translucent leaf frame (depth ~0.93)
  c.fillStyle = '#2e5d40';
  c.beginPath();
  c.moveTo(w + 10, h + 10);
  c.quadraticCurveTo(470, 566, 388, 646);
  c.quadraticCurveTo(436, 760, 420, h + 10);
  c.closePath();
  c.fill();

  const depthSrc = writeDepthGrid(160, 200, (nx, ny) => {
    let z = 0.09 + 0.04 * ny;
    // Central flower disc
    const fx = (nx - 0.5) / 0.25;
    const fy = (ny - 0.462) / 0.21;
    const fr2 = fx * fx + fy * fy;
    if (fr2 < 1) {
      z = Math.max(z, 0.58 + 0.09 * Math.sqrt(1 - fr2));
    }
    // Foreground right lower leaf
    const lx = (nx - 0.96) / 0.36;
    const ly = (ny - 0.94) / 0.26;
    if (lx * lx + ly * ly < 1) {
      z = Math.max(z, 0.94);
    }
    return z;
  });

  return {
    id: 'botanical-macro',
    label: 'Dewdrop Macro',
    aspect: '4:5',
    focusX: 0.5,
    focusY: 0.46,
    aperture: 1.8,
    highlightBoost: 0.65,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

export function createOfflineSamples() {
  return [
    paintNightPortraitScene(),
    paintDioramaScene(),
    paintBotanicalMacroScene(),
  ];
}
