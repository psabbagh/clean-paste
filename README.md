# Clean Paste

[Open Clean Paste](https://clean.pierresabbagh.com) · Built by [Pierre Sabbagh](https://pierresabbagh.com)

I made this to see what comes along when I copy text from a chat, a web page or a document. Paste a paragraph and you’ll see the hidden characters in context, alongside a copy you can use.

Choose **Try example** to see four changes in one sentence. The blue labels show what changed. Amber labels show what stayed.

![Clean Paste showing four hidden characters beside a clean copy of the same sentence](public/example.png)

## What it does

- Removes common invisible characters, including soft hyphens, zero-width spaces and stray joiners inside English words.
- Turns unusual spaces into regular spaces. Keeps line breaks, tabs and repeated spaces.
- Preserves common emoji sequences and language formatting by default. Check **Cleanup settings** before stripping those characters. Some invisible marks affect spelling, line breaks or reading order.
- Reads UTF-8 text and Markdown files up to 1 MiB. Downloads a separate cleaned copy.

The editor runs locally in your browser. There’s no upload, account, analytics script or rewriting service. Clipboard access happens when you click Paste or Copy. The page doesn’t save your draft.

## Images and documents

Select **Images & documents** and drop in one file up to 20 MiB. Review the list of changes and download a separate copy. The browser loads the file processor and its libraries from this site. Your file stays on your device.

| File | What gets cleared | What stays |
| --- | --- | --- |
| JPG, PNG, WebP | Common EXIF fields including camera and GPS details, XMP, embedded Content Credentials (C2PA), JPEG comments and IPTC, PNG text and timestamps | Compressed image data, color profiles and EXIF orientation when needed |
| Word (.docx) | Standard core, application and custom document properties | Document text, comments, tracked changes and embedded media |
| PDF | Document properties, file identifier and linked XMP metadata | Page content, annotations and attachments |

Use unsigned, unlocked documents. Save older Word files as .docx first. Macro-enabled files and Word packages that expand beyond 64 MiB are unsupported.

Metadata cleanup does not anonymize a file. Check the content, comments, attachments and filename before sharing. Visible watermarks and marks embedded in pixels remain. To remove invisible characters from document text, paste it into the **Text** tab.

## What about AI watermarks?

Hidden characters can carry information, but they also show up in everyday writing. Their presence doesn’t establish authorship. A watermark encoded in word choice survives this kind of cleanup. This tool doesn’t test authorship or predict detector scores.

For automation and optional rewriting, see Guillaume Meyer’s [free removal skill](https://github.com/guillaumemeyer/watermarks-remover/tree/main/skills/remove-ai-marks). It requires separate setup. Clean Paste does not send anything to the skill.

## Run locally

From this folder, serve the public directory with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Visit [localhost:8000](http://localhost:8000). Run the tests with `node --test` on Node.js 22 or later. No package installation or build step is required.

## License

[MIT](LICENSE). The Unicode rules draw on [watermarks-remover](https://github.com/guillaumemeyer/watermarks-remover) by Guillaume Meyer and contributors. The [full notice](public/LICENSE.txt) ships with the site.

The browser bundles for [fflate 0.8.4](https://www.npmjs.com/package/fflate/v/0.8.4) and [pdf-lib 1.17.1](https://www.npmjs.com/package/pdf-lib/v/1.17.1) are served locally. See their [fflate](public/vendor/fflate-LICENSE.txt), [pdf-lib](public/vendor/pdf-lib-LICENSE.txt) and [TypeScript helper](public/vendor/TypeScript-LICENSE.txt) licenses.
