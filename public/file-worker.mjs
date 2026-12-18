import { cleanImage } from './images.mjs'
import { cleanPdf, cleanWord, FileProblem } from './documents.mjs'

self.onmessage = async ({ data: { file, format } }) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    let result
    if (format === 'docx') result = await cleanWord(bytes)
    else if (format === 'pdf') result = await cleanPdf(bytes)
    else result = cleanImage(bytes, format)
    const type =
      format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : format === 'pdf'
          ? 'application/pdf'
          : 'image/' + format
    const blob = new Blob([result.bytes], { type })
    if (type.startsWith('image/') && typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob, {
        resizeWidth: 1,
        resizeHeight: 1,
      })
      bitmap.close()
    }
    self.postMessage({ blob, removed: result.removed })
  } catch (error) {
    self.postMessage({
      error:
        error instanceof FileProblem
          ? error.message
          : 'Couldn’t read this ' +
            format.toUpperCase() +
            '. Choose a valid, unlocked file in its original format.',
    })
  }
}
