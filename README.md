# VectraSPICE — Homepage

Static homepage for VectraSPICE, served by GitHub Pages from `index.html`.

## Publish on GitHub Pages

1. Create a GitHub repository (for example `VectraSPICE`) and push the contents of this folder to its `main` branch.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**.
4. After a minute the site is live at `https://<your-username>.github.io/VectraSPICE/`.

## Attribution

VectraSPICE was developed by Dr. Gon Namkoong at Old Dominion University. Its circuit simulation engine is powered by ngspice-46, compiled to WebAssembly. Third-party software is distributed under its respective licenses. See `THIRD-PARTY-NOTICES.txt`.

`.nojekyll` tells GitHub Pages to serve the files as they are, without running Jekyll.

The site is plain HTML, CSS and JavaScript with no build step. Only the fonts load from Google Fonts.

- `index.html`: page markup
- `assets/css/site.css`: layout, sections, footer, dialogs
- `assets/css/workbench.css`: the live workbench
- `assets/js/workbench.js`: circuit model, schematic and breadboard sync, scope and Bode renderer
- `assets/js/site.js`: POEE loop, lab library, dialogs, menu, forms
- `videos/`: narrated Studio walkthrough videos (MP4), with posters in `assets/images/videos/`
- `THIRD-PARTY-NOTICES.txt`: ngspice and WebAssembly build license notices
