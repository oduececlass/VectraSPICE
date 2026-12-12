// Standalone gallery models. Each trace spans one fixed interval, sampled
// again when the control changes. The schematic shows the original values.
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const tau = 2 * Math.PI;
  const range = {
    lpf: ['Frequency', 100, 20000, 100, 1000, 'Hz'],
    rc: ['Load', 100, 5000, 100, 2000, 'Ω'],
    bjt: ['Collector load', 100, 5000, 100, 2000, 'Ω'],
    scale: ['Gauge R4', 350, 352.8, 0.1, 351.4, 'Ω'],
    buck: ['Duty cycle', 25, 75, 1, 42, '%'],
    boost: ['Duty cycle', 30, 70, 1, 58, '%'],
    rectifier: ['Filter capacitor', 100, 2200, 50, 1000, 'µF'],
    mixer: ['Second tone', 100, 900, 100, 300, 'Hz'],
    'sallen-key': ['Frequency', 100, 5000, 50, 1000, 'Hz'],
    'rlc-tuner': ['Frequency', 950, 1200, 1, 1073, 'kHz'],
    'gpio-led': ['Collector resistor', 150, 1000, 10, 150, 'Ω'],
    'night-light': ['Illuminance', 1, 100, 1, 100, 'lux']
  };
  const fixed = (n, unit = 'V', digits = 2) => n.toFixed(digits) + ' ' + unit;
  const trace = (label, span, reading, note, fn, unit = 'V') => ({
    label, span, reading, note, unit,
    samples: Array.from({length: 801}, (_, i) => fn(i / 800))
  });

  // Ideal continuous-conduction converter. Start at the DC solution with
  // half the peak-to-peak current ripple subtracted, then settle the LC pair.
  function converter(boost, duty) {
    const vin = boost ? 5 : 12;
    const L = boost ? 470e-6 : 220e-6, C = boost ? 22e-6 : 47e-6;
    const R = boost ? 60 : 10, hz = boost ? 20000 : 50000;
    const dt = 1 / (hz * 200);
    let v = boost ? vin / (1 - duty) : vin * duty;
    let i = v / R / (boost ? 1 - duty : 1) - (boost ? vin : vin - v) * duty / (2 * hz * L);
    const samples = [];
    for (let n = 0; n <= 500 * 200; n++) {
      if (n >= 496 * 200) samples.push(v);
      const on = n % 200 < Math.round(200 * duty);
      const connected = !boost || !on;
      i += dt * ((boost || on ? vin : 0) - (connected ? v : 0)) / L;
      v += dt * ((connected ? i : 0) - v / R) / C;
    }
    const ripple = Math.max(...samples) - Math.min(...samples);
    return {samples, unit: 'V', label: 'Output ripple', span: boost ? '200 µs' : '80 µs',
      reading: fixed(vin * (boost ? 1 / (1 - duty) : duty)) + ' DC · ' + fixed(ripple * 1000, 'mV p-p', 1),
      note: 'Ideal switches and resistive load. The vertical scale follows the ripple.'};
  }

  function model(id, value) {
    const w = tau * value;
    switch (id) {
      case 'buck': case 'boost': return converter(id === 'boost', value / 100);
      case 'scale': {
        const bridge = r => 5 * r / (350 + r) - 2.5;
        const data = trace('Bridge output', '350 to 352.8 Ω', fixed(bridge(value)*1000, 'mV') + ' in · ' + fixed(100.8*bridge(value)) + ' out',
          'DC sweep of R4 with ideal amplifiers. The marker shows the selected resistance.', x => 100.8 * bridge(350 + 2.8*x));
        data.marker = (value - 350) / 2.8;
        return data;
      }
      case 'night-light': {
        const sensor = lux => 5 / (1 + 1.5 * (10/lux)**0.7);
        const output = lux => sensor(lux) < 2.5 * 10 / 11 ? 5 : 0;
        const data = trace('Comparator output', '100 to 1 lux', fixed(sensor(value)) + ' sensed · LED ' + (output(value) ? 'on' : 'off'),
          'Dimming sweep from bright to dark. The ideal comparator switches below 2.27 V.', x => output(100 - 99*x));
        data.marker = (100 - value) / 99;
        return data;
      }
      case 'gpio-led':
        return trace('LED current', '1 s', fixed(1000*(5-2-0.2)/value, 'mA on'),
          '2 Hz square wave with a 2 V LED drop and 0.2 V across the saturated transistor.',
          x => x*2 % 1 < 0.5 ? 2800/value : 0, 'mA');
      case 'mixer':
        return trace('Mixed output', '10 ms', '1 kHz + ' + value + ' Hz',
          'Ideal inverting summer with equal resistors and two sine inputs.',
          x => -0.5*Math.sin(tau*10*x) - 0.3*Math.sin(w*0.01*x));
      case 'rectifier': {
        const samples = [];
        let v = 0;
        for (let i = 0; i <= 4000; i++) {
          const source = 17 * Math.abs(Math.sin(Math.PI*i/200)) - 1.4;
          const load = v/330 + Math.max(0, v-2)/1500;
          v = Math.max(source, v - load/(120*200*value*1e-6));
          if (i >= 3200) samples.push(v);
        }
        return {samples, label:'Capacitor voltage', span:'33.3 ms', unit:'V',
          reading: fixed(Math.max(...samples)-Math.min(...samples), 'V p-p', 3),
          note:'Full-wave bridge with a 17 V peak secondary and two 0.7 V diode drops.'};
      }
      case 'rc': {
        const T = 47e-9 * 1000 * value / (1000 + value);
        const amp = 2 * value / (1000 + value);
        const peak = amp * Math.tanh(0.00025 / T);
        return trace('Capacitor voltage', '2 ms', 'τ = ' + fixed(T*1e6, 'µs', 1),
          'Steady-state response to a ±2 V square wave at 1 kHz.', x =>
            (Math.floor(x*4)%2 ? -1 : 1) * (amp - (amp + peak)*Math.exp(-(x*4%1)*0.0005/T)));
      }
    }

    // Complex transfer functions for the four sinusoidal responses.
    let a = 1, b, numerator = 1, input = 1, hz = value;
    if (id === 'lpf') {
      numerator = -4.7; input = 2; b = w*4700*10e-9;
    } else if (id === 'bjt') {
      const load = 2200*value/(2200+value);
      hz = 1000; input = 0.01; numerator = -0.006*load*2/3; b = tau*hz*load*100e-9;
    } else if (id === 'sallen-key') {
      a -= w*w*1e8*22e-9*10e-9;
      b = w*20000*10e-9;
    } else {
      hz *= 1000;
      b = (tau*hz*220e-6 - 1/(tau*hz*100e-12))/50;
    }
    const gain = numerator / Math.hypot(a,b);
    const phase = Math.atan2(b,a);
    const scale = id === 'bjt' ? 1000 : 1;
    const unit = scale === 1 ? 'V' : 'mV';
    const span = hz > 10000 ? fixed(3e6/hz,'µs') : fixed(3000/hz,'ms');
    return trace('Output voltage', span, fixed(Math.abs(input*gain)*scale, unit+' peak', 3) + ' · ' + Math.abs(gain).toFixed(3) + '×',
      'Linear response over three cycles. The time and voltage axes adjust to the signal.',
      x => scale*input*gain*Math.sin(tau*3*x-phase), unit);
  }

  const panel = el('gallerySimulation');
  const slider = el('simValue');
  const toggle = el('simToggle');
  let current;
  let running = false;
  let playback;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function tracePath(samples, y, sweep) {
    const points = samples.map((v, i) => i + ' ' + y(v).toFixed(2));
    // Two copies of one complete time window scroll past the fixed axes.
    // DC sweeps have absolute x coordinates, so progressively draw them instead.
    if (!sweep) {
      for (let i = 1; i < samples.length; i++) {
        points.push((800 + i) + ' ' + y(samples[i]).toFixed(2));
      }
    }
    return 'M' + points.join('L');
  }

  function animateTrace(curve, sweep) {
    const frames = sweep
      ? [{strokeDashoffset: '1'}, {strokeDashoffset: '0', offset: 0.85}, {strokeDashoffset: '0'}]
      : [{transform: 'translateX(0px)'}, {transform: 'translateX(-800px)'}];
    return curve.animate(frames, {duration: 5000, iterations: Infinity});
  }

  function drawTrace(samples, y, sweep) {
    const curve = el('simCurve');
    const path = tracePath(samples, y, sweep);
    curve.setAttribute('d', path);
    el('simReference').setAttribute('d', sweep ? path : '');
    curve.style.strokeDasharray = sweep ? '1 1' : 'none';
    if (playback) return;
    playback = animateTrace(curve, sweep);
    if (!running) {
      playback.pause();
      playback.currentTime = sweep ? 4500 : 0;
    }
  }

  // Share the model and playback preference across filtered gallery cards.
  const previewToggle = el('galleryMotion');
  let previewsOn = !reducedMotion.matches;
  const previews = new Map();
  function syncPreviews() {
    previewToggle.textContent = previewsOn ? 'Pause previews' : 'Play previews';
    for (const entry of previews.values()) {
      if (entry.visible && previewsOn && !el('galleryModal').open) entry.animation.play();
      else entry.animation.pause();
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const preview = previews.get(entry.target);
      if (preview) preview.visible = entry.isIntersecting;
    }
    syncPreviews();
  });
  previewToggle.onclick = () => {
    previewsOn = !previewsOn;
    syncPreviews();
  };
  window.renderGalleryPreviews = () => {
    observer.disconnect();
    for (const entry of previews.values()) entry.animation.cancel();
    previews.clear();
    document.querySelectorAll('[data-trace]').forEach(svg => {
      const id = svg.dataset.trace;
      const {samples, marker, label, unit} = model(id, range[id][4]);
      const lo = Math.min(...samples), hi = Math.max(...samples);
      const sweep = marker != null;
      const path = tracePath(samples, v => 88 - 76*(v-lo)/(hi-lo || 1), sweep);
      const curve = svg.lastElementChild;
      if (sweep) {
        svg.firstElementChild.setAttribute('d', path);
        curve.style.strokeDasharray = '1 1';
      }
      curve.setAttribute('d', path);
      svg.previousElementSibling.textContent = label + ' (' + unit + ')';
      const animation = animateTrace(curve, sweep);
      animation.pause();
      previews.set(svg, {animation, visible: false});
      observer.observe(svg);
    });
    syncPreviews();
  };
  new MutationObserver(syncPreviews).observe(el('galleryModal'), {attributes:true, attributeFilter:['open']});

  function stopPlayback() {
    playback?.cancel();
    playback = null;
  }
  el('galleryModal').addEventListener('close', stopPlayback);

  function update() {
    const value = slider.valueAsNumber;
    const setting = value + ' ' + range[current][5];
    el('simSetting').textContent = setting;
    slider.setAttribute('aria-valuetext', setting);
    const data = model(current, value);
    el('simReading').textContent = data.reading;
    el('simNote').textContent = data.note + ' Schematic labels show defaults.';
    el('simQuantity').textContent = data.label + ' (' + data.unit + ')';
    el('simSpan').textContent = data.span;
    const hi = Math.max(...data.samples), lo = Math.min(...data.samples);
    const y = v => 94 - 88 * (v - lo) / (hi - lo || 1);
    const digits = hi-lo < 0.1 ? 4 : 2;
    el('simHigh').textContent = hi.toFixed(digits);
    el('simLow').textContent = lo.toFixed(digits);
    drawTrace(data.samples, y, data.marker != null);
    const marker = el('simMarker');
    marker.style.display = data.marker == null ? 'none' : '';
    if (data.marker != null) {
      marker.setAttribute('x1', 800*data.marker);
      marker.setAttribute('x2', 800*data.marker);
    }
  }

  function setRunning(active) {
    running = active;
    if (active) playback?.play();
    else playback?.pause();
    el('simRun').textContent = active ? 'Pause' : 'Run';
    el('simRun').setAttribute('aria-pressed', String(active));
  }

  function show(active) {
    stopPlayback();
    panel.hidden = !active;
    toggle.setAttribute('aria-expanded', String(active));
    toggle.textContent = active ? 'Schematic only' : 'Simulate';
    if (active) {
      el('galleryImage').classList.remove('zoomed');
      el('galleryZoom').setAttribute('aria-pressed','false');
      el('galleryZoom').textContent = 'Zoom in';
      setRunning(true);
      update();
    }
  }

  window.gallerySimulation = (id, active) => {
    current = id;
    const [label, min, max, step, value] = range[id];
    el('simParameter').textContent = label;
    Object.assign(slider, {min, max, step, value});
    show(active);
  };
  toggle.onclick = () => show(panel.hidden);
  el('simRun').onclick = () => setRunning(!running);
  el('simReset').onclick = () => {
    slider.value = range[current][4];
    stopPlayback();
    setRunning(true);
    update();
  };
  slider.oninput = update;
})();
