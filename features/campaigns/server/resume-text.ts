import "server-only";

const PDFJS = "pdfjs-dist/legacy/build/pdf.mjs";

/** Plain text of a PDF resume, so the AI can write from real experience. */
export async function extractResumeText(content: Uint8Array, maxChars = 8000) {
    // Loaded by Node at runtime, not bundled: pdf.js finds its worker file on disk.
    const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ PDFJS);
    const task = pdfjs.getDocument({ data: new Uint8Array(content) });
    const document = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
        const { items } = await (await document.getPage(number)).getTextContent();
        pages.push(items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    await task.destroy();
    return pages.join("\n").replace(/[ \t]+/g, " ").trim().slice(0, maxChars);
}
