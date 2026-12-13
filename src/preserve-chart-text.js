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
  // Split the two peak notes between their anchors, above the axis title.
  const target = calories => bars.find(node => node.getAttribute('aria-label')
    ?.startsWith(`${calories.toLocaleString('en-US')} calories:`)).getBBox();
  const middle = (target(1050).x + target(1450).x) / 2;
  const title = svg.querySelector('.role-axis-title text');
  const top = title ? (title.getBoundingClientRect().top - group.getScreenCTM().f)
    / group.getScreenCTM().d : area.y;
  const ceiling = Math.min(area.y - 150, top - 60);
  const tail = Math.min(...bars.map(node => node.getBBox())
    .filter(box => box.x > reference).map(box => box.y)) - 22;
  for (const { calories, position, text } of callouts) {
    const peak = position === 'above-bars';
    const bar = target(calories);
    const first = bar.x < middle;
    const left = peak ? (first ? area.x : middle + 16) : reference + 16;
    const right = peak && first ? middle - 16 : area.x + area.width;
    const width = right - left;
    if (peak) {
      const line = document.createElementNS(NS, 'line');
      const x = bar.x + bar.width / 2;
      for (const [key, value] of Object.entries({x1:x, x2:x, y1:ceiling+12, y2:bar.y-10, stroke:'black', 'stroke-width':2})) {
        line.setAttribute(key, value);
      }
      group.appendChild(line);
    }
    wrappedBlock(group, await translate.text(text), text, width, 0, left);
    const block = group.lastElementChild;
    block.setAttribute('data-callout-width', width);
    block.setAttribute('paint-order', 'stroke fill');
    block.setAttribute('stroke', 'white');
    block.setAttribute('stroke-width', '8');
    block.setAttribute('stroke-linejoin', 'round');
    const bottom = peak ? ceiling : position === 'reference-bottom' ? tail : null;
    if (bottom !== null) block.setAttribute('data-callout-bottom', bottom);
    const bounds = block.getBBox();
    const offset = (bottom === null ? area.y - 40 : bottom - bounds.height) - bounds.y;
    block.setAttribute('transform', `translate(0,${offset})`);
  }
}

async function addYearCallouts(svg, spec, translate) {
  const notes = spec.usermeta?.yearCallouts;
  if (!notes) return;
  const bars = [...svg.querySelectorAll('.mark-rect.role-mark path')]
    .map(bar => bar.getBBox()).sort((a, b) => a.x - b.x);
  const rows = [...spec.data.values].sort((a, b) => a.year - b.year);
  const group = svg.querySelector('.mark-rect.role-mark');
  const split = bars[rows.findIndex(row => row.excess_women_per_100_men > 0)].x;
  for (const { year, text } of notes) {
    const index = rows.findIndex(row => row.year === year);
    const bar = bars[index];
    const above = rows[index].excess_women_per_100_men < 0;
    const x = bar.x + bar.width / 2;
    const zero = above ? bar.y : bar.y + bar.height;
    const sign = above ? -1 : 1;
    const left = above ? bars[0].x + 20 : split + 20;
    const right = above ? split - 24 : bars.at(-1).x + bars.at(-1).width - 16;
    const arrow = document.createElementNS(NS, 'path');
    arrow.setAttribute('d', `M${x},${zero + sign*60}v${-sign*48} m-10,${sign*14} l10,${-sign*14} l10,${sign*14}`);
    arrow.setAttribute('stroke', 'black');
    arrow.setAttribute('stroke-width', '3');
    arrow.setAttribute('fill', 'none');
    arrow.setAttribute('aria-hidden', 'true');
    group.appendChild(arrow);
    wrappedBlock(group, await translate.text(text), text, right - left, 0, left);
    const block = group.lastElementChild;
    block.setAttribute('data-callout-width', right - left);
    block.setAttribute('paint-order', 'stroke fill');
    block.setAttribute('stroke', 'white');
    block.setAttribute('stroke-width', '8');
    block.setAttribute('stroke-linejoin', 'round');
    const edge = zero + sign * 80;
    if (above) block.setAttribute('data-callout-bottom', edge);
    const box = block.getBBox();
    block.setAttribute('transform', `translate(0,${edge - box.y - (above ? box.height : 0)})`);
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
    await addYearCallouts(svg, spec, translate);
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
    if (content.legendNote) {
      const legend = plot.querySelector('.role-legend');
      const bottom = legend.getBoundingClientRect().bottom;
      const y = (bottom - plot.getScreenCTM().f) / plot.getScreenCTM().d;
      const addNote = async (text, top) => {
        wrappedBlock(plot, await translate.text(text), text, width - 80, 0);
        const block = plot.lastElementChild;
        block.setAttribute('data-callout-width', width - 80);
        block.setAttribute('transform', `translate(0,${top - block.getBBox().y})`);
      };
      await addNote(content.legendNote, y + 28);
      const area = plotBounds(plot);
      if (content.footnote) await addNote(content.footnote, area.y + area.height + 42);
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
