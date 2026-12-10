import { StatementError, toWords, type Word } from "./statement";

export class PasswordNeeded extends Error {
  constructor(public wrong: boolean) { super(); }
}

/** Opens the PDF on the device itself. Neither the file nor its password is ever sent anywhere. */
export async function readPdf(file: File, password?: string): Promise<Word[]> {
  if (file.size > 15_000_000) throw new StatementError("That file is too large to be a bank statement.");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password, verbosity: 0 });
  try {
    const doc = await task.promise;
    if (doc.numPages > 200) throw new StatementError("That statement is too long. Try one covering a shorter time.");
    const words: Word[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const { height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      words.push(...toWords(items.flatMap((i) => ("str" in i && i.str.trim() ? [{ str: i.str, x: i.transform[4], width: i.width, y: (n - 1) * 5000 + height - i.transform[5] }] : []))));
    }
    return words;
  } catch (e) {
    const { name, code } = e as { name: string; code?: number };
    if (name === "PasswordException") throw new PasswordNeeded(code === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    if (name === "InvalidPDFException") throw new StatementError("That file isn’t a PDF, or it’s damaged.");
    throw e;
  } finally {
    void task.destroy();
  }
}
