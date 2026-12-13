const paths = {
  cube: 'M12 2 22 7.5v10L12 23 2 17.5v-10Z M2 7.5 12 13 22 7.5M12 13V23',
  wire: 'M12 2 22 7.5v10L12 23 2 17.5v-10Z M2 7.5 12 13 22 7.5M12 13V23M2 17.5 12 12 22 17.5M12 2V12',
  shaded: 'M12 2 22 7.5v10L12 23 2 17.5v-10Z M2 7.5 12 13 22 7.5M12 13V23 M15 12v9m3-11v9m2-10v9',
  panel: 'M3 4H21V20H3ZM9 4V20',
  fit: 'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15M8 8H16V16H8Z',
  grid: 'M3 3H21V21H3ZM3 9H21M3 15H21M9 3V21M15 3V21',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12Z',
  hidden: 'M3 3L21 21M2 12Q4 8 7 7M11 5Q17 5 22 12L19 16M2 12Q8 21 16 18',
  isolate: 'M3 8V3H8M16 3H21V8M21 16V21H16M8 21H3V16M7 12L12 7 17 12 12 17Z',
  ruler: 'M2 15 15 2 22 9 9 22ZM6 11 9 14M9 8 11 10M12 5 15 8',
  Distance: 'M3 6V18M21 6V18M4 12H20M8 8 4 12 8 16M16 8 20 12 16 16',
  Edge: 'M5 19 19 5M2 16H8V22H2ZM16 2H22V8H16Z',
  Diameter: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M2 22 22 2',
  Angle: 'M21 19H3L15 4M13 19Q13 13 9 12',
  Bounds: 'M3 3H8M11 3H14M17 3H21V8M21 11V14M21 17V21H17M14 21H11M8 21H3V17M3 14V11M3 8V3M8 8H16V16H8Z',
  link: 'M10 6 12 4A5.6 5.6 0 0 1 20 12L17 15M14 18 12 20A5.6 5.6 0 0 1 4 12L7 9M8 16 16 8',
  arrow: 'M9 5 16 12 9 19',
  close: 'M5 5 19 19M19 5 5 19',
  refresh: 'M20 10A8.3 8.3 0 1 0 20 15M20 4V10H14',
  branch: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
};
export type Icon = keyof typeof paths;
export const icon = (id: Icon) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const modes = ['Distance', 'Edge', 'Diameter', 'Angle', 'Bounds'] as const;
export const views = ['Isometric', 'Front', 'Back', 'Right', 'Left', 'Top', 'Bottom'] as const;
function button(id: string, label: string, glyph: Icon, caption = '') {
  return `<button id="${id}" title="${label}" aria-label="${label}">${icon(glyph)}${caption ? '<span>' + caption + '</span>' : ''}</button>`;
}

export function mount() {
  document.body.insertAdjacentHTML(
    'afterbegin',
    `
    <header>
      ${button('treeToggle', 'Toggle components', 'panel')}
      <i></i>
      <label>${icon('cube')}<select id="views" aria-label="Camera view">${views.map((v) => '<option>' + v + '</option>').join('')}<option hidden disabled>Custom</option></select></label>
      ${button('fit', 'Fit visible bodies (F)', 'fit')}
      <i></i>
      ${button('shaded', 'Shaded', 'shaded')}
      ${button('wire', 'Wireframe (W)', 'wire')}
      ${button('grid', 'Toggle ground grid (G)', 'grid')}
      <div class="grow"></div>
      ${button('measure', 'Measure (M)', 'ruler', 'Measure')}
    </header>
    <main>
      <aside>
        <div class="heading">Components<div class="grow"></div><button id="all" title="Show all bodies">Show all</button></div>
        <div id="tree"></div>
      </aside>
      <section id="stage">
        <canvas id="canvas" tabindex="0" aria-label="3D model"></canvas>
        <div id="tools" hidden>
          <div class="modes">${modes.map((m) => button(m, m, m, m)).join('')}<i></i>${button('close', 'Exit measurement (Esc)', 'close')}</div>
          <div id="prompt"></div>
        </div>
        <div class="note" hidden id="reading" role="status">
          <div><strong id="value"></strong><small id="quality"></small></div>
          <div id="distances" hidden>
            <span><b>X</b> <span id="distanceX"></span></span>
            <span><b>Y</b> <span id="distanceY"></span></span>
            <span><b>Z</b> <span id="distanceZ"></span></span>
          </div>
        </div>
        <canvas width="192" height="192" id="axes" aria-hidden="true"></canvas>
        <div id="scale"><span></span><div></div></div>
        <div id="nothing" hidden>All bodies hidden <button id="restore">Show all</button></div>
        <div id="notice" role="status" hidden><strong id="summary"></strong><div id="detail"></div>
          <div class="actions"><button id="retry">Retry</button><button id="settings">Settings</button><button id="open">Open in SolidCraft</button></div>
        </div>
      </section>
    </main>
    <footer><span id="counts"></span><span id="links"></span><div class="grow"></div><span class="hint">Drag to orbit · Right-drag to pan · Scroll to zoom</span><span id="units">mm</span></footer>
  `,
  );
}

export function notice(title = '', message = '', error = false) {
  get('notice').hidden = !title;
  get('notice').classList.toggle('error', error);
  get('summary').textContent = title;
  get('detail').textContent = message;
  get('retry').parentElement!.hidden = !error;
}
