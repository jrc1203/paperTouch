# paperTouch privacy policy

paperTouch is maintained by Joydeep Roy Chowdhury (JoyRC).

paperTouch processes PDFs in Chrome on your device. The extension does not
send PDF contents, annotations, or reading history to the maintainer or to an
analytics service. When you open a web PDF, Chrome contacts its source and
provides the response to paperTouch. Clicking an external link in a PDF
opens that destination in Chrome.

paperTouch stores reading preferences, page and zoom progress indexed by a
hash of the document URL, and unsaved annotations if you enable draft
recovery. These records live in the local extension storage for your Chrome
profile. Draft recovery is off by default. Turning it off in a document
deletes its stored draft. Other stored drafts remain unused while recovery
is off. Removing the extension clears its local extension storage.

The storage permission saves preferences and optional drafts. The download
permission saves a PDF when you select Download or Save PDF and checks
whether the download completed. Downloaded copies remain wherever you
choose to save them.

The `activeTab` and `scripting` permissions let the popup apply a reading
mode or enable markup in the active tab. If you enable automatic Dark
mode for a site, Chrome asks for permission for that site, and paperTouch
stores its address and theme settings locally. The bundled Dark Reader
engine may request the page's stylesheets or images to calculate the theme.
Requests through paperTouch's theme resource loader omit credentials and
the referrer and use the browser's ordinary cross-origin rules.
Webpage warmth and grain preferences are stored locally. Pen, highlighter, and laser marks
are kept in that page's memory and cleared on reload or navigation.
**Save visible PNG** captures the current viewport with its annotations.
**Save full-page PDF** scrolls the active webpage, captures its content,
and combines the screenshots and annotations into a local PDF. Laser
marks are only included if you select **Include laser marks** in the
markup toolbar's Save menu. The extension
does not send webpage captures or marks to the maintainer or to an
analytics service.

Questions or privacy reports can be sent to
[jrc123official@gmail.com](mailto:jrc123official@gmail.com).
