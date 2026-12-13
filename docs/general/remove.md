### Removing offline access

**Careful** about removing this, as there is no real downside to having your
application available when the users network connection isn't perfect.

To remove offline capability, delete [`ServiceWorkerPlugin.js`](../../internals/webpack/ServiceWorkerPlugin.js), remove the service worker registration at the bottom of
[`app.js`](../../app/app.js) and remove the plugin from the
[`webpack.prod.babel.js`](../../internals/webpack/webpack.prod.babel.js).

### Removing add to homescreen functionality

Delete [`app/manifest.json`](../../app/manifest.json), its import in [`app.js`](../../app/app.js)
and the `<link rel="manifest">` tag in [`app/index.html`](../../app/index.html).

### Removing performant web font loading

**Careful** about removing this, as perceived performance might be highly impacted.

To remove `FontFaceObserver`, don't import it in [`app.js`](../../app/app.js) and
remove it from the [`package.json`](../../package.json).

### Removing image inlining

Images below 10 kB are inlined as data URLs by the `asset` rule in
[`webpack.base.babel.js`](../../internals/webpack/webpack.base.babel.js). To always emit files instead,
change `type: 'asset'` to `type: 'asset/resource'` in that rule and remove its `parser` option.
