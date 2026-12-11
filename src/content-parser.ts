import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import JSZip from "jszip";
import mammoth from "mammoth";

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
  document.querySelectorAll("script,style,noscript,template,svg,head").forEach((node) => node.remove());
  return (document.body.textContent ?? "").replace(/[\\t ]+/g, " ").replace(/\\n\\s*\\n\\s*\\n/g, "\\n\\n").trim();
}

function resolveZipPath(basePath: string, relativePath: string): string {
  const stack = basePath.split("/").filter(Boolean);
  for (const part of relativePath.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

async function extractEpub(file: File): Promise<string> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: false });
  } catch {
    throw new Error("This EPUB archive is damaged or uses an unsupported ZIP format.");
  }

  const containerEntry = zip.file("META-INF/container.xml");
  if (!containerEntry) throw new Error("EPUB is missing META-INF/container.xml.");
  const containerXml = new DOMParser().parseFromString(await containerEntry.async("text"), "application/xml");
  if (containerXml.querySelector("parsererror")) throw new Error("EPUB container.xml is malformed.");
  const rootfile = containerXml.getElementsByTagNameNS("*", "rootfile").item(0) ?? containerXml.getElementsByTagName("rootfile").item(0);
  const opfPath = rootfile?.getAttribute("full-path");
  if (!opfPath) throw new Error("EPUB does not identify its package document.");

  const opfEntry = zip.file(opfPath);
  if (!opfEntry) throw new Error("EPUB package document was not found in the archive.");
  const opf = new DOMParser().parseFromString(await opfEntry.async("text"), "application/xml");
  if (opf.querySelector("parsererror")) throw new Error("EPUB package document is malformed.");

  const manifest = new Map<string, string>();
  const manifestItems = Array.from(opf.getElementsByTagNameNS("*", "item"));
  const fallbackManifestItems = manifestItems.length ? manifestItems : Array.from(opf.getElementsByTagName("item"));
  fallbackManifestItems.forEach((item) => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    const mediaType = item.getAttribute("media-type") || "";
    if (id && href && (mediaType.includes("html") || /\\.(xhtml|html?)$/i.test(href))) {
      manifest.set(id, resolveZipPath(opfPath.split("/").slice(0, -1).join("/"), decodeURIComponent(href.split("#")[0])));
    }
  });

  const sections: string[] = [];
  const spineItems = Array.from(opf.getElementsByTagNameNS("*", "itemref"));
  const fallbackSpineItems = spineItems.length ? spineItems : Array.from(opf.getElementsByTagName("itemref"));
  for (const itemref of fallbackSpineItems) {
    const idref = itemref.getAttribute("idref");
    const path = idref ? manifest.get(idref) : undefined;
    if (!path) continue;
    const entry = zip.file(path);
    if (!entry) continue;
    const html = await entry.async("text");
    const text = cleanHtml(html);
    if (text) sections.push(text);
    if (sections.reduce((total, section) => total + section.length, 0) > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("The extracted EPUB text is too large to index safely (limit: 12 million characters).");
    }
  }

  if (!sections.length) throw new Error("No readable XHTML chapters were found in this EPUB.");
  return sections.join("\\n\\n");
}

async function extractDocx(file: File): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    if (result.value.length > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("The extracted DOCX text is too large to index safely (limit: 12 million characters).");
    }
    return result.value.trim();
  } catch (error) {
    if (error instanceof Error && error.message.includes("12 million")) throw error;
    throw new Error("Could not read this DOCX file. Check that it is a valid, unencrypted Word document.");
  }
}

async function extractPdf(file: File): Promise<string> {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  let totalCharacters = 0;
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => "str" in item ? item.str : "").join(" ");
    pages.push(pageText);
    totalCharacters += pageText.length;
    if (totalCharacters > MAX_EXTRACTED_CHARACTERS) {
      throw new Error("The extracted PDF text is too large to index safely (limit: 12 million characters).");
    }
  }
  return pages.join("\\n\\n");
}

export async function parseKnowledgeFile(file: File): Promise<ParsedKnowledgeFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is larger than 50 MB. Split it into smaller files and try again.");
  }
  const extension = getExtension(file.name);
  if (extension === "pdf" || file.type === "application/pdf") {
    return { extension: "pdf", textContent: await extractPdf(file) };
  }
  if (extension === "epub" || file.type === "application/epub+zip") {
    return { extension: "epub", textContent: await extractEpub(file) };
  }
  if (extension === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return { extension: "docx", textContent: await extractDocx(file) };
  }
  if (!TEXT_EXTENSIONS.has(extension)) {
    throw new Error("Unsupported file type. Import TXT, Markdown, HTML, CSV, JSON, XML, PDF, EPUB or DOCX files.");
  }
  const source = await file.text();
  const textContent = extension === "html" || extension === "htm" ? cleanHtml(source) : source;
  if (textContent.length > MAX_EXTRACTED_CHARACTERS) {
    throw new Error("This text file is too large to index safely (limit: 12 million characters).");
  }
  return { extension, textContent };
}
