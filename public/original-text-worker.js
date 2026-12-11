// Local worker for preserving original chart text with UEB Grade 2 Braille.
importScripts('./lib/build-no-tables-utf16.js');
importScripts('./lib/easy-api.js');
liblouis.enableOnDemandTableLoading('./lib/tables/');

function translate(text, table) {
  if (!text) return '';
  const capi = liblouis.capi;
  // Liblouis length arguments count UTF-16 characters, not allocated bytes.
  // The bundled easy API passes byte counts, which can corrupt the output buffer.
  const capacity = Math.max(64, text.length * 4);
  const input = liblouis.mem.transfer(capi, text);
  const output = capi._malloc(capacity * 2);
  const inputLength = capi._malloc(4);
  const outputLength = capi._malloc(4);
  try {
    capi.setValue(inputLength, text.length, 'i32');
    capi.setValue(outputLength, capacity, 'i32');
    const success = capi.ccall('lou_translateString', 'number',
      ['string', 'number', 'number', 'number', 'number', 'number', 'number', 'number'],
      [table, input, inputLength, output, outputLength, 0, 0, 0]);
    if (!success) throw new Error('Liblouis could not translate the original text.');
    return liblouis.mem.buffToString(liblouis.mem.read(capi, output, outputLength));
  } finally {
    capi._free(input);
    capi._free(output);
    capi._free(inputLength);
    capi._free(outputLength);
  }
}
self.onmessage = ({ data }) => {
  const { id, text, tableName } = data;
  try {
    self.postMessage({ id, translatedText: translate(text, tableName || 'en-ueb-g2.ctb') });
  } catch (error) {
    self.postMessage({ id, translatedText: '', error: error.message || String(error) });
  }
};
