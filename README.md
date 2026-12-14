# Timezone Pinner

Preview how a website formats dates and times in another time zone. Set a rule for a single host or include its subdomains. Each rule takes effect on the next page load.

## Build and load

Use Node.js 22.18 or newer with full ICU data and npm.

```sh
npm ci --ignore-scripts
npm test
```

The test command builds both extensions before running the suite. Run `npm run build` to build without tests.

- **Chrome 102+** — open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose `dist/chrome`.
- **Firefox 142+** — open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/firefox/manifest.json`. Firefox removes the temporary installation on restart.

## Try it locally

Run the following command from the project root.

```sh
python3 -m http.server 8101 --bind 127.0.0.1 --directory tests/fixture
```

1. Open [the test page](http://127.0.0.1:8101/). Note the local date and the UTC reference.
2. Open **Timezone Pinner**, choose a zone different from your own, select **Apply to site** and approve access.
3. Reload. The localized date should reflect the chosen zone. The UTC reference should stay the same.
4. Open [the same page on a different host](http://localhost:8101/). It should still use the browser default.
5. Remove the rule and reload the first page to restore its default formatting.

## Behavior and limits

The extension sets a default zone for `Intl.DateTimeFormat` and the three `Date.prototype.toLocale*` methods in top-level pages. An explicit time zone passed by the application always wins. The preview uses the browser's own time zone data for historical offsets and daylight saving.

The preview leaves the clock, timestamps, local date constructors and getters, `getTimezoneOffset()`, `Date.toString()`, Temporal, embedded frames and workers unchanged. A page that mixes APIs may display both zones. Browser-internal pages and other protected sites cannot be previewed.

## Permissions and privacy

- `activeTab` provides the current address when you open the popup. Rules retain the scheme and hostname only. They cover every port on that scheme and host.
- `scripting` registers one packaged formatter per rule. The browser stores these registrations. A page can observe the formatting change. The extension never writes its rule list to page storage.
- HTTP and HTTPS host permissions are optional. The popup requests access to the selected host scope. Subdomain rules include the base host. Remove an overlapping rule before changing the scope.
- All code and zone data are packaged locally. The extension has no analytics, remote code, header rewriting or background service.

The browser controls site access independently. If you revoke access outside the extension, reapply or remove the saved rule in the popup.

## License

[MIT](LICENSE)
