/* VectraSPICE live workbench: circuit model, schematic/breadboard sync, scope, Bode and cursor renderer. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let allowCurrentMotion = true;

  const DEFAULTS = { RL: 2000, freq: 1000, amp: 2.0 };
  const BJT = { gm: 0.006, rPi: 20000 };

  const state = {
    topo: 'lpf',          // 'lpf' | 'rc' | 'bjt'
    wave: 'sine',         // 'sine' | 'square'
    running: false,
    hasRun: false,
    voltXray: true,
    thermalMap: true,
    diffProbe: false,
    fault: 'normal',      // 'normal' | 'open_c1' | 'short_rl' | 'float_rail'
    poee: 'predict',     // 'predict' | 'simulate' | 'explain' | 'verify'
    analyzerTab: 'scope', // 'scope' | 'bode' | 'netlist'
    selectedComp: 'R2',
    RL: DEFAULTS.RL,      // ohms
    freq: DEFAULTS.freq,  // Hz
    amp: DEFAULTS.amp,    // Vpk
    phaseTick: Math.PI / 4,
    visible: true,
    hoverX: null,         // canvas-local X in CSS px when hovering
    benchCsv: null,       // Capture time in seconds, CH2 in volts
    csvMessage: '',
  };

  const COMP_OPTIONS = {
    R1: [470, 1000, 2200, 4700, 10000, 22000],
    R2: [1000, 2200, 4700, 10000, 22000],
    C1: [1e-9, 4.7e-9, 10e-9, 22e-9, 47e-9, 100e-9],
  };
  const DEFAULT_TOPO_PARAMS = {
    lpf: { R1: 1000, R2: 4700, C1: 10e-9 },
    rc: { R1: 1000, R2: 1000, C1: 47e-9 },
    bjt: { R1: 10000, R2: 2200, C1: 100e-9 },
  };
  const fmtCapShort = (c) => {
    const nf = c * 1e9;
    return nf >= 10 ? `${Math.round(nf)}nF` : `${nf.toFixed(1).replace(/\.0$/, "")}nF`;
  };
  const fmtCapCode = (c) => {
    const pf = Math.round(c * 1e12);
    const str = String(pf);
    return str.slice(0, 2) + String(str.length - 2);
  };
  const fmtResShort = (r) => (r >= 1000 ? `${(r / 1000).toFixed(1).replace(/\.0$/, "")}kΩ` : `${r}Ω`);
  const fmtSpiceVal = (r) => (r >= 1000 ? `${Number((r / 1000).toFixed(2))}k` : `${r}`);

  const TOPOLOGIES = {
    lpf: {
      title: 'Schematic — Active Low-Pass Filter',
      activeLbl: 'TL072',
      schActiveLbl: 'U1 TL072',
      r1Lbl: 'R1 1.0kΩ',
      r2Lbl: 'R2 4.7kΩ',
      bbR2Lbl: 'R2',
      c1Lbl: 'C1 10nF',
      capCode: '103',
      R1: 1000, R2: 4700, C1: 10e-9,
      eq: 'H(jω) = −(R2 / R1) / (1 + jω·R2·C1)',
      lesson: {
        question: 'If the input rises from 1 kHz to 10 kHz, what happens to the gain magnitude?',
        choices: ['Gain increases', 'Gain decreases'], answer: 1,
        settings: ['1 kHz', '10 kHz'], values: [1000, 10000],
        quantity: 'Gain magnitude', units: 'V/V',
        method: 'Use a sine wave and a connected C1. Compare the gain at two frequencies with the same components and load.',
        explain: 'Use your two gains to explain how the impedance of C1 changes the feedback path.',
        transfer: 'Predict how a larger C1 moves the cutoff. Select C1 on the schematic, change its value, and check the cutoff in the readouts.',
        read: m => m.gainMag,
      },
      comps: {
        R1: { name: 'R1 — Input Resistor', val: '1.0 kΩ', desc: 'Establishes input impedance and sets inverting gain denominator (Av = -R2/R1).' },
        R2: { name: 'R2 — Feedback Resistor', val: '4.7 kΩ', desc: 'Sets the closed-loop DC gain (−R2/R1) and forms the pole with C1.' },
        C1: { name: 'C1 — Feedback Capacitor', val: '10 nF', desc: 'Shunts high-frequency signals around R2. The gain falls at 20 dB per decade above the pole.' },
        U1: { name: 'U1 — TL072 Op-Amp', val: '±12V Rail', desc: 'Maintains virtual ground at inverting node V- while driving load RL with low output impedance.' },
        RL: { name: 'RL — Load Resistor', val: 'Variable', desc: 'External load resistance. Decreasing RL below 400 Ω increases output current and thermal dissipation.' },
      },
    },
    rc: {
      title: 'Schematic — RC Transient Step Network',
      activeLbl: 'BUFFER',
      schActiveLbl: 'U1 BUF',
      r1Lbl: 'R1 1.0kΩ',
      r2Lbl: 'R2 1.0kΩ',
      bbR2Lbl: 'R2',
      c1Lbl: 'C1 47nF',
      capCode: '473',
      R1: 1000, R2: 1000, C1: 47e-9,
      eq: 'H(jω) = (RL || Zc) / (R1 + (RL || Zc))',
      lesson: {
        question: 'If the load drops from 2 kΩ to 500 Ω, will the capacitor reach 63.2% of its final step change sooner or later?',
        choices: ['Sooner', 'Later'], answer: 0,
        settings: ['2 kΩ', '500 Ω'], values: [2000, 500],
        quantity: 'Model time constant', units: 'µs',
        method: 'Compare two loads with a 1 kHz step waveform. Inspect the output edge and read the model time constant for each load.',
        explain: 'Which load gave the shorter time constant? Explain the change using the resistance seen by C1.',
        transfer: 'With the load fixed, predict what a larger C1 does to the time constant. Change C1 and inspect its time constant and the output edge.',
        read: m => m.tau * 1e6,
      },
      comps: {
        R1: { name: 'R1 — Series Resistor', val: '1.0 kΩ', desc: 'Limits charging current into C1 and defines the primary RC time constant τ = (R1||RL)·C1.' },
        C1: { name: 'C1 — Storage Capacitor', val: '47 nF', desc: 'Integrates input energy; voltage cannot change instantaneously across its plates.' },
        RL: { name: 'RL — Load Resistor', val: 'Variable', desc: 'Loads the RC divider, lowering both passband amplitude and effective time constant.' },
      },
    },
    bjt: {
      title: 'Schematic — Common-Emitter BJT Stage',
      activeLbl: '2N2222',
      schActiveLbl: 'Q1 2N2222',
      r1Lbl: 'RB 10kΩ',
      r2Lbl: 'RC 2.2kΩ',
      bbR2Lbl: 'RC',
      c1Lbl: 'C1 100nF',
      capCode: '104',
      R1: 10000, R2: 2200, C1: 100e-9,
      eq: 'Vout/Vin = −gm · [rπ/(RB + rπ)] · (RC || RL) / (1 + jω/ωp)',
      lesson: {
        question: 'At 100 Hz, what happens to gain magnitude when the collector load RL drops from 2 kΩ to 500 Ω?',
        choices: ['Gain increases', 'Gain decreases'], answer: 1,
        settings: ['2 kΩ', '500 Ω'], values: [2000, 500],
        quantity: 'Gain magnitude', units: 'V/V',
        method: 'Use a 100 Hz sine input. Compare the input and collector waveforms with each load and read the gain magnitude.',
        explain: 'Use the two gains to explain what changes when RL is placed in parallel with the collector resistor. How do the traces show inversion?',
        transfer: 'Predict how increasing RC changes the gain at 100 Hz. Keep RL fixed, change RC, and compare the new amplitude with the original.',
        read: m => m.gainMag,
      },
      comps: {
        R1: { name: 'RB — Base Input Resistor', val: '10 kΩ', desc: 'Forms an input divider with the 20 kΩ small-signal base resistance.' },
        R2: { name: 'RC — Collector Load', val: '2.2 kΩ', desc: 'Converts collector current swings (ic) into inverted output voltage swings.' },
        C1: { name: 'C1 — Collector Shunt Capacitor', val: '100 nF', desc: 'Forms the output pole with RC in parallel with RL.' },
        U1: { name: 'Q1 — 2N2222 NPN BJT', val: 'β = 120', desc: 'Linearized at gm = 6 mS and rπ = 20 kΩ. Increasing base voltage increases collector current and lowers collector voltage.' },
        RL: { name: 'RL — Output Load', val: 'Variable', desc: 'Appears in parallel with collector resistor RC, directly scaling small-signal AC gain.' },
      },
    },
  };

  const ALERTS = {
    open_c1: 'C1 is open. Removing this capacitor removes the modeled low-pass pole.',
    float_rail: 'Ground jumper open. The workbench requires a connected reference to calculate this circuit.'
  };

  // ---------------------------------------------------------------------
  // Circuit model
  // ---------------------------------------------------------------------
  function firstOrder(dcGain, fc, basePhase, fault) {
    if (fault === 'open_c1') {
      return { dcGain, gainMag: dcGain, phaseDeg: basePhase === 0 ? 0 : -180, fc: Infinity, basePhase };
    }
    const ratio = state.freq / fc;
    return {
      dcGain,
      gainMag: dcGain / Math.sqrt(1 + ratio * ratio),
      phaseDeg: basePhase - (Math.atan(ratio) * 180) / Math.PI,
      fc,
      basePhase,
    };
  }

  function previewModel() {
    if (state.hasRun) return computeCircuit();
    return { idle: true, RL: state.fault === 'short_rl' ? 10 : state.RL, missingReference: state.fault === 'float_rail' };
  }

  function computeCircuit(fault = state.fault) {
    const cfg = TOPOLOGIES[state.topo];
    const RL = fault === 'short_rl' ? 10 : state.RL;
    if (fault === 'float_rail') return { RL, missingReference: true };
    let r;

    if (state.topo === 'lpf') {
      const dcGain = cfg.R2 / cfg.R1;
      r = firstOrder(dcGain, 1 / (2 * Math.PI * cfg.R2 * cfg.C1), -180, fault);
    } else if (state.topo === 'rc') {
      const rEff = (cfg.R1 * RL) / (cfg.R1 + RL);
      r = firstOrder(RL / (cfg.R1 + RL), 1 / (2 * Math.PI * rEff * cfg.C1), 0, fault);
    } else {
      const rcParRl = (cfg.R2 * RL) / (cfg.R2 + RL);
      const inputDivider = BJT.rPi / (cfg.R1 + BJT.rPi);
      r = firstOrder(BJT.gm * inputDivider * rcParRl, 1 / (2 * Math.PI * rcParRl * cfg.C1), -180, fault);
    }

    const square = state.wave === 'square';
    const tau = fault === 'open_c1' ? 0 : 1 / (2 * Math.PI * r.fc);
    const halfPeriod = 0.5 / state.freq;
    const swing = tau ? Math.tanh(halfPeriod / (2 * tau)) : 1;
    const limit = fault === 'short_rl' && state.topo === 'lpf' ? 0.4 : 11.2;
    const target = Math.min(limit, state.amp * r.dcGain);
    const flat = !tau;
    const voutPk = square ? target * (flat ? 1 : swing) : Math.min(limit, state.amp * r.gainMag);
    const voutRms = square
      ? target * Math.sqrt(flat ? 1 : Math.max(0, 1 - 2 * tau * swing / halfPeriod))
      : voutPk / Math.SQRT2;
    const vinRms = square ? state.amp : state.amp / Math.SQRT2;
    const iLoad = voutRms / RL;
    const pRL_mW = ((voutRms * voutRms) / RL) * 1000;
    let seriesRms = vinRms;
    if (state.topo === 'bjt') seriesRms *= cfg.R1 / (cfg.R1 + BJT.rPi);
    if (state.topo === 'rc') {
      const cross = square
        ? state.amp * target * (flat ? 1 : 1 - 2 * tau * swing / halfPeriod)
        : vinRms * voutRms * Math.cos(r.phaseDeg * Math.PI / 180);
      seriesRms = Math.sqrt(Math.max(0, vinRms ** 2 + voutRms ** 2 - 2 * cross));
    }
    const pR1_mW = ((seriesRms * seriesRms) / cfg.R1) * 1000;
    const pR2_mW = ((voutRms * voutRms) / cfg.R2) * 1000;

    // Differential voltage between Vin and Vout (phasor magnitude)
    const phaseRad = (r.phaseDeg * Math.PI) / 180;
    const diffRe = state.amp - voutPk * Math.cos(phaseRad);
    const diffIm = -voutPk * Math.sin(phaseRad);
    const vDiffPk = square ? state.amp + voutPk : Math.hypot(diffRe, diffIm);
    const differentialPeak = square && flat && state.topo === 'rc'
      ? Math.abs(state.amp - voutPk) : vDiffPk;



    return {
      ...r,
      RL, limit,
      voutPk,
      voutRms,
      vDiffPk: differentialPeak,
      tau,
      gainDb: 20 * Math.log10(Math.max(0.001, r.gainMag)),
      iLoad,
      pRL_mW,
      pR1_mW,
      pR2_mW,
    };
  }

  // ---------------------------------------------------------------------
  // Formatting helpers
  // ---------------------------------------------------------------------
  function fmtPower(mW) {
    if (mW > 0 && mW < 0.00001) return (mW * 1e6).toPrecision(2) + ' nW';
    if (mW > 0 && mW < 1) return (mW * 1000).toPrecision(2) + ' µW';
    return mW.toFixed(1) + ' mW';
  }
  const fmtVoltage = v => Math.abs(v) < 0.1 ? (v * 1000).toFixed(1) + ' mV' : v.toFixed(2) + ' V';
  const fmtOhms = (r) => (r >= 1000 ? `${(r / 1000).toFixed(2)} kΩ` : `${r} Ω`);
  const fmtHz = (f) => (f >= 1000 ? `${(f / 1000).toFixed(1)} kHz` : `${f} Hz`);
  const fmtTime = (s) => (s < 1e-3 ? `${(s * 1e6).toPrecision(3)} µs` : `${(s * 1e3).toPrecision(3)} ms`);
  const fmtCurrent = (a) => (a >= 1 ? `${a.toFixed(2)} A` : a >= 1e-3 ? `${(a * 1e3).toFixed(2)} mA` : `${(a * 1e6).toFixed(0)} µA`);

  function setPressed(selector, isOn) {
    document.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-pressed', String(isOn(b))));
  }

  function setSliderFill(input) {
    const pct = ((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
    input.style.setProperty('--fill', `${pct}%`);
  }

  // ---------------------------------------------------------------------
  // Workbench rendering
  // ---------------------------------------------------------------------
  // Studio breadboard resistor colour code.
const BANDC=['#111','#7a4a1f','#d32f2f','#f57c00','#fbc02d','#2e7d32','#1565c0','#7b1fa2','#757575','#fafafa'];
function bands(R){if(!(R>0))return null;let e=Math.floor(Math.log10(R))-1,sig=Math.round(R/10**e);if(sig>=100){sig=Math.round(sig/10);e++}const mult=e>=0&&e<=9?BANDC[e]:e===-1?'#c9a227':'#b0b0b0';return[BANDC[Math.floor(sig/10)%10],BANDC[sig%10],mult,'#c9a227']}
  const previewSweep = { min: 100, max: 100000 };
  function renderSourceLabel() {
    const bode = state.analyzerTab === 'bode';
    const wave = state.wave === 'square' ? 'Square' : 'Sine';
    $('schDriveValue').textContent = bode ? 'AC 1 V' : `${wave} · ${fmtVoltage(state.amp)} peak · ${fmtHz(state.freq)}`;
    const range = $('previewSweepRange');
    range.classList.toggle('hidden', !bode);
    range.textContent = bode ? `AC sweep · ${fmtHz(previewSweep.min)} – ${fmtHz(previewSweep.max)}` : '';
  }

  function renderSymbols(cfg) {
    $('schTitle').textContent = cfg.title;
    $('bbActiveLbl').textContent = cfg.activeLbl;
    const svg = $('schematicSvg');
    if (svg.dataset.topo !== state.topo) {
      window.drawWorkbenchSchematic(svg, state.topo, cfg);
      svg.dataset.topo = state.topo;
      svg.setAttribute('aria-label', cfg.title);
      $('bbLblR1').textContent = state.topo === 'bjt' ? 'RB' : 'R1';
      $('bbLblR2').textContent = cfg.bbR2Lbl;
      $('bbCapCode').textContent = cfg.capCode;
      $('bbDip').classList.toggle('hidden', state.topo === 'bjt');
      $('bbTo92').classList.toggle('hidden', state.topo !== 'bjt');
      document.querySelectorAll('.bb-comp').forEach(el =>
        el.classList.toggle('hidden', !cfg.comps[el.dataset.comp]));
      if (!cfg.comps[state.selectedComp]) state.selectedComp = 'C1';
      selectComponent(state.selectedComp);
    }
    renderSourceLabel();
    const effectiveLoad = state.fault === 'short_rl' ? 10 : state.RL;
    for (const [key, ohms] of [['R1', cfg.R1], ['R2', cfg.R2], ['RL', effectiveLoad]]) {
      const colors = bands(ohms);
      document.querySelectorAll('#breadboardSvg [data-comp="' + key + '"] [data-band]').forEach(band =>
        band.setAttribute('fill', colors[Number(band.dataset.band)]));
    }
    $('schLblRL').textContent = 'RL ' + fmtOhms(state.fault === 'short_rl' ? 10 : state.RL);
    $('sliderRL').disabled = state.fault === 'short_rl';
    $('valRL').textContent = fmtOhms(state.fault === 'short_rl' ? 10 : state.RL);
    $('valFreq').textContent = fmtHz(state.freq);
    $('valAmp').textContent = `${fmtVoltage(state.amp)}pk`;
    ['sliderRL', 'sliderFreq', 'sliderAmp'].forEach((id) => setSliderFill($(id)));
  }

  let flowTracks = [];
  let flowGroup;
  let flowModel;
  let schematicVisible = true;

  // Positive signs follow the reference direction assigned to each wire segment.
  function sampleBranchCurrents(m) {
    const {vin, vout} = evalScopeSignals(state.phaseTick, m);
    const cfg = TOPOLOGIES[state.topo];
    const load = vout / m.RL;
    if (state.topo === 'rc') {
      const input = (vin - vout) / cfg.R1;
      return {input, cap: input - load, load};
    }
    if (state.topo === 'bjt') {
      const input = vin / (cfg.R1 + BJT.rPi);
      const collector = BJT.gm * BJT.rPi * input;
      const rc = vout / cfg.R2;
      const output = -collector - rc;
      return {input, collector, emitter: input + collector, rc, output, cap: output - load, load};
    }
    const input = vin / cfg.R1;
    const feedback = -vout / cfg.R2;
    return {input, feedback, cap: input - feedback, driver: load - input, load};
  }

  function drawCurrentFlow(elapsed) {
    if (!flowModel || !state.voltXray || state.fault === 'float_rail') return;
    const currents = sampleBranchCurrents(flowModel);
    // Compress the speed range so both microamp and milliamp branches are readable.
    for (const track of flowTracks) {
      const current = currents[track.branch];
      const active = Math.abs(current) > 1e-9 && !(track.branch === 'cap' && state.fault === 'open_c1');
      track.el.style.visibility = active ? '' : 'hidden';
      if (!active) continue;
      const direction = Math.sign(current);
      const speed = 12 + Math.min(85, 17 * Math.log1p(Math.abs(current) * 1e6));
      track.offset = (track.offset - direction * speed * elapsed) % 20;
      track.markers.style.strokeDashoffset = String(track.offset);
      if (track.arrow) track.arrow.setAttribute('transform', `translate(${track.length / 2} 0) scale(${direction} .85)`);

    }
  }

  function renderVolt(m) {
    const show = state.voltXray && !m.idle ? '' : 'none';
    const xray = $('voltXrayGroup');
    xray.style.display = !m.idle && state.voltXray && !m.missingReference ? '' : 'none';
    $('voltBadgesGroup').style.display = show;
    $('schDiffProbeGroup').classList.toggle('hidden', m.idle || !state.diffProbe);
    if (m.idle) { flowModel = null; return; }
    flowModel = m;
    if (flowGroup !== xray) {
      flowGroup = xray;
      flowTracks = Array.from(xray.querySelectorAll('[data-flow]'), el => ({
        el, branch: el.dataset.flow, length: Number(el.dataset.length),
        markers: el.querySelector('.xr-markers'), arrow: el.querySelector('.xr-arrow'), offset: 0
      }));
    }
    drawCurrentFlow(0);
    $('badgeVout').textContent = m.missingReference ? '—' : `${fmtVoltage(m.voutPk)}pk`;

    $('badgeDiff').textContent = m.missingReference ? '—' : `ΔV ${fmtVoltage(m.vDiffPk)}pk`;
  }

  function renderThermal(m) {
    const display = state.thermalMap && !m.idle && !m.missingReference ? '' : 'none';
    for (const id of ['schThermalGroup', 'bbThermalGroup', 'thermalReadout']) {
      $(id).style.display = display;
    }
    if (!state.thermalMap || m.idle || m.missingReference) return;

    const activeStage = state.topo !== 'rc';
    for (const id of ['bbThHaloR2', 'bbThHaloU1']) {
      $(id).classList.toggle('hidden', !activeStage);
    }
    const bjt = state.topo === 'bjt';
    if (activeStage) {
      for (const id of ['bbThHaloU1', 'thHaloU1']) $(id).classList.toggle('hidden', bjt);
    }
    const parts = [['R1', m.pR1_mW]];
    if (activeStage) {
      parts.push(['R2', m.pR2_mW]);
      if (!bjt) parts.push(['U1', Math.max(8, (m.pRL_mW + m.pR2_mW) * 0.45)]);
    }
    parts.push(['RL', m.pRL_mW]);
    const peak = Math.max(...parts.map(([, power]) => power));
    const values = parts.map(([key, power]) => {
      const highest = peak > 0 && power === peak;
      const overRating = key === 'RL' && power > 250;
      const color = overRating ? '#b91c1c' : highest ? '#b45309' : '#d6a23a';
      for (const prefix of ['thHalo', 'bbThHalo']) {
        const halo = $(prefix + key);
        halo.setAttribute('fill', color);
        halo.setAttribute('fill-opacity', highest ? '0.28' : '0.12');
        halo.setAttribute('stroke', color);
        halo.setAttribute('stroke-width', highest ? '3.5' : '1.3');
        halo.setAttribute('stroke-dasharray', highest ? 'none' : '3 4');
        halo.setAttribute('opacity', power > 0 ? '1' : '0');
      }
      const name = bjt ? ({R1: 'RB', R2: 'RC'}[key] || key) : key;
      const value = fmtPower(power);
      return `<span class="thermal-value" style="--mark:${color}">${name} ${value}${highest ? ' · highest' : ''}${overRating ? ' · over 250 mW' : ''}</span>`;
    });
    if (bjt) values.push('<span>Q1 dissipation requires DC bias</span>');
    $('thermalValues').innerHTML = values.join('');
  }

  function comparingOpenC1() {
    return state.topo === 'bjt' && state.fault === 'open_c1';
  }

  function renderFaults(m) {
    $('bbFaultWire').classList.toggle('hidden', state.fault !== 'float_rail');
    $('bbGndJumper').classList.toggle('hidden', state.fault === 'float_rail');
    $('bbOpenC1Marker').classList.toggle('hidden', state.fault !== 'open_c1');
    $('schOpenC1Marker').classList.toggle('hidden', state.fault !== 'open_c1');

    const overload = m.pRL_mW > 250;
    let msg = ALERTS[state.fault] || '';
    if (!m.idle && state.fault === 'short_rl') {
      msg = `Effective RL = 10 Ω. Load current ${fmtCurrent(m.iLoad)} RMS, load power ${fmtPower(m.pRL_mW)}.`;
      if (state.topo === 'lpf') msg += ' The preview limits the output amplitude to 0.40 V peak (40 mA peak into 10 Ω).';
    }
    $('compareAt10k').classList.toggle('hidden', !comparingOpenC1() || state.freq === 10000);
    if (overload) {
      msg += `${msg ? ' ' : ''}Load-power warning: load RL dissipates ${fmtPower(m.pRL_mW)}, above the 250 mW rating of a 1/4 W resistor.`;
    }
    $('voltAlertBanner').classList.toggle('hidden', !msg);
    $('voltAlertMsg').textContent = msg;
    return overload;
  }

  function renderTelemetry(m, overload) {
    if (m.idle || m.missingReference) {
      for (const id of ['metVout', 'metGain', 'metPhase', 'metPower', 'valILoad']) $(id).textContent = '—';
      $('metPower').classList.remove('is-hot');
    } else {
      $('metVout').textContent = `${fmtVoltage(m.voutPk * 2)} / ${fmtVoltage(m.voutRms)}`;
      const fcTxt = state.fault === 'open_c1' ? 'open' : `${(m.fc / 1000).toFixed(2)}kHz`;
      $('metGain').textContent = `${m.gainDb >= 0 ? '+' : ''}${m.gainDb.toFixed(1)} dB${state.fault === 'short_rl' && state.topo === 'lpf' ? ' (small-signal)' : ''} / ${fcTxt}`;
      $('metPhase').textContent = `${m.phaseDeg.toFixed(1)}°`;
      $('metPower').textContent = `${fmtPower(m.pRL_mW)}`;
      $('metPower').classList.toggle('is-hot', overload);
      $('valILoad').textContent = fmtCurrent(m.iLoad);
    }
    const isScope = state.analyzerTab === 'scope';
    const isBode = state.analyzerTab === 'bode';
    $('legendVerify').classList.toggle('hidden', !isScope || state.poee !== 'verify');
    const comparison = !m.idle && isScope && comparingOpenC1();
    $('scopeOutputLabel').textContent = comparison ? 'CH2 V(out) − V(GND) · C1 open' : 'CH2 V(out) − V(GND)';
    const result = $('scopeFaultReading');
    result.classList.toggle('hidden', m.idle || !isScope || state.fault === 'normal');
    if (comparison) {
      const normal = computeCircuit('normal');
      const reading = x => fmtVoltage(x.voutPk) + ' peak' +
        (state.wave === 'sine' ? ' (' + x.phaseDeg.toFixed(1) + '°)' : '');
      result.textContent = `At ${fmtHz(state.freq)} · C1 connected ${reading(normal)} · C1 open ${reading(m)}`;
    } else if (!m.idle && isScope && state.fault !== 'normal') {
      result.textContent = m.missingReference ? 'Ground jumper open · no referenced output' :
        `${state.fault === 'short_rl' ? '10 Ω load' : 'C1 open'} · Vout ${fmtVoltage(m.voutPk)} peak · Load power ${fmtPower(m.pRL_mW)}`;
    }
    $('legendNormalC1').classList.toggle('hidden', !isScope || !comparingOpenC1());
    $('legendDiff').classList.toggle('hidden', !isScope || !state.diffProbe);
    $('legendPhase').classList.toggle('hidden', !isBode);
  }

  function renderPoeeBanner(cfg, m) {
    const el = $('poeeBanner');
    const lesson = cfg.lesson;
    const record = activityRecords[state.topo];
    const prediction = lesson.choices[record.prediction];
    const hasPair = record.readings.every(Number.isFinite);
    const next = (stage, label) => `<button type="button" class="study-next" data-stage="${stage}">${label} &rarr;</button>`;
    const evidence = lesson.settings.map((setting, i) => {
      const value = record.readings[i];
      return `<div><dt>${setting}</dt><dd>${Number.isFinite(value) ? Number(value.toPrecision(3)) + ' ' + lesson.units : '—'}</dd></div>`;
    }).join('');
    const pair = `<dl class="study-readings" aria-label="${lesson.quantity}">${evidence}</dl>`;
    $('studyNoteBox').hidden = state.poee !== 'explain';
    if ($('studyNote').value !== record.note) $('studyNote').value = record.note;
    if (state.poee === 'predict') {
      el.innerHTML = `<p class="study-question">${lesson.question}</p>
        <div class="predict">${lesson.choices.map((label,i) => `<button type="button" data-predict="${i}" aria-pressed="${record.prediction===i}">${label}</button>`).join('')}
        ${next('simulate','Test your prediction')}</div>`;
    } else if (state.poee === 'simulate') {
      el.innerHTML = `<p class="study-question">${lesson.method}</p>
        <div class="study-comparison"><div class="predict">${lesson.settings.map((label,i) => `<button type="button" data-measure="${i}">Run at ${label}</button>`).join('')}</div>
        <div><strong>${lesson.quantity}</strong>${pair}</div></div>
        <div class="study-foot"><span>${record.changed ? 'Other circuit settings changed. Take the second reading with this setup.' : 'Each run uses the normal circuit and the indicated input.'}</span>${next('explain','Explain your readings')}</div>`;
    } else if (state.poee === 'explain') {
      const feedback = !hasPair ? 'Take both readings in Simulate to compare them.' :
        prediction ? `Your prediction was “${prediction}”. ${record.prediction === lesson.answer ? 'The two model readings support it.' : 'Which reading would lead you to revise it?'}` :
        'Compare the two readings and describe the direction of the change.';
      el.innerHTML = `<p class="study-question">${lesson.explain}</p><div><strong>${lesson.quantity}</strong>${pair}</div>
        <p>${feedback}</p><details><summary>Show the circuit relationship</summary><span class="eq">${cfg.eq}</span></details>`;
    } else {
      if (m.idle || m.missingReference) {
        el.innerHTML = `<p class="study-question">${lesson.transfer}</p><p>${m.missingReference ? 'Clear the ground fault' : 'Press Run'} to compare a scope capture with the model.</p>`;
        return;
      }
      const csv = state.benchCsv;
      el.innerHTML = `
        <p class="study-question">${lesson.transfer}</p><span data-capture-label></span>
        <span class="wb-group">
          <button type="button" id="btnUploadVerifyCsv" class="verify-csv-btn">${csv ? "Replace CSV" : "Upload scope CSV"}</button>
          ${csv ? '<button type="button" id="btnClearVerifyCsv" class="mini-btn">Clear</button>' : ''}
          <span class="note-meta amber" data-capture-result></span>
          <span role="status" data-capture-message></span>
        </span>`;
      el.querySelector('[data-capture-label]').textContent = csv
        ? `${csv.name} · ${csv.points.length} samples · input rising at t = 0`
        : 'Dashed amber trace is synthetic. Upload time (s) and Vout (V), with the input rising at t = 0.';
      el.querySelector('[data-capture-result]').textContent = csv ? captureError(csv.points, m) : '';
      el.querySelector('[data-capture-message]').textContent = state.csvMessage;
    }
  }

  // Student entries are separate from circuit controls and survive refreshes in this tab.
  const activityRecords = {};
  const recordKey = 'vectra-guided-workbench-v1';
  for (const topology of Object.keys(TOPOLOGIES)) {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(recordKey + topology)); } catch {}
    activityRecords[topology] = {
      prediction: [0,1].includes(saved?.prediction) ? saved.prediction : null,
      note: typeof saved?.note === 'string' ? saved.note : '',
      readings: [0,1].map(i => Number.isFinite(saved?.readings?.[i]) ? saved.readings[i] : null),
      setup: typeof saved?.setup === 'string' ? saved.setup : '',
    };
  }

  function saveActivity() {
    try { sessionStorage.setItem(recordKey + state.topo, JSON.stringify(activityRecords[state.topo])); } catch {}
  }

  function setStage(stage) {
    state.poee = stage;
    setPressed('.poee-btn', b => b.dataset.poee === stage);
    updateWorkbench();
  }

  function measureSetting(index) {
    const cfg = TOPOLOGIES[state.topo], lesson = cfg.lesson;
    const record = activityRecords[state.topo];
    const isFilter = state.topo === 'lpf';
    state.wave = state.topo === 'rc' ? 'square' : 'sine';
    state.freq = isFilter ? lesson.values[index] : state.topo === 'rc' ? 1000 : 100;
    if (!isFilter) state.RL = lesson.values[index];
    state.fault = 'normal';
    $('faultSelect').value = 'normal';
    $('sliderFreq').value = state.freq;
    $('sliderRL').value = state.RL;
    setPressed('.wave-btn', b => b.dataset.wave === state.wave);
    const setup = JSON.stringify([cfg.R1, cfg.R2, cfg.C1, state.amp, isFilter ? state.RL : state.freq]);
    record.changed = Boolean(record.setup && record.setup !== setup);
    if (record.changed) record.readings = [null, null];
    record.setup = setup;
    setRunning(true);
    record.readings[index] = lesson.read(computeCircuit());
    saveActivity();
    setAnalyzerTab(isFilter ? 'bode' : 'scope');
    updateWorkbench();
  }

  function updateComponentInspector(m) {
    const cfg = TOPOLOGIES[state.topo];
    const info = cfg.comps[state.selectedComp] || cfg.comps.R2;
    $('inspTitle').textContent = info.name;
    $('inspVal').textContent = state.selectedComp === 'RL' ? fmtOhms(m.RL) : info.val;
    $('inspDesc').textContent = info.desc;
    const editRow = $('inspEditRow');
    const sel = $('inspSelect');
    const opts = COMP_OPTIONS[state.selectedComp];
    if (editRow && sel && opts && cfg.comps[state.selectedComp]) {
      editRow.classList.remove('hidden');
      const cur = cfg[state.selectedComp];
      sel.innerHTML = opts.map((v) => {
        const lbl = state.selectedComp === 'C1' ? fmtCapShort(v) : fmtResShort(v);
        return `<option value="${v}"${Math.abs(v - cur) < 1e-12 ? ' selected' : ''}>${lbl}</option>`;
      }).join('');
    } else if (editRow) {
      editRow.classList.add('hidden');
    }

    if (m.idle) { $('inspMeta').textContent = ''; return; }
    if (m.missingReference) {
      $('inspMeta').textContent = 'No circuit solution with the ground jumper open.';
      return;
    }
    let meta = `I(RL) = ${fmtCurrent(m.iLoad)} · Node Vout = ${fmtVoltage(m.voutPk)}pk`;
    if (state.selectedComp === 'R1') meta = `P(R1) = ${fmtPower(m.pR1_mW)} · Safe (<250 mW)`;
    else if (state.selectedComp === 'R2') meta = `P(${cfg.bbR2Lbl}) = ${fmtPower(m.pR2_mW)} · ${m.pR2_mW > 250 ? 'SOA EXCEEDED' : 'Safe (<250 mW)'}`;
    else if (state.selectedComp === 'RL') meta = `P(RL) = ${fmtPower(m.pRL_mW)} · ${m.pRL_mW > 250 ? 'SOA EXCEEDED' : 'Safe (<250 mW)'}`;
    else if (state.selectedComp === 'C1') meta = state.fault === 'open_c1' ? 'OPEN FAULT · Zc = ∞' : `fc = ${(m.fc / 1000).toFixed(2)} kHz · τ = ${fmtTime(m.tau)}`;
    $('inspMeta').textContent = meta;
  }

  function selectComponent(compId) {
    state.selectedComp = compId;
    document.querySelectorAll('.sch-comp, .bb-comp, .netlist-line').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.comp === compId);
    });
    $('bbSelectedChip').textContent = `Selected: ${TOPOLOGIES[state.topo].comps[compId].name.split(/ [—–-] /)[0]}`;
    updateComponentInspector(previewModel());
  }

  function buildNetlistLines(cfg, m) {
    const src = state.wave === 'square'
      ? `V1 in 0 PULSE(-${state.amp} ${state.amp} 0 1n 1n ${0.5 / state.freq} ${1 / state.freq}) AC 1`
      : `V1 in 0 SIN(0 ${state.amp} ${state.freq}) AC 1`;
    const rc = state.topo === 'rc';
    const bjt = state.topo === 'bjt';
    const capNodes = state.topo === 'lpf' ? 'nA out' : 'out 0';
    const parts = [{ comp: 'R1', txt: bjt ? `RB in base ${fmtSpiceVal(cfg.R1)}` : `R1 in ${rc ? 'out' : 'nA'} ${fmtSpiceVal(cfg.R1)}` }];
    if (bjt) parts.push(
      { comp: 'R2', txt: `RC out 0 ${fmtSpiceVal(cfg.R2)}` },
      { comp: 'U1', txt: `Rpi base 0 ${fmtSpiceVal(BJT.rPi)}` },
      { comp: 'U1', txt: `Gq1 out 0 base 0 ${BJT.gm * 1000}m` }
    );
    if (state.topo === 'lpf') parts.push(
      { comp: 'R2', txt: `R2 nA out ${fmtSpiceVal(cfg.R2)}` },
      { comp: 'U1', txt: 'Eu1 out 0 0 nA 1e6' }
    );
    const lines = [
      { comp: 'VIN', txt: src }, ...parts,
      { comp: 'C1', txt: `${state.fault === 'open_c1' ? '* OPEN ' : ''}C1 ${capNodes} ${Number((cfg.C1 * 1e9).toPrecision(8))}n` },
      { comp: 'RL', txt: `RL out 0 ${m.RL}${state.fault === 'short_rl' ? ' ; SHORT FAULT' : ''}` },
      { comp: 'SIM', txt: state.wave === 'square' ? '.TRAN 5u 3m' : '.TRAN 10u 5m' },
      { comp: 'SIM', txt: '.AC DEC 20 100 100k' },
    ];
    if (m.missingReference) {
      for (const line of lines) {
        if (cfg.comps[line.comp]) line.txt = line.txt.replace(/(?<= )0(?= )/g, 'gnd_rail');
      }
      lines.unshift({ comp: 'SIM', txt: '* OPEN ground jumper: gnd_rail to 0. Preview unavailable.' });
    }
    if (state.fault === 'short_rl' && state.topo === 'lpf') {
      lines.unshift({ comp: 'SIM', txt: '* Linear equivalent; scope preview additionally limits output amplitude to 0.40 V peak.' });
    }
    return lines;
  }

  function renderNetlistAndPower(cfg, m) {
    const lines = buildNetlistLines(cfg, m);
    $('liveNetlistLines').innerHTML = lines
      .map((l) => `<div data-comp="${l.comp}" class="netlist-line${state.selectedComp === l.comp ? ' is-selected' : ''}">${l.txt}</div>`)
      .join('');

    if (m.idle) { $('powerBarsContainer').replaceChildren(); return; }
    if (m.missingReference) {
      $('powerBarsContainer').innerHTML = '<div class="pbar-top"><span>No circuit solution with the ground jumper open.</span></div>';
      return;
    }
    const powers = [{ lbl: state.topo === 'bjt' ? 'RB' : 'R1', val: m.pR1_mW }];
    if (state.topo !== 'rc') powers.push({ lbl: cfg.bbR2Lbl, val: m.pR2_mW });
    powers.push({ lbl: 'RL (load)', val: m.pRL_mW });
    $('powerBarsContainer').innerHTML = powers.map((p) => {
      const pct = Math.min(100, (p.val / 250) * 100);
      const level = p.val > 250 ? 'hot' : p.val > 120 ? 'warn' : '';
      return `<div>
          <div class="pbar-top"><span>${p.lbl}</span><span class="${level === 'hot' ? 'hot' : ''}">${fmtPower(p.val)}</span></div>
          <div class="pbar"><i class="${level}" style="width:${pct}%"></i></div>
        </div>`;
    }).join('');
  }

  function updateWorkbench() {
    const cfg = TOPOLOGIES[state.topo];
    const m = previewModel();
    renderSymbols(cfg);
    renderVolt(m);
    renderThermal(m);
    const overload = renderFaults(m);
    renderTelemetry(m, overload);
    renderPoeeBanner(cfg, m);
    updateComponentInspector(m);
    renderNetlistAndPower(cfg, m);
    drawAnalyzer();
  }

  // ---------------------------------------------------------------------
  // Oscilloscope and Bode renderer (with interactive cursor crosshair)
  // ---------------------------------------------------------------------
  const canvas = $('analyzerCanvas');
  const ctx = canvas.getContext('2d');
  const C = {
    bg: '#081314',
    grid: 'rgba(148,175,172,0.13)',
    axis: 'rgba(148,175,172,0.38)',
    label: '#8fa9a6',
    ch1: '#6d97ff',
    ch2: '#2ad4c7',
    diff: '#c084fc',
    phase: '#f472b6',
    bench: '#f5a524',
    cursor: 'rgba(226,241,239,0.55)',
  };
  const FONT = '500 12px "JetBrains Mono", ui-monospace, monospace';

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function label(text, x, y, color, align = 'left') {
    ctx.font = FONT;
    ctx.textAlign = align;
    const w = ctx.measureText(text).width;
    const bx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    ctx.fillStyle = 'rgba(8,19,20,0.84)';
    ctx.fillRect(bx - 4, y - 12, w + 8, 17);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function trace(w, color, width, fn, step = 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      const y = fn(x);
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function evalScopeSignals(phase, m) {
    if (m.missingReference) return { vin: 0, vout: 0 };
    const inv = state.topo === 'rc' ? 1 : -1;
    if (state.wave === 'sine') {
      const phaseRad = (m.phaseDeg * Math.PI) / 180;
      const vin = Math.sin(phase) * state.amp;
      const rawOut = Math.sin(phase + phaseRad) * m.voutPk;
      const vout = Math.max(-m.limit, Math.min(m.limit, rawOut));
      return { vin, vout };
    }

    const twoPi = Math.PI * 2;
    const p = ((phase % twoPi) + twoPi) % twoPi;
    const half = Math.PI;
    const isHigh = p < half;
    const vin = isHigh ? state.amp : -state.amp;

    const halfPeriod = 0.5 / state.freq;
    const tInHalf = ((isHigh ? p : p - half) / half) * halfPeriod;
    const steadyMag = Math.min(m.limit, state.amp * m.dcGain);
    const target = (isHigh ? 1 : -1) * inv * steadyMag;

    let vout;
    if (!m.tau || m.tau < 1e-9) {
      vout = target;
    } else {
      const decay = Math.exp(-halfPeriod / m.tau);
      const vStart = -target * ((1 - decay) / (1 + decay));
      vout = target + (vStart - target) * Math.exp(-tInHalf / m.tau);
    }
    return { vin, vout: Math.max(-m.limit, Math.min(m.limit, vout)) };
  }

  function parseCapture(text) {
    const points = [];
    let columns = 0;
    for (const line of text.trim().split(/\r?\n/)) {
      const row = line.trim();
      if (!row) continue;
      const fields = (row.includes(',') || row.includes(';') ? row.split(/[,;]/) : row.split(/\s+/))
        .map(field => field.trim().replace(/^"(.*)"$/, '$1').trim());
      if (!points.length && !Number.isFinite(Number(fields[0]))) continue;
      if (!columns) columns = fields.length;
      const values = fields.map(field => field === '' ? NaN : Number(field));
      if (![2, 3].includes(columns) || values.length !== columns || !values.every(Number.isFinite))
        throw Error('Use two or three numeric columns: time (s), optional Vin (V), Vout (V).');
      const t = values[0];
      if (points.length && t <= points[points.length - 1].t)
        throw Error('Capture times must increase from one sample to the next.');
      points.push({t, v: values[columns - 1]});
    }
    if (points.length < 2) throw Error('The capture needs at least two numeric samples.');
    return points;
  }

  function captureError(points, model) {
    let squaredError = 0, squaredReference = 0;
    for (const {t, v} of points) {
      const reference = evalScopeSignals(2 * Math.PI * state.freq * t, model).vout;
      squaredError += (v - reference) ** 2;
      squaredReference += reference ** 2;
    }
    const rms = Math.sqrt(squaredError / points.length);
    const refRms = Math.sqrt(squaredReference / points.length);
    const relative = refRms > 1e-12 ? ` · ${(100 * rms / refRms).toFixed(2)}% of model RMS` : '';
    return `RMSE ${fmtVoltage(rms)}${relative}`;
  }

  function drawScope(w, h, m) {
    const divsX = 10, divsY = 8, vPerDiv = state.topo === 'bjt' ? Math.max(0.002, Math.max(state.amp, state.amp * m.dcGain) / 3) : 3;
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    for (let i = 1; i < divsX; i++) { const x = Math.round((w / divsX) * i) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let j = 1; j < divsY; j++) { const y = Math.round((h / divsY) * j) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const midY = h / 2;
    ctx.strokeStyle = C.axis;
    ctx.beginPath(); ctx.moveTo(0, midY); ctx.lineTo(w, midY); ctx.stroke();

    const scaleY = h / divsY / vPerDiv;
    const cycles = state.wave === 'square' ? 2.0 : 2.5 + state.freq / 8000;
    const points = state.poee === 'verify' && state.benchCsv?.points;
    const startTime = points ? points[0].t : 0;
    const span = points ? points[points.length - 1].t - startTime : cycles / state.freq;
    const timeAt = x => startTime + (x / w) * span;
    const phaseAt = x => timeAt(x) * state.freq * 2 * Math.PI + (points ? 0 : state.phaseTick);

    trace(w, C.ch1, 2, (x) => midY - evalScopeSignals(phaseAt(x), m).vin * scaleY);
    if (comparingOpenC1()) {
      const normal = computeCircuit('normal');
      ctx.setLineDash([6, 4]);
      trace(w, '#a8b6c6', 1.8, (x) => midY - evalScopeSignals(phaseAt(x), normal).vout * scaleY);
      ctx.setLineDash([]);
    }
    trace(w, C.ch2, 2.4, (x) => midY - evalScopeSignals(phaseAt(x), m).vout * scaleY);

    if (state.diffProbe) {
      ctx.setLineDash([4, 3]);
      trace(w, C.diff, 1.8, (x) => {
        const s = evalScopeSignals(phaseAt(x), m);
        return midY - Math.max(-11.5, Math.min(11.5, s.vin - s.vout)) * scaleY;
      });
      ctx.setLineDash([]);
    }

    if (state.poee === 'verify') {
      ctx.setLineDash([5, 4]);
      if (points) {
        ctx.strokeStyle = C.bench;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(0, midY - points[0].v * scaleY);
        for (let i = 1; i < points.length; i++) {
          const {t, v} = points[i];
          ctx.lineTo((t - startTime) * w / span, midY - v * scaleY);
        }
        ctx.stroke();
      } else {
        trace(w, C.bench, 1.6, (x) => {
          const s = evalScopeSignals(phaseAt(x) - 0.06, m);
          return midY - (s.vout * 0.98 + Math.sin(x * 1.7) * 0.22) * scaleY;
        }, 3);
      }
      ctx.setLineDash([]);
    }

    label(`CH1 ${state.topo === 'bjt' ? (vPerDiv * 1000).toFixed(1) + ' mV' : vPerDiv + ' V'}/div`, 10, 20, C.ch1);
    label(`CH2 ${state.topo === 'bjt' ? (vPerDiv * 1000).toFixed(1) + ' mV' : vPerDiv + ' V'}/div`, 10, 40, C.ch2);
    label(`${fmtTime(span / divsX)}/div`, w - 10, h - 10, C.label, 'right');

    if (state.hoverX !== null && state.hoverX >= 0 && state.hoverX <= w) {
      const x = state.hoverX;
      const s = evalScopeSignals(phaseAt(x), m);
      const tSec = timeAt(x);

      ctx.strokeStyle = C.cursor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      ctx.setLineDash([]);

      const y1 = midY - s.vin * scaleY;
      const y2 = midY - s.vout * scaleY;
      ctx.fillStyle = C.ch1; ctx.beginPath(); ctx.arc(x, y1, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.ch2; ctx.beginPath(); ctx.arc(x, y2, 4, 0, Math.PI * 2); ctx.fill();

      const align = x > w * 0.58 ? 'right' : 'left';
      const lx = align === 'right' ? x - 10 : x + 10;
      const diffTxt = state.diffProbe ? `  ΔV:${(s.vin - s.vout).toFixed(2)}V` : '';
      label(`t=${fmtTime(tSec)}  Vin:${s.vin.toFixed(2)}V  Vout:${s.vout.toFixed(2)}V${diffTxt}`, lx, 20, '#e4eeed', align);
    }
  }

  function drawBode(w, h, m) {
    const pad = { l: 46, r: 42, t: 14, b: 26 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const fMin = previewSweep.min, fMax = previewSweep.max, logMin = Math.log10(fMin), logMax = Math.log10(fMax);
    const xOf = (f) => pad.l + ((Math.log10(f) - logMin) / (logMax - logMin)) * pw;
    const yOf = (db) => pad.t + (1 - (db + 30) / 50) * ph;
    const yPhase = (deg) => pad.t + ((-deg) / 270) * ph;

    ctx.lineWidth = 1;
    for (let dec = 2; dec <= 5; dec++) {
      for (let k = 1; k <= 9; k++) {
        const f = k * 10 ** dec;
        if (f > fMax) break;
        const x = Math.round(xOf(f)) + 0.5;
        ctx.strokeStyle = k === 1 ? C.axis : C.grid;
        ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ph); ctx.stroke();
      }
    }
    [20, 10, 0, -10, -20, -30].forEach((db) => {
      const y = Math.round(yOf(db)) + 0.5;
      ctx.strokeStyle = db === 0 ? C.axis : C.grid;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke();
      ctx.font = FONT; ctx.fillStyle = C.label; ctx.textAlign = 'right';
      ctx.fillText(`${db > 0 ? '+' : ''}${db}`, pad.l - 8, y + 4);
    });
    [0, -90, -180, -270].forEach((deg) => {
      const y = Math.round(yPhase(deg)) + 0.5;
      ctx.font = FONT; ctx.fillStyle = 'rgba(244,114,182,0.75)'; ctx.textAlign = 'left';
      ctx.fillText(`${deg}°`, pad.l + pw + 6, y + 4);
    });

    const decLbl = { 100: '100', 1000: '1k', 10000: '10k', 100000: '100k' };
    const narrow = w < 440;
    Object.entries(decLbl).forEach(([f, txt]) => {
      ctx.font = FONT; ctx.fillStyle = C.label; ctx.textAlign = f === '100000' ? 'right' : 'center';
      if (!(narrow && f === '10000')) ctx.fillText(`${txt}Hz`, xOf(Number(f)), h - 8);
    });

    const bodeAt = (f) => {
      const ratio = state.fault === 'open_c1' ? 0 : f / m.fc;
      const mag = m.dcGain / Math.sqrt(1 + ratio * ratio);
      const db = 20 * Math.log10(Math.max(0.005, mag));
      const deg = m.basePhase - (Math.atan(ratio) * 180) / Math.PI;
      return { db, deg };
    };

    ctx.save();
    ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();
    ctx.setLineDash([4, 4]);
    trace(w, C.phase, 1.6, (x) => {
      const f = 10 ** (logMin + ((x - pad.l) / pw) * (logMax - logMin));
      return yPhase(bodeAt(f).deg);
    }, 3);
    ctx.setLineDash([]);
    trace(w, C.ch2, 2.4, (x) => {
      const f = 10 ** (logMin + ((x - pad.l) / pw) * (logMax - logMin));
      return yOf(bodeAt(f).db);
    }, 3);
    ctx.restore();

    if (m.fc < fMax) {
      const xFc = xOf(m.fc);
      ctx.strokeStyle = C.bench; ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(xFc, pad.t); ctx.lineTo(xFc, pad.t + ph); ctx.stroke();
      ctx.setLineDash([]);
      label(`fc ${(m.fc / 1000).toFixed(2)} kHz (-3 dB)`, Math.min(xFc + 8, pad.l + pw - 165), pad.t + 16, C.bench);
    }
    const xCur = xOf(state.freq);
    ctx.strokeStyle = C.ch1; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(xCur, pad.t); ctx.lineTo(xCur, pad.t + ph); ctx.stroke();
    label(`fin ${(state.freq / 1000).toFixed(1)} kHz`, Math.min(xCur + 8, pad.l + pw - 110), pad.t + ph - 8, C.ch1);

    if (state.hoverX !== null && state.hoverX >= pad.l && state.hoverX <= pad.l + pw) {
      const x = state.hoverX;
      const f = 10 ** (logMin + ((x - pad.l) / pw) * (logMax - logMin));
      const b = bodeAt(f);

      ctx.strokeStyle = C.cursor; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ph); ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = C.ch2; ctx.beginPath(); ctx.arc(x, Math.max(pad.t, Math.min(pad.t + ph, yOf(b.db))), 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.phase; ctx.beginPath(); ctx.arc(x, Math.max(pad.t, Math.min(pad.t + ph, yPhase(b.deg))), 3.5, 0, Math.PI * 2); ctx.fill();

      const align = x > pad.l + pw * 0.55 ? 'right' : 'left';
      const lx = align === 'right' ? x - 10 : x + 10;
      const fTxt = f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : `${Math.round(f)} Hz`;
      label(`${fTxt}  ${b.db >= 0 ? '+' : ''}${b.db.toFixed(1)} dB  ${b.deg.toFixed(0)}°`, lx, pad.t + 34, '#e4eeed', align);
    }
  }

  function drawAnalyzer() {
    if (state.analyzerTab === 'netlist') return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width / dpr, h = canvas.height / dpr;
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    if (!state.hasRun) {
      label('Press Run (or Space) to start the simulation.', w / 2, h / 2, C.label, 'center');
      return;
    }
    const m = previewModel();
    if (m.missingReference) {
      label('Open ground jumper: reconnect the reference to display waveforms.', 16, h / 2, C.label);
      return;
    }
    if (state.analyzerTab === 'scope') drawScope(w, h, m); else drawBode(w, h, m);
  }

  let lastFrame = 0;

  function animate(now) {
    if (state.running && !document.hidden) {
      const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
      if (state.visible && state.analyzerTab === 'scope') {
        state.phaseTick -= dt * 2.5;
        if (!(state.poee === 'verify' && state.benchCsv)) drawAnalyzer();
      }
      if (schematicVisible && allowCurrentMotion) {
        drawCurrentFlow(dt);
      }
    }
    lastFrame = now;
    requestAnimationFrame(animate);
  }

  // ---------------------------------------------------------------------
  // Controls
  // ---------------------------------------------------------------------
  function setWave(wave) {
    state.wave = wave;
    setPressed('.wave-btn', (b) => b.dataset.wave === wave);
    updateWorkbench();
  }

  function setRunning(running) {
    state.running = running;
    if (running) state.hasRun = true;
    $('btnRunPause').setAttribute('aria-pressed', String(running));
    $('runPauseLabel').textContent = running ? 'Pause' : 'Run';
  }

  function resetRun() {
    setRunning(false);
    state.hasRun = false;
    state.phaseTick = 0;
  }

  function toggleRunning() {
    setRunning(!state.running);
    updateWorkbench();
  }

  function launchTopology(topo, scroll = true) {
    if (!TOPOLOGIES[topo]) return;
    if (topo !== state.topo) clearCapture();
    // Keep a running simulation running when the student switches circuits.
    const wasRunning = state.running;
    resetRun();
    state.topo = topo;
    state.amp = topo === 'bjt' ? 0.01 : DEFAULTS.amp;
    const ampSlider = $('sliderAmp');
    ampSlider.min = topo === 'bjt' ? '0.005' : '0.5';
    ampSlider.max = topo === 'bjt' ? '0.05' : '5.0';
    ampSlider.step = topo === 'bjt' ? '0.005' : '0.1';
    ampSlider.value = state.amp;
    setPressed('.topo-btn', (b) => b.dataset.topo === topo);
    const nextWave = topo === 'rc' ? 'square' : 'sine';
    state.wave = nextWave;
    setPressed('.wave-btn', (b) => b.dataset.wave === nextWave);
    if (wasRunning) setRunning(true);
    setStage('predict');
    if (scroll) document.querySelector('.topo-btn[aria-pressed="true"]').focus({preventScroll:true});
    if (scroll) $('workbench').scrollIntoView({ behavior: motionPreference.matches ? 'auto' : 'smooth', block: 'start' });
  }

  function openNetlist(topo) {
    if (topo && TOPOLOGIES[topo]) launchTopology(topo, false);
    setAnalyzerTab('netlist');
    $('workbench').scrollIntoView({ behavior: motionPreference.matches ? 'auto' : 'smooth', block: 'start' });
  }

  function resetFault() {
    state.fault = 'normal';
    $('faultSelect').value = 'normal';
    updateWorkbench();
  }

  function resetWorkbench() {
    for (const [k, def] of Object.entries(DEFAULT_TOPO_PARAMS)) {
      Object.assign(TOPOLOGIES[k], def);
      TOPOLOGIES[k].r1Lbl = `${k === "bjt" ? "RB" : "R1"} ${fmtResShort(def.R1)}`;
      TOPOLOGIES[k].r2Lbl = `${k === "bjt" ? "RC" : "R2"} ${fmtResShort(def.R2)}`;
      TOPOLOGIES[k].c1Lbl = `C1 ${fmtCapShort(def.C1)}`;
      TOPOLOGIES[k].capCode = fmtCapCode(def.C1);
      if (TOPOLOGIES[k].comps.R1) TOPOLOGIES[k].comps.R1.val = fmtOhms(def.R1);
      if (TOPOLOGIES[k].comps.R2) TOPOLOGIES[k].comps.R2.val = fmtOhms(def.R2);
      if (TOPOLOGIES[k].comps.C1) TOPOLOGIES[k].comps.C1.val = fmtCapShort(def.C1);
    }
    $('schematicSvg').dataset.topo = '';
    state.RL = DEFAULTS.RL;
    state.freq = DEFAULTS.freq;
    state.amp = state.topo === 'bjt' ? 0.01 : DEFAULTS.amp;
    state.fault = 'normal';
    state.diffProbe = false;
    state.voltXray = true;
    state.thermalMap = true;
    resetRun();
    clearCapture();
    syncMotionDefault();
    $('sliderRL').value = DEFAULTS.RL;
    $('sliderFreq').value = DEFAULTS.freq;
    $('sliderAmp').value = state.amp;
    $('faultSelect').value = 'normal';
    $('btnVoltXray').setAttribute('aria-pressed', 'true');
    $('btnThermalMap').setAttribute('aria-pressed', 'true');
    $('btnDiffProbe').setAttribute('aria-pressed', 'false');
    updateWorkbench();
  }

  let captureRequest = 0;
  function clearCapture() {
    captureRequest++;
    state.benchCsv = null;
    state.csvMessage = '';
    $('verifyCsvInput').value = '';
  }

  function toggleLens(key, btnId) {
    state[key] = !state[key];
    $(btnId).setAttribute('aria-pressed', String(state[key]));
    updateWorkbench();
  }

  function setAnalyzerTab(tab) {
    state.analyzerTab = tab;
    renderSourceLabel();
    setPressed('.ana-tab', (b) => b.dataset.tab === tab);
    $('canvasContainer').classList.toggle('hidden', tab === 'netlist');
    $('netlistContainer').classList.toggle('hidden', tab !== 'netlist');
    const m = previewModel();
    renderTelemetry(m, m.pRL_mW > 250);
    if (tab !== 'netlist') { resizeCanvas(); drawAnalyzer(); }
  }

  function drawBreadboardHoles() {
    const xs = [48, 80, 112, 144, 176, 208, 240, 272, 304, 336, 368, 400, 432, 464, 496, 520];
    const ys = [52, 84, 146, 176];
    $('bbHoles').innerHTML = ys.flatMap((y) => xs.map((x) => `<circle cx="${x}" cy="${y}" r="2.2" />`)).join('');
  }

  function copyNetlist() {
    const cfg = TOPOLOGIES[state.topo];
    const m = previewModel();
    const text = `* VectraSPICE — ${cfg.title}\n` + buildNetlistLines(cfg, m).map((l) => l.txt).join('\n') + '\n.END\n';
    const btn = $('btnCopyNetlist');
    const feedback = (message) => {
      btn.textContent = message;
      setTimeout(() => { btn.textContent = 'Copy .cir'; }, 1500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => feedback('Copied!')).catch(() => feedback('Copy unavailable'));
    } else {
      feedback('Copy unavailable');
    }
  }

  function syncMotionDefault() {
    allowCurrentMotion = true;
    $('btnFlowMotion').setAttribute('aria-pressed', String(allowCurrentMotion));
  }

  function bindControls() {
    const boards = $('boardPair');
    $('toggleBreadboard').addEventListener('click', () => {
      const compact = boards.classList.toggle('single-board');
      $('toggleBreadboard').textContent = compact ? 'Show breadboard' : 'Hide breadboard';
      $('toggleBreadboard').setAttribute('aria-expanded', String(!compact));
    });
    for (const [id, view] of [['viewSchematic', 'schematic'], ['viewBreadboard', 'breadboard']]) {
      $(id).addEventListener('click', () => {
        boards.dataset.view = view;
        $('viewSchematic').setAttribute('aria-pressed', String(view === 'schematic'));
        $('viewBreadboard').setAttribute('aria-pressed', String(view === 'breadboard'));
      });
    }
    syncMotionDefault();
    document.querySelectorAll('.topo-btn').forEach((b) => b.addEventListener('click', () => launchTopology(b.dataset.topo, false)));
    document.querySelectorAll('.wave-btn').forEach((b) => b.addEventListener('click', () => setWave(b.dataset.wave)));
    $('btnRunPause').addEventListener('click', toggleRunning);
    $('btnFlowMotion').addEventListener('click', () => {
      allowCurrentMotion = !allowCurrentMotion;
      $('btnFlowMotion').setAttribute('aria-pressed', String(allowCurrentMotion));
      if (allowCurrentMotion && !state.voltXray) toggleLens('voltXray', 'btnVoltXray');
    });
    $('btnVoltXray').addEventListener('click', () => toggleLens('voltXray', 'btnVoltXray'));
    $('btnThermalMap').addEventListener('click', () => toggleLens('thermalMap', 'btnThermalMap'));
    $('btnDiffProbe').addEventListener('click', () => toggleLens('diffProbe', 'btnDiffProbe'));
    $('btnResetWb').addEventListener('click', resetWorkbench);
    $('btnCopyNetlist').addEventListener('click', copyNetlist);
    $('compareAt10k').addEventListener('click', () => {
      const slider = $('sliderFreq');
      slider.value = '10000';
      slider.dispatchEvent(new Event('input'));
      slider.focus();
    });
    $('faultSelect').addEventListener('change', (e) => { state.fault = e.target.value; updateWorkbench(); });

    document.querySelectorAll('.poee-btn').forEach((b) => b.addEventListener('click', () => {
      setStage(b.dataset.poee);
    }));
    document.querySelectorAll('.ana-tab').forEach((b) => b.addEventListener('click', () => setAnalyzerTab(b.dataset.tab)));

    $('sliderRL').addEventListener('input', (e) => { state.RL = Number(e.target.value); updateWorkbench(); });
    $('sliderFreq').addEventListener('input', (e) => { state.freq = Number(e.target.value); updateWorkbench(); });
    $('sliderAmp').addEventListener('input', (e) => { state.amp = Number(e.target.value); updateWorkbench(); });

    [$('schematicSvg'), $('breadboardSvg')].forEach((panel) => {
      panel.addEventListener('click', (e) => {
        const el = e.target.closest('[data-comp]');
        if (el) selectComponent(el.dataset.comp);
      });
      panel.addEventListener('keydown', (e) => {
        const el = e.target.closest('[data-comp]');
        if (el && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          selectComponent(el.dataset.comp);
        }
      });
    });
    $('liveNetlistLines').addEventListener('click', (e) => {
      const l = e.target.closest('[data-comp]');
      if (l && TOPOLOGIES[state.topo].comps[l.dataset.comp]) selectComponent(l.dataset.comp);
    });
    $('inspSelect')?.addEventListener('change', (e) => {
      const val = Number(e.target.value);
      const key = state.selectedComp;
      const cfg = TOPOLOGIES[state.topo];
      if (!cfg || !COMP_OPTIONS[key]) return;
      cfg[key] = val;
      if (key === 'R1') {
        cfg.r1Lbl = `${state.topo === 'bjt' ? 'RB' : 'R1'} ${fmtResShort(val)}`;
        cfg.comps.R1.val = fmtOhms(val);
      } else if (key === 'R2') {
        cfg.r2Lbl = `${state.topo === 'bjt' ? 'RC' : 'R2'} ${fmtResShort(val)}`;
        cfg.comps.R2.val = fmtOhms(val);
      } else if (key === 'C1') {
        cfg.c1Lbl = `C1 ${fmtCapShort(val)}`;
        cfg.capCode = fmtCapCode(val);
        cfg.comps.C1.val = fmtCapShort(val);
        $('bbCapCode').textContent = cfg.capCode;
      }
      $('schematicSvg').dataset.topo = '';
      updateWorkbench();
    });

    $('poeeBanner').addEventListener('click', (e) => {
      const b = e.target.closest('[data-predict]');
      if (b) {
        activityRecords[state.topo].prediction = Number(b.dataset.predict);
        saveActivity();
        setPressed('#poeeBanner [data-predict]', choice => choice === b);
        return;
      }
      const measure = e.target.closest('[data-measure]');
      if (measure) {
        measureSetting(Number(measure.dataset.measure));
        $('poeeBanner').querySelector('[data-measure="' + measure.dataset.measure + '"]').focus({preventScroll:true});
        return;
      }
      const stage = e.target.closest('[data-stage]')?.dataset.stage;
      if (stage) {
        setStage(stage);
        document.querySelector('.poee-btn[aria-pressed="true"]').focus({preventScroll:true});
        return;
      }
      if (e.target.closest('#btnUploadVerifyCsv')) { $('verifyCsvInput')?.click(); return; }
      if (e.target.closest('#btnClearVerifyCsv')) { clearCapture(); updateWorkbench(); }
    });

    $('studyNote').addEventListener('input', e => {
      activityRecords[state.topo].note = e.target.value;
      saveActivity();
    });

    $('verifyCsvInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const request = ++captureRequest;
      e.target.value = '';
      try {
        const text = await file.text();
        if (request !== captureRequest) return;
        state.benchCsv = { name: file.name, points: parseCapture(text) };
        state.csvMessage = '';
      } catch (error) {
        if (request !== captureRequest) return;
        state.csvMessage = error.message || 'The file could not be read.';
      }
      updateWorkbench();
    });

    // Interactive crosshair on scope & Bode canvas
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      state.hoverX = e.clientX - rect.left;
      drawAnalyzer();
    });
    canvas.addEventListener('pointerleave', () => {
      state.hoverX = null;
      drawAnalyzer();
    });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, textarea, dialog[open]')) return;
      const k = e.key.toLowerCase();
      if (k === 'x') toggleLens('voltXray', 'btnVoltXray');
      else if (k === 't') toggleLens('thermalMap', 'btnThermalMap');
      else if (k === 'p') toggleLens('diffProbe', 'btnDiffProbe');
      else if (e.code === 'Space' && !e.target.closest('button, a, [role="button"]')) {
        e.preventDefault();
        toggleRunning();
      }
    });
  }

  function init() {
    drawBreadboardHoles();
    bindControls();
    const sizeObserver = new ResizeObserver(() => { resizeCanvas(); drawAnalyzer(); });
    sizeObserver.observe($('canvasContainer'));
    const viewObserver = new IntersectionObserver((entries) => { state.visible = entries[0].isIntersecting; });
    viewObserver.observe($('canvasContainer'));
    const schematicObserver = new IntersectionObserver(([entry]) => { schematicVisible = entry.isIntersecting; });
    schematicObserver.observe($('schematicSvg'));
    resizeCanvas();
    setRunning(true);
    updateWorkbench();
    requestAnimationFrame(animate);
  }

  window.VectraWorkbench = { launchTopology, resetFault, openNetlist };
  init();
})();
