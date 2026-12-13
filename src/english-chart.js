import embed from 'vega-embed';

const NS = 'http://www.w3.org/2000/svg';
// 27 pt at native scale, or 18 pt after the measured two-thirds PDF reduction.
const FONT_SIZE = 36;
const LINE_HEIGHT = Math.ceil(FONT_SIZE * 1.25);
const roles = ['axis-label', 'axis-title', 'legend-label', 'legend-title'];

function setEnglishText(node, text) {
  node.removeAttribute('style');
  node.setAttribute('font-family', 'Arial, sans-serif');
  node.setAttribute('font-size', FONT_SIZE);
  node.setAttribute('fill', 'black');
  node.textContent = text;
}

function wrapAtAnchor(node, text, maxWidth, x = node.getAttribute('x') || '0') {
  setEnglishText(node, text);
  if (node.getComputedTextLength() <= maxWidth) return;
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const trial = line ? line + ' ' + word : word;
    node.textContent = trial;
    if (line && node.getComputedTextLength() > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  node.replaceChildren();
  lines.forEach((value, index) => {
    const span = document.createElementNS(NS, 'tspan');
    span.setAttribute('x', x);
    span.setAttribute('dy', index ? String(LINE_HEIGHT) : '0');
    span.textContent = value;
    node.append(span);
  });
}

function expandViewport(svg) {
  const [x, y, width, height] = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);
  const padding = 24;
  // The English header can move the entire plot, including its data marks.
  const bounds = [...svg.querySelectorAll('text, .role-mark path')].flatMap(node => {
    if (!node.getClientRects().length) return [];
    const box = node.getBBox();
    const transform = svg.getCTM().inverse().multiply(node.getCTM());
    return [
      [box.x, box.y], [box.x + box.width, box.y],
      [box.x, box.y + box.height], [box.x + box.width, box.y + box.height],
    ].map(([left, top]) => new DOMPoint(left, top).matrixTransform(transform));
  });
  const left = Math.min(x, ...bounds.map(point => point.x - padding));
  const top = Math.min(y, ...bounds.map(point => point.y - padding));
  const right = Math.max(x + width, ...bounds.map(point => point.x + padding));
  const bottom = Math.max(y + height, ...bounds.map(point => point.y + padding));
  svg.setAttribute('width', svg.width.baseVal.value * (right - left) / width);
  svg.setAttribute('height', svg.height.baseVal.value * (bottom - top) / height);
  svg.setAttribute('viewBox', [left, top, right - left, bottom - top].join(' '));
}

// Vega renders the original label strings from the same elaborated spec.
// Copy the strings onto the tactile SVG so the mark geometry and label anchors
// are inherited from the Braille version, including the app's annotations.
export async function makeEnglishChart(braille, elaboratedSpec, key, pruneAxes) {
  const source = document.createElement('div');
  source.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
  document.body.append(source);
  let embedded;
  try {
    embedded = await embed(source, elaboratedSpec, { renderer: 'svg', actions: false });
    pruneAxes(source, key);
    const english = braille.cloneNode(true);
    english.setAttribute('lang', 'en');
    source.append(english);

    for (const role of roles) {
      const before = [...source.querySelector('svg').querySelectorAll(`.role-${role} text`)];
      const after = [...english.querySelectorAll(`.role-${role} text`)];
      if (before.length !== after.length) throw new Error(`Could not match ${role} text positions.`);
      after.forEach((node, index) => {
        const original = before[index];
        const lines = [...original.querySelectorAll('tspan')];
        setEnglishText(node, original.textContent);
        if (lines.length) {
          const copies = lines.map(line => line.cloneNode(true));
          if (role === 'axis-title') {
            for (const line of copies.slice(1)) {
              line.setAttribute('dy', String(LINE_HEIGHT));
            }
          }
          node.replaceChildren(...copies);
        }
        node.setAttribute('aria-label', lines.length ? lines.map(line => line.textContent).join(' ') : original.textContent);
      });
    }

    if (key === 'ssi_youth') {
      const axis = [...english.querySelectorAll('.role-axis')].find(node =>
        node.getAttribute('aria-label')?.startsWith('X-axis'));
      const labels = [...axis.querySelectorAll('.role-axis-label text')];
      const positions = labels.map(node => node.getCTM().e);
      const scale = Math.abs(labels[0].getCTM().a);
      const width = Math.min(...positions.slice(1).map((x, index) => x - positions[index])) / scale - 16;
      for (const label of labels) wrapAtAnchor(label, label.textContent, width);

      // Put the middle label on the next baseline and extend its tick to match.
      const stagger = english.createSVGTransform();
      stagger.setTranslate(0, LINE_HEIGHT);
      labels[1].transform.baseVal.insertItemBefore(stagger, 0);
      const middleTick = axis.querySelectorAll('.role-axis-tick line')[1];
      middleTick.setAttribute('y2', Number(middleTick.getAttribute('y2')) + LINE_HEIGHT);
    }

    // A taller print title may touch the top tick. Keep it beside the same
    // axis and open only as much vertical space as the text needs.
    for (const axis of english.querySelectorAll('.role-axis')) {
      if (!axis.getAttribute('aria-label')?.startsWith('Y-axis')) continue;
      const title = axis.querySelector('.role-axis-title text');
      if (!title) continue;
      const bounds = title.getBoundingClientRect();
      const clearances = [...axis.querySelectorAll('.role-axis-label text')].map(label => {
        const box = label.getBoundingClientRect();
        return box.left < bounds.right && box.right > bounds.left && box.bottom > bounds.top && box.top < bounds.bottom
          ? bounds.bottom - box.top + 6
          : 0;
      });
      const shift = Math.max(0, ...clearances);
      if (shift && title.getCTM().d > 0) {
        const moved = english.createSVGTransform();
        moved.setTranslate(0, -shift / Math.abs(axis.getScreenCTM().d));
        title.transform.baseVal.insertItemBefore(moved, 0);
      }
    }

    const header = english.querySelector('[data-preserved-header]');
    const plot = english.querySelector('[data-preserved-plot]');
    const originalHeader = header.getBBox();
    let nextTop = originalHeader.y;
    const available = english.viewBox.baseVal.width - 80;
    for (const block of header.querySelectorAll('[data-original-text]')) {
      const first = block.querySelector('text');
      if (!first) continue;
      block.replaceChildren(first);
      wrapAtAnchor(first, block.getAttribute('data-original-text'), available);
      const bounds = block.getBBox();
      block.setAttribute('transform', `translate(0,${nextTop - bounds.y})`);
      nextTop += bounds.height + 12;
    }
    const headerGrowth = nextTop - 12 - (originalHeader.y + originalHeader.height);
    const shiftPlot = english.createSVGTransform();
    shiftPlot.setTranslate(0, Math.max(0, headerGrowth) + FONT_SIZE / 2);
    plot.transform.baseVal.insertItemBefore(shiftPlot, 0);
    if (key === 'infant_gdp') {
      const axisTitle = [...plot.querySelectorAll('.role-axis-title text')]
        .find(title => title.getAttribute('aria-label')?.startsWith('Infant Mortality Rate'));
      if (axisTitle) {
        const scale = Math.abs(english.getScreenCTM().d);
        const gap = axisTitle.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
        shiftPlot.setTranslate(0, shiftPlot.matrix.f + Math.max(0, 12 - gap / scale));
      }
    }

    for (const block of plot.querySelectorAll('[data-callout-width]')) {
      const first = block.querySelector('text');
      const top = block.getBBox().y + block.transform.baseVal.getItem(0).matrix.f;
      block.replaceChildren(first);
      wrapAtAnchor(first, block.getAttribute('data-original-text'), Number(block.getAttribute('data-callout-width')));
      const bounds = block.getBBox();
      const bottom = block.getAttribute('data-callout-bottom');
      const offset = bottom === null ? top - bounds.y : Number(bottom) - bounds.y - bounds.height;
      block.setAttribute('transform', `translate(0,${offset})`);
    }

    if (key === 'chipotle_calories') {
      // English and Braille wrap differently. Clear the header after reflow.
      const notes = [...plot.querySelectorAll('[data-callout-width]')];
      const gap = Math.min(...notes.map(n => n.getBoundingClientRect().top))
        - header.getBoundingClientRect().bottom;
      if (gap < 28) shiftPlot.setTranslate(0, shiftPlot.matrix.f +
        (28 - gap) / Math.abs(plot.getScreenCTM().d));
    }
    const annotations = 'text[data-drive-thru-label], text[data-slice-label], text[data-bar-value], text[aria-label="GNQ"]';
    for (const node of english.querySelectorAll(annotations)) {
      const original = node.getAttribute('aria-label');
      if (node.hasAttribute('data-drive-thru-label') && node.children.length > 1) {
        const words = original.split(/\s+/);
        wrapAtAnchor(node, original, Math.max(...words.map(word => {
          setEnglishText(node, word);
          return node.getComputedTextLength();
        })));
      } else {
        setEnglishText(node, original);
      }
    }
    expandViewport(english);
    return english;
  } finally {
    embedded?.finalize();
    source.remove();
  }
}
