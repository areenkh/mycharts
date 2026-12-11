// Add the original GNQ annotation next to its reconstructed point.
// Call only for the infant/GDP example, after tactileVegaLite returns.
export async function addGNQAnnotation(svg) {
  // The spec's description encoding makes GNQ the point's accessible label.
  const point = [...svg.querySelectorAll('.role-mark path')]
    .find(node => node.getAttribute('aria-label') === 'GNQ');
  if (!point) {
    throw new Error('Cannot locate the GNQ point to attach its annotation.');
  }

  const worker = new Worker('/original-text-worker.js');
  let translated;
  try {
    translated = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('GNQ Braille translation timed out.'));
      }, 15000);
      worker.onmessage = ({ data }) => {
        if (data.id !== 1) return;
        clearTimeout(timer);
        if (data.error) reject(new Error(data.error));
        else resolve(data.translatedText);
      };
      worker.onerror = event => {
        clearTimeout(timer);
        reject(new Error(event.message || 'GNQ translation worker failed.'));
      };
      worker.postMessage({ id: 1, text: 'GNQ', tableName: 'en-ueb-g2.ctb' });
    });
  } finally {
    worker.terminate();
  }

  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  const transform = point.getAttribute('transform');
  if (transform) text.setAttribute('transform', transform);
  text.setAttribute('x', '22');
  text.setAttribute('y', '8');
  text.setAttribute('fill', 'black');
  text.setAttribute('font-family', 'Swell Braille');
  text.setAttribute('font-size', '24');
  text.setAttribute('font-weight', 'normal');
  text.setAttribute('aria-label', 'GNQ');
  text.setAttribute('role', 'img');
  text.textContent = translated;
  point.parentNode.appendChild(text);
}
