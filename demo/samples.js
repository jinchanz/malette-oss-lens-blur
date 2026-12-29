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
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
  halo.addColorStop(0, coreColor);
  halo.addColorStop(0.28, haloColor);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffdf8';
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.8, r * 0.42), 0, Math.PI * 2);
  ctx.fill();
}

function paintNightLensScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  // Deep atmospheric twilight sky gradient
  const sky = c.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, '#070b16');
  sky.addColorStop(0.45, '#111b30');
  sky.addColorStop(0.82, '#1d2538');
  sky.addColorStop(1, '#12151f');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);

  // Layered distant cityscape silhouettes with crisp window grids (strong focus-flip signal)
  const towers = [
    [12, 195, 118, 390, '#0d1322', 26, 206, 4, 8, 22, 26],
    [142, 250, 96, 330, '#10182b', 154, 266, 3, 6, 22, 24],
    [418, 222, 102, 358, '#101728', 432, 240, 3, 7, 24, 26],
    [528, 168, 102, 412, '#0b101e', 540, 186, 4, 9, 20, 26],
  ];
  for (const [bx, by, bw, bh, fill, wx, wy, cols, rows, dx, dy] of towers) {
    c.fillStyle = fill;
    c.fillRect(bx, by, bw, bh);
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const hash = (r * 7 + col * 13 + bx) % 11;
        if (hash < 3) continue;
        c.fillStyle = hash % 3 === 0 ? '#ffd796' : hash % 3 === 1 ? '#b7e8ff' : '#ffe9be';
        c.fillRect(wx + col * dx, wy + r * dy, 10, 14);
      }
    }
  }

  // Far-plane city streetlamps & neon signage orbs (bloom into round optical discs)
  const lamps = [
    [58, 126, 9, '#fff0c7', 'rgba(255, 178, 78, 0.78)'],
    [124, 96, 6.5, '#d6f4ff', 'rgba(92, 205, 255, 0.74)'],
    [194, 152, 8, '#ffe6b5', 'rgba(255, 158, 66, 0.76)'],
    [282, 118, 6, '#ffd2de', 'rgba(255, 110, 148, 0.70)'],
    [358, 168, 7, '#d9f5ff', 'rgba(104, 214, 255, 0.72)'],
    [452, 116, 8.5, '#fff2cc', 'rgba(255, 190, 92, 0.78)'],
    [522, 92, 7.5, '#ffd7e2', 'rgba(255, 118, 162, 0.70)'],
    [590, 148, 8.5, '#fff0c7', 'rgba(255, 174, 72, 0.76)'],
    [76, 368, 7.5, '#d8f6ff', 'rgba(84, 214, 255, 0.75)'],
    [562, 378, 8, '#ffe8bc', 'rgba(255, 168, 78, 0.75)'],
    [216, 232, 6, '#fff3cf', 'rgba(255, 210, 110, 0.72)'],
    [418, 306, 6.5, '#d7f4ff', 'rgba(92, 205, 255, 0.70)'],
  ];
  for (const [lx, ly, lr, core, halo] of lamps) {
    paintBokehLamp(c, lx, ly, lr, core, halo);
  }

  // Wet dark basalt tabletop / ledge receding toward horizon
  const ledge = c.createLinearGradient(0, 520, 0, h);
  ledge.addColorStop(0, '#181e2c');
  ledge.addColorStop(0.28, '#141822');
  ledge.addColorStop(1, '#090b10');
  c.fillStyle = ledge;
  c.fillRect(0, 520, w, h - 520);

  // Subtle wet colored reflections on stone surface
  const refA = c.createRadialGradient(130, 610, 10, 130, 610, 145);
  refA.addColorStop(0, 'rgba(92, 198, 255, 0.22)');
  refA.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = refA;
  c.fillRect(0, 520, 320, 240);
  const refB = c.createRadialGradient(512, 608, 10, 512, 608, 150);
  refB.addColorStop(0, 'rgba(255, 180, 92, 0.25)');
  refB.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = refB;
  c.fillRect(320, 520, 320, 240);

  // Soft contact shadow under rangefinder camera
  const shadow = c.createRadialGradient(320, 588, 30, 320, 594, 210);
  shadow.addColorStop(0, 'rgba(0,0,0,0.85)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = shadow;
  c.fillRect(100, 540, 440, 110);

  // Camera body chassis
  const bodyGrad = c.createLinearGradient(136, 336, 136, 566);
  bodyGrad.addColorStop(0, '#2a303c');
  bodyGrad.addColorStop(0.18, '#171a22');
  bodyGrad.addColorStop(0.82, '#13161d');
  bodyGrad.addColorStop(1, '#252b36');
  c.fillStyle = bodyGrad;
  c.beginPath();
  c.roundRect(142, 344, 356, 224, 22);
  c.fill();

  // Brushed titanium top plate bevel
  const topPlate = c.createLinearGradient(142, 322, 498, 384);
  topPlate.addColorStop(0, '#c8d0dc');
  topPlate.addColorStop(0.45, '#8994a5');
  topPlate.addColorStop(0.8, '#b8c1cf');
  topPlate.addColorStop(1, '#6c7687');
  c.fillStyle = topPlate;
  c.beginPath();
  c.roundRect(142, 322, 356, 58, [20, 20, 4, 4]);
  c.fill();

  // Shutter dial & hot-shoe micro details
  c.fillStyle = '#aeb6c4';
  c.fillRect(178, 308, 44, 16);
  c.fillStyle = '#d3dae4';
  c.fillRect(284, 304, 72, 18);
  c.fillStyle = '#1f2530';
  c.fillRect(298, 308, 44, 10);
  c.fillStyle = '#8b95a5';
  c.fillRect(422, 302, 42, 22);
  c.fillStyle = '#e8b960';
  c.beginPath();
  c.arc(443, 313, 6, 0, Math.PI * 2);
  c.fill();

  // Rangefinder viewfinder window with optical coating tint
  c.fillStyle = '#0c1119';
  c.strokeStyle = '#6f798c';
  c.lineWidth = 2;
  c.beginPath();
  c.roundRect(166, 336, 48, 28, 6);
  c.fill();
  c.stroke();
  const vfGlint = c.createLinearGradient(168, 338, 212, 362);
  vfGlint.addColorStop(0, 'rgba(130, 208, 255, 0.55)');
  vfGlint.addColorStop(0.5, 'rgba(255, 255, 255, 0.10)');
  vfGlint.addColorStop(1, 'rgba(180, 118, 255, 0.35)');
  c.fillStyle = vfGlint;
  c.beginPath();
  c.roundRect(170, 340, 40, 20, 4);
  c.fill();

  // Leatherette micro-grain texture on body sides (high-frequency detail)
  c.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let y = 392; y < 556; y += 6) {
    for (let x = 152; x < 488; x += 6) {
      if (Math.hypot(x - 320, y - 466) < 126) continue;
      c.fillRect(x + ((y / 6) % 2) * 3, y, 2.2, 2.2);
    }
  }

  // Crimson tally dot
  c.fillStyle = '#c83438';
  c.beginPath();
  c.arc(462, 412, 8.5, 0, Math.PI * 2);
  c.fill();

  // Protruding 50mm f/1.4 multi-element lens barrel
  const cx = 320;
  const cy = 468;
  const outer = c.createLinearGradient(cx - 126, cy - 126, cx + 126, cy + 126);
  outer.addColorStop(0, '#3a4250');
  outer.addColorStop(0.5, '#11141a');
  outer.addColorStop(1, '#2f3644');
  c.fillStyle = outer;
  c.beginPath();
  c.arc(cx, cy, 126, 0, Math.PI * 2);
  c.fill();

  // Machined knurling teeth around perimeter
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    c.strokeStyle = i % 2 === 0 ? 'rgba(232, 238, 248, 0.36)' : 'rgba(0, 0, 0, 0.65)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
    c.lineTo(cx + Math.cos(a) * 125, cy + Math.sin(a) * 125);
    c.stroke();
  }

  // Brushed brass accent ring
  c.strokeStyle = '#d4a657';
  c.lineWidth = 3.5;
  c.beginPath();
  c.arc(cx, cy, 108, 0, Math.PI * 2);
  c.stroke();

  // Engraved matte ring with f-stop scale marks
  c.fillStyle = '#101319';
  c.beginPath();
  c.arc(cx, cy, 104, 0, Math.PI * 2);
  c.fill();

  c.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const stops = ['1.4', '2', '2.8', '4', '5.6', '8', '11'];
  stops.forEach((txt, idx) => {
    const ang = -Math.PI * 0.78 + idx * 0.27;
    c.fillStyle = idx === 0 ? '#f6c453' : '#e4eaf4';
    c.fillText(txt, cx + Math.cos(ang) * 90, cy + Math.sin(ang) * 90);
  });
  c.fillStyle = '#c8d2e2';
  c.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  c.fillText('50MM  1:1.4  ASPHERICAL', cx, cy + 89);

  for (const r of [76, 68, 60, 52]) {
    c.strokeStyle = r === 76 ? '#4e5668' : 'rgba(255, 255, 255, 0.14)';
    c.lineWidth = r === 76 ? 2 : 1;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
  }

  // Multi-coated sapphire front lens element
  const glass = c.createRadialGradient(cx - 18, cy - 22, 6, cx, cy, 62);
  glass.addColorStop(0, '#1d3948');
  glass.addColorStop(0.32, '#0d1a28');
  glass.addColorStop(0.68, '#090d16');
  glass.addColorStop(1, '#19142c');
  c.fillStyle = glass;
  c.beginPath();
  c.arc(cx, cy, 60, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = 'rgba(114, 232, 212, 0.42)';
  c.beginPath();
  c.ellipse(cx - 22, cy - 22, 20, 9, -0.68, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(214, 134, 255, 0.34)';
  c.beginPath();
  c.ellipse(cx + 22, cy + 20, 16, 7, -0.68, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255, 250, 235, 0.80)';
  c.beginPath();
  c.arc(cx - 28, cy - 18, 4.5, 0, Math.PI * 2);
  c.fill();

  c.strokeStyle = 'rgba(180, 198, 224, 0.25)';
  c.lineWidth = 1.4;
  c.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = cx + Math.cos(a) * 34;
    const y = cy + Math.sin(a) * 34;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
  c.stroke();

  // Specular rain droplets on stone ledge
  const drops = [
    [182, 604, 4.5], [228, 628, 3.2], [292, 616, 5], [386, 618, 4], [448, 600, 3.6], [148, 594, 3],
  ];
  for (const [dx, dy, dr] of drops) {
    c.fillStyle = 'rgba(220, 238, 255, 0.26)';
    c.beginPath();
    c.ellipse(dx, dy, dr * 1.4, dr * 0.78, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255, 255, 255, 0.85)';
    c.beginPath();
    c.arc(dx - dr * 0.4, dy - dr * 0.22, dr * 0.34, 0, Math.PI * 2);
    c.fill();
  }

  // Near-field foreground occluders (softly feathered outward with zero gray halo)
  const leafGrad = c.createLinearGradient(0, 620, 150, h);
  leafGrad.addColorStop(0, '#285240');
  leafGrad.addColorStop(1, '#0e1e18');
  c.fillStyle = leafGrad;
  c.beginPath();
  c.moveTo(-12, h + 10);
  c.quadraticCurveTo(22, 636, 150, 668);
  c.quadraticCurveTo(88, 742, 114, h + 10);
  c.closePath();
  c.fill();

  paintBokehLamp(c, 580, 694, 24, '#ffe8ad', 'rgba(255, 168, 68, 0.86)');

  // Matched smooth multi-plane depth map (white = near, black = far)
  const depthSrc = writeDepthGrid(160, 200, (nx, ny) => {
    let z = 0.08 + 0.14 * Math.max(0, (ny - 0.60) / 0.40);
    if ((nx < 0.38 && ny > 0.24 && ny < 0.66) || (nx > 0.64 && ny > 0.21 && ny < 0.66)) {
      z = Math.max(z, 0.18);
    }
    if (ny > 0.65) {
      z = Math.max(z, 0.56 + 0.10 * ((ny - 0.65) / 0.35));
    }
    if (nx >= 0.21 && nx <= 0.79 && ny >= 0.39 && ny <= 0.72) {
      z = Math.max(z, 0.63);
    }
    const lx = (nx - 0.5) / 0.20;
    const ly = (ny - 0.585) / 0.16;
    const lr2 = lx * lx + ly * ly;
    if (lr2 < 1) {
      z = Math.max(z, 0.65 + 0.04 * Math.sqrt(1 - lr2));
    }
    const fx = nx / 0.25;
    const fy = (ny - 0.82) / 0.20;
    if (fx < 1 && fy > 0 && fx * fx + (1 - fy) * (1 - fy) < 0.90) {
      z = Math.max(z, 0.94);
    }
    const gx = (nx - 0.905) / 0.10;
    const gy = (ny - 0.867) / 0.085;
    if (gx * gx + gy * gy < 1) {
      z = Math.max(z, 0.96);
    }
    return z;
  });

  return {
    id: 'night-lens',
    label: 'Night Lens',
    aspect: '4:5',
    focusX: 0.50,
    focusY: 0.58,
    aperture: 1.8,
    highlightBoost: 0.75,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

function paintHarborPierScene() {
  const w = 800;
  const h = 500;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  const sky = c.createLinearGradient(0, 0, 0, h * 0.48);
  sky.addColorStop(0, '#182b47');
  sky.addColorStop(0.6, '#485e7e');
  sky.addColorStop(1, '#d39f7e');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h * 0.48);

  const water = c.createLinearGradient(0, h * 0.45, 0, h);
  water.addColorStop(0, '#27465c');
  water.addColorStop(0.45, '#1d3647');
  water.addColorStop(1, '#262b33');
  c.fillStyle = water;
  c.fillRect(0, h * 0.45, w, h * 0.55);

  c.fillStyle = 'rgba(255, 224, 174, 0.18)';
  for (let i = 0; i < 24; i++) {
    const wy = 246 + i * 3.5;
    c.fillRect(60 + (i * 97) % 620, wy, 28 + (i % 5) * 14, 1.8);
  }

  for (const [bx, by, br] of [[118, 176, 5.5], [220, 198, 4.5], [588, 166, 6], [692, 188, 5]]) {
    paintBokehLamp(c, bx, by, br, '#fff6da', 'rgba(255, 200, 118, 0.78)');
  }

  c.fillStyle = '#9f5e47';
  c.fillRect(0, h * 0.42, w, 64);
  c.fillStyle = '#b97458';
  c.fillRect(0, h * 0.42, w, 8);
  for (let i = 0; i < 8; i++) {
    c.fillStyle = '#203647';
    c.beginPath();
    c.arc(54 + i * 100, h * 0.55, 28, Math.PI, 0);
    c.fill();
  }

  c.fillStyle = '#e0b05c';
  c.beginPath();
  c.roundRect(268, h * 0.34, 240, 44, 8);
  c.fill();
  c.fillStyle = '#9d6c2d';
  c.fillRect(268, h * 0.405, 240, 6);
  c.fillStyle = '#fff5cf';
  for (let i = 0; i < 6; i++) {
    c.fillRect(284 + i * 36, h * 0.365, 24, 17);
  }

  for (let y = h * 0.62; y < h; y += 22) {
    c.fillStyle = y % 44 === 0 ? '#5b4c42' : '#4a3d35';
    c.fillRect(0, y, w, 20);
  }
  c.fillStyle = '#261f1b';
  for (let i = 0; i < 10; i++) {
    c.fillRect(i * 88, h * 0.68, 8, h * 0.32);
  }

  const depthSrc = writeDepthGrid(200, 125, (_nx, ny) => {
    if (ny < 0.34) return 0.10;
    return 0.12 + 0.84 * Math.pow((ny - 0.34) / 0.66, 1.08);
  });

  return {
    id: 'harbor-pier',
    label: 'Harbor Pier',
    aspect: '16:10',
    focusX: 0.49,
    focusY: 0.41,
    aperture: 1.6,
    highlightBoost: 0.65,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

function paintMacroLeafScene() {
  const w = 640;
  const h = 800;
  const color = makeCanvas(w, h);
  const c = color.getContext('2d');

  const bg = c.createRadialGradient(w * 0.42, h * 0.34, 40, w * 0.5, h * 0.5, h * 0.72);
  bg.addColorStop(0, '#2a4d38');
  bg.addColorStop(0.55, '#152c22');
  bg.addColorStop(1, '#0b1612');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);

  const specks = [
    [94, 146, 9], [186, 114, 7], [488, 138, 10], [568, 224, 8],
    [130, 294, 8], [520, 342, 7], [78, 430, 6], [566, 466, 8],
    [252, 168, 6], [408, 198, 7],
  ];
  for (const [sx, sy, sr] of specks) {
    paintBokehLamp(c, sx, sy, sr, '#f2ffd9', 'rgba(162, 232, 128, 0.72)');
  }

  c.save();
  c.translate(w * 0.5, h * 0.48);
  c.rotate(-0.18);
  const lg = c.createLinearGradient(-120, -210, 120, 220);
  lg.addColorStop(0, '#4d9a5c');
  lg.addColorStop(0.5, '#2e7242');
  lg.addColorStop(1, '#1a492c');
  c.fillStyle = lg;
  c.beginPath();
  c.moveTo(0, -210);
  c.bezierCurveTo(165, -90, 148, 115, 0, 210);
  c.bezierCurveTo(-148, 115, -165, -90, 0, -210);
  c.closePath();
  c.fill();

  c.strokeStyle = 'rgba(202, 240, 178, 0.55)';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(0, -198);
  c.lineTo(0, 200);
  c.stroke();
  c.lineWidth = 1.6;
  for (let i = -140; i <= 130; i += 34) {
    const span = 110 - Math.abs(i) * 0.48;
    c.beginPath();
    c.moveTo(0, i);
    c.quadraticCurveTo(span * 0.55, i - 14, span, i - 36);
    c.moveTo(0, i);
    c.quadraticCurveTo(-span * 0.55, i - 14, -span, i - 36);
    c.stroke();
  }

  const beads = [[-36, -54, 18], [46, 18, 22], [-18, 84, 14], [24, -104, 11]];
  for (const [bx, by, br] of beads) {
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    c.beginPath();
    c.ellipse(bx + 4, by + 6, br * 0.95, br * 0.85, 0, 0, Math.PI * 2);
    c.fill();
    const bgBead = c.createRadialGradient(bx - br * 0.35, by - br * 0.35, 1, bx, by, br);
    bgBead.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    bgBead.addColorStop(0.28, 'rgba(186, 240, 210, 0.52)');
    bgBead.addColorStop(0.85, 'rgba(42, 92, 62, 0.45)');
    bgBead.addColorStop(1, 'rgba(220, 255, 232, 0.72)');
    c.fillStyle = bgBead;
    c.beginPath();
    c.arc(bx, by, br, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  c.fillStyle = '#255036';
  c.beginPath();
  c.moveTo(w + 10, h + 10);
  c.quadraticCurveTo(468, 566, 388, 648);
  c.quadraticCurveTo(436, 760, 420, h + 10);
  c.closePath();
  c.fill();

  const depthSrc = writeDepthGrid(160, 200, (nx, ny) => {
    let z = 0.09 + 0.04 * ny;
    const fx = (nx - 0.5) / 0.26;
    const fy = (ny - 0.48) / 0.27;
    const fr2 = fx * fx + fy * fy;
    if (fr2 < 1) {
      z = Math.max(z, 0.59 + 0.08 * Math.sqrt(1 - fr2));
    }
    const lx = (nx - 0.96) / 0.36;
    const ly = (ny - 0.94) / 0.26;
    if (lx * lx + ly * ly < 1) {
      z = Math.max(z, 0.94);
    }
    return z;
  });

  return {
    id: 'macro-leaf',
    label: 'Macro Leaf',
    aspect: '4:5',
    focusX: 0.50,
    focusY: 0.48,
    aperture: 1.8,
    highlightBoost: 0.7,
    src: color.toDataURL('image/png'),
    depthSrc,
  };
}

export function createOfflineSamples() {
  return [
    paintNightLensScene(),
    paintHarborPierScene(),
    paintMacroLeafScene(),
  ];
}
