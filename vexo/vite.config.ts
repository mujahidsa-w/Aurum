import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Phones have no hover: a tapped element keeps its :hover look until you tap elsewhere.
 * Every :hover rule is wrapped in @media (hover: hover), so it only applies with a mouse
 * or trackpad. Touch gets :active feedback instead.
 */
const hoverOnlyWhenSupported = {
  postcssPlugin: 'vexo-hover-only-when-supported',
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Once(root: any, { AtRule }: any) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rules: any[] = [];
    root.walkRules((rule: { selector: string }) => {
      if (rule.selector.includes(':hover')) rules.push(rule);
    });
    for (const rule of rules) {
      let p = rule.parent;
      let gated = false;
      while (p) {
        if (p.type === 'atrule' && /hover\s*:\s*hover/.test(p.params)) gated = true;
        if (p.type === 'atrule' && p.name === 'keyframes') gated = true;
        p = p.parent;
      }
      if (gated) continue;
      const hover = rule.selectors.filter((s: string) => s.includes(':hover'));
      const rest = rule.selectors.filter((s: string) => !s.includes(':hover'));
      const media = new AtRule({ name: 'media', params: '(hover: hover)' });
      media.append(rule.clone({ selectors: hover }));
      if (rest.length) {
        rule.selectors = rest;
        rule.after(media);
      } else rule.replaceWith(media);
    }
  },
};

export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [hoverOnlyWhenSupported] } },
  server: { host: '127.0.0.1', port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase') ? 'firebase' : undefined),
      },
    },
  },
});
