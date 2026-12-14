# Timezone Pinner

Preview how a website formats dates and times in another time zone. Set a rule for a single host or include its subdomains. Each rule takes effect on the next page load.

## Build and load

Use Node.js 22.18 or newer with full ICU data and npm.

```sh
npm ci --ignore-scripts
npm test
```

The test command builds the Chrome, Firefox and Safari web resources before running the suite. Run `npm run build` to build without tests.

- **Chrome 102+** — open `chrome://extensions`, enable Developer mode, select **Load unpacked** and choose `dist/chrome`.
- **Firefox 142+** — open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/firefox/manifest.json`. Firefox removes the temporary installation on restart.

## Safari on Mac, iPhone and iPad

The Safari build targets macOS 14+ and iOS/iPadOS 17+. For a quick Mac test, select `dist/safari` using [Add Temporary Extension in Safari](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension). Safari removes this temporary installation on quit or after 24 hours.

For native apps, use a Mac with full Xcode and the iOS SDK. Run `npm run safari` after installing the Node dependencies. This calls [Apple’s web extension packager](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) and prints the path to a fresh Xcode project under `dist/apple-*/`. Each project contains a snapshot of the web resources. Regenerate after source changes. Earlier projects and their signing settings are left intact.

1. Open the printed project and choose **Timezone Pinner (iOS)** or **Timezone Pinner (macOS)**.
2. For a physical device, select your signing team for both the app and its extension. Use unique bundle identifiers if necessary, keeping the extension identifier under the app identifier. Run the app on the selected destination.
3. Enable Timezone Pinner under **Safari → Settings → Extensions** on Mac or **Settings → Apps → Safari → Extensions** on iOS. On iOS 17, Safari is directly under Settings.
4. Open the extension in Safari, use **Manage rules**, and add a test host. Check that declining access leaves the list unchanged. Approve access, reload the site, then pause the rule and reload again. Test JSON transfer and persistence after restarting Safari on each target device.

Run `npm run test:safari` on macOS 15.4+ with Xcode and an installed iOS simulator runtime. It builds unsigned Release apps for Mac, iOS Simulator and iOS devices and verifies the embedded extension versions and resources. A nonpersistent WebKit test opens settings, saves a rule and checks the formatter on a loopback page with pre-granted access. Device signing, Safari permission prompts and installation require separate testing.

## Manage rules without visiting sites

1. Open the extension and click the gear (**Manage rules**). The settings page works even when the current tab cannot run extensions.
2. Enter one domain per line. A bare domain uses HTTPS. Use an explicit `http://` prefix for HTTP. Omit paths, queries and credentials. Rules cover all ports on the chosen scheme.
3. Choose a time zone. To manage several sites together, type the same group name for each or paste them together. **Include subdomains** applies to every line. A leading `*.` applies to just that line. Both include the base host.
4. Click **Add rules** and approve the requested sites. Reload any matching tabs that are already open.

For example, paste these three lines to add two HTTPS scopes and one local HTTP scope.

```text
example.org
*.example.net
http://localhost
```

Search by domain, group or time zone. **Edit** changes an individual rule, including its scope and group. **Set zone** affects the whole group even when search hides some members. Pause a site, a group or all previews without losing individual switches. Duplicate or overlapping scopes, including paused ones, block the entire batch. For example, with **Include subdomains** enabled, enter only `example.org` to cover both `example.org` and `shop.example.org`.

**Export JSON** saves your domains, groups, time zones and switches locally. Keep this file private. In another browser, choose **Import JSON**, review the list and confirm. Import accepts version 1 files up to 1 MiB. If the destination has no rules, import restores all settings. Otherwise, new rules are appended, retaining the current global switch and the state of existing groups. Resolve scope conflicts before importing.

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
- `scripting` registers one packaged formatter per active rule. The browser stores these registrations. A page can observe the formatting change. The extension never writes its rule list to page storage.
- `storage` saves rules and switches in the extension's local browser profile. Existing registrations from 0.1.0 in the same installation are read automatically and stored on the first change.
- HTTP and HTTPS host permissions are optional. Saving or activating rules can prompt for site access. Pausing keeps existing permissions. Removing a rule requests removal of its host permission.
- All code and zone data are packaged locally. The extension has no analytics, remote code, header rewriting or background service.

The browser controls site access independently. If you revoke access outside the extension, switch the rule off and on in settings to request access again.

## License

[MIT](LICENSE)
