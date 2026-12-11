// TVL translates the main title, but its current conversion skips subtitles.
// This helper translates the subtitle elements already present in the SVG.
export async function translateSubtitle(svg, workerUrl = '/worker.js') {
  const nodes = [...svg.querySelectorAll('.role-title-subtitle text')];
  if (!nodes.length) return;

  const worker = new Worker(workerUrl);
  try {
    for (let id = 0; id < nodes.length; id++) {
      const text = nodes[id].textContent || '';
      const translated = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Subtitle Braille translation timed out.'));
        }, 15000);
        worker.onmessage = ({ data }) => {
          if (data.id !== id) return;
          clearTimeout(timer);
          if (data.error) reject(new Error(data.error));
          else resolve(data.translatedText);
        };
        worker.onerror = (event) => {
          clearTimeout(timer);
          reject(new Error(event.message || 'Subtitle worker failed.'));
        };
        worker.postMessage({ id, text, tableName: 'en-ueb-g2.ctb' });
      });
      nodes[id].textContent = translated;
    }
  } finally {
    worker.terminate();
  }
}
