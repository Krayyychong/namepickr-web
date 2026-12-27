import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from '@astrojs/cloudflare/entrypoints/server' with { type: 'cf-worker' };

export default defineConfig({
	worker: {
		name: "namepickr-web",
		compatibilityDate: "2026-12-17",
		compatibilityFlags: ['global_fetch_strictly_public'],
		entrypoint,
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: 'namepickr' }),
			ADMIN_TOKEN: bindings.secret(),
		},
		observability: {
			enabled: true,
		},
	},
});
