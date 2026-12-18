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

## What about AI watermarks?

Hidden characters can carry information, but they also show up in everyday writing. Their presence doesn’t establish authorship. A watermark encoded in word choice survives this kind of cleanup. This tool doesn’t test authorship or predict detector scores.

## Run locally

From this folder, serve the public directory with Python 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Visit [localhost:8000](http://localhost:8000). Run the tests with `node --test` on Node.js 22 or later. No package installation or build step is required.

## License

[MIT](LICENSE). The Unicode rules draw on [watermarks-remover](https://github.com/guillaumemeyer/watermarks-remover) by Guillaume Meyer and contributors. The [full notice](public/LICENSE.txt) ships with the site.
