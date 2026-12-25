# Privacy and storage

Wellread is a static site. The host only delivers the app's own files. It never receives a document, title, note or cover.

## Where your data lives

| What | Where it stays |
| --- | --- |
| PDF files | Origin Private File System (OPFS), or IndexedDB when the browser does not offer it |
| Details, extracted text, covers, progress, bookmarks, notes, favourites, reading days | IndexedDB |
| Appearance and library preferences | localStorage |
| The app itself, for offline use | Service worker cache, which never holds your documents |

The demo library uses its own databases, folder and preferences, all prefixed with `wellread-demo-`. It never opens yours. Its example books are part of the app and are downloaded only when you enter it. Leaving it deletes everything done there.

There is no sync between devices. **Clearing your browser data can delete the library.** Browsers may also free space on their own. Wellread asks for persistent storage, but the browser decides.

Each address has its own library. A different domain or port starts empty.

## Backups

Make a backup in Settings, under Privacy & Storage. It is an ordinary ZIP file with your PDFs inside, so you can open it without Wellread.

- Backups are not encrypted, and they leave out PDF passwords.
- The limit is 4 GB per backup. You can also back up everything except the PDFs.

## Reading aloud

Online voices, such as the Google voices in Chrome, would send the text of the book to their provider. Wellread does not use them, only voices installed on your device.

## Security

- A Content Security Policy blocks connections to any other site, inline scripts and embedding. The headers are in `vercel.json`, and the page repeats the policy for other hosts.
- PDF.js only draws pages and reads text. Scripts, forms and automatic actions inside a PDF are not run. Clicking an external link shows its real address and asks before opening. The browser's own menu, such as "Open link in new tab", does not ask.
- Imported files, metadata and backups are checked and treated as plain data. When you restore a backup, each PDF must match the book it belongs to, and the text of the book is extracted again from the PDF.

## What is not protected

- Wellread does not encrypt the data on your device. Anyone who can use your browser profile can open the library.
- A PDF password is kept only in memory until you close the page, unless you choose to remember it. A remembered password is stored without encryption. To remove it, choose **Esquecer a senha** in the book's menu. Versions before this change stored passwords automatically, so check the books you added with them.
- Browser extensions with access to the page can read what it shows.
- A private session is not forensic erasure. The operating system may keep traces in memory or swap.
- A PDF could still exploit a flaw in the browser or in PDF.js. Keep both up to date.
