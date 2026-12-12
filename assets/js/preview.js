// Ideal inverting low-pass stage using the workbench's initial R1, R2 and C1.
(() => {
  const slider = document.getElementById('preview-hz');
  const r1 = 1000, r2 = 4700, c1 = 10e-9;
  const inputPeak = 0.3;
  const timeWindow = 0.0006;

  function draw() {
    const hz = slider.valueAsNumber;
    const omega = 2 * Math.PI * hz;
    const poleRatio = omega * r2 * c1;
    const gain = (r2 / r1) / Math.hypot(1, poleRatio);
    const lag = Math.atan(poleRatio);
    const frequency = (hz / 1000).toFixed(1) + ' kHz';
    slider.setAttribute('aria-valuetext', frequency);
    document.getElementById('preview-frequency').value = frequency;
    document.getElementById('preview-gain').value = gain.toFixed(2) + '×';

    let input = '', output = '';
    for (let x = 0; x <= 500; x++) {
      const angle = omega * timeWindow * x / 500;
      const point = (x ? 'L' : 'M') + x + ' ';
      input += point + (90 - 55 * inputPeak * Math.sin(angle)).toFixed(2);
      output += point + (90 + 55 * inputPeak * gain * Math.sin(angle - lag)).toFixed(2);
    }
    document.getElementById('trace-in').setAttribute('d', input);
    document.getElementById('trace-out').setAttribute('d', output);
  }

  slider.addEventListener('input', draw);
  draw();
})();
