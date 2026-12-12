#!/usr/bin/env node
/**
 * Generate 15 statically prerendered, zero-JS, CSP-compliant task-intent SEO
 * landing pages inside dist/seo/<slug>/index.html for https://navigatorslab.com/pdf-studio/<slug>.
 *
 * Each page includes:
 * - Clean UTF-8 metadata, canonical URL, Open Graph + Twitter cards
 * - SoftwareApplication + FAQPage + BreadcrumbList JSON-LD (@graph)
 * - Direct deep links into PDF Studio (?tool=... and ?sample=1&tool=...)
 * - Zero-Upload Privacy Comparison Table (vs. cloud PDF uploaders)
 * - Verifiable REDACTION_RECEIPT.json compliance explainer
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const BASE = 'https://navigatorslab.com/pdf-studio';

export const PDF_SEO_PAGES = [
  {
    slug: 'redact-pdf-locally',
    tool: 'redact',
    kicker: 'ZERO-UPLOAD VECTOR REDACTION',
    h1: 'Redact PDF Locally Without Uploading',
    title: 'Redact PDF Locally Offline (Zero Uploads + SHA-256 Receipt) — NavigatorsLab',
    desc: 'Permanently remove sensitive text and glyph streams from PDFs in local browser RAM. Zero server uploads, automatic leak verification, and downloadable REDACTION_RECEIPT.json.',
    lead: 'Drawing a black box over a PDF leaves the underlying text copy-pasteable. PDF Studio strips PDF text operators, AcroForm values, metadata, and structure-tree entries directly in your browser RAM, gates export with a 3-pass leak scanner, and emits a verifiable SHA-256 REDACTION_RECEIPT.json.',
    steps: [
      'Open your PDF or click "Try Live with Sample PDF" — files stay strictly inside local browser memory (0 bytes uploaded).',
      'Select the Redact tool (shortcut B) and drag over sensitive SSNs, names, account numbers, or clauses.',
      'Click Save: PDF Studio permanently strips covered text operators, scrubs Info/XMP metadata, verifies 0 recoverable bytes, and unlocks REDACTION_RECEIPT.json.',
    ],
    faqs: [
      ['Does this really delete the text underneath the black box?', 'Yes. PDF Studio rewrites the PDF content stream to strip covered text operators (or rasterizes complex overlays) and runs a mandatory 3-pass verification gate checking pdf.js extraction, raw UTF-8/UTF-16/hex bytes, and decompressed object streams before delivering the file.'],
      ['Are my confidential PDFs ever uploaded to a server?', 'No. All parsing, vector stripping, verification, and SHA-256 hashing run 100% inside your browser tab via WebAssembly and JavaScript. You can even disconnect from Wi-Fi after loading the page.'],
      ['What is REDACTION_RECEIPT.json?', 'After every verified redacted export, PDF Studio lets you download a self-hashed JSON compliance certificate recording input and output SHA-256 hashes, redacted region counts, verified 0 recoverable strings, and zero-upload execution guarantees.'],
      ['How is this different from Smallpdf or Adobe Online?', 'Cloud PDF tools require uploading sensitive contracts or medical files to third-party servers. NavigatorsLab PDF Studio processes every byte locally for free with no file limits, accounts, or watermarks.'],
    ],
  },
  {
    slug: 'edit-pdf-text-offline',
    tool: 'edit',
    kicker: 'IN-PLACE LOCAL PDF EDITOR',
    h1: 'Edit PDF Text In Place Offline',
    title: 'Edit PDF Text Offline in Your Browser (Free, No Uploads) — NavigatorsLab',
    desc: 'Modify existing text directly inside PDF files without uploading to cloud servers. Free, open-source, MIT-licensed browser PDF editor with zero watermarks.',
    lead: 'Fix typos, update dates, or revise amounts directly on existing PDF text lines inside your browser tab. Original text operators are rewritten cleanly without uploading your document or paying monthly subscription fees.',
    steps: [
      'Open any PDF locally or launch the built-in sample PDF to test in-place editing immediately.',
      'Choose the Edit Text tool (shortcut E), click any line of text, and type your replacement copy.',
      'Export your updated PDF immediately in local RAM with zero watermarks and zero file size caps.',
    ],
    faqs: [
      ['Can I edit existing PDF text without Adobe Acrobat?', 'Yes. PDF Studio inspects the page text layer in browser memory so you can click existing text lines, edit wording, and export a clean PDF with no subscription.'],
      ['Does PDF Studio work offline in Airplane Mode?', 'Yes. Once the page loads (or is installed as a PWA), every editing engine runs offline inside local browser RAM.'],
      ['Will a watermark be added to my exported PDF?', 'Never. PDF Studio is 100% free and MIT-licensed — zero watermarks, zero page limits, and no account required.'],
      ['What if my PDF is a scanned image rather than selectable text?', 'Run the built-in local WASM Tesseract OCR tool inside PDF Studio to turn scanned lines into editable text boxes offline.'],
    ],
  },
  {
    slug: 'sign-pdf-offline',
    tool: 'sign',
    kicker: 'PRIVATE BROWSER E-SIGNATURE',
    h1: 'Sign PDF Offline in Your Browser',
    title: 'Sign PDF Offline Without Uploading (Free, Zero Cloud) — NavigatorsLab',
    desc: 'Draw, type, or stamp your signature onto contracts and PDF forms entirely inside your browser. Zero uploads, zero sign-up, instant PDF download.',
    lead: 'Sign NDAs, leases, tax forms, and employment agreements without uploading sensitive paperwork or your handwritten signature to third-party e-sign clouds.',
    steps: [
      'Load your contract or launch the interactive sample PDF inside local browser RAM.',
      'Pick the Sign tool (shortcut G), draw or upload your signature once, and click where to place it.',
      'Resize, add dates or initials with the Text tool (T), and download the signed PDF locally.',
    ],
    faqs: [
      ['Is my signature saved on NavigatorsLab servers?', 'No. Your signature image stays solely in your browser tab memory and is burned straight into the PDF bytes you download.'],
      ['Can I fill out contract dates and checkboxes before signing?', 'Yes. Use the Forms dialog or Form Text (F) and Checkbox (C) tools to complete fields, then stamp your signature and save.'],
      ['Is there a monthly limit on how many PDFs I can sign?', 'No limits and no account wall. Sign unlimited PDFs for free offline.'],
      ['Does signing work on phones and tablets?', 'Yes. Touch-screen drawing and pinch-to-zoom work natively on iOS, Android, and desktop browsers.'],
    ],
  },
  {
    slug: 'merge-pdf-locally',
    tool: 'select',
    kicker: 'LOCAL MULTI-FILE PDF MERGER',
    h1: 'Merge Multiple PDFs Locally in Your Browser',
    title: 'Merge PDFs Locally Offline (No Uploads, Unlimited Pages) — NavigatorsLab',
    desc: 'Combine multiple PDF documents into one clean file entirely in browser memory. Zero uploads, drag-and-drop page reordering, and instant download.',
    lead: 'Combine invoices, court exhibits, tax statements, or pitch decks into a single PDF without sending private multi-file packets over the internet.',
    steps: [
      'Open your first PDF in PDF Studio (or try the sample document).',
      'Click "+ Merge" in the top toolbar or drag additional PDF files onto the workspace to append pages.',
      'Drag thumbnails to reorder, rotate or delete unneeded pages, and click Save for a single merged PDF.',
    ],
    faqs: [
      ['How many PDFs can I merge at once?', 'There is no artificial server cap — you are only bounded by your device RAM, and zero bytes leave your machine.'],
      ['Can I reorder or delete pages before saving the merged PDF?', 'Yes. Use the left thumbnail strip to drag pages into order, duplicate, rotate, or delete individual pages before exporting.'],
      ['Does merging preserve vector text and hyperlinks?', 'Yes. PDF Studio copies native PDF page objects using pdf-lib so vector text stays crisp and selectable.'],
      ['Are merged files compressed or watermarked?', 'No watermarks ever. Optional compression is available in the Export dialog if you also want a smaller output file.'],
    ],
  },
  {
    slug: 'split-pdf-pages',
    tool: 'select',
    kicker: 'PRIVATE PAGE EXTRACTOR',
    h1: 'Split & Extract PDF Pages Offline',
    title: 'Split PDF Pages Offline Without Uploading (Free Extractor) — NavigatorsLab',
    desc: 'Extract specific page ranges or split every page of a PDF into individual files locally in your browser. Zero uploads and zero watermarks.',
    lead: 'Pull out a single signed page, extract a range like "1-3, 7", or burst a multi-page packet into individual PDFs strictly inside local browser memory.',
    steps: [
      'Open your multi-page PDF locally in PDF Studio (or click "Try Live with Sample PDF").',
      'Open Export Options in the top bar and enter a page range (e.g., 1-2, 5) or choose Split All Pages.',
      'Download the extracted PDF(s) instantly with zero server processing.',
    ],
    faqs: [
      ['Can I extract non-contiguous pages like 1, 4-6, 9?', 'Yes. Enter any comma-separated page list or range in the Export dialog to extract exactly the pages you need.'],
      ['Can I split a PDF into one file per page?', 'Yes. The Split export option generates and downloads each page as its own clean PDF file locally.'],
      ['Are my original PDFs altered?', 'No. Your source file on disk is never modified; PDF Studio writes brand-new output bytes for download.'],
      ['Does splitting work offline?', 'Yes. Everything executes client-side via pdf-lib in browser memory.'],
    ],
  },
  {
    slug: 'compress-pdf-offline',
    tool: 'select',
    kicker: 'ZERO-UPLOAD PDF COMPRESSOR',
    h1: 'Compress PDF File Size Locally Without Uploading',
    title: 'Compress PDF Offline in Browser RAM (Zero Uploads) — NavigatorsLab',
    desc: 'Shrink oversized scanned PDFs and email attachments right inside your browser without uploading sensitive files to online compressors.',
    lead: 'Reduce heavy PDF attachments to fit email or portal upload caps without handing tax returns, IDs, or client decks to third-party cloud compressors.',
    steps: [
      'Open your heavy PDF locally inside PDF Studio.',
      'Click Export Options and choose your target compression preset (Balanced, Small, or Extreme).',
      'PDF Studio re-encodes pages locally in RAM, displays exact percent saved, and downloads the smaller PDF.',
    ],
    faqs: [
      ['Can I compress a redacted PDF without re-introducing leaked text?', 'Yes. When you compress a redacted document, PDF Studio automatically re-runs the full redaction verification gate on the compressed output bytes before downloading.'],
      ['How much smaller will my PDF get?', 'Scanned and image-heavy PDFs commonly shrink by 50–85% depending on the chosen quality preset.'],
      ['Do you upload my PDF to compress it?', 'Never. Every page canvas and JPEG stream is encoded inside your browser tab memory.'],
      ['Is there a 25 MB upload limit like cloud compressors?', 'No server upload means no server upload cap — large files process directly on your local machine.'],
    ],
  },
  {
    slug: 'ocr-pdf-locally',
    tool: 'edit',
    kicker: 'LOCAL WASM TESSERACT OCR',
    h1: 'OCR Scanned PDFs Offline with Local WASM',
    title: 'OCR Scanned PDF Offline in Browser (Local Tesseract WASM) — NavigatorsLab',
    desc: 'Run optical character recognition on scanned PDFs directly inside your browser using local Tesseract WebAssembly. Zero document uploads.',
    lead: 'Turn flat camera scans and image-only PDFs into selectable, editable text using on-device Tesseract WASM — your scanned documents never touch a remote OCR API.',
    steps: [
      'Open a scanned PDF (or convert phone photos to PDF) inside PDF Studio.',
      'Select your OCR language in the Inspector panel and run local page OCR.',
      'Edit recognized text lines in place or export the searchable, updated PDF directly from local RAM.',
    ],
    faqs: [
      ['How does browser OCR work without a backend server?', 'PDF Studio loads Tesseract compiled to WebAssembly right inside your browser tab. Language weights cache locally, and document pixels never leave your device.'],
      ['Which languages are supported for offline OCR?', 'English, Spanish, French, German, Portuguese, and other supported Tesseract traineddata packs selectable in the OCR dropdown.'],
      ['Can I edit the recognized text after running OCR?', 'Yes. OCR converts detected lines into editable text overlays matching the page background color.'],
      ['Is there a page limit on free OCR?', 'No. Run OCR locally on as many pages as you want with zero paywalls.'],
    ],
  },
  {
    slug: 'fill-pdf-forms',
    tool: 'formtext',
    kicker: 'PRIVATE ACROFORM FILLER',
    h1: 'Fill & Flatten PDF Forms Locally',
    title: 'Fill PDF Forms Offline in Browser (Free, Zero Uploads) — NavigatorsLab',
    desc: 'Fill interactive AcroForm PDFs or add custom text fields and checkboxes locally in your browser, then flatten or save without uploading personal data.',
    lead: 'Complete W-9s, HR onboarding packets, medical intake sheets, and government forms without exposing your Social Security Number or home address to cloud form fillers.',
    steps: [
      'Open your PDF form in PDF Studio (or click "Try Live with Sample PDF").',
      'Click "Forms" in the toolbar to fill existing AcroForm fields, or place new text fields (F) and checkboxes (C) on flat PDFs.',
      'Save as a fillable PDF or export a flattened copy with values permanently burned into the page.',
    ],
    faqs: [
      ['Can I flatten a filled PDF so recipients cannot accidentally alter my answers?', 'Yes. Inside the Forms dialog, click Export Flattened to burn all typed answers and checkmarks permanently into the output pages.'],
      ['What if a government or HR form is not fillable?', 'Use Form Text (F), Checkbox (C), or regular Text (T) to place typed fields anywhere on a flat PDF and export cleanly.'],
      ['Is my personal form data stored anywhere?', 'No. Turn on Memory-Only Mode in settings to guarantee even browser localStorage stays completely untouched.'],
      ['Can I also sign and redact on the same form?', 'Yes — fill fields, add your signature, and permanently redact sensitive sections in one local session.'],
    ],
  },
  {
    slug: 'compare-pdf-offline',
    tool: 'select',
    kicker: 'LOCAL SIDE-BY-SIDE PDF DIFF',
    h1: 'Compare Two PDFs Side-by-Side Offline',
    title: 'Compare Two PDFs Offline Locally (Private Contract Diff) — NavigatorsLab',
    desc: 'Spot text additions, deletions, and clause changes between two PDF versions entirely inside your browser. Zero uploads for confidential legal & M&A drafts.',
    lead: 'Redline revised contracts, vendor MSAs, and policy drafts without sending confidential deal documents to cloud diff services.',
    steps: [
      'Open version 1 of your PDF in PDF Studio (or launch with the sample PDF).',
      'Click "Compare" in the top toolbar and choose version 2 from your computer.',
      'Inspect line-by-line text additions and removals instantaneously in local browser RAM.',
    ],
    faqs: [
      ['Does PDF comparison send either document to a cloud API?', 'Never. Text extraction and line-diff computation execute completely offline inside your browser tab.'],
      ['What kinds of changes does Compare detect?', 'Inserted clauses, deleted wording, numerical edits, and page-level text differences between revisions.'],
      ['Can I use Compare on sensitive legal contracts?', 'Yes — zero-upload local execution and optional Memory-Only mode make it ideal for privileged legal and financial drafts.'],
      ['Does it cost anything for long contracts?', 'Completely free and open-source with zero page caps.'],
    ],
  },
  {
    slug: 'add-watermark-pdf',
    tool: 'select',
    kicker: 'LOCAL STAMPS, HEADERS & BATES NUMBERS',
    h1: 'Add Watermarks, Headers & Page Numbers to PDFs Locally',
    title: 'Add Watermark & Page Numbers to PDF Offline (Free) — NavigatorsLab',
    desc: 'Stamp diagonal watermarks (CONFIDENTIAL, DRAFT), dynamic page numbers, headers, and footers onto PDFs entirely in your browser without uploading files.',
    lead: 'Apply diagonal watermarks, custom headers, footers, and {page} / {pages} numbering across every page of a deck or exhibit packet strictly in local RAM.',
    steps: [
      'Open your PDF inside PDF Studio (or launch the sample document).',
      'Open Export Options and enable Watermark, Page Numbers, or Header/Footer tokens ({page}, {pages}, {date}, {title}).',
      'Customize opacity, font size, position, and color, then click Save to download your stamped PDF.',
    ],
    faqs: [
      ['Can I skip numbering the cover page?', 'Yes. Check "Skip first page" in the Page Numbers section of Export Options.'],
      ['Which dynamic tokens work in headers and footers?', 'Use {page}, {pages}, {date}, and {title} anywhere in header or footer fields.'],
      ['Can I add a subtle CONFIDENTIAL watermark at 45 degrees?', 'Yes. Set your watermark text, opacity (e.g., 12%), color, and size inside Export Options.'],
      ['Do you add a NavigatorsLab watermark alongside mine?', 'Never. Only the stamps you explicitly configure appear on your PDF.'],
    ],
  },
  {
    slug: 'remove-pdf-metadata',
    tool: 'redact',
    kicker: 'PDF METADATA & HIDDEN ARTIFACT SCRUBBER',
    h1: 'Remove PDF Metadata & Hidden Layers Locally',
    title: 'Remove PDF Metadata & Hidden Data Offline — NavigatorsLab',
    desc: 'Strip author names, software producer tags, XMP packets, embedded attachments, and JavaScript actions from PDFs locally in browser RAM.',
    lead: 'PDFs silently leak author usernames, internal file paths, edit histories, and embedded attachments. Scrub metadata cleanly before sharing externally — zero server uploads.',
    steps: [
      'Open your PDF in PDF Studio or our dedicated Metadata Checker utility.',
      'Clear Title, Author, Subject, and Keywords in Export Options — or apply redaction to automatically wipe the entire Info dictionary, XMP metadata, attachments, thumbnails, and JS actions.',
      'Download your scrubbed PDF and verify zero leaked metadata with a local check.',
    ],
    faqs: [
      ['What hidden data gets stripped during redacted export?', 'PDF Studio scrubs the entire Info dictionary (Author, Creator, Producer, timestamps), XMP metadata streams, embedded file attachments, document JavaScript actions, and stale page thumbnails.'],
      ['Can I inspect metadata before stripping it?', 'Yes. Open our companion Metadata Checker at /tools/metadata.html to audit EXIF, PDF, and Office metadata tags locally.'],
      ['Does scrubbing metadata break visible page formatting?', 'No. Page layout and visible typography remain untouched while hidden identifying tags are removed.'],
      ['Is anything logged or retained?', 'Nothing is uploaded, logged, or stored on any server.'],
    ],
  },
  {
    slug: 'hipaa-pdf-redaction',
    tool: 'redact',
    kicker: 'AIRPLANE-MODE PHI SANITIZATION',
    h1: 'Zero-Upload HIPAA PDF Redaction with SHA-256 Receipt',
    title: 'HIPAA PDF Redaction Offline (Zero Upload + Audit Receipt) — NavigatorsLab',
    desc: 'De-identify Protected Health Information (PHI) in medical PDFs strictly inside local browser RAM with zero server transmission and verifiable SHA-256 REDACTION_RECEIPT.json.',
    lead: 'Uploading patient records to consumer cloud PDF sites risks exposing PHI outside your Business Associate Agreement (BAA). PDF Studio runs 100% locally in your browser with CSP upload blocking, mandatory 3-pass leak gating, and a downloadable REDACTION_RECEIPT.json audit trail.',
    steps: [
      'Optional: Enable Memory-Only Mode and verify zero outbound document traffic in DevTools (or disconnect Wi-Fi completely).',
      'Use the Redact tool (B) to cover patient names, DOBs, MRNs, and clinical identifiers.',
      'Export to trigger the mandatory 3-pass text/byte/object-stream verification gate, then download both the sanitized PDF and REDACTION_RECEIPT.json.',
    ],
    faqs: [
      ['Why is client-side redaction safer for PHI than cloud PDF websites?', 'Because document bytes never leave the workstation. Zero transmission to third-party servers eliminates cloud storage exposure and unauthorized processor hops.'],
      ['How does PDF Studio prove covered PHI is not recoverable?', 'Every redacted export passes a mandatory delivery gate checking pdf.js extraction, UTF-8/UTF-16/Latin-1/hex byte scans, and decompressed object streams. If any covered string survives, export is refused.'],
      ['Can I archive proof of redaction for compliance review?', 'Yes. Download the self-hashed REDACTION_RECEIPT.json certificate containing input/output SHA-256 hashes, timestamp, region count, and zero-recoverable verification status.'],
      ['Does Memory-Only Mode prevent local browser persistence?', 'Yes. Enabling Memory-Only Mode immediately wipes and disables localStorage autosave so PHI resides exclusively in volatile tab RAM.'],
    ],
  },
  {
    slug: 'legal-pdf-redaction',
    tool: 'redact',
    kicker: 'LITIGATION & FOIA-GRADE LOCAL REDACTION',
    h1: 'Permanent Legal PDF Redaction & Audit Certificate',
    title: 'Legal PDF Redaction Offline (Zero-Leak + Audit Receipt) — NavigatorsLab',
    desc: 'Permanently redact privileged clauses, client names, and court exhibits offline in browser RAM with glyph-stream removal and SHA-256 REDACTION_RECEIPT.json proof.',
    lead: 'High-profile court filing leaks happen when attorneys cover text with black boxes instead of purging PDF operators. PDF Studio strips underlying glyph operators, annotations, and metadata locally, refuses export if any byte leaks, and generates a verifiable REDACTION_RECEIPT.json.',
    steps: [
      'Open your filing, contract, or discovery exhibit locally in PDF Studio.',
      'Draw redaction boxes (shortcut B) over privileged paragraphs, exhibits, or opposing-party PII.',
      'Save to execute the mandatory 3-pass leak audit and download the self-hashed REDACTION_RECEIPT.json alongside your clean PDF.',
    ],
    faqs: [
      ['Can opposing counsel copy-paste text from underneath my redactions?', 'No. PDF Studio removes covered text operators from the content stream (or rasterizes complex vector regions), purges intersecting annotations and AcroForm values, and verifies 0 recoverable bytes before delivery.'],
      ['Does it strip hidden Word/Acrobat author metadata too?', 'Yes. Redacted exports automatically wipe the Info dict, XMP metadata, attachments, and document thumbnails.'],
      ['Can I also run automated CI verification on redacted PDFs?', 'Yes. Pair PDF Studio with our open-source CLI gate redact-lint (npx redact-lint) to verify entire folders of exhibits before filing.'],
      ['Is there any cloud account or per-seat license required?', 'No. Free, open-source MIT software executing directly in your browser.'],
    ],
  },
  {
    slug: 'convert-images-to-pdf',
    tool: 'select',
    kicker: 'LOCAL IMAGE-TO-PDF BUILDER',
    h1: 'Convert Images (JPG, PNG, WebP) to PDF Offline',
    title: 'Convert Images to PDF Offline Locally (JPG, PNG, WebP) — NavigatorsLab',
    desc: 'Combine JPG, PNG, or WebP photos and scans into a crisp multi-page PDF locally inside your browser. Zero uploads, zero file caps, instant download.',
    lead: 'Turn phone photos of receipts, whiteboard notes, or signed paperwork into a clean multi-page PDF directly inside browser RAM without uploading personal images.',
    steps: [
      'Click "Open Your PDF / Images Locally" and choose "Create PDF from Images" on the PDF Studio landing screen.',
      'Select multiple JPG, PNG, or WebP files — each image becomes a properly sized PDF page.',
      'Reorder, rotate, annotate, or compress pages, then save your finished PDF offline.',
    ],
    faqs: [
      ['Which image formats can I convert to PDF locally?', 'JPG/JPEG, PNG, and WebP images are embedded locally in full resolution without leaving your device.'],
      ['Can I combine images with an existing PDF?', 'Yes. Open an existing PDF and use the Image tool (I) or create a PDF from images and merge them together.'],
      ['Do you strip image quality or add watermarks?', 'Never. Images embed cleanly with zero watermarks and optional compression only if you choose it.'],
      ['Is there a quick tool dedicated specifically to receipt photos?', 'Yes — check our companion Receipts-to-PDF tool at /tools/receipts.html as well.'],
    ],
  },
  {
    slug: 'rotate-reorder-pdf',
    tool: 'select',
    kicker: 'LOCAL PDF PAGE ORGANIZER',
    h1: 'Rotate, Reorder & Delete PDF Pages Locally',
    title: 'Rotate, Reorder & Delete PDF Pages Offline — NavigatorsLab',
    desc: 'Fix sideways scanned PDFs, drag pages into the right order, flip mirrored scans, and delete blank pages 100% locally in your browser.',
    lead: 'Clean up messy scanner packets in seconds — rotate upside-down pages, drag thumbnails into sequence, delete cover sheets, and save without uploading.',
    steps: [
      'Open your PDF in PDF Studio (or launch with the interactive sample PDF).',
      'Use the left thumbnail rail to rotate individual pages 90°, drag pages to reorder, duplicate, or delete unwanted pages.',
      'Click Save to download the reorganized PDF directly from local browser RAM.',
    ],
    faqs: [
      ['Does PDF Studio detect sideways camera scans automatically?', 'Yes. Pages with intrinsic /Rotate metadata trigger a 1-click "Make pages upright" helper.'],
      ['Can I mirror or flip a backwards scan?', 'Yes. PDF Studio supports both horizontal and vertical page mirroring alongside 90° clockwise/counter-clockwise rotation.'],
      ['Will rotating pages reduce text sharpness?', 'No. Rotation updates vector page orientation cleanly without re-rasterizing text.'],
      ['Can I undo an accidental page deletion?', 'Yes. Full Ctrl+Z / Cmd+Z undo and redo history covers every page and annotation operation.'],
    ],
  },
];

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPage(page) {
  const canonical = `${BASE}/${page.slug}`;
  const launchUrl = `${BASE}/?tool=${encodeURIComponent(page.tool)}`;
  const sampleUrl = `${BASE}/?sample=1&tool=${encodeURIComponent(page.tool)}`;
  const siblings = PDF_SEO_PAGES.filter((p) => p.slug !== page.slug).slice(0, 6);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `${page.h1} — PDF Studio`,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'PDF editor',
        operatingSystem: 'Any modern web browser',
        url: canonical,
        image: `${BASE}/social-preview.png`,
        description: page.desc,
        isAccessibleForFree: true,
        license: 'https://opensource.org/licenses/MIT',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        author: { '@type': 'Organization', name: 'NavigatorsLab', url: 'https://navigatorslab.com/' },
        codeRepository: 'https://github.com/Kayforkind/NavigatorsLab-PDF-Studio',
      },
      {
        '@type': 'FAQPage',
        mainEntity: page.faqs.map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'NavigatorsLab', item: 'https://navigatorslab.com/' },
          { '@type': 'ListItem', position: 2, name: 'PDF Studio', item: `${BASE}/` },
          { '@type': 'ListItem', position: 3, name: page.h1, item: canonical },
        ],
      },
    ],
  };

  const ldRaw = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.desc)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${esc(canonical)}" />
  <link rel="icon" type="image/svg+xml" href="${BASE}/favicon.svg" />
  <meta name="theme-color" content="#0b0f17" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="NavigatorsLab" />
  <meta property="og:title" content="${esc(page.title)}" />
  <meta property="og:description" content="${esc(page.desc)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:image" content="${BASE}/social-preview.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(page.title)}" />
  <meta name="twitter:description" content="${esc(page.desc)}" />
  <meta name="twitter:image" content="${BASE}/social-preview.png" />
  <script type="application/ld+json">${ldRaw}</script>
  <style>
    :root{--bg:#0b0f17;--card:#111827;--card2:#0f172a;--ink:#f8fafc;--muted:#94a3b8;--line:rgba(148,163,184,.2);--accent:#38bdf8;--ok:#10b981;--gold:#e5b94c;--warn:#f59e0b}
    *{box-sizing:border-box}
    body{margin:0;background:radial-gradient(circle at top right,rgba(56,189,248,.12),transparent 42%),var(--bg);color:var(--ink);font:15px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    a{color:var(--accent);text-decoration:none}
    a:hover{text-decoration:underline}
    .sbar{height:28px;background:#071120;border-bottom:1px solid rgba(148,163,184,.2);font-size:11px;display:flex;align-items:center}
    .sbar-in{max-width:980px;width:100%;margin:0 auto;padding:0 20px;display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;white-space:nowrap}
    .sbar-in::-webkit-scrollbar{display:none}
    .sbar-mark{padding:2px 5px;border-radius:4px;background:rgba(56,189,248,.16);border:1px solid rgba(56,189,248,.35);color:#7dd3fc;font:800 10px/1 ui-monospace,Consolas,monospace}
    .sbar a{color:#94a3b8;font-weight:600;padding:3px 7px;border-radius:5px;border:1px solid transparent}
    .sbar a:hover{color:#f8fafc;background:rgba(255,255,255,.07);text-decoration:none}
    .sbar a.active{color:#5eead4;background:rgba(45,212,191,.14);border-color:rgba(45,212,191,.35)}
    .top{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;border-bottom:1px solid var(--line);background:rgba(11,15,23,.92);backdrop-filter:blur(10px)}
    .brand{display:flex;align-items:center;gap:10px;font-weight:800;color:var(--ink);font-size:15px}
    .pill-ram{display:inline-flex;align-items:center;gap:7px;padding:4px 10px;border-radius:999px;background:rgba(16,185,129,.14);border:1px solid rgba(16,185,129,.4);color:#34d399;font-size:11.5px;font-weight:700}
    .wrap{max-width:980px;margin:0 auto;padding:28px 20px 64px}
    .crumbs{font-size:12.5px;color:var(--muted);margin-bottom:16px}
    .crumbs a{color:var(--muted)}
    .hero{background:linear-gradient(180deg,rgba(17,24,39,.95),rgba(15,23,42,.92));border:1px solid var(--line);border-radius:16px;padding:28px}
    .kicker{font-size:11px;font-weight:800;letter-spacing:.18em;color:var(--ok);text-transform:uppercase}
    h1{margin:8px 0 12px;font-size:clamp(26px,4vw,38px);line-height:1.15;letter-spacing:-.02em}
    .lead{margin:0 0 20px;color:#cbd5e1;font-size:16px;max-width:74ch}
    .ctas{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:18px}
    .btn{display:inline-flex;align-items:center;gap:8px;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14.5px;border:1px solid var(--line);color:var(--ink);background:rgba(255,255,255,.06);transition:.15s}
    .btn:hover{text-decoration:none;border-color:var(--accent);transform:translateY(-1px)}
    .btn.primary{background:linear-gradient(135deg,#10b981,#059669);border-color:#10b981;color:#042419}
    .btn.secondary{background:rgba(56,189,248,.14);border-color:rgba(56,189,248,.45);color:#e0f2fe}
    .proof-bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}
    .proof-item{background:rgba(255,255,255,.03);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
    .proof-item b{display:block;font-size:13px;color:var(--ink)}
    .proof-item span{font-size:12px;color:var(--muted)}
    .grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:18px;margin-top:22px}
    .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px}
    h2{margin:0 0 12px;font-size:20px;letter-spacing:-.01em}
    ol.steps{margin:0;padding-left:20px;display:grid;gap:10px;color:#cbd5e1}
    table{width:100%;border-collapse:collapse;font-size:13.5px}
    th,td{text-align:left;padding:10px 10px;border-bottom:1px solid var(--line)}
    th{color:var(--muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.08em}
    .good{color:#34d399;font-weight:700}
    .bad{color:#fb7185}
    .receipt-box{margin-top:22px;background:rgba(16,185,129,.07);border:1px solid rgba(16,185,129,.35);border-radius:14px;padding:20px}
    .receipt-box code{background:rgba(0,0,0,.35);padding:2px 6px;border-radius:5px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;color:#a7f3d0}
    .faq{margin-top:22px;display:grid;gap:10px}
    details{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
    summary{cursor:pointer;font-weight:700;color:var(--ink)}
    details p{margin:10px 0 0;color:#cbd5e1;font-size:14px}
    .links-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:12px}
    .link-chip{display:block;padding:11px 13px;border-radius:10px;border:1px solid var(--line);background:var(--card2);color:var(--ink);font-size:13.5px;font-weight:600}
    .link-chip:hover{border-color:var(--accent);text-decoration:none}
    footer{margin-top:36px;padding-top:20px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;font-size:12.5px;color:var(--muted)}
  </style>
</head>
<body>
  <nav class="sbar" aria-label="NavigatorsLab Ecosystem">
    <div class="sbar-in">
      <span class="sbar-mark" aria-hidden="true">NL</span>
      <a href="https://navigatorslab.com/">Studio</a>
      <a class="active" aria-current="page" href="${BASE}/">PDF Studio</a>
      <a href="https://navigatorslab.com/tools/">24 Tools</a>
      <a href="https://insights.navigatorslab.com/">Insights</a>
      <a href="https://predictions.navigatorslab.com/">Predictions</a>
      <a href="https://predictions.navigatorslab.com/challenge">Daily Challenge</a>
    </div>
  </nav>
  <header class="top">
    <a class="brand" href="${BASE}/">PDF Studio <span style="color:var(--muted);font-weight:500">by NavigatorsLab</span></a>
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <span class="pill-ram">● 0 Bytes Uploaded · Local RAM</span>
      <a href="https://navigatorslab.com/tools/" style="font-size:13px;font-weight:600">24 Browser Tools</a>
      <a href="https://navigatorslab.com/" style="font-size:13px;font-weight:600">Studio Home</a>
    </div>
  </header>

  <main class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="https://navigatorslab.com/">NavigatorsLab</a> /
      <a href="${BASE}/">PDF Studio</a> /
      <span>${esc(page.h1)}</span>
    </nav>

    <section class="hero">
      <div class="kicker">${esc(page.kicker)}</div>
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
      <div class="ctas">
        <a class="btn primary" href="${esc(launchUrl)}">Open Your PDF Locally →</a>
        <a class="btn secondary" href="${esc(sampleUrl)}">Try Live with 1-Click Sample PDF</a>
        <a class="btn" href="${BASE}/docs/comparison.html">Security Comparison</a>
      </div>
      <div class="proof-bar">
        <div class="proof-item"><b>0 Bytes Uploaded</b><span>Document bytes never leave your browser tab RAM.</span></div>
        <div class="proof-item"><b>3-Pass Redaction Gate</b><span>Refuses delivery if any covered string remains recoverable.</span></div>
        <div class="proof-item"><b>REDACTION_RECEIPT.json</b><span>Downloadable SHA-256 compliance proof after redacted export.</span></div>
        <div class="proof-item"><b>100% Free &amp; Open Source</b><span>MIT licensed · no accounts · no watermarks · works offline.</span></div>
      </div>
    </section>

    <div class="grid2">
      <section class="card">
        <h2>How to ${esc(page.h1)} in 3 Steps</h2>
        <ol class="steps">
          ${page.steps.map((s) => `<li>${esc(s)}</li>`).join('\n          ')}
        </ol>
      </section>

      <section class="card">
        <h2>NavigatorsLab vs. Cloud PDF Uploaders</h2>
        <table>
          <thead>
            <tr><th>Capability</th><th>PDF Studio (Local)</th><th>Cloud PDF Sites</th></tr>
          </thead>
          <tbody>
            <tr><td>File uploads to server</td><td class="good">0 bytes (Local RAM)</td><td class="bad">Required every file</td></tr>
            <tr><td>True glyph-stream redaction</td><td class="good">Verified 3-pass gate</td><td class="bad">Often visual overlay</td></tr>
            <tr><td>Works in Airplane Mode</td><td class="good">Yes (Offline PWA)</td><td class="bad">No</td></tr>
            <tr><td>SHA-256 Audit Receipt</td><td class="good">REDACTION_RECEIPT.json</td><td class="bad">Not included</td></tr>
            <tr><td>Price &amp; daily limits</td><td class="good">\$0 forever · Unlimited</td><td class="bad">2 tasks/day paywall</td></tr>
          </tbody>
        </table>
      </section>
    </div>

    <section class="receipt-box">
      <h2 style="margin-bottom:8px;color:#6ee7b7">Verifiable Zero-Upload Compliance Certificate</h2>
      <p style="margin:0;color:#d1fae5;font-size:14px">
        Every redacted export generates a self-hashed <code>REDACTION_RECEIPT.json</code> directly inside your browser via Web Crypto SHA-256 — logging exact input/output SHA-256 fingerprints, redacted region count, metadata scrub confirmation, and <code>recoverable: 0</code> across pdf.js text extraction, UTF-8/UTF-16/hex byte scans, and decompressed object streams.
      </p>
    </section>

    <section class="faq" aria-label="Frequently Asked Questions">
      <h2 style="margin:6px 0 4px">Frequently Asked Questions</h2>
      ${page.faqs
        .map(
          ([q, a], idx) => `<details${idx === 0 ? ' open' : ''}>
        <summary>${esc(q)}</summary>
        <p>${esc(a)}</p>
      </details>`,
        )
        .join('\n      ')}
    </section>

    <section class="card" style="margin-top:24px">
      <h2>More Private Zero-Upload PDF &amp; Browser Workflows</h2>
      <div class="links-grid">
        ${siblings.map((s) => `<a class="link-chip" href="${BASE}/${esc(s.slug)}">${esc(s.h1)} →</a>`).join('\n        ')}
        <a class="link-chip" href="https://navigatorslab.com/tools/remove-exif-metadata">Remove Photo EXIF GPS Metadata →</a>
        <a class="link-chip" href="https://navigatorslab.com/tools/strip-pdf-metadata">Inspect &amp; Strip File Metadata →</a>
      </div>
    </section>

    <footer>
      <span>NavigatorsLab PDF Studio · MIT Open Source · Runs strictly in local browser memory</span>
      <span>
        <a href="${BASE}/">Launch Editor</a> ·
        <a href="https://navigatorslab.com/tools/">24 Browser Tools</a> ·
        <a href="https://insights.navigatorslab.com/">Insights</a> ·
        <a href="https://predictions.navigatorslab.com/">Predictions</a> ·
        <a href="https://github.com/Kayforkind/NavigatorsLab-PDF-Studio">GitHub</a>
      </span>
    </footer>
  </main>
</body>
</html>
`;
}

const distDir = resolve(process.cwd(), 'dist');
for (const page of PDF_SEO_PAGES) {
  const dir = join(distDir, 'seo', page.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), renderPage(page), 'utf8');
}
console.log(`build-seo-pages: generated ${PDF_SEO_PAGES.length} static task landing pages under dist/seo/`);
