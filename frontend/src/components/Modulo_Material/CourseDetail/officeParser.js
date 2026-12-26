/**
 * Lector ligero en navegador para paquetes ZIP / OOXML (.docx, .pptx, .zip)
 * Utiliza la API nativa DecompressionStream('deflate-raw') sin dependencias externas.
 */

const findEndOfCentralDirectory = (bytes) => {
  const minPos = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minPos; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
};

const inflateRaw = async (compressedBytes) => {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Tu navegador no soporta descompresión nativa para este formato.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const blob = new Blob([compressedBytes]);
  const stream = blob.stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
};

export const listZipEntries = (arrayBuffer) => {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const eocdOffset = findEndOfCentralDirectory(bytes);

  if (eocdOffset < 0) {
    throw new Error('El archivo no tiene una estructura ZIP/Office válida.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  const entries = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length; i += 1) {
    const sig = view.getUint32(ptr, true);
    if (sig !== 0x02014b50) break;

    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const fileNameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + fileNameLen);
    const name = decoder.decode(nameBytes);

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith('/'),
    });

    ptr += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
};

export const extractZipEntryBytes = async (arrayBuffer, entry) => {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const offset = entry.localHeaderOffset;

  if (view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error('Cabecera local de archivo corrupta.');
  }

  const nameLen = view.getUint16(offset + 26, true);
  const extraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLen + extraLen;
  const rawSlice = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return rawSlice;
  }
  if (entry.compressionMethod === 8) {
    return inflateRaw(rawSlice);
  }
  throw new Error(`Método de compresión no soportado (${entry.compressionMethod}).`);
};

export const extractZipEntryText = async (arrayBuffer, entry) => {
  const outBytes = await extractZipEntryBytes(arrayBuffer, entry);
  return new TextDecoder('utf-8').decode(outBytes);
};

export const parseDocxContent = async (arrayBuffer) => {
  const entries = listZipEntries(arrayBuffer);
  const docEntry = entries.find((e) => e.name === 'word/document.xml');
  if (!docEntry) {
    throw new Error('No se encontró el documento principal dentro del archivo DOCX.');
  }

  const xmlText = await extractZipEntryText(arrayBuffer, docEntry);
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');

  const paragraphs = [];
  const pNodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));

  pNodes.forEach((pNode) => {
    const pStyleNode = pNode.getElementsByTagNameNS('*', 'pStyle')[0];
    const styleVal = pStyleNode?.getAttribute('w:val') || pStyleNode?.getAttribute('val') || '';
    const isHeading = /^Heading|^Titulo|^Ttulo/i.test(styleVal);

    const textRuns = Array.from(pNode.getElementsByTagNameNS('*', 't'));
    const text = textRuns.map((t) => t.textContent || '').join('').trim();
    if (text) {
      paragraphs.push({
        type: isHeading ? 'heading' : 'paragraph',
        text,
      });
    }
  });

  return paragraphs;
};

export const parsePptxSlides = async (arrayBuffer) => {
  const entries = listZipEntries(arrayBuffer);
  const slideEntries = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => {
      const numA = parseInt(a.name.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = parseInt(b.name.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slideEntries.length === 0) {
    throw new Error('No se encontraron diapositivas legibles dentro del archivo PPTX.');
  }

  const parser = new DOMParser();
  const slides = [];

  for (let i = 0; i < slideEntries.length; i += 1) {
    const entry = slideEntries[i];
    // eslint-disable-next-line no-await-in-loop
    const xmlText = await extractZipEntryText(arrayBuffer, entry);
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const pNodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));

    const lines = [];
    pNodes.forEach((pNode) => {
      const tNodes = Array.from(pNode.getElementsByTagNameNS('*', 't'));
      const line = tNodes.map((t) => t.textContent || '').join('').trim();
      if (line) lines.push(line);
    });

    slides.push({
      slideNumber: i + 1,
      title: lines[0] || `Diapositiva ${i + 1}`,
      bullets: lines.slice(1),
    });
  }

  return slides;
};
