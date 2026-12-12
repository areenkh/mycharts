const NS = 'http://www.w3.org/2000/svg';
const FONT = 'Swell Braille';
const FONT_SIZE = 24;
const LINE_HEIGHT = 42;

async function translator() {
  const worker = new Worker('/original-text-worker.js');
  let id = 0;
  return {
    close: () => worker.terminate(),
    text: text => new Promise((resolve, reject) => {
      const current = ++id;
      const timer = setTimeout(() => reject(new Error('Annotation Braille translation timed out.')), 20000);
      worker.onmessage = ({ data }) => {
        if (data.id !== current) return;
        clearTimeout(timer);
        if (data.error) reject(new Error(data.error));
        else resolve(data.translatedText);
      };
      worker.onerror = event => {
        clearTimeout(timer);
        reject(new Error(event.message || 'Annotation worker failed.'));
      };
      worker.postMessage({ id: current, text, tableName: 'en-ueb-g2.ctb' });
    })
  };
}

function textNode(group, value, x, y, original) {
  const node = document.createElementNS(NS, 'text');
  node.setAttribute('x', x);
  node.setAttribute('y', y);
  node.setAttribute('font-family', FONT);
  node.setAttribute('font-size', FONT_SIZE);
  node.setAttribute('font-weight', 'normal');
  node.setAttribute('fill', 'black');
  if (original) node.setAttribute('aria-label', original);
  node.textContent = value;
  group.appendChild(node);
  return node;
}

// Wrap translated text using its actual embedded Braille font metrics.
function wrappedBlock(group, braille, original, width, top, x = 40) {
  const block = document.createElementNS(NS, 'g');
  block.setAttribute('aria-label', original);
  block.setAttribute('role', 'img');
  block.setAttribute('data-original-text', original);
  group.appendChild(block);
  let line = '';
  let y = top;
  let node = textNode(block, '', x, y);
  for (const word of braille.split(/\s+/)) {
    const trial = line ? `${line} ${word}` : word;
    node.textContent = trial;
    if (line && node.getComputedTextLength() > width) {
      node.textContent = line;
      y += LINE_HEIGHT;
      line = word;
      node = textNode(block, word, x, y);
    } else line = trial;
  }
  return y + LINE_HEIGHT;
}

async function addCalorieCallouts(svg, callouts, translate) {
  if (!callouts?.length) return;
  const bars = [...svg.querySelectorAll('.mark-rect.role-mark path')];
  const group = bars[0].parentNode;
  const area = group.getBBox();
  const reference = Number(group.querySelector('line[aria-label="2,000-calorie reference"]').getAttribute('x1'));
  for (const { calories, position, text } of callouts) {
    const bar = bars.find(node => node.getAttribute('aria-label')?.startsWith(`${calories.toLocaleString('en-US')} calories:`));
    const left = position === 'above-bars' ? bar.getBBox().x : reference + 16;
    const right = position === 'above-bars' ? reference - 16 : area.x + area.width;
    const width = right - left;
    const top = area.y + (position === 'reference-bottom' ? area.height * 0.70 : 0);
    wrappedBlock(group, await translate.text(text), text, width, top, left);
    const block = group.lastElementChild;
    block.setAttribute('data-calorie-callout-width', String(width));
    const bounds = block.getBBox();
    const bottom = position === 'above-bars' && calories > 1050
      ? Math.min(...bars.map(node => node.getBBox())
          .filter(box => box.x + box.width > left && box.x < right).map(box => box.y)) - 12
      : null;
    if (bottom !== null) block.setAttribute('data-calorie-callout-bottom', String(bottom));
    const offset = bottom === null ? top - bounds.y : bottom - bounds.y - bounds.height;
    block.setAttribute('transform', `translate(0,${offset})`);
  }
}

function dimensions(svg) {
  const viewBox = svg.getAttribute('viewBox');
  const values = viewBox ? viewBox.trim().split(/[\s,]+/).map(Number)
    : [0, 0, svg.width.baseVal.value, svg.height.baseVal.value];
  if (values.length !== 4 || !values.every(Number.isFinite)) throw new Error('Invalid SVG dimensions.');
  return values;
}

// Measure chart content without Vega's page-sized background/frame paths.
// Convert each group's local bounds into the plot wrapper's coordinates.
function plotBounds(plot) {
  const inverse = plot.getCTM().inverse();
  const points = [...plot.querySelectorAll('text, line, path:not(.background):not(.foreground), rect:not(.background):not(.foreground), circle, ellipse, polygon, polyline')]
    .filter(node => node.getClientRects().length && getComputedStyle(node).display !== 'none' && getComputedStyle(node).visibility !== 'hidden')
    .flatMap(node => {
      const b = node.getBBox();
      const matrix = inverse.multiply(node.getCTM());
      return [[b.x, b.y], [b.x + b.width, b.y],
        [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
        .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
    });
  if (!points.length) return plot.getBBox();
  const y = Math.min(...points.map(p => p.y));
  return { y, height: Math.max(...points.map(p => p.y)) - y };
}

// Add outside percentage labels in the app after TVL renders the pie.
async function addSliceLabels(svg, spec, translate) {
  const setting = spec.usermeta?.slicePercentLabels;
  const labels = setting === true
    ? spec.data.values.map(({ category, percent, slice_order }) => ({
        status: category, text: `${percent}%`, share: percent / 100, order: slice_order
      }))
    : setting;
  if (!labels?.length) return;
  const paths = [...svg.querySelectorAll('.role-mark path')];
  const bounds = paths.map(path => path.getBBox());
  const radius = Math.max(...bounds.map(b => b.x + b.width));
  let cumulative = 0;
  for (const label of [...labels].sort((a, b) => a.order - b.order)) {
    const path = paths.find(p => p.getAttribute('aria-label') === label.status);
    if (!path) throw new Error(`Cannot locate pie slice: ${label.status}`);
    const angle = (cumulative + label.share / 2) * 2 * Math.PI;
    cumulative += label.share;
    // Keep Braille clear of the texture and connect it to the slice midpoint.
    // Route the two smallest food waste labels to opposite sides of noon.
    const direction = setting === true && label.order === labels.length - 1
      ? 1 : Math.sign(Math.sin(angle));
    const startX = Math.sin(angle) * (radius + 8);
    const startY = -Math.cos(angle) * (radius + 8);
    const endX = Math.sin(angle) * (radius + 48);
    const endY = -Math.cos(angle) * (radius + 48);
    const leader = document.createElementNS(NS, 'path');
    leader.setAttribute('d', `M${startX},${startY} L${endX},${endY} L${endX + direction * 20},${endY}`);
    leader.setAttribute('fill', 'none');
    leader.setAttribute('stroke', 'black');
    leader.setAttribute('stroke-width', '2');
    leader.setAttribute('aria-hidden', 'true');
    leader.setAttribute('data-slice-leader', label.status);
    path.parentNode.appendChild(leader);
    const node = textNode(path.parentNode, await translate.text(label.text),
      endX + direction * 36, endY + 8, label.text);
    if (path.hasAttribute('transform')) {
      node.setAttribute('transform', path.getAttribute('transform'));
      leader.setAttribute('transform', path.getAttribute('transform'));
    }
    node.setAttribute('text-anchor', direction > 0 ? 'start' : 'end');
    node.setAttribute('data-original-text', label.text);
    node.setAttribute('data-slice-label', label.status);
  }
}

// Call while SVG is attached to the page, before enabling the download button.
export async function preserveChartText(svg, spec, displayTitle) {
  const content = spec.usermeta?.preservedText;
  if (!content) return;
  await document.fonts.load(`${FONT_SIZE}px "${FONT}"`);
  await document.fonts.ready;
  const [vx, vy, width, height] = dimensions(svg);
  const oldWidth = svg.width.baseVal.value;
  const oldHeight = svg.height.baseVal.value;
  const plot = document.createElementNS(NS, 'g');
  plot.setAttribute('data-preserved-plot', 'true');
  for (const child of [...svg.children]) {
    if (!['defs', 'style', 'metadata', 'title', 'desc'].includes(child.localName)) plot.appendChild(child);
  }
  svg.appendChild(plot);
  const header = document.createElementNS(NS, 'g');
  header.setAttribute('data-preserved-header', 'true');
  svg.appendChild(header);
  const translate = await translator();
  try {
    let top = vy + 40;
    for (const original of [displayTitle, ...(content.subtitle || [])].filter(Boolean)) {
      top = wrappedBlock(header, await translate.text(original), original, width - 80, top) + 12;
    }
    await addSliceLabels(svg, spec, translate);
    await addCalorieCallouts(svg, spec.usermeta?.calorieCallouts, translate);
    if (spec.usermeta?.barValueLabels) {
      const bars = [...svg.querySelectorAll('.role-mark path')];
      for (const item of spec.usermeta.barValueLabels) {
        const bar = bars.find(node => {
          const label = node.getAttribute('aria-label') || '';
          return label.includes(item.income) && label.includes(item.workers);
        });
        if (!bar) throw new Error('Missing retirement bar: ' + item.income + ', ' + item.workers);
        const b = bar.getBBox();
        const value = '$' + item.dollars.toLocaleString('en-US');
        const label = textNode(bar.parentNode, await translate.text(value), b.x + b.width + 12, b.y + b.height / 2 + 8, value);
        if (bar.hasAttribute('transform')) label.setAttribute('transform', bar.getAttribute('transform'));
        label.setAttribute('data-bar-value', String(item.dollars));
      }
    }
    const headerBounds = header.getBBox();
    const bounds = plotBounds(plot);
    const plotOffset = headerBounds.y + headerBounds.height + 24 - bounds.y;
    plot.setAttribute('transform', `translate(0,${plotOffset})`);
    // Footer credits and notes stay in metadata, outside the visible chart.
    const meta = document.createElementNS(NS, 'metadata');
    meta.textContent = JSON.stringify({ preservedText: content, provenance: spec.usermeta });
    svg.appendChild(meta);
    const groups = [header, plot];
    const boxes = groups.map(g => g.getBBox());
    boxes[1] = { x: boxes[1].x, width: boxes[1].width,
      y: bounds.y + plotOffset, height: bounds.height };
    const left = Math.min(vx, ...boxes.map(b => b.x - 24));
    const right = Math.max(vx + width, ...boxes.map(b => b.x + b.width + 24));
    const bottom = Math.max(...boxes.map(b => b.y + b.height + 24));
    svg.setAttribute('viewBox', `${left} ${vy} ${right - left} ${bottom - vy}`);
    svg.setAttribute('width', String(oldWidth * (right - left) / width));
    svg.setAttribute('height', String(oldHeight * (bottom - vy) / height));
    const title = document.createElementNS(NS, 'title');
    title.textContent = content.title || spec.description;
    svg.prepend(title);
  } finally {
    translate.close();
  }
}
