import { makeEnglishChart } from './english-chart.js';
import driveThruSpec from './drive_thru.tvl.json';
import { addDriveThruLabels } from './add-drive-thru-labels.js';
import { wrapCategoryLabels } from './wrap-category-labels.js';
import ssiYouthSpec from './ssi_youth_outcomes.tvl.json';
import retirementSpec from './retirement_accounts.tvl.json';
import donationArraySpec from './donation_array.tvl.json';
import { tactileVegaLite, setWorkerUrl } from 'tactile-vega-lite';
import cropInsuranceSpec from './crop_insurance.tvl.json';
import workforceAgeSpec from './workforce_age.tvl.json';
import foodWasteSpec from './food_waste.tvl.json';
import chipotleCaloriesSpec from './chipotle_calories.tvl.json';
import billsPaymentSpec from './bills_payment.tvl.json';
import incomeRentSpec from './income_rent.tvl.json';
import { addCalorieReference } from './add-calorie-reference.js';
import lunchSpec from './free_reduced_lunch.tvl.json';
import acaSpec from './aca_assistance.tvl.json';
import evSpec from './ev_sales_reconstructed.tvl.json';
import infantGdpSpec from './infant_gdp_reconstructed.tvl.json';
import animalWeightsSpec from './animal_body_brain_weight.tvl.json';
import overdoseDeathsSpec from './overdose_deaths.tvl.json';
import usWomenMajoritySpec from './us_women_majority.tvl.json';
import { addGNQAnnotation } from './add-gnq-annotation.js';
import { preserveChartText } from './preserve-chart-text.js';

setWorkerUrl('/original-text-worker.js');
const examples = {
  drive_thru: { spec: driveThruSpec, filename: 'drive-thru-speed-vs-accuracy-tactile.svg' },
  ssi_youth: { spec: ssiYouthSpec, filename: 'ssi-youth-outcomes-tactile.svg' },
  retirement: { spec: retirementSpec, filename: 'retirement-accounts-tactile.svg' },
  donation_array: { spec: donationArraySpec, filename: 'political-donation-icon-array-tactile.svg' },
  crop_insurance: { spec: cropInsuranceSpec, filename: 'federal-crop-insurance-premiums-and-subsidies-tactile.svg' },
  workforce_age: { spec: workforceAgeSpec, filename: 'workforce-age-tactile.svg' },
  food_waste: { spec: foodWasteSpec, filename: 'food-waste-tactile.svg' },
  chipotle_calories: { spec: chipotleCaloriesSpec, filename: 'chipotle-calorie-histogram-tactile.svg' },
  bills_payment: { spec: billsPaymentSpec, filename: 'adults-paying-bills-in-full-tactile.svg' },
  income_rent: { spec: incomeRentSpec, filename: 'income-and-rent-tactile.svg' },
  lunch: { spec: lunchSpec, filename: 'free-reduced-lunch-tactile.svg' },
  aca: { spec: acaSpec, filename: 'aca-assistance-tactile.svg' },
  ev: { spec: evSpec, filename: 'electric-vehicle-sales-reconstructed.svg' },
  animal_body_brain_weight: { spec: animalWeightsSpec, filename: 'animal-body-brain-weight-tactile.svg' },
  overdose_deaths: { spec: overdoseDeathsSpec, filename: 'overdose-deaths-tactile.svg' },
  us_women_majority: { spec: usWomenMajoritySpec, filename: 'us-women-majority-tactile.svg' },
  infant_gdp: { spec: infantGdpSpec, filename: 'infant-mortality-gdp-reconstructed.svg' }
};
const container = document.getElementById('chart');
const status = document.getElementById('status');
const download = document.getElementById('download');
const printEnglish = document.getElementById('print-english');
const printPage = document.getElementById('chart-print-page');
const PRINT_MARGIN_PX = 24;
const LETTER_WIDTH_PX = 8.5 * 96;
const LETTER_HEIGHT_PX = 11 * 96;
const selector = document.getElementById('chart-select');
const heading = document.getElementById('chart-title');
const labelSelector = document.getElementById('label-select');
let currentSvg = null;
let currentFilename = '';

function pruneAxes(svg, key) {
  if (key === 'lunch') {
    // Keep both titles during tactile layout so the y-axis title is positioned correctly.
    svg.querySelectorAll('.role-axis[aria-label^="X-axis"] .role-axis-title').forEach(title => title.remove());
  }
  if (key === 'donation_array') {
    svg.querySelectorAll('.role-axis').forEach(axis => axis.remove());
  }
  if (key === 'retirement') {
    svg.querySelectorAll('.role-axis').forEach(axis => {
      if ((axis.getAttribute('aria-label') || '').startsWith('X-axis')) axis.remove();
    });
  }
}

async function generateChart() {
  const key = selector.value;
  const example = examples[key];
  const english = labelSelector.value === 'english';
  labelSelector.disabled = true;
  selector.disabled = true;
  download.disabled = true;
  if (printEnglish) {
    printEnglish.hidden = !english;
    printEnglish.disabled = true;
  }
  document.body.classList.remove('print-english-chart');
  printPage.textContent = '';
  currentSvg = null;
  container.replaceChildren();
  status.textContent = 'Generating chart...';
  try {
    if (!example) throw new Error('Unknown chart selection.');
    const title = example.spec.usermeta.preservedText.title;
    const displayTitle = !title ? '' : ['chipotle_calories', 'overdose_deaths'].includes(key) ? title : `x ${title}`;
    heading.hidden = !displayTitle;
    heading.textContent = displayTitle;
    const renderSpec = JSON.parse(JSON.stringify(example.spec));
    // Lay out original text after Braille translation so its full width is measured.
    delete renderSpec.title;
    const result = await tactileVegaLite(renderSpec);
    pruneAxes(result.svg, key);
    container.replaceChildren(result.svg);
    if (key === 'chipotle_calories') addCalorieReference(result.svg);
    if (key === 'ssi_youth') await wrapCategoryLabels(result.svg);
    if (key === 'drive_thru') await addDriveThruLabels(result.svg, example.spec);
    await preserveChartText(result.svg, example.spec, displayTitle);
    if (key === 'infant_gdp') await addGNQAnnotation(result.svg);
    currentSvg = english ? await makeEnglishChart(result.svg, result.spec, key, pruneAxes) : result.svg;
    if (english) {
      container.replaceChildren(currentSvg);

      // Size the paper around the native SVG to preserve its 18 pt text.
      const width = Math.max(LETTER_WIDTH_PX, Math.ceil(currentSvg.width.baseVal.value + 2 * PRINT_MARGIN_PX));
      const height = Math.max(LETTER_HEIGHT_PX, Math.ceil(currentSvg.height.baseVal.value + 2 * PRINT_MARGIN_PX));
      printPage.textContent = `@page { size: ${width}px ${height}px; margin: ${PRINT_MARGIN_PX}px; }`;
      document.body.classList.add('print-english-chart');
      if (printEnglish) printEnglish.disabled = false;
    }
    currentFilename = english ? example.filename.replace(/\.svg$/, '-large-print-english.svg') : example.filename;
    download.textContent = english ? 'Download large-print English SVG' : 'Download tactile SVG';
    status.textContent = 'Chart ready.';
    download.disabled = false;
  } catch (error) {
    console.error(error);
    status.textContent = `Chart generation failed: ${error.message}`;
  } finally {
    selector.disabled = false;
    labelSelector.disabled = false;
  }
}
selector.addEventListener('change', generateChart);
labelSelector.addEventListener('change', generateChart);
printEnglish?.addEventListener('click', () => window.print());
download.addEventListener('click', () => {
  if (!currentSvg) return;
  const blob = new Blob([new XMLSerializer().serializeToString(currentSvg)], { type: 'image/svg+xml' });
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
