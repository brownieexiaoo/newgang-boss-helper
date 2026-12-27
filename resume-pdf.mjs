// Lazy-loaded local PDF.js text & layout extractor.
// Runs strictly inside extension pages using bundled vendor/pdfjs assets.

const DEFAULT_MAX_PAGES = 30;
const DEFAULT_TIMEOUT_MS = 30000;

let pdfjsModulePromise = null;

async function loadPdfJs() {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = import('./vendor/pdfjs/pdf.min.mjs').catch((err) => {
      pdfjsModulePromise = null;
      throw err;
    });
  }
  const pdfjsLib = await pdfjsModulePromise;
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    './vendor/pdfjs/pdf.worker.min.mjs',
    import.meta.url
  ).href;
  return pdfjsLib;
}

function createAbortError(message = '已取消 PDF 解析') {
  const err = new Error(message);
  err.name = 'AbortError';
  err.code = 'aborted';
  return err;
}

function createCodedError(code, message, extra = null) {
  const err = new Error(message);
  err.code = code;
  if (extra && typeof extra === 'object') {
    Object.assign(err, extra);
  }
  return err;
}

function copyToUint8Array(bytes) {
  if (bytes instanceof Uint8Array) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy;
  }
  if (bytes instanceof ArrayBuffer) {
    return new Uint8Array(bytes.slice(0));
  }
  if (ArrayBuffer.isView(bytes)) {
    const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  throw createCodedError('invalid_input', '无效的 PDF 字节数据');
}

function mapPdfJsError(err) {
  if (!err) {
    return createCodedError('parse_error', 'PDF 解析失败');
  }
  if (err.name === 'AbortError' || err.code) {
    return err;
  }
  if (err.name === 'PasswordException') {
    return createCodedError(
      'encrypted',
      '该 PDF 已加密，不支持直接导入，请先解除密码保护或改用粘贴文本。'
    );
  }
  if (err.name === 'InvalidPDFException' || err.name === 'FormatError' || err.name === 'MissingPDFException') {
    return createCodedError(
      'corrupted',
      '该 PDF 文件已损坏或格式无法识别，请换一份文件或粘贴文本。'
    );
  }
  return createCodedError('parse_error', err.message || 'PDF 解析失败');
}

function normalizeTextItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const items = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i];
    if (!item || typeof item.str !== 'string') continue;
    items.push({
      str: item.str,
      dir: item.dir || 'ltr',
      width: Number.isFinite(item.width) ? item.width : 0,
      height: Number.isFinite(item.height) ? item.height : 0,
      transform: Array.isArray(item.transform) ? item.transform.slice(0, 6) : [1, 0, 0, 1, 0, 0],
      fontName: typeof item.fontName === 'string' ? item.fontName : '',
      hasEOL: Boolean(item.hasEOL),
    });
  }
  return items;
}

/**
 * Extract page geometry and text items from a PDF buffer using local PDF.js.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes
 * @param {object} [options]
 * @param {AbortSignal} [options.signal]
 * @param {(progress: { stage: string, current: number, total: number }) => void} [options.onProgress]
 * @param {number} [options.maxPages=30]
 * @param {number} [options.timeoutMs=30000]
 * @returns {Promise<Array<{ pageNumber: number, width: number, height: number, rotation: number, items: Array<object> }>>}
 */
export async function extractPagesFromPdfBuffer(
  bytes,
  {
    signal,
    onProgress,
    maxPages = DEFAULT_MAX_PAGES,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}
) {
  if (signal?.aborted) {
    throw createAbortError();
  }

  let bytesCopy = copyToUint8Array(bytes);
  let worker = null;
  let loadingTask = null;
  let pdf = null;
  let timerId = null;
  let abortReason = null;
  let rejectCancel = null;

  const cancelPromise = new Promise((_, reject) => {
    rejectCancel = reject;
  });

  function triggerCancel(err) {
    if (abortReason) return;
    abortReason = err;
    try {
      Promise.resolve(loadingTask?.destroy?.()).catch(() => {});
    } catch {
      // Ignore cleanup errors during cancellation.
    }
    if (rejectCancel) {
      rejectCancel(err);
    }
  }

  function assertNotCancelled() {
    if (abortReason) {
      throw abortReason;
    }
    if (signal?.aborted) {
      const err = createAbortError();
      triggerCancel(err);
      throw err;
    }
  }

  const onAbort = () => {
    triggerCancel(createAbortError());
  };

  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timerId = setTimeout(() => {
      const seconds = Math.max(1, Math.round(timeoutMs / 1000));
      triggerCancel(
        createCodedError('timeout', `PDF 解析超时（超过 ${seconds} 秒），请缩小文件或改用文本粘贴。`, {
          timeoutMs,
        })
      );
    }, timeoutMs);
  }

  function raceCancel(promise) {
    return Promise.race([promise, cancelPromise]);
  }

  function reportProgress(stage, current, total) {
    if (typeof onProgress !== 'function') return;
    try {
      onProgress({ stage, current, total });
    } catch {
      // Never let progress listener break extraction.
    }
  }

  try {
    reportProgress('loading', 0, 0);
    const pdfjsLib = await raceCancel(loadPdfJs());
    assertNotCancelled();

    worker = new pdfjsLib.PDFWorker();
    const cMapUrl = new URL('./vendor/pdfjs/cmaps/', import.meta.url).href;
    const standardFontDataUrl = new URL('./vendor/pdfjs/standard_fonts/', import.meta.url).href;

    loadingTask = pdfjsLib.getDocument({
      data: bytesCopy,
      worker,
      useWasm: false,
      enableXfa: false,
      disableFontFace: true,
      cMapUrl,
      cMapPacked: true,
      standardFontDataUrl,
      verbosity: 0,
    });
    // Release local reference once handed off to PDF.js.
    bytesCopy = null;

    pdf = await raceCancel(loadingTask.promise);
    assertNotCancelled();

    const numPages = Number(pdf.numPages) || 0;
    if (numPages > maxPages) {
      throw createCodedError(
        'page_limit',
        `PDF 共 ${numPages} 页，超出单次 ${maxPages} 页上限，请拆分后再导入。`,
        { numPages, maxPages }
      );
    }

    if (typeof pdf.getPermissions === 'function') {
      let permissions;
      try {
        permissions = await raceCancel(pdf.getPermissions());
      } catch (permErr) {
        if (permErr?.name === 'AbortError' || permErr?.code === 'timeout') {
          throw permErr;
        }
        throw createCodedError(
          'permission_denied',
          '无法确认该 PDF 的文字提取权限，已停止导入，请改用可复制版本或手动粘贴文本。'
        );
      }
      const copyFlag = pdfjsLib.PermissionFlag?.COPY ?? 16;
      if (Array.isArray(permissions) && !permissions.includes(copyFlag)) {
        throw createCodedError(
          'permission_denied',
          '该 PDF 设置了禁止复制/提取文字权限，已停止导入，请改用可复制版本或手动粘贴文本。'
        );
      }
    }

    assertNotCancelled();
    const pages = [];
    let hasExtractedText = false;

    for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
      assertNotCancelled();
      reportProgress('extracting', pageNumber, numPages);

      const page = await raceCancel(pdf.getPage(pageNumber));
      try {
        assertNotCancelled();
        const viewport = page.getViewport({ scale: 1 });
        const textContent = await raceCancel(
          page.getTextContent({ includeMarkedContent: false })
        );
        assertNotCancelled();

        const items = normalizeTextItems(textContent?.items);
        if (!hasExtractedText) {
          for (let i = 0; i < items.length; i += 1) {
            if (items[i].str.trim().length > 0) {
              hasExtractedText = true;
              break;
            }
          }
        }

        pages.push({
          pageNumber,
          width: viewport.width,
          height: viewport.height,
          rotation: viewport.rotation || 0,
          items,
        });
      } finally {
        try {
          page?.cleanup?.();
        } catch {
          // Ignore page cleanup error.
        }
      }
    }

    return pages;
  } catch (err) {
    if (abortReason) {
      throw abortReason;
    }
    throw mapPdfJsError(err);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
    bytesCopy = null;

    const currentPdf = pdf;
    const currentTask = loadingTask;
    const currentWorker = worker;
    pdf = null;
    loadingTask = null;
    worker = null;

    const bounded = (fn) => {
      if (typeof fn !== 'function') return Promise.resolve();
      let cleanupTimer = null;
      return Promise.race([
        Promise.resolve().then(() => fn()).catch(() => {}),
        new Promise((resolve) => {
          cleanupTimer = setTimeout(resolve, 1500);
        }),
      ]).finally(() => {
        if (cleanupTimer !== null) clearTimeout(cleanupTimer);
      });
    };

    await bounded(() => currentPdf?.destroy?.());
    await bounded(() => currentTask?.destroy?.());
    await bounded(() => currentWorker?.destroy?.());
  }
}
