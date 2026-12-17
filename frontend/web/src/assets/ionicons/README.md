# Ionicons

Official outline SVG assets, vendored for offline web and Expo rendering.

Upstream: https://github.com/ionic-team/ionicons/tree/89cba595a74a36596b7e3a461474bb517a9685a1

Release: v8.1.1

License: MIT; see LICENSE.txt.

UI sizing and outline weight are shared by React and inline teaching icons in
`components/ionicSvg.js`. Use role sizes: inline 16, control 20, navigation 24,
avatar 28, illustration 40 px (micro 12 only for paired sorting chevrons).
Outline strokes use non-scaling SVG strokes: 1.5 CSS px for UI icons, 2 px for
40 px empty states. Filled details are preserved. Avoid local CSS width/height
overrides and legacy weight props, so desktop and Expo use the same geometry.
