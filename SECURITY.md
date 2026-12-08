# SimpleView security review

Review scope: SimpleView 0.1.29, its checked-in source and bundled PDF.js,
extension permissions, PDF ingestion, links, annotations, downloads, and
publication. This is a source review with targeted checks, not an independent
penetration test or a formal security certification.

The review did not identify a path to device compromise in the first-party
code reviewed. The highest remaining risk is automatic parsing of untrusted
documents with a complex third-party engine. The targeted stream-limit and
permission checks passed. A pattern scan found no matches for common private
key or API token formats in the reviewed Git history. It cannot detect all
forms of credential exposure.

## Findings and remaining risks

| Area | Finding and action | Remaining risk |
| --- | --- | --- |
| Untrusted PDF parser | SimpleView bundles Mozilla PDF.js 6.5.438 and does not initialize its document scripting manager or enable XFA. The manifest restricts scripts to packaged code and blocks object content and base URL overrides. The reviewed Mozilla advisories [GHSA-wgrm-67xf-hhpq](https://github.com/advisories/GHSA-wgrm-67xf-hhpq) and [GHSA-hq66-cqwq-w95j](https://github.com/advisories/GHSA-hq66-cqwq-w95j) list older affected releases. | Unknown PDF.js and Chrome bugs remain possible. Recheck advisories before publishing and regularly after release. |
| Resource exhaustion | PDF stream reading stops at 256 MiB, the viewer rejects documents above 10,000 pages, and the renderer limits source images and canvas allocations. Limit errors leave the native viewer button available. | Complex compressed pages, full-document search, and printing can still use significant CPU or memory. Closing the tab stops the viewer. Large or malformed files need browser smoke tests before release. |
| Links and document strings | PDF text, notes, outlines, filenames, and metadata are written as text. External links allow HTTP, HTTPS and mailto only, open separately, and use no-opener and no-referrer controls. | A PDF author can link to a phishing site or misleading domain. Users should check external destinations. Browser interception applies to PDF documents only. |
| Permissions and privacy | The manifest requests storage and downloads and declares its PDF MIME handler. No broad host permission, content-script injection, download interception, or remote script loading is declared. Recovery is optional. | Drafts and progress remain in the local Chrome profile and are accessible to someone with access to that profile. Download permission is powerful even though this code uses it only for user-initiated saves and their completion. |
| Signatures and edited copies | Document Properties labels coverage and revision metadata separately from signature verification. Annotation export produces a new file. | Changes to signed PDFs can affect validity or permitted modifications. Verify critical documents with a trusted signature validator. |
| Maintainer and store accounts | The repository should start private. The Chrome package contains only the viewer, licensed dependencies, and release notices. | The supplied contact details and Git commit email can become public if the repository is opened. Expect spam, impersonation, and fake security reports. Use passkeys or 2FA, keep recovery codes private, review dashboard access, and never commit credentials, signing keys, or real user PDFs. |

## Report a vulnerability

Email [Joydeep Roy Chowdhury](mailto:jrc123official@gmail.com) privately.
Include the SimpleView version, Chrome version, impact, and evidence with
private document contents removed. Do not attach a sensitive document.
