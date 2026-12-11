# Publishing paperTouch

Publisher and author: Joydeep Roy Chowdhury (JoyRC).

## Private GitHub repository

Create an empty repository owned by `jrc1203` named `paperTouch` and select
**Private**. Do not initialize it with a README or license. After you create
it and authenticate Git locally, run:

```text
git remote add origin https://github.com/jrc1203/paperTouch.git
git push -u origin main
```

Confirm the repository is private. The first-party project is MIT licensed.
The repository can be made public later when the author is ready. The older
overlay prototype remains in the repository history and workspace. The
store package contains only the current paperTouch extension.

## Chrome Web Store

1. Before submission, run [the browser release checks](#browser-release-checks).
2. Sign in to the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole)
   with the publisher account. Complete registration and account verification
   if prompted.
3. Upload the latest `dist/paperTouch-*.zip`. The ZIP has the manifest at its root.
4. Add screenshots using a public or synthetic PDF. Publish `PRIVACY.md`
   at a publicly accessible URL and use that URL in the listing.
5. Declare the single purpose and permission use accurately. Suggested
   purpose: “Read and mark up PDFs and webpages locally in Chrome.” Storage keeps
   preferences and optional PDF drafts. Downloads saves user-requested PDF copies
   and annotated webpage PNG or PDF exports. Active tab access and scripting enable the
   popup's webpage tools only after the user opens it on that tab.
6. Review visibility and submit for store review.

[Chrome Web Store publishing instructions](https://developer.chrome.com/docs/webstore/publish)

## Automatic releases after your approval

Work on `update-test` and bump the manifest version for each store release.
Push the branch and download the **paperTouch-test** artifact from its
GitHub Actions run. Extract it and use **Load unpacked** in a test profile.
Open a pull request from `update-test` into `main`. Your merge as the
repository owner is the release approval. A direct push to `main` does
not submit anything. A PR opened or updated before merge only builds a ZIP.

After Google approves and publishes the manual first release:

1. Follow [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api)
   to enable the API and obtain an OAuth client and refresh token for the
   publisher. Use the Chrome Web Store write scope. Keep credentials out
   of chat and Git. Check the OAuth app's publishing status so a testing
   consent screen does not leave you with a short-lived refresh token.
2. In the GitHub repository, create the `chrome-web-store` environment
   under **Settings → Environments** and limit deployments to `main`.
   A private personal repository needs [GitHub Pro for environment secrets](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).
   On GitHub Free, keep publishing disabled and upload approved ZIPs manually.
3. In that environment add variables `CWS_PUBLISHER_ID` and
   `CWS_EXTENSION_ID`, and secrets `CWS_CLIENT_ID`,
   `CWS_CLIENT_SECRET`, and `CWS_REFRESH_TOKEN`.
4. In **Settings → Secrets and variables → Actions → Variables**, add
   the repository variable `CWS_PUBLISH_ENABLED` with value `true`.
   Leave this unset until the first listing is live and credentials are ready.
5. For future releases, use **Create a merge commit** or **Squash and merge**.
   Keep `update-test` around and merge `main` back into it after each release.
   If your plan supports private branch protection, require a PR and the
   `package` check for `main`. A solo maintainer's merge is the approval
   in this workflow. GitHub does not let you approve your own PR as a reviewer.

The publish job uploads the merged ZIP and submits it for Google review.
Google releases approved updates using the listing's existing visibility.
Use the Developer Dashboard to monitor the review. For a failed run, check
whether the package is already uploaded or submitted before retrying. If an
upload succeeded but submission failed, you can submit that draft from the
dashboard. Unset `CWS_PUBLISH_ENABLED` to pause automatic submissions.

## Google Drive and Workspace Marketplace

The Chrome ZIP is for the Chrome Web Store. A listing that adds **Open with
paperTouch** to Google Drive needs a separate Drive integration. That work
would need a Google Cloud project, Drive UI registration for PDF files,
authorization for selected files, a supported app entry point, and a
Marketplace listing and review. Plan the data flow and any permissions
before creating it. Using paperTouch on a PDF delivered through a normal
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
