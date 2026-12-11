export function addCalorieReference(svg) {
  const bars = [...svg.querySelectorAll('.mark-rect.role-mark path')];
  const reference = bars.find(bar => bar.getAttribute('aria-label')?.startsWith('2,000 calories:'));
  if (!reference) throw new Error('Could not locate the 2,000-calorie reference.');

  const area = reference.parentNode.getBBox();
  const bar = reference.getBBox();
  const x = bar.x + bar.width / 2;
  const line = document.createElementNS(svg.namespaceURI, 'line');
  line.setAttribute('x1', x);
  line.setAttribute('x2', x);
  line.setAttribute('y1', area.y);
  line.setAttribute('y2', area.y + area.height);
  line.setAttribute('stroke', 'black');
  line.setAttribute('stroke-width', '3');
  line.setAttribute('stroke-dasharray', '12 8');
  line.setAttribute('role', 'img');
  line.setAttribute('aria-label', '2,000-calorie reference');
  reference.parentNode.append(line);
}
