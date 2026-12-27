# License notices / attributions

Main license of the avakit source tree: **GPL-3.0-or-later** (see `LICENSE`).
The core (engines, Rust crates and the Python host API) lives in
[avakit-core](https://github.com/mojtabajafarzadeh/avakit-core), consumed from a separate checkout
(beside this repo as `../avakit-core` or inside it as `core/`), and keeps its own component notices in
`LICENSE_NOTICES.md`. The app's licenses page (`/notices`) combines both tables.

Bundled/vendored and external components of the avakit app:

| Component | Version / source | License | Notes |
|---|---|---|---|
| Vazirmatn font | https://github.com/rastikerdar/vazirmatn | SIL Open Font License 1.1 | Persian UI font (`apps/web/src/assets/fonts/Vazirmatn*`) |
| React / React DOM | ^19.3.1 | MIT | Web UI framework |
| Tailwind CSS / @tailwindcss/vite | ^4.3.3 | MIT | Styling |
| Vite | ^8.3.8 | MIT | Build tool |
| @vitejs/plugin-react | ^6.3.0 | MIT | Vite React plugin |
| TypeScript | ~5.9.3 | Apache-2.0 | Type checking |
| @types/react / @types/react-dom | ^19.3.0 | MIT | React type definitions |
| ESLint / @eslint/js | ^9.39.4 | MIT | Linting |
| typescript-eslint | ^8.76.0 | MIT | TypeScript ESLint parser/plugin |
| eslint-plugin-react-hooks | ^7.1.1 | MIT | React hooks lint rules |
| globals | ^14.0.0 | MIT | ESLint browser globals |

Model files are not distributed inside git. They are downloaded with an explicit user click and their
`url`, `sha256` and `size` are declared in each engine's `engine.json` (in avakit-core).
