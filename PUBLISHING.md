# Publishing SimpleView

Publisher and author: Joydeep Roy Chowdhury (JoyRC).

## Private GitHub repository

Create an empty repository owned by `jrc1203` named `SimpleView` and select
**Private**. Do not initialize it with a README or license. After you create
it and authenticate Git locally, run:

```text
git remote add origin https://github.com/jrc1203/SimpleView.git
git push -u origin main
```

Confirm the repository is private. The first-party project is MIT licensed.
The repository can be made public later when the author is ready. The older
overlay prototype remains in the repository history and workspace. The
store package contains only the current SimpleView extension.

## Chrome Web Store

1. Before submission, run [the browser release checks](#browser-release-checks).
2. Sign in to the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole)
   with the publisher account. Complete registration and account verification
   if prompted.
3. Upload `dist/SimpleView-0.1.29.zip`. The ZIP has the manifest at its root.
4. Add screenshots using a public or synthetic PDF. Publish `PRIVACY.md`
   at a publicly accessible URL and use that URL in the listing.
5. Declare the single purpose and permission use accurately. Suggested
   purpose: “Open, read, and annotate PDFs locally in Chrome.” Storage keeps
   preferences and optional drafts. Downloads saves user-requested PDF copies.
6. Review visibility and submit for store review.

[Chrome Web Store publishing instructions](https://developer.chrome.com/docs/webstore/publish)

## Google Drive and Workspace Marketplace

The Chrome ZIP is for the Chrome Web Store. A listing that adds **Open with
SimpleView** to Google Drive needs a separate Drive integration. That work
would need a Google Cloud project, Drive UI registration for PDF files,
authorization for selected files, a supported app entry point, and a
Marketplace listing and review. Plan the data flow and any permissions
before creating it. Using SimpleView on a PDF delivered through a normal
Chrome PDF navigation is separate from appearing in Drive's Open with menu.

[Publish a Drive app](https://developers.google.com/workspace/drive/api/guides/publish)
· [Configure Drive UI integration](https://developers.google.com/workspace/drive/api/guides/enable-sdk)

## Browser release checks

- In a disposable Chrome 151+ profile, load the unpacked package and verify
  local and HTTPS PDFs, embedded PDFs, and Open in Chrome Viewer.
- Check DevTools Network with a local PDF. Confirm packaged assets and the
  Chrome-supplied PDF stream are the only viewer loads.
- Using public or generated files, verify links, annotation save and recovery,
  download, print ranges, and behavior on large and malformed PDFs.
- Check the Mozilla PDF.js advisories again before submitting. Review the
  Store privacy declarations against the package and the public policy.
