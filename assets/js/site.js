/* VectraSPICE homepage: theme toggle, scroll-spy, POEE loop, lab library, netlist import, dialogs and forms. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const setPressed = (selector, isOn) => document.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-pressed', String(isOn(b))));

  // ---------------------------------------------------------------------
  // Theme toggle (persisted in localStorage)
  // ---------------------------------------------------------------------
  function currentTheme() {
    const explicit = document.documentElement.dataset.theme;
    if (explicit === 'light' || explicit === 'dark') return explicit;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('vs-theme', next); } catch (_) {}
  }

  // ---------------------------------------------------------------------
  // Active nav scroll-spy
  // ---------------------------------------------------------------------
  function initScrollSpy() {
    const links = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
    const sections = links
      .map((a) => ({ a, el: document.querySelector(a.getAttribute('href')) }))
      .filter((x) => x.el);
    if (!sections.length || !('IntersectionObserver' in window)) return;

    const io = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (!visible.length) return;
      const id = `#${visible[0].target.id}`;
      links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === id));
    }, { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.4] });

    sections.forEach(({ el }) => io.observe(el));
  }

  // ---------------------------------------------------------------------
  // POEE loop
  // ---------------------------------------------------------------------
  const POEE_STEPS = [
    {
      action: 'Keep the component values fixed. Predict how raising the sine input from 1 kHz to 10 kHz will affect the gain magnitude.',
      rubric: 'A direction of change and a reason based on the feedback capacitor.',
      example: 'Which path between the output and inverting input will carry more current at the higher frequency?',
    },
    {
      action: 'Run the two frequencies. Read gain magnitude in V/V for each and locate both frequencies on the Bode plot.',
      rubric: 'Both frequencies, both gains, and the component values held fixed.',
      example: 'Which of your two frequencies is closer to the passband?',
    },
    {
      action: 'Compare the gains with your prediction. Explain how C1 changes the feedback impedance as frequency increases.',
      rubric: 'The measured change and a circuit relationship that accounts for it.',
      example: 'How does the impedance of a capacitor vary with frequency?',
    },
    {
      action: 'Make a new prediction for a larger C1. Change only C1 and read the cutoff again.',
      rubric: 'The new capacitance and cutoff, plus a sentence comparing the result with your prediction.',
      example: 'If you have a bench capture, match the input settings and compare the measured and modeled output voltages.',
    },
  ];

  function renderPoeeStep(idx) {
    const s = POEE_STEPS[idx];
    setPressed('.loop-step', (b) => Number(b.dataset.step) === idx);
    $('poeeStepDetail').innerHTML = `
      <div><div class="ld-label ld-teal">What to do</div><p>${s.action}</p></div>
      <div><div class="ld-label ld-cobalt">What to record</div><p>${s.rubric}</p></div>
      <div><div class="ld-label ld-amber">Question to consider</div><p>${s.example}</p></div>`;
  }

  // ---------------------------------------------------------------------
  // Gallery schematics exported from the workbench and Studio example library.
  // ---------------------------------------------------------------------
  const LAB_LIBRARY = [
    { cat: 'analog', topo: 'lpf', title: 'Active first-order low-pass filter', diff: 'Intermediate', time: '45 min', goal: 'Use a frequency comparison to explain how feedback capacitance changes gain.' },
    { cat: 'filters', topo: 'rc', title: 'RC transient step and time constant', diff: 'Introductory', time: '30 min', goal: 'Relate the faster or slower output edge to the resistance seen by the capacitor.' },
    { cat: 'semi', topo: 'bjt', title: 'Common-emitter BJT amplifier', diff: 'Intermediate', time: '60 min', goal: 'Use two collector loads to explain the change in small-signal voltage gain.' },
    { cat: 'analog', studio: 'scale', title: 'Bridge sensor and instrumentation amplifier', diff: 'Advanced', time: '55 min', goal: 'Relate a small voltage difference across the bridge to the amplifier output.' },
    { cat: 'power', studio: 'buck', title: 'Buck converter switching and ripple', diff: 'Advanced', time: '50 min', goal: 'Compare the switching waveform with the filtered output and measure the output ripple.' },
    { cat: 'semi', studio: 'rectifier', title: 'Diode bridge rectifier and ripple', diff: 'Introductory', time: '35 min', goal: 'Identify the charging peaks and measure the capacitor voltage drop between them.' },
    { cat: 'analog', studio: 'mixer', title: 'Audio mixer', goal: 'Follow two audio signals through a summing amplifier and compare their contributions to the output.' },
    { cat: 'filters', studio: 'sallen-key', title: 'Sallen–Key low-pass filter', goal: 'Trace the gain through the cutoff region of a second-order filter.' },
    { cat: 'semi', studio: 'gpio-led', title: 'Transistor LED driver', goal: 'Compare the current at the control pin with the current through the LED.' },
    { cat: 'power', studio: 'boost', title: 'Boost converter', goal: 'Follow the inductor current as the converter steps 5 V up to 12 V.' },
    { cat: 'filters', studio: 'rlc-tuner', title: 'AM radio tuner', goal: 'Find the frequency where the series RLC circuit draws the most current.' },
    { cat: 'analog', studio: 'night-light', title: 'Automatic night light', goal: 'Explore how the light sensor sets the voltage at the comparator input.' },
  ];

  let galleryItems = [];
  let galleryIndex = 0;
  const schematicPath = lab => 'assets/images/gallery/' + (lab.topo || lab.studio) + '.svg';

  function zoomGallery(zoom) {
    if (zoom && !$('gallerySimulation').hidden) $('simToggle').click();
    $('galleryImage').classList.toggle('zoomed', zoom);
    $('galleryZoom').setAttribute('aria-pressed', String(zoom));
    $('galleryZoom').textContent = zoom ? 'Fit image' : 'Zoom in';
  }

  function showSchematic(index) {
    galleryIndex = (index + galleryItems.length) % galleryItems.length;
    const lab = galleryItems[galleryIndex];
    zoomGallery(false);
    $('galleryTitle').textContent = lab.title;
    $('galleryImage').src = schematicPath(lab);
    $('galleryImage').alt = lab.title + ' schematic';
    $('galleryIndex').textContent = (galleryIndex + 1) + ' / ' + galleryItems.length;
    $('galleryPrev').disabled = $('galleryNext').disabled = galleryItems.length === 1;
    window.gallerySimulation(lab.topo || lab.studio, true);
    openModal('galleryModal');
    $('galleryModal').scrollTop = 0;
  }

  $('galleryPrev').onclick = () => showSchematic(galleryIndex - 1);
  $('galleryNext').onclick = () => showSchematic(galleryIndex + 1);
  $('galleryZoom').onclick = () => zoomGallery(!$('galleryImage').classList.contains('zoomed'));
  $('libGrid').addEventListener('click', event => {
    const preview = event.target.closest('[data-preview]');
    if (preview) showSchematic(Number(preview.dataset.preview));
  });

  function renderLabLibrary(filter) {
    galleryItems = filter === 'all' ? LAB_LIBRARY : LAB_LIBRARY.filter((l) => l.cat === filter);
    $('libGrid').innerHTML = galleryItems.map((l, i) => `
      <article class="lab">
        <button type="button" class="lab-viz" data-preview="${i}" aria-label="View ${l.title} simulation" aria-haspopup="dialog">
          <img loading="lazy" src="${schematicPath(l)}" alt="">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg>
        </button>
        <button type="button" class="lab-trace" data-preview="${i}" aria-label="View ${l.title} waveform" aria-haspopup="dialog" tabindex="-1">
          <span></span>
          <svg data-trace="${l.topo || l.studio}" viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="#56e6d0" stroke-width="2">
            <path opacity=".3" vector-effect="non-scaling-stroke"/>
            <path pathLength="1" vector-effect="non-scaling-stroke"/>
          </svg>
        </button>
        <div class="lab-body">
          <div class="lab-meta"><span>${l.topo ? 'Guided lab' : 'Studio'}</span>
            ${l.diff ? `<span class="lvl lvl-${l.diff.toLowerCase()}">${l.diff}</span><span>${l.time}</span>` : ''}</div>
          <h3>${l.title}</h3>
          <p class="lab-goal">${l.goal}</p>
          <button type="button" class="btn btn-solid simulate-lab" data-preview="${i}" aria-haspopup="dialog" aria-label="Simulate ${l.title}">
            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3v14l12-7z"/></svg>Simulate
          </button>
        </div>
        <div class="lab-foot">
          ${l.studio ? `<a class="link-btn" data-studio-link href="VectraSPICE.html?example=${l.studio}">Open circuit in Full Studio &rarr;</a>` : `
          <button type="button" class="link-btn" data-load-topo="${l.topo}">Start investigation &rarr;</button>
          <button type="button" class="link-btn quiet" data-inspect-netlist="${l.topo}">Inspect netlist</button>`}
        </div>
      </article>`).join('');
    window.renderGalleryPreviews();
  }

  // ---------------------------------------------------------------------
  // Docs reference
  // ---------------------------------------------------------------------
  const DOCS_CONTENT = {
    spice: `
      <div class="h">Supported SPICE analysis directives (ngspice-46)</div>
      <div><span class="k">.TRAN &lt;tstep&gt; &lt;tstop&gt;</span> adaptive Gear/trapezoidal transient</div>
      <div><span class="k">.AC DEC &lt;pts&gt; &lt;fstart&gt; &lt;fstop&gt;</span> small-signal Bode sweep</div>
      <div><span class="k">.OP / .DC</span> nonlinear Newton-Raphson operating point</div>
      <div><span class="k">.PARAM / .STEP</span> parametric component sweeps</div>`,
    hotkeys: `
      <div class="h">VOLT and workbench keyboard shortcuts</div>
      <div><span class="k">X</span> toggle VOLT X-ray current vectors and node badges</div>
      <div><span class="k">T</span> toggle the real-time thermal and SOA power lens</div>
      <div><span class="k">P</span> toggle differential probe (Vin &minus; Vout)</div>
      <div><span class="k">Space</span> run or pause the live oscilloscope and carriers</div>`,
    csv: `
      <div class="h">Hardware-in-the-loop CSV import format</div>
      <div>Time(s), CH1_Vin(V), CH2_Vout(V)</div>
      <div>0.000000, 0.000, 0.012</div>
      <div>0.000010, 0.125, -0.581</div>
      <div class="q">Use seconds and volts. Vout can be the second column when Vin is omitted. Use increasing timestamps and align t = 0 to the rising input zero crossing (sine) or rising edge (square).</div>`,
  };

  function showDoc(key) {
    setPressed('.doc-tab', (b) => b.dataset.doc === key);
    $('docContent').innerHTML = DOCS_CONTENT[key];
  }

  // ---------------------------------------------------------------------
  // SPICE .cir / .asc file parser (Launch Studio modal)
  // ---------------------------------------------------------------------
  function parseNetlistFile(file) {
    const st = $('cirUploadStatus');
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('*'));
      if (/\.asc$/i.test(file.name)) {
        const symbols = lines.filter(l => /^SYMBOL\s/i.test(l)).length;
        st.textContent = symbols ? `${file.name}: ${symbols} schematic symbols. Choose this file in Full Studio’s LTspice import to open it.` : 'No LTspice schematic symbols found.';
        st.classList.toggle('ok', symbols > 0);
        return;
      }
      const parts = lines.filter((l) => /^[RCLQMDXVIEGHF]\S*\s+\S+\s+\S+/i.test(l)).length;
      const directives = lines.filter((l) => l.startsWith('.')).map((l) => l.split(/\s+/)[0].toUpperCase());
      const uniqueDirs = [...new Set(directives)].slice(0, 4).join(', ') || '.OP';
      st.textContent = parts ? `${file.name}: ${parts} candidate element lines (${uniqueDirs}). Choose the file again in Full Studio to simulate it.` : 'No recognizable circuit elements found.';
      st.classList.toggle('ok', parts > 0);
    };
    reader.onerror = () => {
      st.textContent = `Could not read "${file.name}". Try a plain-text .cir or .asc netlist.`;
      st.classList.remove('ok');
    };
    reader.readAsText(file);
  }

  function initDropzone() {
    const dz = $('cirDropzone');
    const input = $('cirFileInput');

    dz.addEventListener('click', () => input.click());
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) parseNetlistFile(input.files[0]);
    });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('is-dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) parseNetlistFile(file);
    });
  }

  // ---------------------------------------------------------------------
  // Studio password gate
  // ---------------------------------------------------------------------
  const STUDIO_PASS = 'VectraSpice';
  let pendingStudioHref = 'VectraSPICE.html';

  function isStudioUnlocked() {
    try { return sessionStorage.getItem('vs-studio-unlocked') === '1'; } catch (_) { return false; }
  }

  function initStudioGate() {
    const dlg = $('studioPassModal');
    const form = $('studioPassForm');
    const input = $('studioPassInput');
    const err = $('studioPassErr');
    if (!dlg || !form || !input) return;

    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-studio-link]');
      if (!link || isStudioUnlocked()) return;
      e.preventDefault();
      pendingStudioHref = link.getAttribute('href');
      err.classList.add('hidden');
      input.value = '';
      openModal('studioPassModal');
      requestAnimationFrame(() => input.focus());
    });

    input.addEventListener('input', () => err.classList.add('hidden'));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.trim() === STUDIO_PASS) {
        try { sessionStorage.setItem('vs-studio-unlocked', '1'); } catch (_) {}
        dlg.close();
        window.location.href = pendingStudioHref;
      } else {
        err.classList.remove('hidden');
        input.select();
      }
    });
  }

  // ---------------------------------------------------------------------
  // Dialogs, menu and delegated actions
  // ---------------------------------------------------------------------
  function openModal(id) {
    const dlg = $(id);
    if (!dlg || dlg.open) return;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    setMenu(false);
    dlg.showModal();
  }

  function setMenu(open) {
    $('mobileMenu').classList.toggle('hidden', !open);
    $('mobileMenuBtn').setAttribute('aria-expanded', String(open));
  }

  function onClick(e) {
    const opener = e.target.closest('[data-open]');
    if (opener) { openModal(opener.dataset.open); return; }
    const closer = e.target.closest('[data-close]');
    if (closer) { closer.closest('dialog').close(); return; }
    const loader = e.target.closest('[data-load-topo]');
    if (loader) {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      window.VectraWorkbench?.launchTopology(loader.dataset.loadTopo);
      return;
    }
    const inspector = e.target.closest('[data-inspect-netlist]');
    if (inspector) {
      window.VectraWorkbench?.openNetlist(inspector.dataset.inspectNetlist);
      return;
    }
    const action = e.target.closest('[data-action]');
    if (action && action.dataset.action === 'reset-fault') window.VectraWorkbench?.resetFault();
    if (e.target.closest('#mobileMenu a')) setMenu(false);
  }

  function init() {
    document.addEventListener('click', onClick);
    document.querySelectorAll('dialog.modal').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
    $('mobileMenuBtn').addEventListener('click', () => setMenu($('mobileMenu').classList.contains('hidden')));
    $('themeToggle').addEventListener('click', toggleTheme);
    $('themeToggleMobile').addEventListener('click', toggleTheme);

    initScrollSpy();
    initDropzone();
    initStudioGate();

    document.querySelectorAll('.loop-step').forEach((b) => b.addEventListener('click', () => renderPoeeStep(Number(b.dataset.step))));
    renderPoeeStep(0);

    document.querySelectorAll('.lib-filter').forEach((b) => b.addEventListener('click', () => {
      setPressed('.lib-filter', (x) => x === b);
      renderLabLibrary(b.dataset.cat);
    }));
    renderLabLibrary('all');

    document.querySelectorAll('.doc-tab').forEach((b) => b.addEventListener('click', () => showDoc(b.dataset.doc)));
    showDoc('spice');

    $('pilotForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = $('pilotEmail')?.value.trim() || '';
      const inst = $('pilotInstitution')?.value.trim() || '';
      const course = $('pilotCourse')?.value.trim() || '';
      const size = $('pilotSize')?.value.trim() || '';
      const lms = $('pilotLms')?.value || '';
      const subject = encodeURIComponent(`VectraSPICE Academic Pilot Request — ${course || inst}`);
      const body = encodeURIComponent(
        `Institution: ${inst}\nEmail: ${email}\nCourse: ${course}\nEnrollment: ${size}\nLMS: ${lms}\n`
      );
      window.location.href = `mailto:support@vectraspice.com?subject=${subject}&body=${body}`;
      $('pilotForm').classList.add('hidden');
      const ok = $('pilotSuccess');
      ok.textContent = `Pilot request prepared for ${course} (${inst}). Send it from your email application.`;
      ok.classList.remove('hidden');
    });
  }

  init();
})();
