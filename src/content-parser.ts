import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedKnowledgeFile {
  extension: string;
  textContent: string;
}

const TEXT_EXTENSIONS = new Set(["txt", "md", "markdown", "csv", "json", "xml", "html", "htm"]);
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_EXTRACTED_CHARACTERS = 12_000_000;

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot + 1).toLocaleLowerCase() : "";
}

function cleanHtml(source: string): string {
  const document = new DOMParser().parseFromString(source, "text/html");
  document.querySelectorAll("script,style,noscript,template,svg").forEach((node) => node.remove());
  return (document.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

async function extractPdf(file: File): Promise<string> {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => "str" in item ? item.str : "").join(" ");
    pages.push(pageText);
    if (pages.join("\n").length > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("The extracted PDF text is too large to index safely (limit: 12 million characters).");
    }
  }
  return pages.join("\n\n");
}

export async function parseKnowledgeFile(file: File): Promise<ParsedKnowledgeFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is larger than 50 MB. Split it into smaller files and try again.");
  }
  const extension = getExtension(file.name);
  if (extension === "pdf" || file.type === "application/pdf") {
    return { extension: "pdf", textContent: await extractPdf(file) };
  }
  if (!TEXT_EXTENSIONS.has(extension)) {
    throw new Error("Unsupported file type. Import TXT, Markdown, HTML, CSV, JSON, XML or PDF files.");
  }
  const source = await file.text();
  const textContent = extension === "html" || extension === "htm" ? cleanHtml(source) : source;
  if (textContent.length > MAX_EXTRACTED_CHARACTERS) {
    throw new Error("This text file is too large to index safely (limit: 12 million characters).");
  }
  return { extension, textContent };
}
