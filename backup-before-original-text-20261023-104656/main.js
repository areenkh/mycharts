import {
  tactileVegaLite,
  setWorkerUrl
} from 'tactile-vega-lite';
import evSpec from './ev_sales_reconstructed.tvl.json';
import { translateSubtitle } from './translate-subtitle.js';

import lunchSpec from './free_reduced_lunch.tvl.json';
import acaSpec from './aca_assistance.tvl.json';

import infantGdpSpec from './infant_gdp_reconstructed.tvl.json';
import { addGNQAnnotation } from './add-gnq-annotation.js';

setWorkerUrl('/worker.js');

const examples = {
  lunch: {
    spec: lunchSpec,
    filename: 'free-reduced-lunch-tactile.svg'
  },
  aca: {
    spec: acaSpec,
    filename: 'aca-assistance-tactile.svg'
  }, 
  ev: {
  spec: evSpec,
  filename: 'electric-vehicle-sales-reconstructed.svg'
  },
  infant_gdp: {
  spec: infantGdpSpec,
  filename: 'infant-mortality-gdp-reconstructed.svg'
  }
};

const container = document.getElementById('chart');
const status = document.getElementById('status');
const download = document.getElementById('download');
const selector = document.getElementById('chart-select');
const heading = document.getElementById('chart-title');

let currentSvg = null;
let currentFilename = '';

async function generateChart() {
  const example = examples[selector.value];

  selector.disabled = true;
  download.disabled = true;
  currentSvg = null;
  container.replaceChildren();

  const title = example.spec.title;
  heading.textContent = typeof title === 'string'? title: Array.isArray(title.text) ? title.text.join(' ') : title.text;  
  status.textContent = 'Generating chart...';

  try {
    const result = await tactileVegaLite(example.spec);
    await translateSubtitle(result.svg);
    if (selector.value === 'infant_gdp') {
       await addGNQAnnotation(result.svg);
    }
    //// Attach the SVG so your helper can measure text.
    container.replaceChildren(result.svg);
    currentSvg = result.svg;
    currentFilename = example.filename;

    status.textContent = 'Chart ready.';
    download.disabled = false;
  } catch (error) {
    console.error(error);
    status.textContent =
      `Chart generation failed: ${error.message}`;
  } finally {
    selector.disabled = false;
  }
}

selector.addEventListener('change', generateChart);

download.addEventListener('click', () => {
  if (!currentSvg) return;

  const svgText = new XMLSerializer()
    .serializeToString(currentSvg);

  const blob = new Blob([svgText], {
    type: 'image/svg+xml'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = currentFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

generateChart();