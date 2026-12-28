# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Mobile app downloads

The persistent **Get the app** header control opens the store panel. Until published, each store shows **Coming soon** with no link or QR code.

Set these build-time variables after publication and rebuild the web app:

```dotenv
VITE_IOS_APP_URL=https://apps.apple.com/app/idYOUR_APP_ID
VITE_ANDROID_APP_URL=https://play.google.com/store/apps/details?id=YOUR_PACKAGE_ID
```

Only HTTPS URLs on the respective store hosts are accepted. Once configured, desktop users also get a locally generated QR for `/download`. That route sends iOS/Android visitors to the corresponding configured store; other visitors can choose a store in the panel. Keep SPA history fallback enabled for direct `/download` requests. No landing page or QR service is required.
