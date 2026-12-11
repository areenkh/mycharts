// Measure translated Braille after font loading; keep each label in its tick column.
export async function wrapCategoryLabels(svg) {
  await document.fonts.ready;
  const axis = [...svg.querySelectorAll('.role-axis')].find(node =>
    (node.getAttribute('aria-label') || '').startsWith('X-axis'));
  if (!axis) throw new Error('Cannot locate category axis.');
  const labels = [...axis.querySelectorAll('.role-axis-label text')];
  if (labels.length < 2) return;
  const centers = labels.map(node => node.getCTM().e);
  const scale = Math.abs(labels[0].getCTM().a) || 1;
  const width = Math.min(...centers.slice(1).map((x, i) => Math.abs(x - centers[i]))) / scale - 32;
  if (width <= 0) throw new Error('Insufficient space for category labels.');
  for (const label of labels) {
    const original = label.textContent;
    label.setAttribute('aria-label', original);
    label.setAttribute('text-anchor', 'middle');
    const x = label.getAttribute('x') || '0';
    const fontSize = parseFloat(getComputedStyle(label).fontSize) || 24;
    const lines = [];
    let line = '';
    // Braille spaces may be either ordinary spaces or U+2800.
    for (const word of original.split(/[\s\u2800]+/)) {
      const trial = line ? line + ' ' + word : word;
      label.textContent = trial;
      if (line && label.getComputedTextLength() > width) {
        lines.push(line);
        line = word;
      } else line = trial;
      label.textContent = line;
      if (label.getComputedTextLength() > width) {
        let part = '';
        for (const cell of line) {
          label.textContent = part + cell;
          if (part && label.getComputedTextLength() > width) {
            lines.push(part);
            part = cell;
          } else part += cell;
        }
        line = part;
      }
    }
    if (line) lines.push(line);
    label.replaceChildren();
    lines.forEach((text, i) => {
      const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
      span.setAttribute('x', x);
      span.setAttribute('dy', i ? String(fontSize * 1.75) : '0');
      span.textContent = text;
      label.appendChild(span);
    });
  }
  // Fail visibly instead of exporting labels that collide.
  const boxes = labels.map(label => label.getBoundingClientRect());
  for (let i = 1; i < boxes.length; i++) {
    if (boxes[i - 1].right + 8 > boxes[i].left) {
      throw new Error('Category labels need more horizontal space.');
    }
  }
}
