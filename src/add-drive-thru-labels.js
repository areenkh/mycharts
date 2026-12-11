const NS = 'http://www.w3.org/2000/svg';
const GAP = 10;
const intersects = (a, b, gap = GAP) => a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;

// Measure in root SVG units so browser zoom and CSS scaling cannot change
// the available placements or the tactile clearance between annotations.
function rootRectangle(svg, box) {
  const inverse = svg.getScreenCTM().inverse();
  const corners = [[box.left, box.top], [box.right, box.bottom]]
    .map(([x, y]) => new DOMPoint(x, y).matrixTransform(inverse));
  return {left: Math.min(...corners.map(p => p.x)), right: Math.max(...corners.map(p => p.x)),
    top: Math.min(...corners.map(p => p.y)), bottom: Math.max(...corners.map(p => p.y))};
}

function rectangle(node, box, dx = 0, dy = 0) {
  const matrix = node.ownerSVGElement.getScreenCTM().inverse().multiply(node.getScreenCTM());
  const corners = [[box.x + dx, box.y + dy], [box.x + box.width + dx, box.y + box.height + dy]]
    .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  return {left:Math.min(...corners.map(p => p.x)),right:Math.max(...corners.map(p => p.x)),top:Math.min(...corners.map(p => p.y)),bottom:Math.max(...corners.map(p => p.y))};
}

function writeLines(node, lines) {
  node.replaceChildren();
  lines.forEach((line, i) => {
    const span = document.createElementNS(NS, 'tspan');
    span.setAttribute('x', '0');
    span.setAttribute('dy', i ? '42' : '0');
    span.textContent = line;
    node.appendChild(span);
  });
}

// Change annotation placement only. Keep data coordinates, wording, and Braille size.
export async function addDriveThruLabels(svg, spec) {
  await document.fonts.load('24px "Swell Braille"');
  await document.fonts.ready;
  const worker = new Worker('/original-text-worker.js');
  const points = [...svg.querySelectorAll('.role-mark path')];
  const obstacleNodes = [...svg.querySelectorAll('.role-axis-label text, .role-axis-title text, .role-axis-domain path, .role-axis-grid line, .role-axis-grid path, .role-axis-tick line'), ...points];
  const obstacles = obstacleNodes.map(node => rootRectangle(svg, node.getBoundingClientRect()));
  const gridBoxes = [...svg.querySelectorAll('.role-axis-grid line, .role-axis-grid path')].map(node => rootRectangle(svg, node.getBoundingClientRect())).filter(b => b.right - b.left > 50);
  const left = Math.min(...gridBoxes.map(b => b.left)) + GAP;
  const right = Math.max(...gridBoxes.map(b => b.right)) - GAP;
  if (!Number.isFinite(left) || !Number.isFinite(right)) throw new Error('Cannot measure drive-thru plot boundaries.');
  const labels = [];
  try {
    for (const [index, row] of spec.data.values.entries()) {
      const point = points.find(node => node.getAttribute('aria-label') === row.Chain);
      if (!point) throw new Error(`Cannot locate point: ${row.Chain}`);
      const translated = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Annotation translation timed out.')), 15000);
        worker.onmessage = ({data}) => {
          if (data.id !== index) return;
          clearTimeout(timer);
          if (data.error) reject(new Error(data.error)); else resolve(data.translatedText);
        };
        worker.onerror = event => {clearTimeout(timer); reject(new Error(event.message));};
        worker.postMessage({id:index, text:row.Chain, tableName:'en-ueb-g2.ctb'});
      });
      const node = document.createElementNS(NS, 'text');
      node.setAttribute('transform', point.getAttribute('transform') || '');
      node.setAttribute('font-family', 'Swell Braille');
      node.setAttribute('font-size', '24');
      node.setAttribute('font-weight', 'normal');
      node.setAttribute('fill', 'black');
      node.setAttribute('aria-label', row.Chain);
      node.setAttribute('data-drive-thru-label', row.Chain);
      point.parentNode.appendChild(node);
      const variants = [[translated]];
      // Break only at an existing space, preserving every Braille cell.
      const words = translated.split(/[ \u2800]+/);
      if (words.length > 1) {
        const split = Math.ceil(words.length / 2);
        variants.push([words.slice(0, split).join(' '), words.slice(split).join(' ')]);
      }
      const pointBox = rootRectangle(svg, point.getBoundingClientRect());
      const px = (pointBox.left + pointBox.right) / 2;
      const py = (pointBox.top + pointBox.bottom) / 2;
      const candidates = [];
      for (const lines of variants) {
        writeLines(node, lines);
        const b = node.getBBox();
        for (const baseX of [-b.width - 24, -b.width / 2, 24]) {
          for (const shiftX of [0, -32, 32, -64, 64]) {
            for (let dy = -112; dy <= 112; dy += 8) {
              const dx = baseX + shiftX;
              const box = rectangle(node, b, dx, dy);
              if (box.left < left || box.right > right || obstacles.some(o => intersects(box, o))) continue;
              const distance = Math.hypot(Math.max(box.left - px, 0, px - box.right), Math.max(box.top - py, 0, py - box.bottom));
              if (distance > 45) continue;
              const centerDistance = Math.hypot((box.left + box.right) / 2 - px, (box.top + box.bottom) / 2 - py);
              candidates.push({box, dx, dy, lines, cost:distance + centerDistance * 0.2 + (lines.length - 1) * 24});
            }
          }
        }
      }
      candidates.sort((a, b) => a.cost - b.cost);
      labels.push({node, name:row.Chain, candidates:candidates.slice(0, 100)});
    }
  } finally {worker.terminate();}
  labels.sort((a, b) => a.candidates.length - b.candidates.length);
  const selected = [];
  let attempts = 0;
  function place(index) {
    if (index === labels.length) return true;
    if (++attempts > 100000) return false;
    for (const candidate of labels[index].candidates) {
      if (selected.some(other => intersects(candidate.box, other.box, 14))) continue;
      selected.push(candidate);
      if (place(index + 1)) return true;
      selected.pop();
    }
    return false;
  }
  if (!place(0)) throw new Error('Annotations need more plot space; no collision-free layout found.');
  labels.forEach(({node}, index) => {
    const chosen = selected[index];
    writeLines(node, chosen.lines);
    const transform = node.getAttribute('transform');
    node.setAttribute('transform', `${transform} translate(${chosen.dx},${chosen.dy})`);
  });
  // Check the actual final DOM before the download can be enabled.
  const boxes = labels.map(({node}) => rootRectangle(svg, node.getBoundingClientRect()));
  boxes.forEach((box, i) => {
    if (obstacles.some(o => intersects(box, o, GAP - 1)) || boxes.slice(0, i).some(other => intersects(box, other, 13))) {
      throw new Error(`Annotation collision: ${labels[i].name}`);
    }
  });
  svg.setAttribute('data-annotation-layout', 'collision-checked');
}
