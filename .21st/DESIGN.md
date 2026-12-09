# Almanac Notes design context

The V3 overrides in src/app/fork-theme.css and src/app/fork-tokens.css take precedence over the classic defaults in globals.css.

Use Inter / PingFang TC for UI and Fira Code for time. Use paper neutrals in light mode, charcoal in dark mode, and teal only for existing brand uses. Use semantic ink, muted-ink, line-soft, bg, hover and brand tokens. Radii: small elements 4px, controls 6px, floating panels 12px.

## Selected direction

2026-12-09: Scott selected B, Task List by skovhm / uaiblocks: https://21st.dev/@skovhm/components/task-list. Adapt its compact row structure to the real overview task data. Preserve checkboxes, grouping, progress, empty state and more link. No inferred active state or new dependencies.

2026-12-09: Scott requested CLI installation of preetsuthar17/sidebar (https://21st.dev/@preetsuthar17/components/sidebar). The installed implementation is kept in src/components/ui/preetsuthar-sidebar.tsx and is parameterized with header/navigation/content/footer slots. SidebarV3 supplies real openV3Page actions, vault tree, crew and tools. Embedded mode leaves sizing, collapse and keyboard shortcuts with Main's existing panels. The original shared shadcn sidebar.tsx is preserved for other consumers. Demo copy and fixed white/gray colors are replaced with existing product content and semantic V3 tokens.
