// SVG symbols use local coordinates. Each topology specifies its own electrical nodes.
window.drawWorkbenchSchematic = function (svg, topo, cfg) {
  const text = (x, y, value, anchor = 'middle', cls = 'comp-lbl') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${value}</text>`;
  const path = (d, cls = '') => `<path d="${d}" class="${cls}" fill="none" stroke="#23364a" stroke-width="2" stroke-linejoin="round"/>`;
  // Component artwork and X-ray markers from VectraSPICE Studio's LIB and flowMarkers.
  const studioSymbols = (() => {
    const path=d=>`<path d="${d}"/>`;
    const bipolar=pnp=>path('M-40 0H-10M-10 -20V20M-10 -10 20 -28V-40M-10 10 20 28V40')+(pnp?'<path d="m1 16 10 1-5 8Z" fill="currentColor"/>':'<path d="m16 26-10-1 5-8Z" fill="currentColor"/>');
    const resistorTrace='M-40 0H-26l5 -9 8 18 8 -18 8 18 8 -18 8 18 5 -9H40';
    return {
    resistor: path(resistorTrace),
    capacitor: path('M-40 0H-6M-6 -20V20M6 -20V20M6 0H40'),
    opamp: path('M-60 -20H-35M-60 20H-35M-35 -42V42L40 0ZM40 0H60M-28 -20H-16M-28 20H-16M-22 14V26'),
    npn: bipolar(false),
    ground: path('M0 -20V0M-20 0H20M-13 8H13M-6 16H6')
    };
  })();
  const nativeShape = (type, transform) =>
    `<g class="comp-stroke" transform="${transform}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${studioSymbols[type]}</g>`;
  const poly = points => points.map(p => `${p.x},${p.y}`).join(' ');
function flowMarkers(kind, points, width, duration){
 const coords=poly(points);
 return `<g class="xr-markers ${kind}" style="animation-duration:${duration}s"><polyline class="xr-rim" points="${coords}" stroke-width="${Number(width)+2.8}"/><polyline class="xr-core" points="${coords}" stroke-width="${width}"/></g>`;
}
  const ground = (x,y) => nativeShape('ground', `translate(${x} ${y + 5}) scale(.46 .25)`);
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="3.1" fill="#23364a"/>`;
  const part = (key, x, y, shape, label, width, height) =>
    `<g transform="translate(${x} ${y})" class="sch-comp" data-comp="${key}" role="button" tabindex="0" aria-label="Select ${cfg.comps[key].name}">
      <rect class="hit-box" x="${-width/2}" y="${-height/2}" width="${width}" height="${height}" rx="4" fill="transparent" stroke="transparent"/>
      ${shape}${label}</g>`;
  const positions = {};
  const resistor = (key, x, y, name, vertical = false) => {
    positions[key] = [x, y];
    const symbol = nativeShape('resistor', 'scale(.7)');
    const label = key === 'RL' ? '<tspan id="schLblRL"></tspan>' : name;
    return part(key, x, y, vertical ? `<g transform="rotate(90)">${symbol}</g>` : symbol,
      vertical ? text(16, 4, label, 'start') : text(0, -16, label), vertical ? 24 : 60, vertical ? 60 : 26);
  };
  const cap = (x, y, vertical) => {
    positions.C1 = [x, y];
    const symbol = nativeShape('capacitor', 'scale(.375 .5)');
    return part('C1', x, y, vertical ? `<g transform="rotate(90)">${symbol}</g>` : symbol,
      vertical ? text(17, 4, cfg.c1Lbl, 'start') : text(0, -15, cfg.c1Lbl), 34, 30);
  };
  let wires, input, output, parts, grounds, junctions, caption;
  if (topo === 'lpf') {
    input = [32, 148]; output = [508, 164];
    // Endpoints follow each branch's positive conventional-current reference.
    // Empty branch names denote ideal voltage probes or op-amp inputs.
    wires = [
      ['input',32,148,100,148], ['input',156,148,198,148], ['',198,148,244,148],
      ['input',198,148,198,96], ['feedback',198,96,198,51], ['feedback',198,51,265,51],
      ['feedback',321,51,386,51], ['feedback',386,51,386,96],
      ['cap',198,96,278,96], ['cap',308,96,386,96], ['input',386,96,386,164],
      ['driver',330,164,386,164], ['load',386,164,446,164], ['',446,164,508,164],
      ['',244,180,217,180], ['',217,180,217,228], ['load',446,164,446,174], ['load',446,230,446,239]
    ];
    positions.U1 = [287, 164];
    parts = resistor('R1',128,148,cfg.r1Lbl) + resistor('R2',293,51,cfg.r2Lbl) + cap(293,96,false)
      + part('U1',287,164,nativeShape('opamp','scale(.716666667 .8)'),text(0,52,'U1 TL072'),91,70)
      + resistor('RL',446,202,'',true);
    grounds = ground(217,228) + ground(446,239);
    junctions = [[198,148],[198,96],[386,96],[386,164],[446,164]];
    caption = 'Inverting filter · TL072 supply ±12 V';
  } else if (topo === 'rc') {
    input = [42,102]; output = [506,102];
    wires = [
      ['input',42,102,147,102], ['input',203,102,271,102], ['load',271,102,425,102],
      ['',425,102,506,102], ['cap',271,102,271,151], ['cap',271,181,271,221],
      ['load',425,102,425,140], ['load',425,196,425,221]
    ];
    parts = resistor('R1',175,102,cfg.r1Lbl) + cap(271,166,true) + resistor('RL',425,168,'',true);
    grounds = ground(271,221) + ground(425,221);
    junctions = [[271,102],[425,102]];
    caption = 'Loaded RC network · output across C1 and RL';
  } else {
    input = [32,148]; output = [506,112];
    wires = [
      ['input',32,148,96,148], ['input',152,148,217,148],
      ['collector',257,112,257,123], ['rc',257,112,257,101], ['rc',257,45,257,33],
      ['output',257,112,359,112], ['load',359,112,445,112], ['',445,112,506,112],
      ['emitter',257,173,257,228], ['cap',359,112,359,157], ['cap',359,187,359,228],
      ['load',445,112,445,144], ['load',445,200,445,228]
    ];
    positions.U1 = [237,148];
    parts = resistor('R1',124,148,cfg.r1Lbl) + resistor('R2',257,73,cfg.r2Lbl,true)
      + part('U1',237,148,nativeShape('npn','translate(6.666667 0) scale(.666666667 .625)'),text(-12,53,'Q1 2N2222','end'),55,54)
      + cap(359,172,true) + resistor('RL',445,172,'',true);
    grounds = ground(257,228) + ground(359,228) + ground(445,228)
      + path('M247 33H267') + text(257,23,'VCC (AC ground)');
    junctions = [[257,112],[359,112],[445,112]];
    caption = 'Common emitter · small-signal equivalent · DC bias omitted';
  }
  const terminal = ([x,y], name, cls, color) => `<circle cx="${x}" cy="${y}" r="4" fill="white" stroke="${color}" stroke-width="2"/>`
    + text(x,y-13,name,'middle',cls);
  const halos = Object.entries(positions).filter(([key]) => key !== 'C1').map(([key,[x,y]]) =>
    `<circle id="thHalo${key}" cx="${x}" cy="${y}" r="26" class="thermal-halo"/>`).join('');
  const [cx,cy] = positions.C1;
  const conductors = wires.map(([,x,y,endX,endY]) => path(`M${x} ${y}L${endX} ${endY}`)).join('');
  const flowTracks = wires.map(([branch,x,y,endX,endY]) => {
    if (!branch) return '';
    const length = Math.hypot(endX - x, endY - y);
    const angle = Math.atan2(endY - y, endX - x) * 180 / Math.PI;
    const arrow = length >= 34 ? `<path class="xr-arrow" d="M5 0-4 -5.5-1.5 0-4 5.5Z"/>` : '';
    return `<g transform="translate(${x} ${y}) rotate(${angle})" data-flow="${branch}" data-length="${length}">
      <path d="M0 0H${length}" class="flow-track"/>
      ${flowMarkers('xr-flow', [{x:0,y:0},{x:length,y:0}], 2.5, 1)}${arrow}</g>`;
  }).join('');
  svg.querySelector('#schDrawing').innerHTML =
    text(12,267,caption,'start','t-muted') + conductors + grounds
    + `<g id="schThermalGroup">${halos}</g><g id="voltXrayGroup" aria-hidden="true">
      ${flowTracks}<g transform="translate(396 16)"><use href="#voltArrow" class="flow-arrow"/>
      ${text(12,4,topo === 'bjt' ? 'AC signal current' : 'Conventional current','start','flow-key')}</g></g>`
    + parts + junctions.map(([x,y]) => dot(x,y)).join('')
    + text(input[0], input[1]+21, '<tspan id="schDriveValue"/>', 'start')
    + terminal(input,'Vin','t-cobalt','#2563eb') + terminal(output,'Vout','t-teal','#00817b')
    + `<path id="schOpenC1Marker" class="hidden fault-blink" transform="translate(${cx} ${cy})" d="M-11 -11L11 11M11 -11L-11 11" stroke="#dc2626" stroke-width="3"/>`
    + '<path d="M12 279H548" stroke="#dce6e7"/>'
    + '<g id="voltBadgesGroup">'
    + text(189,299,'Vout  <tspan id="badgeVout"/>','start','t-teal') + '</g>'
    + '<g id="schDiffProbeGroup" class="hidden">' + text(548,299,'<tspan id="badgeDiff"/>','end','t-violet') + '</g>';
};
